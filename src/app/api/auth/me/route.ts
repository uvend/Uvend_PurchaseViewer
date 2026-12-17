import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { viewCookieName } from "@/lib/access";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { buildAccess, presentUser, writeAccessCookie } from "@/lib/session-access";

export async function GET() {
  const user = await getCurrentUser();

  if (!user) {
    return NextResponse.json({ error: "Not logged in" }, { status: 401 });
  }

  const cookieStore = await cookies();
  const view = cookieStore.get(viewCookieName)?.value ?? "";

  try {
    const record = await prisma.user.findUnique({
      where: { id: user.userId },
      select: { name: true, email: true },
    });
    const access = await buildAccess(user);
    const response = NextResponse.json({ user: await presentUser(user, record, access, view) });
    await writeAccessCookie(response, access);
    return response;
  } catch {
    const access = await buildAccess(user).catch(() => null);
    if (!access) {
      return NextResponse.json({ user: { ...user, name: null, email: null, modules: [], home: "/", assignments: [], departmentLabel: "Staff", tier: "field", view: null } });
    }
    const response = NextResponse.json({
      user: await presentUser(user, { name: null, email: null }, access, view),
    });
    await writeAccessCookie(response, access);
    return response;
  }
}
