import { NextResponse } from "next/server";
import { requireModule } from "@/lib/session-access";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const admin = await requireModule("logs");
  if (!admin) {
    return NextResponse.json({ error: "Log access required" }, { status: 401 });
  }

  const logs = await prisma.ticketLog.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      ticket: {
        select: { number: true, title: true, status: true },
      },
    },
  });

  return NextResponse.json({ logs });
}
