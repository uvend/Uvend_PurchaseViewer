import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { databaseErrorResponse } from "@/lib/db";
import { prisma } from "@/lib/prisma";
import {
  closeAssignedTicketNotice,
  itDepartment,
  notifyItMembers,
  openDirectChat,
  publishAssignedTicketNotice,
  personName,
  ticketInclude,
  ticketLogLine,
  writeTicketLog,
} from "@/lib/tickets";

type Action = "approve" | "deny" | "chat" | "accept" | "done";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const { id } = await context.params;
  const body = (await request.json()) as { action?: Action; note?: string };
  const action = body.action;

  if (!action) {
    return NextResponse.json({ error: "Choose an action." }, { status: 400 });
  }

  try {
    const department = await itDepartment();
    const membership = department?.memberships.find((row) => row.userId === user.userId);
    const manager = user.role === "ADMIN" || membership?.role === "MANAGER";
    const member = Boolean(membership) || user.role === "ADMIN";
    const ticket = await prisma.ticket.findUnique({ where: { id }, include: ticketInclude });

    if (!ticket || !department || ticket.departmentId !== department.id) {
      return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
    }

    const openedBy = personName(ticket.openedBy);
    const lineFor = (status: typeof ticket.status) => ticketLogLine(ticket.number, openedBy, ticket.title, status);

    if (action === "approve" || action === "deny" || action === "chat") {
      if (!manager) {
        return NextResponse.json({ error: "A department manager has to decide this ticket." }, { status: 403 });
      }
      if (ticket.status !== "PENDING") {
        return NextResponse.json({ error: "This ticket has already been decided." }, { status: 400 });
      }

      if (action === "deny") {
        const note = body.note?.trim() ?? "";
        if (!note) {
          return NextResponse.json({ error: "Add a note explaining the denial." }, { status: 400 });
        }
        const updated = await prisma.ticket.update({
          where: { id },
          data: {
            status: "DENIED",
            decisionNote: note,
            decidedById: user.userId,
            decidedAt: new Date(),
          },
          include: ticketInclude,
        });
        const line = lineFor("DENIED");
        await writeTicketLog(id, `${line}. ${note}`);
        if (ticket.openedById) {
          await notifyItMembers([ticket.openedById], {
            title: "IT ticket denied",
            body: `${line}. ${note}`,
            ticketId: id,
          });
        }
        return NextResponse.json({ ticket: updated });
      }

      if (action === "chat") {
        if (!ticket.openedById || ticket.openedById === user.userId) {
          return NextResponse.json({ error: "Move to chat needs the person who opened the ticket and a different manager." }, { status: 400 });
        }
        const conversationId = await openDirectChat(ticket.openedById, user.userId, user.userId);
        await prisma.message.create({
          data: {
            conversationId,
            senderId: user.userId,
            kind: "SYSTEM",
            body: lineFor("CHAT"),
          },
        });
        const updated = await prisma.ticket.update({
          where: { id },
          data: {
            status: "CHAT",
            decidedById: user.userId,
            decidedAt: new Date(),
            conversationId,
          },
          include: ticketInclude,
        });
        const line = lineFor("CHAT");
        await writeTicketLog(id, line);
        await notifyItMembers([ticket.openedById], {
          title: "IT ticket moved to chat",
          body: line,
          ticketId: id,
          conversationId,
        });
        return NextResponse.json({ ticket: updated, conversationId });
      }

      const line = lineFor("APPROVED");
      const announcementId = await publishAssignedTicketNotice({
        managerId: user.userId,
        departmentId: department.id,
        title: line,
        description: ticket.description,
      });
      const updated = await prisma.ticket.update({
        where: { id },
        data: {
          status: "APPROVED",
          decidedById: user.userId,
          decidedAt: new Date(),
          announcementId,
        },
        include: ticketInclude,
      });
      await writeTicketLog(id, line);
      return NextResponse.json({ ticket: updated });
    }

    if (action === "accept") {
      if (!member) {
        return NextResponse.json({ error: "Only IT members can accept a ticket." }, { status: 403 });
      }
      if (ticket.status !== "APPROVED") {
        return NextResponse.json({ error: "A manager has to assign the ticket before it can be accepted." }, { status: 400 });
      }
      const updated = await prisma.ticket.update({
        where: { id },
        data: {
          status: "ACCEPTED",
          acceptedById: user.userId,
          acceptedAt: new Date(),
        },
        include: ticketInclude,
      });
      const line = lineFor("ACCEPTED");
      await writeTicketLog(id, line);
      await closeAssignedTicketNotice(ticket.announcementId);
      await notifyItMembers(
        department.memberships.map((row) => row.userId),
        {
          title: "IT ticket accepted",
          body: line,
          ticketId: id,
          exceptUserId: user.userId,
        },
      );
      return NextResponse.json({ ticket: updated });
    }

    if (action === "done") {
      const canFinish = manager || ticket.acceptedById === user.userId;
      if (!canFinish || ticket.status !== "ACCEPTED") {
        return NextResponse.json({ error: "Only the person who accepted it, or a manager, can finish an accepted ticket." }, { status: 403 });
      }
      const updated = await prisma.ticket.update({
        where: { id },
        data: {
          status: "DONE",
          completedAt: new Date(),
        },
        include: ticketInclude,
      });
      await writeTicketLog(id, lineFor("DONE"));
      return NextResponse.json({ ticket: updated });
    }

    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (error) {
    const { error: message, status } = databaseErrorResponse(error, "Could not update ticket");
    return NextResponse.json({ error: message }, { status });
  }
}
