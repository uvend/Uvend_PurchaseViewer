import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { hashPassword, verifyPassword } from "@/lib/password";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  const user = await getCurrentUser();

  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const body = (await request.json()) as { currentPassword?: string; newPassword?: string };
  const currentPassword = body.currentPassword ?? "";
  const newPassword = body.newPassword?.trim() ?? "";

  if (!currentPassword || newPassword.length < 6) {
    return NextResponse.json({ error: "Enter the current password and a new password of at least 6 characters." }, { status: 400 });
  }

  const record = await prisma.user.findUnique({
    where: { id: user.userId },
    select: { passwordHash: true },
  });

  if (!verifyPassword(currentPassword, record?.passwordHash)) {
    return NextResponse.json({ error: "Current password is wrong." }, { status: 401 });
  }

  await prisma.user.update({
    where: { id: user.userId },
    data: { passwordHash: hashPassword(newPassword) },
  });

  return NextResponse.json({ ok: true });
}
