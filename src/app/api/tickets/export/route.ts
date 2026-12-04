import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { itDepartment, personName, ticketInclude, ticketStatusLabel } from "@/lib/tickets";

function cell(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}

function minutesBetween(from?: Date | null, to?: Date | null) {
  if (!from) {
    return "";
  }
  const end = to ?? new Date();
  const minutes = Math.max(0, Math.round((end.getTime() - from.getTime()) / 60000));
  return String(minutes);
}

export async function GET() {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const department = await itDepartment();
  const membership = department?.memberships.find((row) => row.userId === user.userId);
  if (user.role !== "ADMIN" && !membership) {
    return NextResponse.json({ error: "IT board access required" }, { status: 403 });
  }

  const tickets = await prisma.ticket.findMany({
    where: { departmentId: department?.id ?? "__none__" },
    orderBy: { number: "asc" },
    include: ticketInclude,
  });

  const header = ["Number", "Opened by", "For", "Status", "Accepted by", "Opened at", "Accepted at", "Minutes", "Decision note"];
  const rows = tickets.map((ticket) =>
    [
      String(ticket.number),
      personName(ticket.openedBy),
      ticket.title,
      ticketStatusLabel(ticket.status),
      ticket.acceptedBy ? personName(ticket.acceptedBy) : "",
      ticket.createdAt.toISOString(),
      ticket.acceptedAt?.toISOString() ?? "",
      minutesBetween(ticket.acceptedAt, ticket.completedAt),
      ticket.decisionNote ?? "",
    ]
      .map(cell)
      .join(","),
  );

  const csv = [header.map(cell).join(","), ...rows].join("\n");
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="it-tickets.csv"',
    },
  });
}
