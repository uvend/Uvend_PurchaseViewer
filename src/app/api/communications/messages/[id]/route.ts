import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { activeMember } from "@/lib/communications";
import { prisma } from "@/lib/prisma";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const { id } = await context.params;
  const message = await prisma.message.findUnique({ where: { id } });
  if (!message || message.senderId !== user.userId || message.kind === "SYSTEM" || message.deletedAt) {
    return NextResponse.json({ error: "You can only edit your own messages" }, { status: 403 });
  }
  if (!(await activeMember(message.conversationId, user.userId))) {
    return NextResponse.json({ error: "You are not in this conversation" }, { status: 403 });
  }

  const body = (await request.json()) as { body?: string };
  const text = body.body?.trim() ?? "";
  if (!text) {
    return NextResponse.json({ error: "Message text is required." }, { status: 400 });
  }

  const updated = await prisma.message.update({
    where: { id },
    data: { body: text, editedAt: new Date() },
  });
  return NextResponse.json({ message: { id: updated.id, body: updated.body, editedAt: updated.editedAt } });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const { id } = await context.params;
  const message = await prisma.message.findUnique({ where: { id } });
  if (!message || message.senderId !== user.userId || message.kind === "SYSTEM") {
    return NextResponse.json({ error: "You can only delete your own messages" }, { status: 403 });
  }

  await prisma.message.update({ where: { id }, data: { deletedAt: new Date() } });
  return NextResponse.json({ ok: true });
}
