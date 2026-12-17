import { NextResponse } from "next/server";
import { viewCookieName } from "@/lib/access";
import { getCurrentUser } from "@/lib/auth";
import { authCookieOptions } from "@/lib/jwt";
import { prisma } from "@/lib/prisma";
import { buildAccess, clearViewCookie, presentUser, writeAccessCookie } from "@/lib/session-access";

export async function POST(request: Request) {
  const user = await getCurrentUser();

  if (!user) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const body = (await request.json()) as { slug?: string };
  const slug = body.slug?.trim().toLowerCase() ?? "";
  const access = await buildAccess(user);

  if (slug && ((access.tier !== "admin" && access.tier !== "office") || !access.assignments[slug])) {
    return NextResponse.json({ error: "That department is not assigned to this login." }, { status: 403 });
  }

  const record = await prisma.user.findUnique({
    where: { id: user.userId },
    select: { name: true, email: true },
  });
  const response = NextResponse.json({ user: await presentUser(user, record, access, slug) });
  await writeAccessCookie(response, access);

  if (slug) {
    response.cookies.set(viewCookieName, slug, authCookieOptions);
  } else {
    clearViewCookie(response);
  }

  return response;
}
