import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { isJobPhotoKind } from "@/lib/job-photos";
import { isOfficeRole } from "@/lib/roles";
import { prisma } from "@/lib/prisma";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string; kind: string }> },
) {
  const user = await requireUser();

  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const { id, kind } = await context.params;

  if (!isJobPhotoKind(kind)) {
    return NextResponse.json({ error: "Unknown image type" }, { status: 400 });
  }

  const photo = await prisma.jobPhoto.findUnique({
    where: {
      jobId_kind: {
        jobId: id,
        kind,
      },
    },
    select: {
      imageBytes: true,
      imageMimeType: true,
      imageName: true,
      job: {
        select: {
          assignedUserId: true,
        },
      },
    },
  });

  if (!photo) {
    return NextResponse.json({ error: "Image not found" }, { status: 404 });
  }

  if (!isOfficeRole(user.role) && photo.job.assignedUserId !== user.userId) {
    return NextResponse.json({ error: "This job is not assigned to you" }, { status: 403 });
  }

  const fileName = photo.imageName.replace(/["\r\n]/g, "");

  return new Response(photo.imageBytes, {
    headers: {
      "Content-Disposition": `inline; filename="${fileName}"`,
      "Content-Type": photo.imageMimeType,
    },
  });
}
