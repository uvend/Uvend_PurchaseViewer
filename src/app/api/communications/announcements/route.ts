import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import {
  announcementVisibleWhere,
  audienceUserIds,
  audit,
  departmentIdsFor,
  expireAnnouncements,
  notifyUsers,
  personSelect,
  readAttachment,
} from "@/lib/communications";
import { databaseErrorResponse } from "@/lib/db";
import { prisma } from "@/lib/prisma";
import type { AnnouncementPriority, AudienceKind } from "@prisma/client";

type AudienceInput = {
  company?: boolean;
  departmentIds?: string[];
  userIds?: string[];
};

function audienceRows(announcementId: string, audience: AudienceInput) {
  const rows: { announcementId: string; kind: AudienceKind; departmentId?: string; userId?: string }[] = [];
  if (audience.company) {
    rows.push({ announcementId, kind: "COMPANY" });
  }
  for (const departmentId of audience.departmentIds ?? []) {
    rows.push({ announcementId, kind: "DEPARTMENT", departmentId });
  }
  for (const userId of audience.userIds ?? []) {
    rows.push({ announcementId, kind: "USER", userId });
  }
  return rows;
}

export async function GET(request: Request) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  await expireAnnouncements();
  const memberships = await departmentIdsFor(user.userId);
  const url = new URL(request.url);
  const q = url.searchParams.get("q")?.trim();
  const categoryId = url.searchParams.get("categoryId");
  const departmentId = url.searchParams.get("departmentId");

  const announcements = await prisma.announcement.findMany({
    where: {
      AND: [
        announcementVisibleWhere(
          user.userId,
          memberships.map((row) => row.departmentId),
          user.role === "ADMIN",
        ),
        q ? { OR: [{ title: { contains: q, mode: "insensitive" } }, { body: { contains: q, mode: "insensitive" } }] } : {},
        categoryId ? { categoryId } : {},
        departmentId ? { audiences: { some: { departmentId } } } : {},
      ],
    },
    orderBy: [{ priority: "desc" }, { publishAt: "desc" }, { createdAt: "desc" }],
    include: {
      category: true,
      author: { select: personSelect },
      reads: { where: { userId: user.userId } },
      acknowledgements: { where: { userId: user.userId } },
      audiences: true,
    },
  });

  return NextResponse.json({
    announcements: announcements.map((announcement) => ({
      id: announcement.id,
      title: announcement.title,
      body: announcement.body,
      status: announcement.status,
      priority: announcement.priority,
      version: announcement.version,
      requireAck: announcement.requireAck,
      publishAt: announcement.publishAt,
      expiresAt: announcement.expiresAt,
      category: announcement.category,
      author: announcement.author,
      read: announcement.reads.some((read) => read.version === announcement.version),
      acknowledged: announcement.acknowledgements.some((ack) => ack.version === announcement.version),
      audiences: announcement.audiences,
    })),
  });
}

export async function POST(request: Request) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const body = (await request.json()) as {
    title?: string;
    body?: string;
    categoryId?: string;
    priority?: AnnouncementPriority;
    requireAck?: boolean;
    publishAt?: string;
    expiresAt?: string;
    publish?: boolean;
    audience?: AudienceInput;
    attachment?: { fileName?: string; mimeType?: string; base64?: string };
  };

  const title = body.title?.trim() ?? "";
  const content = body.body?.trim() ?? "";
  if (!title || !content || !body.categoryId) {
    return NextResponse.json({ error: "Title, content, and category are required." }, { status: 400 });
  }

  const rows = audienceRows("pending", body.audience ?? {});
  if (body.publish && rows.length === 0) {
    return NextResponse.json({ error: "Choose who should see this notice." }, { status: 400 });
  }

  const attachment = readAttachment(body.attachment);
  if (attachment && "error" in attachment) {
    return NextResponse.json({ error: attachment.error }, { status: 400 });
  }

  try {
    const announcement = await prisma.announcement.create({
      data: {
        title,
        body: content,
        categoryId: body.categoryId,
        priority: body.priority === "URGENT" ? "URGENT" : "NORMAL",
        requireAck: Boolean(body.requireAck),
        status: body.publish ? "PUBLISHED" : "DRAFT",
        publishAt: body.publish ? new Date(body.publishAt || Date.now()) : body.publishAt ? new Date(body.publishAt) : null,
        expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
        authorId: user.userId,
        audiences: {
          create: rows.map((row) => ({
            kind: row.kind,
            departmentId: row.departmentId,
            userId: row.userId,
          })),
        },
        ...(attachment
          ? {
              attachments: {
                create: { fileName: attachment.fileName, mimeType: attachment.mimeType, bytes: attachment.bytes },
              },
            }
          : {}),
      },
    });

    await audit(user.userId, body.publish ? "announcement.publish" : "announcement.draft", announcement.id, title);

    if (body.publish) {
      const recipients = await audienceUserIds(announcement.id);
      await notifyUsers(recipients, {
        kind: announcement.requireAck ? "ACK_REMINDER" : announcement.priority === "URGENT" ? "URGENT_ANNOUNCEMENT" : "ANNOUNCEMENT",
        title,
        body: content,
        announcementId: announcement.id,
        exceptUserId: user.userId,
      });
    }

    return NextResponse.json({ announcement: { id: announcement.id } });
  } catch (error) {
    const { error: message, status } = databaseErrorResponse(error, "Could not save announcement");
    return NextResponse.json({ error: message }, { status });
  }
}
