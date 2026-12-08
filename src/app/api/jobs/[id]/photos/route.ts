import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { databaseErrorResponse, withDbRetry } from "@/lib/db";
import { isJobPhotoKind, type JobPhotoKind } from "@/lib/job-photos";
import { isOfficeRole } from "@/lib/roles";
import { prisma } from "@/lib/prisma";

const maxBytes = 1024 * 1024;

const photoSelect = {
  id: true,
  kind: true,
  latitude: true,
  longitude: true,
  locationStatus: true,
  meterNumber: true,
  createdAt: true,
} satisfies Prisma.JobPhotoSelect;

type ImagePayload = {
  fileName?: string;
  mimeType?: string;
  base64?: string;
};

type PhotoPayload = {
  kind?: string;
  latitude?: number;
  longitude?: number;
  locationStatus?: string;
  meterNumber?: string;
  ocrText?: string;
  image?: ImagePayload;
};

function imageBytes(image: ImagePayload) {
  const base64 = image.base64?.includes(",") ? image.base64.split(",").at(-1) : image.base64;

  if (!base64) {
    return null;
  }

  return Buffer.from(base64, "base64");
}

function photoResponse(jobId: string, photo: { kind: JobPhotoKind }) {
  return {
    ...photo,
    imageUrl: `/api/jobs/${jobId}/photos/${photo.kind}`,
  };
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await requireUser();

  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const { id } = await context.params;
  const payload = (await request.json()) as PhotoPayload;
  const kind = payload.kind;

  if (!isJobPhotoKind(kind)) {
    return NextResponse.json({ error: "Choose a photo type." }, { status: 400 });
  }

  if (typeof payload.latitude !== "number" || typeof payload.longitude !== "number" || !Number.isFinite(payload.latitude) || !Number.isFinite(payload.longitude)) {
    return NextResponse.json({ error: "A GPS fix is required." }, { status: 400 });
  }

  const bytes = payload.image ? imageBytes(payload.image) : null;
  const mimeType = payload.image?.mimeType?.trim() || "";

  if (!bytes || bytes.length === 0) {
    return NextResponse.json({ error: "Add a photo." }, { status: 400 });
  }

  if (bytes.length > maxBytes || !mimeType.startsWith("image/")) {
    return NextResponse.json({ error: "Photo must be an image under 1MB." }, { status: 400 });
  }

  const meterNumber = payload.meterNumber?.trim() ?? "";

  if (kind === "START_METER" && !meterNumber) {
    return NextResponse.json({ error: "Add the meter number." }, { status: 400 });
  }

  try {
    const job = await withDbRetry(() =>
      prisma.job.findUnique({
        where: { id },
        select: {
          id: true,
          assignedUserId: true,
          status: true,
          startedAt: true,
          photos: {
            select: { kind: true },
          },
        },
      }),
    );

    if (!job) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }

    if (!isOfficeRole(user.role) && job.assignedUserId !== user.userId) {
      return NextResponse.json({ error: "This job is not assigned to you" }, { status: 403 });
    }

    if (job.status === "COMPLETE") {
      return NextResponse.json({ error: "This job is already finished." }, { status: 400 });
    }

    const hasStart = job.photos.some((photo) => photo.kind === "START_METER");

    if (kind === "START_METER" && hasStart) {
      return NextResponse.json({ error: "The start photo is already saved." }, { status: 409 });
    }

    if (kind !== "START_METER" && !hasStart) {
      return NextResponse.json({ error: "Photograph the meter before finishing the job." }, { status: 400 });
    }

    const imageName = (payload.image?.fileName || `${kind.toLowerCase()}.jpg`).replace(/[^\w.\-]+/g, "_").slice(0, 120);
    const data = {
      userId: user.userId,
      imageName,
      imageMimeType: mimeType,
      imageBytes: bytes,
      latitude: payload.latitude,
      longitude: payload.longitude,
      locationStatus: payload.locationStatus?.trim() || "GPS captured",
      meterNumber: kind === "START_METER" ? meterNumber.slice(0, 40) : null,
      ocrText: kind === "START_METER" ? payload.ocrText?.trim().slice(0, 20000) || null : null,
    };

    const photo = await withDbRetry(() =>
      prisma.$transaction(async (tx) => {
        const saved =
          kind === "START_METER"
            ? await tx.jobPhoto.create({
                data: {
                  jobId: id,
                  kind,
                  ...data,
                },
                select: photoSelect,
              })
            : await tx.jobPhoto.upsert({
                where: {
                  jobId_kind: {
                    jobId: id,
                    kind,
                  },
                },
                create: {
                  jobId: id,
                  kind,
                  ...data,
                },
                update: {
                  ...data,
                  createdAt: new Date(),
                },
                select: photoSelect,
              });

        if (kind === "START_METER") {
          await tx.job.update({
            where: { id },
            data: {
              status: "ACTIVE",
              startedAt: job.startedAt ?? new Date(),
            },
          });
        }

        return saved;
      }),
    );

    return NextResponse.json({ photo: photoResponse(id, photo) }, { status: kind === "START_METER" ? 201 : 200 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "The start photo is already saved." }, { status: 409 });
    }

    const { error: message, status } = databaseErrorResponse(error, "Could not save the photo");
    return NextResponse.json({ error: message }, { status });
  }
}
