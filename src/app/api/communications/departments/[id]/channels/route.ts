import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { audit, syncDepartmentChannels } from "@/lib/communications";
import { databaseErrorResponse } from "@/lib/db";
import { prisma } from "@/lib/prisma";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const { id } = await context.params;
  const channels = await prisma.conversation.findMany({
    where: { departmentId: id, kind: "DEPARTMENT" },
    orderBy: { name: "asc" },
    select: { id: true, name: true, description: true },
  });
  return NextResponse.json({ channels });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const { id } = await context.params;
  const membership = await prisma.departmentMembership.findUnique({
    where: { userId_departmentId: { userId: user.userId, departmentId: id } },
  });

  if (user.role !== "ADMIN" && membership?.role !== "MANAGER") {
    return NextResponse.json({ error: "Department manager access required" }, { status: 401 });
  }

  const body = (await request.json()) as { name?: string; description?: string };
  const name = body.name?.trim() ?? "";
  if (!name) {
    return NextResponse.json({ error: "Add a channel name." }, { status: 400 });
  }

  try {
    const channel = await prisma.conversation.create({
      data: {
        kind: "DEPARTMENT",
        name,
        description: body.description?.trim() || null,
        departmentId: id,
        createdById: user.userId,
      },
    });
    await syncDepartmentChannels(id);
    await prisma.message.create({
      data: {
        conversationId: channel.id,
        kind: "SYSTEM",
        body: `${name} is open.`,
      },
    });
    await audit(user.userId, "department.channel.create", channel.id, name);
    return NextResponse.json({ channel: { id: channel.id, name: channel.name, description: channel.description } });
  } catch (error) {
    const { error: message, status } = databaseErrorResponse(error, "Could not create channel");
    return NextResponse.json({ error: message }, { status });
  }
}
