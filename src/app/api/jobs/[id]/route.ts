import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { isOfficeRole } from "@/lib/roles";
import { databaseErrorResponse, withDbRetry } from "@/lib/db";
import { busyMessage, conflictingJob } from "@/lib/job-booking";
import { checkDrive } from "@/lib/travel-time";
import { readJobSchedule } from "@/lib/job-schedule";
import { prisma } from "@/lib/prisma";

const personSelect = {
  id: true,
  name: true,
  username: true,
};

function withPhotoUrls<T extends { id: string; photos: { kind: string }[] }>(job: T) {
  return {
    ...job,
    photos: job.photos.map((photo) => ({
      ...photo,
      imageUrl: `/api/jobs/${job.id}/photos/${photo.kind}`,
    })),
  };
}

const jobInclude = {
  assignedBy: {
    select: personSelect,
  },
  assignedUser: {
    select: personSelect,
  },
  notes: {
    orderBy: {
      createdAt: "desc" as const,
    },
    include: {
      user: {
        select: {
          name: true,
          username: true,
        },
      },
    },
  },
  photos: {
    orderBy: {
      createdAt: "asc" as const,
    },
    select: {
      id: true,
      kind: true,
      latitude: true,
      longitude: true,
      locationStatus: true,
      meterNumber: true,
      createdAt: true,
    },
  },
  invoices: {
    orderBy: {
      createdAt: "desc" as const,
    },
    include: {
      items: {
        orderBy: {
          createdAt: "desc" as const,
        },
      },
    },
  },
};

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await requireUser();

  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const { id } = await context.params;

  try {
    const job = await withDbRetry(() =>
      prisma.job.findUnique({
        where: { id },
        include: jobInclude,
      }),
    );

    if (!job) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }

    if (!isOfficeRole(user.role) && job.assignedUserId !== user.userId) {
      return NextResponse.json({ error: "This job is not assigned to you" }, { status: 403 });
    }

    return NextResponse.json({ job: withPhotoUrls(job) });
  } catch (error) {
    const { error: message, status } = databaseErrorResponse(error, "Could not load job");
    return NextResponse.json({ error: message }, { status });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await requireUser();

  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const { id } = await context.params;
  const payload = (await request.json()) as {
    status?: "TODO" | "ACTIVE" | "COMPLETE";
    title?: string;
    customerName?: string;
    customerPhone?: string;
    address?: string;
    kind?: string;
    meterNumber?: string;
    secondMeterNumber?: string;
    assignedById?: string;
    assignedUserId?: string;
    startsAt?: string;
    endsAt?: string;
    bufferMinutes?: number | string;
  };
  const changingSchedule =
    payload.kind !== undefined ||
    payload.startsAt !== undefined ||
    payload.assignedUserId !== undefined ||
    payload.bufferMinutes !== undefined;

  if (!isOfficeRole(user.role)) {
    const existing = await prisma.job.findUnique({
      where: { id },
      select: { assignedUserId: true },
    });

    if (existing?.assignedUserId !== user.userId) {
      return NextResponse.json({ error: "This job is not assigned to you" }, { status: 403 });
    }

    if (changingSchedule || (payload.status && payload.status !== "COMPLETE")) {
      return NextResponse.json({ error: "Office access required" }, { status: 401 });
    }
  }

  const schedule = changingSchedule ? readJobSchedule(payload) : null;

  if (schedule && "error" in schedule) {
    return NextResponse.json({ error: schedule.error }, { status: 400 });
  }

  if (payload.status === "COMPLETE") {
    const existingJob = await prisma.job.findUnique({
      where: { id },
      select: {
        photos: {
          where: { kind: { in: ["END_METER", "END_SITE"] } },
          select: { kind: true },
        },
      },
    });

    if (!existingJob) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }

    const kinds = new Set(existingJob.photos.map((photo) => photo.kind));

    if (!kinds.has("END_METER") || !kinds.has("END_SITE")) {
      return NextResponse.json(
        { error: "Photograph the new meter and the job site before finishing." },
        { status: 400 },
      );
    }
  }

  try {
    if (schedule && !("error" in schedule) && payload.status !== "COMPLETE") {
      const clash = await conflictingJob(
        schedule.assignedUserId,
        schedule.startsAt,
        schedule.endsAt,
        schedule.bufferMinutes,
        id,
      );

      if (clash) {
        return NextResponse.json({ error: busyMessage(clash) }, { status: 409 });
      }
    }

    let drive: { latitude: number; longitude: number; travelNote: string } | null = null;

    if (schedule && !("error" in schedule) && payload.status !== "COMPLETE") {
      const current = await prisma.job.findUnique({
        where: { id },
        select: { address: true, latitude: true, longitude: true },
      });
      const address = (payload.address ?? current?.address ?? "").trim();
      const sameAddress = Boolean(current && current.address === address && current.latitude != null && current.longitude != null);
      const checked = await checkDrive({
        address,
        point: sameAddress && current ? { latitude: current.latitude as number, longitude: current.longitude as number } : null,
        assignedUserId: schedule.assignedUserId,
        startsAt: schedule.startsAt,
        endsAt: schedule.endsAt,
        ignoreId: id,
      });

      if (!checked.ok) {
        return NextResponse.json({ error: checked.error }, { status: checked.status });
      }

      drive = checked;
    }

    const job = await withDbRetry(() =>
      prisma.job.update({
        where: { id },
        data: {
          status: payload.status,
          ...(payload.status === "COMPLETE" ? { completedAt: new Date() } : {}),
          ...(payload.status && payload.status !== "COMPLETE" ? { completedAt: null } : {}),
          ...(schedule && !("error" in schedule)
            ? {
                ...(payload.title !== undefined ? { title: payload.title.trim() } : {}),
                ...(payload.customerName !== undefined ? { customerName: payload.customerName.trim() } : {}),
                ...(payload.customerPhone !== undefined ? { customerPhone: payload.customerPhone.trim() || null } : {}),
                ...(payload.address !== undefined ? { address: payload.address.trim() } : {}),
                ...(drive ? { latitude: drive.latitude, longitude: drive.longitude } : {}),
                kind: schedule.kind,
                meterNumber: schedule.meterNumber,
                secondMeterNumber: schedule.secondMeterNumber,
                assignedById: schedule.assignedById,
                assignedUserId: schedule.assignedUserId,
                startsAt: schedule.startsAt,
                endsAt: schedule.endsAt,
                bufferMinutes: schedule.bufferMinutes,
              }
            : {}),
        },
        include: jobInclude,
      }),
    );

    return NextResponse.json({ job: withPhotoUrls(job), travelNote: drive?.travelNote ?? "" });
  } catch (error) {
    const { error: message, status } = databaseErrorResponse(error, "Could not update job");
    return NextResponse.json({ error: message }, { status });
  }
}
