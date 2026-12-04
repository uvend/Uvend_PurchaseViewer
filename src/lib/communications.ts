import { prisma } from "@/lib/prisma";
import type { AudienceKind, NotificationKind, Prisma } from "@prisma/client";

export const personSelect = { id: true, name: true, username: true } as const;

const maxAttachmentBytes = 2_000_000;
const allowedMime = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/pdf",
  "text/plain",
]);

export function directKey(leftId: string, rightId: string) {
  return [leftId, rightId].sort().join(":");
}

export function readAttachment(input?: { fileName?: string; mimeType?: string; base64?: string } | null) {
  if (!input?.base64) {
    return null;
  }

  const mimeType = input.mimeType || "application/octet-stream";
  if (!allowedMime.has(mimeType)) {
    return { error: "That file type is not allowed." as const };
  }

  const bytes = Buffer.from(input.base64.replace(/^data:[^;]+;base64,/, ""), "base64");
  if (!bytes.byteLength || bytes.byteLength > maxAttachmentBytes) {
    return { error: "Attachments must be under 2 MB." as const };
  }

  return {
    fileName: (input.fileName || "file").slice(0, 180),
    mimeType,
    bytes,
  };
}

export async function audit(actorId: string, action: string, targetId?: string, detail?: string) {
  await prisma.communicationAuditLog.create({
    data: { actorId, action, targetId, detail },
  });
}

export async function activeMember(conversationId: string, userId: string) {
  return prisma.conversationMember.findFirst({
    where: { conversationId, userId, leftAt: null },
  });
}

export async function departmentIdsFor(userId: string) {
  const rows = await prisma.departmentMembership.findMany({
    where: { userId },
    select: { departmentId: true, role: true },
  });
  return rows;
}

export async function syncDepartmentChannels(departmentId: string) {
  const members = await prisma.departmentMembership.findMany({
    where: { departmentId },
    select: { userId: true },
  });
  const memberIds = new Set(members.map((member) => member.userId));
  const channels = await prisma.conversation.findMany({
    where: { departmentId, kind: "DEPARTMENT" },
    select: { id: true },
  });

  for (const channel of channels) {
    const existing = await prisma.conversationMember.findMany({
      where: { conversationId: channel.id },
    });

    for (const userId of memberIds) {
      const row = existing.find((item) => item.userId === userId);
      if (!row) {
        await prisma.conversationMember.create({
          data: { conversationId: channel.id, userId, role: "MEMBER" },
        });
      } else if (row.leftAt) {
        await prisma.conversationMember.update({
          where: { id: row.id },
          data: { leftAt: null },
        });
      }
    }

    for (const row of existing) {
      if (!memberIds.has(row.userId) && !row.leftAt) {
        await prisma.conversationMember.update({
          where: { id: row.id },
          data: { leftAt: new Date() },
        });
      }
    }
  }
}

export async function notifyUsers(
  recipientIds: string[],
  input: {
    kind: NotificationKind;
    title: string;
    body: string;
    conversationId?: string;
    announcementId?: string;
    ticketId?: string;
    exceptUserId?: string;
  },
) {
  const unique = [...new Set(recipientIds)].filter((id) => id && id !== input.exceptUserId);
  if (unique.length === 0) {
    return;
  }

  await prisma.notification.createMany({
    data: unique.map((recipientId) => ({
      recipientId,
      kind: input.kind,
      title: input.title,
      body: input.body.slice(0, 240),
      conversationId: input.conversationId,
      announcementId: input.announcementId,
      ticketId: input.ticketId,
    })),
  });
}

export async function expireAnnouncements() {
  await prisma.announcement.updateMany({
    where: {
      status: "PUBLISHED",
      expiresAt: { lt: new Date() },
    },
    data: { status: "EXPIRED" },
  });
}

export function announcementVisibleWhere(userId: string, departmentIds: string[], isAdmin: boolean): Prisma.AnnouncementWhereInput {
  if (isAdmin) {
    return {};
  }

  return {
    OR: [
      { authorId: userId },
      {
        status: "PUBLISHED",
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        audiences: {
          some: {
            OR: [
              { kind: "COMPANY" satisfies AudienceKind },
              { kind: "DEPARTMENT", departmentId: { in: departmentIds.length ? departmentIds : ["__none__"] } },
              { kind: "USER", userId },
            ],
          },
        },
      },
    ],
  };
}

export async function audienceUserIds(announcementId: string) {
  const audiences = await prisma.announcementAudience.findMany({
    where: { announcementId },
  });
  const ids = new Set<string>();

  for (const audience of audiences) {
    if (audience.kind === "COMPANY") {
      const users = await prisma.user.findMany({ select: { id: true } });
      users.forEach((user) => ids.add(user.id));
    } else if (audience.kind === "DEPARTMENT" && audience.departmentId) {
      const members = await prisma.departmentMembership.findMany({
        where: { departmentId: audience.departmentId },
        select: { userId: true },
      });
      members.forEach((member) => ids.add(member.userId));
    } else if (audience.kind === "USER" && audience.userId) {
      ids.add(audience.userId);
    }
  }

  return [...ids];
}

export function mentionUsernames(body: string) {
  return [...body.matchAll(/(?:^|\s)@([a-zA-Z0-9._-]{2,40})/g)].map((match) => match[1].toLowerCase());
}
