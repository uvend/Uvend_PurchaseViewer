import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { activeMember } from "@/lib/communications";
import { prisma } from "@/lib/prisma";

export async function DELETE(_request: Request, context: { params: Promise<{ id: string; userId: string }> }) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const { id, userId } = await context.params;
  const conversation = await prisma.conversation.findUnique({ where: { id } });
  if (!conversation || conversation.kind === "DIRECT" || conversation.kind === "DEPARTMENT") {
    return NextResponse.json({ error: "Membership in this conversation is managed elsewhere" }, { status: 400 });
  }

  const mine = await activeMember(id, user.userId);
  const leavingSelf = userId === user.userId;
  if (!mine || (!leavingSelf && mine.role !== "ADMIN")) {
    return NextResponse.json({ error: "Group admin access required" }, { status: 401 });
  }

  await prisma.conversationMember.updateMany({
    where: { conversationId: id, userId },
    data: { leftAt: new Date() },
  });
  const person = await prisma.user.findUnique({ where: { id: userId }, select: { name: true, username: true } });
  await prisma.message.create({
    data: {
      conversationId: id,
      kind: "SYSTEM",
      body: `${person?.name || person?.username || "Someone"} left.`,
    },
  });

  return NextResponse.json({ ok: true });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string; userId: string }> }) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const { id, userId } = await context.params;
  const mine = await activeMember(id, user.userId);
  if (!mine || mine.role !== "ADMIN") {
    return NextResponse.json({ error: "Group admin access required" }, { status: 401 });
  }

  const body = (await request.json()) as { role?: "ADMIN" | "MEMBER" };
  if (body.role !== "ADMIN" && body.role !== "MEMBER") {
    return NextResponse.json({ error: "Choose a role." }, { status: 400 });
  }

  await prisma.conversationMember.updateMany({
    where: { conversationId: id, userId, leftAt: null },
    data: { role: body.role },
  });
  return NextResponse.json({ ok: true });
}
