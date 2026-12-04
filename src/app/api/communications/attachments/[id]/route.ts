import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { activeMember } from "@/lib/communications";
import { prisma } from "@/lib/prisma";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const { id } = await context.params;
  const attachment = await prisma.messageAttachment.findUnique({
    where: { id },
    include: { message: { select: { conversationId: true, deletedAt: true } } },
  });

  if (!attachment || attachment.message.deletedAt) {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }
  if (!(await activeMember(attachment.message.conversationId, user.userId))) {
    return NextResponse.json({ error: "You are not in this conversation" }, { status: 403 });
  }

  return new NextResponse(new Uint8Array(attachment.bytes), {
    headers: {
      "Content-Type": attachment.mimeType,
      "Content-Disposition": `inline; filename="${attachment.fileName.replace(/"/g, "")}"`,
    },
  });
}
