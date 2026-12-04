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
  const message = await prisma.message.findUnique({ where: { id } });
  if (!message || !(await activeMember(message.conversationId, user.userId))) {
    return NextResponse.json({ error: "You are not in this conversation" }, { status: 403 });
  }

  await prisma.messageRead.upsert({
    where: { messageId_userId: { messageId: id, userId: user.userId } },
    update: { readAt: new Date() },
    create: { messageId: id, userId: user.userId },
  });
  return NextResponse.json({ ok: true });
}
