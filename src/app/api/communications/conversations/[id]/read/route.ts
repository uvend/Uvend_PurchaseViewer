import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { activeMember } from "@/lib/communications";
import { prisma } from "@/lib/prisma";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const { id } = await context.params;
  const membership = await activeMember(id, user.userId);
  if (!membership) {
    return NextResponse.json({ error: "You are not in this conversation" }, { status: 403 });
  }

  const now = new Date();
  await prisma.conversationMember.update({
    where: { id: membership.id },
    data: { lastReadAt: now },
  });

  const recent = await prisma.message.findMany({
    where: {
      conversationId: id,
      deletedAt: null,
      senderId: { not: user.userId },
      createdAt: { lte: now },
    },
    orderBy: { createdAt: "desc" },
    take: 40,
    select: { id: true },
  });

  if (recent.length) {
    await prisma.messageRead.createMany({
      data: recent.map((message) => ({ messageId: message.id, userId: user.userId })),
      skipDuplicates: true,
    });
  }

  return NextResponse.json({ ok: true });
}
