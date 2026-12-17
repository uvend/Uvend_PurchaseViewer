import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { accessCookieName, applyView, fallbackAccess, homeFor, moduleForPath, pathAllowed, viewCookieName, type AccessToken } from "@/lib/access";
import { authCookieName, readSignedPayload, verifyJwt } from "@/lib/jwt";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const user = await verifyJwt(request.cookies.get(authCookieName)?.value);
  const accessToken = await readSignedPayload<AccessToken>(request.cookies.get(accessCookieName)?.value);
  const view = request.cookies.get(viewCookieName)?.value ?? "";
  const access =
    user && accessToken && accessToken.userId === user.userId
      ? applyView(accessToken, view)
      : fallbackAccess(user?.role);

  const needsLogin = moduleForPath(pathname) !== null;
  const isPurchaseLogin = pathname === "/login";
  const isAdminLogin = pathname === "/admin/login";

  if (pathname === "/communications" || pathname.startsWith("/communications/")) {
    const target = pathname.replace("/communications", "/admin/communications");
    if (!user) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", target);
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.redirect(new URL(target, request.url));
  }

  if (needsLogin && !user) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (isAdminLogin) {
    const loginUrl = new URL("/login", request.url);
    const next = request.nextUrl.searchParams.get("next");
    if (next?.startsWith("/")) {
      loginUrl.searchParams.set("next", next);
    }
    return NextResponse.redirect(loginUrl);
  }

  if (isPurchaseLogin && user) {
    const next = request.nextUrl.searchParams.get("next") || "";
    const destination = next.startsWith("/") && pathAllowed(next, access.modules) ? next : homeFor(access.modules);
    return NextResponse.redirect(new URL(destination, request.url));
  }

  if (user && needsLogin && !pathAllowed(pathname, access.modules)) {
    return NextResponse.redirect(new URL(homeFor(access.modules), request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/",
    "/purchase",
    "/purchase/:path*",
    "/installations",
    "/installations/:path*",
    "/invoices",
    "/invoices/:path*",
    "/quotes",
    "/quotes/:path*",
    "/settings",
    "/settings/:path*",
    "/tickets",
    "/tickets/:path*",
    "/communications",
    "/communications/:path*",
    "/login",
    "/admin",
    "/admin/:path*",
  ],
};
