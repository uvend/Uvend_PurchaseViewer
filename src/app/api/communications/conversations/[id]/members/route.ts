import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { activeMember } from "@/lib/communications";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const { id } = await context.params;
  const membership = await activeMember(id, user.userId);
  const conversation = await prisma.conversation.findUnique({ where: { id } });
  if (!conversation || conversation.kind !== "GROUP") {
    return NextResponse.json({ error: "Only custom groups can add people here" }, { status: 400 });
  }
  if (!membership || membership.role !== "ADMIN") {
    return NextResponse.json({ error: "Group admin access required" }, { status: 401 });
  }

  const body = (await request.json()) as { userIds?: string[] };
  const userIds = [...new Set(body.userIds ?? [])];

  for (const userId of userIds) {
    const existing = await prisma.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId: id, userId } },
    });
    if (existing) {
      await prisma.conversationMember.update({ where: { id: existing.id }, data: { leftAt: null } });
    } else {
      await prisma.conversationMember.create({ data: { conversationId: id, userId, role: "MEMBER" } });
    }
    const person = await prisma.user.findUnique({ where: { id: userId }, select: { name: true, username: true } });
    await prisma.message.create({
      data: {
        conversationId: id,
        kind: "SYSTEM",
        body: `${person?.name || person?.username || "Someone"} joined.`,
      },
    });
  }

  return NextResponse.json({ ok: true });
}
