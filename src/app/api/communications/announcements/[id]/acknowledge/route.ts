import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const { id } = await context.params;
  const announcement = await prisma.announcement.findUnique({ where: { id } });
  if (!announcement) {
    return NextResponse.json({ error: "Notice not found" }, { status: 404 });
  }

  await prisma.announcementAcknowledgement.upsert({
    where: {
      announcementId_userId_version: { announcementId: id, userId: user.userId, version: announcement.version },
    },
    update: {},
    create: { announcementId: id, userId: user.userId, version: announcement.version },
  });
  return NextResponse.json({ ok: true, version: announcement.version });
}
