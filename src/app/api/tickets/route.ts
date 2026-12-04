import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { databaseErrorResponse, withDbRetry } from "@/lib/db";
import { prisma } from "@/lib/prisma";
import {
  itDepartment,
  notifyItMembers,
  personName,
  ticketInclude,
  ticketLogLine,
  writeTicketLog,
} from "@/lib/tickets";

export async function GET() {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  try {
    const department = await withDbRetry(() => itDepartment());
    const membership = department?.memberships.find((row) => row.userId === user.userId);
    const manager = user.role === "ADMIN" || membership?.role === "MANAGER";
    const member = Boolean(membership) || user.role === "ADMIN";

    const tickets = await withDbRetry(() =>
      prisma.ticket.findMany({
        where: member ? { departmentId: department?.id ?? "__none__" } : { openedById: user.userId },
        orderBy: { createdAt: "desc" },
        include: ticketInclude,
      }),
    );

    return NextResponse.json({
      tickets,
      itReady: Boolean(department),
      viewerId: user.userId,
      access: { manager, member },
    });
  } catch (error) {
    const { error: message, status } = databaseErrorResponse(error, "Could not load tickets");
    return NextResponse.json({ error: message }, { status });
  }
}

export async function POST(request: Request) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const body = (await request.json()) as {
    title?: string;
    description?: string;
    startsAt?: string;
    endsAt?: string;
  };
  const title = body.title?.trim() ?? "";
  const description = body.description?.trim() ?? "";
  const startsAt = body.startsAt ? new Date(body.startsAt) : null;
  const endsAt = body.endsAt ? new Date(body.endsAt) : null;

  if (!title || !description) {
    return NextResponse.json({ error: "Add a title and a description." }, { status: 400 });
  }

  if (!startsAt || !endsAt || Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) || endsAt <= startsAt) {
    return NextResponse.json({ error: "Choose a start and an end, with the end after the start." }, { status: 400 });
  }

  try {
    const department = await itDepartment();
    if (!department) {
      return NextResponse.json({ error: "Create a department named IT before opening tickets." }, { status: 400 });
    }

    const opener = await prisma.user.findUnique({
      where: { id: user.userId },
      select: { name: true, username: true },
    });
    const openedBy = personName(opener);

    const ticket = await prisma.$transaction(async (tx) => {
      const last = await tx.ticket.aggregate({ _max: { number: true } });
      const number = (last._max.number ?? 0) + 1;
      return tx.ticket.create({
        data: {
          number,
          title: title.slice(0, 160),
          description,
          departmentId: department.id,
          openedById: user.userId,
          startsAt,
          endsAt,
        },
        include: ticketInclude,
      });
    });

    const line = ticketLogLine(ticket.number, openedBy, ticket.title, "PENDING");
    await writeTicketLog(ticket.id, line);
    await notifyItMembers(
      department.memberships.filter((row) => row.role === "MANAGER").map((row) => row.userId),
      {
        title: "IT ticket to assign",
        body: `${line}. Assign it to post it on the IT notice board.`,
        ticketId: ticket.id,
        exceptUserId: user.userId,
      },
    );

    return NextResponse.json({ ticket });
  } catch (error) {
    const { error: message, status } = databaseErrorResponse(error, "Could not open ticket");
    return NextResponse.json({ error: message }, { status });
  }
}
