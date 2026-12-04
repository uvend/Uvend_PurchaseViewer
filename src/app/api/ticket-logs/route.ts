import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Admin access required" }, { status: 401 });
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
