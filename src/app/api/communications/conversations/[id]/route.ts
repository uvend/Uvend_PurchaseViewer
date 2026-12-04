import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { activeMember, personSelect, readAttachment } from "@/lib/communications";
import { databaseErrorResponse } from "@/lib/db";
import { prisma } from "@/lib/prisma";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const { id } = await context.params;
  const membership = await activeMember(id, user.userId);
  if (!membership) {
    return NextResponse.json({ error: "You are not in this conversation" }, { status: 403 });
  }

  const conversation = await prisma.conversation.findUnique({
    where: { id },
    include: {
      members: { where: { leftAt: null }, include: { user: { select: personSelect } } },
    },
  });

  if (!conversation) {
    return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
  }

  return NextResponse.json({
    conversation: {
      id: conversation.id,
      kind: conversation.kind,
      name: conversation.name,
      description: conversation.description,
      hasImage: Boolean(conversation.imageBytes),
      myRole: membership.role,
      members: conversation.members.map((member) => ({
        ...member.user,
        role: member.role,
        lastReadAt: member.lastReadAt,
      })),
    },
  });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const { id } = await context.params;
  const membership = await activeMember(id, user.userId);
  if (!membership || membership.role !== "ADMIN") {
    return NextResponse.json({ error: "Group admin access required" }, { status: 401 });
  }

  const conversation = await prisma.conversation.findUnique({ where: { id } });
  if (!conversation || conversation.kind === "DIRECT") {
    return NextResponse.json({ error: "This conversation cannot be renamed" }, { status: 400 });
  }
  if (conversation.kind === "DEPARTMENT" && user.role !== "ADMIN") {
    const manager = conversation.departmentId
      ? await prisma.departmentMembership.findUnique({
          where: { userId_departmentId: { userId: user.userId, departmentId: conversation.departmentId } },
        })
      : null;
    if (manager?.role !== "MANAGER") {
      return NextResponse.json({ error: "Department manager access required" }, { status: 401 });
    }
  }

  const body = (await request.json()) as {
    name?: string;
    description?: string;
    image?: { fileName?: string; mimeType?: string; base64?: string };
  };
  const image = readAttachment(body.image);
  if (image && "error" in image) {
    return NextResponse.json({ error: image.error }, { status: 400 });
  }

  try {
    const updated = await prisma.conversation.update({
      where: { id },
      data: {
        ...(body.name !== undefined ? { name: body.name.trim() } : {}),
        ...(body.description !== undefined ? { description: body.description.trim() || null } : {}),
        ...(image ? { imageName: image.fileName, imageMimeType: image.mimeType, imageBytes: image.bytes } : {}),
      },
    });
    return NextResponse.json({ conversation: { id: updated.id, name: updated.name, description: updated.description } });
  } catch (error) {
    const { error: message, status } = databaseErrorResponse(error, "Could not update conversation");
    return NextResponse.json({ error: message }, { status });
  }
}
