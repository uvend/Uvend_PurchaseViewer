import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { announcementVisibleWhere, departmentIdsFor } from "@/lib/communications";
import { prisma } from "@/lib/prisma";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const { id } = await context.params;
  const attachment = await prisma.announcementAttachment.findUnique({ where: { id } });
  if (!attachment) {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }

  const memberships = await departmentIdsFor(user.userId);
  const visible = await prisma.announcement.findFirst({
    where: {
      id: attachment.announcementId,
      AND: [
        announcementVisibleWhere(
          user.userId,
          memberships.map((row) => row.departmentId),
          user.role === "ADMIN",
        ),
      ],
    },
    select: { id: true },
  });

  if (!visible) {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(attachment.bytes), {
    headers: {
      "Content-Type": attachment.mimeType,
      "Content-Disposition": `inline; filename="${attachment.fileName.replace(/"/g, "")}"`,
    },
  });
}
