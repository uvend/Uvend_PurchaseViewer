import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const user = await requireUser();
  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const count = await prisma.notification.count({
    where: { recipientId: user.userId, readAt: null },
  });
  return NextResponse.json({ count });
}
