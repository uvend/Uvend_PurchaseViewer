import { NextResponse } from "next/server";
import { requireModule } from "@/lib/session-access";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const admin = await requireModule("logs");

  if (!admin) {
    return NextResponse.json({ error: "Log access required" }, { status: 401 });
  }

  const events = await prisma.loginEvent.findMany({
    orderBy: {
      createdAt: "desc",
    },
    take: 50,
    select: {
      id: true,
      username: true,
      role: true,
      success: true,
      source: true,
      createdAt: true,
      user: {
        select: {
          name: true,
        },
      },
    },
  });

  return NextResponse.json({ events });
}
