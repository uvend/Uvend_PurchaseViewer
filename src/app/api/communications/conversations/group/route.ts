import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { readAttachment } from "@/lib/communications";
import { databaseErrorResponse } from "@/lib/db";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const body = (await request.json()) as {
    name?: string;
    description?: string;
    memberIds?: string[];
    image?: { fileName?: string; mimeType?: string; base64?: string };
  };
  const name = body.name?.trim() ?? "";
  if (!name) {
    return NextResponse.json({ error: "Add a group name." }, { status: 400 });
  }

  const image = readAttachment(body.image);
  if (image && "error" in image) {
    return NextResponse.json({ error: image.error }, { status: 400 });
  }

  const memberIds = [...new Set([user.userId, ...(body.memberIds ?? [])])];

  try {
    const conversation = await prisma.conversation.create({
      data: {
        kind: "GROUP",
        name,
        description: body.description?.trim() || null,
        createdById: user.userId,
        ...(image
          ? { imageName: image.fileName, imageMimeType: image.mimeType, imageBytes: image.bytes }
          : {}),
        members: {
          create: memberIds.map((userId) => ({
            userId,
            role: userId === user.userId ? "ADMIN" : "MEMBER",
          })),
        },
      },
    });
    await prisma.message.create({
      data: {
        conversationId: conversation.id,
        senderId: user.userId,
        kind: "SYSTEM",
        body: `${name} was created.`,
      },
    });
    return NextResponse.json({ conversation: { id: conversation.id } });
  } catch (error) {
    const { error: message, status } = databaseErrorResponse(error, "Could not create group");
    return NextResponse.json({ error: message }, { status });
  }
}
