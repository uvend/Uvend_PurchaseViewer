import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { personSelect } from "@/lib/communications";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const query = new URL(request.url).searchParams.get("q")?.trim().toLowerCase() ?? "";
  const memberships = await prisma.conversationMember.findMany({
    where: { userId: user.userId, leftAt: null },
    include: {
      conversation: {
        include: {
          members: {
            where: { leftAt: null },
            include: { user: { select: personSelect } },
          },
          messages: { orderBy: { createdAt: "desc" }, take: 1 },
        },
      },
    },
  });

  const conversations = await Promise.all(
    memberships.map(async (membership) => {
      const conversation = membership.conversation;
      const last = conversation.messages[0];
      const unread = await prisma.message.count({
        where: {
          conversationId: conversation.id,
          deletedAt: null,
          senderId: { not: user.userId },
          ...(membership.lastReadAt ? { createdAt: { gt: membership.lastReadAt } } : {}),
        },
      });
      const others = conversation.members.filter((member) => member.userId !== user.userId).map((member) => member.user);
      const title =
        conversation.name ||
        others.map((person) => person.name || person.username || "Employee").join(", ") ||
        "Conversation";
      const preview = last?.deletedAt ? "Message deleted" : last?.body || "";

      return {
        id: conversation.id,
        kind: conversation.kind,
        title,
        description: conversation.description,
        preview,
        unread,
        updatedAt: conversation.updatedAt,
        members: conversation.members.map((member) => ({
          ...member.user,
          role: member.role,
          lastReadAt: member.lastReadAt,
        })),
      };
    }),
  );

  const filtered = query
    ? conversations.filter((conversation) =>
        `${conversation.title} ${conversation.preview}`.toLowerCase().includes(query),
      )
    : conversations;

  filtered.sort((left, right) => new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime());
  return NextResponse.json({ conversations: filtered });
}
