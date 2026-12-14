import { withDbRetry } from "@/lib/db";
import { prisma } from "@/lib/prisma";

type Point = {
  latitude: number;
  longitude: number;
};

type DriveResult =
  | { ok: true; latitude: number; longitude: number; travelNote: string }
  | { ok: false; status: number; error: string };

function tomtomKey() {
  return process.env.TOMTOM_API_KEY?.trim() || process.env.NEXT_PUBLIC_TOMTOM_API_KEY?.trim() || "";
}

async function tomtomJson(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });

  if (!response.ok) {
    return null;
  }

  return (await response.json()) as Record<string, unknown>;
}

async function locateAddress(address: string): Promise<{ point: Point | null; unavailable: boolean }> {
  const key = tomtomKey();

  if (!key || !address.trim()) {
    return { point: null, unavailable: !key };
  }

  const payload = await tomtomJson(
    `https://api.tomtom.com/search/2/geocode/${encodeURIComponent(address.trim())}.json?key=${encodeURIComponent(key)}&limit=1&countrySet=ZA`,
  );

  if (!payload) {
    return { point: null, unavailable: true };
  }

  const results = payload.results;

  if (!Array.isArray(results) || results.length === 0) {
    return { point: null, unavailable: false };
  }

  const position = (results[0] as { position?: { lat?: number; lon?: number } }).position;

  if (typeof position?.lat !== "number" || typeof position.lon !== "number") {
    return { point: null, unavailable: false };
  }

  return { point: { latitude: position.lat, longitude: position.lon }, unavailable: false };
}

export async function driveMinutes(from: Point, to: Point) {
  const key = tomtomKey();

  if (!key) {
    return null;
  }

  const path = `${from.latitude},${from.longitude}:${to.latitude},${to.longitude}`;
  const payload = await tomtomJson(
    `https://api.tomtom.com/routing/1/calculateRoute/${path}/json?key=${encodeURIComponent(key)}&travelMode=car&routeType=fastest`,
  );
  const routes = payload?.routes;

  if (!Array.isArray(routes) || routes.length === 0) {
    return null;
  }

  const seconds = (routes[0] as { summary?: { travelTimeInSeconds?: number } }).summary?.travelTimeInSeconds;

  if (typeof seconds !== "number" || !Number.isFinite(seconds)) {
    return null;
  }

  return Math.max(1, Math.ceil(seconds / 60));
}

function gapMinutes(from: Date, to: Date) {
  return Math.round((to.getTime() - from.getTime()) / 60_000);
}

async function pointFor(job: {
  id: string;
  title: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
}): Promise<{ ok: true; point: Point } | { ok: false; status: number; error: string }> {
  if (job.latitude != null && job.longitude != null) {
    return { ok: true, point: { latitude: job.latitude, longitude: job.longitude } };
  }

  const located = await locateAddress(job.address);

  const point = located.point;

  if (!point) {
    return {
      ok: false,
      status: located.unavailable ? 503 : 400,
      error: located.unavailable
        ? "The drive time could not be checked. Try that booking again."
        : `The address for ${job.title} could not be found, so the drive time could not be checked.`,
    };
  }

  await withDbRetry(() =>
    prisma.job.update({
      where: { id: job.id },
      data: point,
    }),
  );

  return { ok: true, point };
}

export async function checkDrive(input: {
  address: string;
  point?: Point | null;
  assignedUserId: string;
  startsAt: Date;
  endsAt: Date;
  ignoreId?: string;
}): Promise<DriveResult> {
  const located = input.point ? { point: input.point, unavailable: false } : await locateAddress(input.address);
  const point = located.point;

  if (!point) {
    return {
      ok: false,
      status: located.unavailable ? 503 : 400,
      error: located.unavailable
        ? "The drive time could not be checked. Try that booking again."
        : "That address could not be found, so the drive time could not be checked.",
    };
  }

  const jobs = await withDbRetry(() =>
    prisma.job.findMany({
      where: {
        assignedUserId: input.assignedUserId,
        status: { not: "COMPLETE" },
        startsAt: { not: null },
        endsAt: { not: null },
        ...(input.ignoreId ? { id: { not: input.ignoreId } } : {}),
      },
      select: {
        id: true,
        title: true,
        address: true,
        latitude: true,
        longitude: true,
        startsAt: true,
        endsAt: true,
      },
    }),
  );

  const dated = jobs.flatMap((job) =>
    job.startsAt && job.endsAt ? [{ ...job, startsAt: job.startsAt, endsAt: job.endsAt }] : [],
  );
  const previous = dated
    .filter((job) => job.endsAt <= input.startsAt)
    .sort((left, right) => right.endsAt.getTime() - left.endsAt.getTime())[0];
  const next = dated
    .filter((job) => job.startsAt >= input.endsAt)
    .sort((left, right) => left.startsAt.getTime() - right.startsAt.getTime())[0];
  const notes: string[] = [];
  const legs = [
    previous ? { other: previous, origin: "other" as const, gapFrom: previous.endsAt, gapTo: input.startsAt } : null,
    next ? { other: next, origin: "here" as const, gapFrom: input.endsAt, gapTo: next.startsAt } : null,
  ];

  for (const leg of legs) {
    if (!leg) {
      continue;
    }

    const otherPlace = await pointFor(leg.other);

    if (!otherPlace.ok) {
      return { ok: false, status: otherPlace.status, error: otherPlace.error };
    }

    const otherPoint = otherPlace.point;
    const minutes = await driveMinutes(
      leg.origin === "other" ? otherPoint : point,
      leg.origin === "other" ? point : otherPoint,
    );

    if (minutes == null) {
      return { ok: false, status: 503, error: "The drive time could not be checked. Try that booking again." };
    }

    const gap = gapMinutes(leg.gapFrom, leg.gapTo);

    if (minutes > gap) {
      const between =
        leg.origin === "other"
          ? `the end of ${leg.other.title} and the start of this job`
          : `the end of this job and the start of ${leg.other.title}`;
      return {
        ok: false,
        status: 409,
        error: `There are ${Math.max(gap, 0)} minutes between ${between}. The drive takes about ${minutes} minutes.`,
      };
    }

    notes.push(
      leg.origin === "other"
        ? `Drive from ${leg.other.title} is about ${minutes} minutes.`
        : `Drive to ${leg.other.title} is about ${minutes} minutes.`,
    );
  }

  return { ok: true, ...point, travelNote: notes.join(" ") };
}
