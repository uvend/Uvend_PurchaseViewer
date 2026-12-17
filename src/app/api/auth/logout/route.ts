import { NextResponse } from "next/server";
import { accessCookieName, viewCookieName } from "@/lib/access";
import { authCookieName, authCookieOptions } from "@/lib/jwt";

export async function POST() {
  const response = NextResponse.json({ ok: true });

  response.cookies.set(authCookieName, "", {
    ...authCookieOptions,
    maxAge: 0,
  });
  response.cookies.set(accessCookieName, "", {
    ...authCookieOptions,
    maxAge: 0,
  });
  response.cookies.set(viewCookieName, "", {
    ...authCookieOptions,
    maxAge: 0,
  });

  return response;
}
