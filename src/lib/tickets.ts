import { prisma } from "@/lib/prisma";
import { directKey, notifyUsers, personSelect } from "@/lib/communications";
import type { TicketStatus } from "@prisma/client";

export const ticketPersonSelect = personSelect;

export const ticketInclude = {
  openedBy: { select: personSelect },
  decidedBy: { select: personSelect },
  acceptedBy: { select: personSelect },
} as const;

const statusLabel: Record<TicketStatus, string> = {
  PENDING: "Pending",
  APPROVED: "Approved",
  DENIED: "Denied",
  CHAT: "Moved to chat",
  ACCEPTED: "Accepted",
  DONE: "Done",
};

export function ticketStatusLabel(status: TicketStatus) {
  return statusLabel[status];
}

export function personName(person?: { name: string | null; username: string | null } | null) {
  return person?.name?.trim() || person?.username || "Unknown";
}

export function ticketLogLine(
  number: number,
  openedBy: string,
  title: string,
  status: TicketStatus,
) {
  return `${number} opened by ${openedBy} for ${title} status ${ticketStatusLabel(status)}`;
}

export async function itDepartment() {
  return prisma.department.findFirst({
    where: { name: { equals: "IT", mode: "insensitive" } },
    include: {
      memberships: {
        select: { userId: true, role: true },
      },
    },
  });
}

export async function writeTicketLog(ticketId: string, message: string) {
  await prisma.ticketLog.create({
    data: { ticketId, message },
  });
}

export async function openDirectChat(leftId: string, rightId: string, createdById: string) {
  const key = directKey(leftId, rightId);
  const existing = await prisma.conversation.findUnique({ where: { directKey: key } });

  if (existing) {
    await prisma.conversationMember.updateMany({
      where: { conversationId: existing.id, userId: { in: [leftId, rightId] } },
      data: { leftAt: null },
    });
    return existing.id;
  }

  const conversation = await prisma.conversation.create({
    data: {
      kind: "DIRECT",
      directKey: key,
      createdById,
      members: {
        create: [
          { userId: leftId, role: "MEMBER" },
          { userId: rightId, role: "MEMBER" },
        ],
      },
    },
  });

  return conversation.id;
}

export async function notifyItMembers(
  userIds: string[],
  input: { title: string; body: string; ticketId: string; conversationId?: string; exceptUserId?: string },
) {
  await notifyUsers(userIds, {
    kind: "TICKET",
    title: input.title,
    body: input.body,
    ticketId: input.ticketId,
    conversationId: input.conversationId,
    exceptUserId: input.exceptUserId,
  });
}
