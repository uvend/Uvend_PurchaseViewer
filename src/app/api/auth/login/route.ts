import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/password";
import { authCookieName, authCookieOptions, createJwt } from "@/lib/jwt";
import { isOfficeRole } from "@/lib/roles";
import { buildAccess, clearViewCookie, presentUser, writeAccessCookie } from "@/lib/session-access";

type LoginPayload = {
  username: string;
  password: string;
  source?: "purchase" | "admin";
};

export async function POST(request: Request) {
  const payload = (await request.json()) as LoginPayload;
  const username = payload.username?.trim().toLowerCase();

  if (!username || !payload.password) {
    return NextResponse.json(
      { error: "Username and password are required" },
      { status: 400 },
    );
  }

  const user = await prisma.user.findUnique({
    where: {
      username,
    },
    select: {
      id: true,
      name: true,
      username: true,
      role: true,
      passwordHash: true,
    },
  });

  const passwordOk = Boolean(
    user?.username && verifyPassword(payload.password, user.passwordHash),
  );
  const source = isOfficeRole(user?.role) ? "admin" : "purchase";

  if (!user || !passwordOk) {
    await prisma.loginEvent.create({
      data: {
        username,
        success: false,
        source,
      },
    });

    return NextResponse.json(
      { error: "Invalid username or password" },
      { status: 401 },
    );
  }

  const token = await createJwt({
    userId: user.id,
    username: user.username as string,
    role: user.role,
  });

  await prisma.loginEvent.create({
    data: {
      userId: user.id,
      username: user.username ?? username,
      role: user.role,
      success: true,
      source,
    },
  });

  console.log("User login traced", {
    id: user.id,
    username: user.username,
    role: user.role,
    source,
  });

  const access = await buildAccess({
    userId: user.id,
    username: user.username as string,
    role: user.role,
  });
  const sessionUser = await presentUser(
    { userId: user.id, username: user.username as string, role: user.role, exp: 0 },
    { name: user.name, email: null },
    access,
    "",
  );
  const response = NextResponse.json({
    user: {
      id: user.id,
      name: user.name,
      username: user.username,
      role: user.role,
      modules: sessionUser.modules,
      home: sessionUser.home,
    },
  });

  response.cookies.set(authCookieName, token, authCookieOptions);
  await writeAccessCookie(response, access);
  clearViewCookie(response);

  return response;
}
