import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { audienceUserIds, personSelect } from "@/lib/communications";
import { prisma } from "@/lib/prisma";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const { id } = await context.params;
  const announcement = await prisma.announcement.findUnique({ where: { id } });
  if (!announcement) {
    return NextResponse.json({ error: "Notice not found" }, { status: 404 });
  }
  if (announcement.authorId !== user.userId && user.role !== "ADMIN") {
    return NextResponse.json({ error: "Only the author can see these figures" }, { status: 403 });
  }

  const recipients = await audienceUserIds(id);
  const reads = await prisma.announcementRead.findMany({
    where: { announcementId: id, version: announcement.version },
    include: { user: { select: personSelect } },
  });
  const acknowledgements = await prisma.announcementAcknowledgement.findMany({
    where: { announcementId: id, version: announcement.version },
    include: { user: { select: personSelect } },
  });

  return NextResponse.json({
    version: announcement.version,
    audienceCount: recipients.length,
    reads: reads.length,
    acknowledgements: acknowledgements.length,
    readers: reads.map((read) => read.user),
    acknowledgedBy: acknowledgements.map((ack) => ({ ...ack.user, at: ack.acknowledgedAt })),
  });
}
