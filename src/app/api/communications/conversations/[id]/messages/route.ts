import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { activeMember, mentionUsernames, notifyUsers, personSelect, readAttachment } from "@/lib/communications";
import { databaseErrorResponse } from "@/lib/db";
import { prisma } from "@/lib/prisma";

const pageSize = 30;

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!(await activeMember(id, user.userId))) {
    return NextResponse.json({ error: "You are not in this conversation" }, { status: 403 });
  }

  const url = new URL(request.url);
  const cursor = url.searchParams.get("cursor");
  const query = url.searchParams.get("q")?.trim();
  const after = url.searchParams.get("after");

  const cursorMessage = cursor
    ? await prisma.message.findUnique({ where: { id: cursor }, select: { createdAt: true } })
    : null;

  const messages = await prisma.message.findMany({
    where: {
      conversationId: id,
      ...(query ? { body: { contains: query, mode: "insensitive" }, deletedAt: null } : {}),
      ...(after ? { createdAt: { gt: new Date(after) } } : {}),
      ...(cursorMessage ? { createdAt: { lt: cursorMessage.createdAt } } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: pageSize + 1,
    include: {
      sender: { select: personSelect },
      attachments: { select: { id: true, fileName: true, mimeType: true } },
      replyTo: { select: { id: true, body: true, deletedAt: true, sender: { select: personSelect } } },
    },
  });

  const hasMore = messages.length > pageSize;
  const page = messages.slice(0, pageSize).reverse();
  const members = await prisma.conversationMember.findMany({
    where: { conversationId: id, leftAt: null },
    select: { userId: true, lastReadAt: true, user: { select: personSelect } },
  });

  return NextResponse.json({
    messages: page.map((message) => ({
      id: message.id,
      kind: message.kind,
      body: message.deletedAt ? "" : message.body,
      deleted: Boolean(message.deletedAt),
      editedAt: message.editedAt,
      createdAt: message.createdAt,
      sender: message.sender,
      attachments: message.deletedAt ? [] : message.attachments,
      replyTo: message.replyTo
        ? {
            id: message.replyTo.id,
            body: message.replyTo.deletedAt ? "" : message.replyTo.body,
            sender: message.replyTo.sender,
          }
        : null,
      readBy: members
        .filter((member) => member.userId !== message.senderId && member.lastReadAt && member.lastReadAt >= message.createdAt)
        .map((member) => member.user),
    })),
    nextCursor: hasMore ? messages[pageSize - 1]?.id ?? null : null,
  });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!(await activeMember(id, user.userId))) {
    return NextResponse.json({ error: "You are not in this conversation" }, { status: 403 });
  }

  const body = (await request.json()) as {
    body?: string;
    replyToId?: string;
    attachment?: { fileName?: string; mimeType?: string; base64?: string };
  };
  const text = body.body?.trim() ?? "";
  const attachment = readAttachment(body.attachment);
  if (attachment && "error" in attachment) {
    return NextResponse.json({ error: attachment.error }, { status: 400 });
  }
  if (!text && !attachment) {
    return NextResponse.json({ error: "Write a message or attach a file." }, { status: 400 });
  }

  const kind = attachment ? (attachment.mimeType.startsWith("image/") ? "IMAGE" : "FILE") : "TEXT";

  try {
    const message = await prisma.message.create({
      data: {
        conversationId: id,
        senderId: user.userId,
        kind,
        body: text,
        replyToId: body.replyToId || null,
        ...(attachment
          ? {
              attachments: {
                create: {
                  fileName: attachment.fileName,
                  mimeType: attachment.mimeType,
                  bytes: attachment.bytes,
                },
              },
            }
          : {}),
      },
      include: { attachments: { select: { id: true, fileName: true, mimeType: true } } },
    });
    await prisma.conversation.update({ where: { id }, data: { updatedAt: new Date() } });

    const members = await prisma.conversationMember.findMany({
      where: { conversationId: id, leftAt: null },
      select: { userId: true },
    });
    const conversation = await prisma.conversation.findUnique({ where: { id }, select: { kind: true, name: true } });
    const sender = await prisma.user.findUnique({ where: { id: user.userId }, select: { name: true, username: true } });
    const senderName = sender?.name || sender?.username || "Someone";
    await notifyUsers(
      members.map((member) => member.userId),
      {
        kind: conversation?.kind === "DIRECT" ? "MESSAGE" : "GROUP_MESSAGE",
        title: conversation?.kind === "DIRECT" ? senderName : conversation?.name || "Group",
        body: text || "Sent an attachment",
        conversationId: id,
        exceptUserId: user.userId,
      },
    );

    const names = mentionUsernames(text);
    if (names.length) {
      const mentioned = await prisma.user.findMany({
        where: { username: { in: names, mode: "insensitive" }, id: { in: members.map((member) => member.userId) } },
        select: { id: true },
      });
      await notifyUsers(
        mentioned.map((person) => person.id),
        {
          kind: "MENTION",
          title: `${senderName} mentioned you`,
          body: text,
          conversationId: id,
          exceptUserId: user.userId,
        },
      );
    }

    return NextResponse.json({
      message: {
        id: message.id,
        kind: message.kind,
        body: message.body,
        createdAt: message.createdAt,
        attachments: message.attachments,
      },
    });
  } catch (error) {
    const { error: message, status } = databaseErrorResponse(error, "Could not send message");
    return NextResponse.json({ error: message }, { status });
  }
}
