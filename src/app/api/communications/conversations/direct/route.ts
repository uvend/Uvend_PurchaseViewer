import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { directKey } from "@/lib/communications";
import { databaseErrorResponse } from "@/lib/db";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const body = (await request.json()) as { userId?: string };
  const otherId = body.userId?.trim() ?? "";
  if (!otherId || otherId === user.userId) {
    return NextResponse.json({ error: "Choose another employee." }, { status: 400 });
  }

  const other = await prisma.user.findUnique({ where: { id: otherId }, select: { id: true } });
  if (!other) {
    return NextResponse.json({ error: "Employee not found" }, { status: 404 });
  }

  const key = directKey(user.userId, otherId);

  try {
    const existing = await prisma.conversation.findUnique({ where: { directKey: key } });
    if (existing) {
      await prisma.conversationMember.updateMany({
        where: { conversationId: existing.id, userId: { in: [user.userId, otherId] } },
        data: { leftAt: null },
      });
      return NextResponse.json({ conversation: { id: existing.id } });
    }

    const conversation = await prisma.conversation.create({
      data: {
        kind: "DIRECT",
        directKey: key,
        createdById: user.userId,
        members: {
          create: [
            { userId: user.userId, role: "MEMBER" },
            { userId: otherId, role: "MEMBER" },
          ],
        },
      },
    });
    return NextResponse.json({ conversation: { id: conversation.id } });
  } catch (error) {
    const { error: message, status } = databaseErrorResponse(error, "Could not open conversation");
    return NextResponse.json({ error: message }, { status });
  }
}
