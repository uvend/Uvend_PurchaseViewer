import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { audienceUserIds, audit, notifyUsers } from "@/lib/communications";
import { prisma } from "@/lib/prisma";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const { id } = await context.params;
  const announcement = await prisma.announcement.findUnique({ where: { id }, include: { audiences: true } });
  if (!announcement || (announcement.authorId !== user.userId && user.role !== "ADMIN")) {
    return NextResponse.json({ error: "Notice not found" }, { status: 404 });
  }
  if (announcement.audiences.length === 0) {
    return NextResponse.json({ error: "Choose who should see this notice." }, { status: 400 });
  }

  await prisma.announcement.update({
    where: { id },
    data: { status: "PUBLISHED", publishAt: announcement.publishAt ?? new Date() },
  });
  const recipients = await audienceUserIds(id);
  await notifyUsers(recipients, {
    kind: announcement.requireAck ? "ACK_REMINDER" : announcement.priority === "URGENT" ? "URGENT_ANNOUNCEMENT" : "ANNOUNCEMENT",
    title: announcement.title,
    body: announcement.body,
    announcementId: id,
    exceptUserId: user.userId,
  });
  await audit(user.userId, "announcement.publish", id);
  return NextResponse.json({ ok: true });
}
