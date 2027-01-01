import { NextResponse, type NextRequest } from "next/server";
import { isBackendConfigured } from "@/lib/env";

const PUBLIC_PATHS = new Set([
  "/",
  "/login",
  "/forgot-password",
  "/reset-password",
  "/api/health",
  "/api/auth/login",
  "/api/auth/logout",
]);

function isPublicPath(pathname: string): boolean {
  return (
    PUBLIC_PATHS.has(pathname) ||
    pathname.startsWith("/share/") ||
    pathname.startsWith("/api/public/")
  );
}

function withNoCache(res: NextResponse, request: NextRequest): NextResponse {
  if (request.headers.get("next-router-prefetch") === "1") {
    return res;
  }
  res.headers.set(
    "Cache-Control",
    "no-store, no-cache, must-revalidate, proxy-revalidate"
  );
  res.headers.set("Pragma", "no-cache");
  res.headers.set("Expires", "0");
  return res;
}

/**
 * Edge-safe check for Amplify Gen 3 session cookies.
 * Full JWT verification, active-member lookup, and RBAC checks run in Node.js
 * inside requireActiveMember() / requireApiAuth() on every page and API route.
 */
function hasAmplifySessionCookie(request: NextRequest): boolean {
  return request.cookies.getAll().some(({ name, value }) => {
    if (!value) return false;
    return (
      name.includes("amplifygen3.session") ||
      (name.endsWith(".session") && value.length > 10)
    );
  });
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (!isBackendConfigured()) {
    if (pathname === "/" || pathname === "/login" || pathname === "/api/health") {
      return withNoCache(NextResponse.next(), request);
    }
    if (pathname.startsWith("/api/")) {
      return withNoCache(
        NextResponse.json(
          { error: "Amplify Gen 3 backend is not configured yet." },
          { status: 503 }
        ),
        request
      );
    }
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("setup", "missing");
    return withNoCache(NextResponse.redirect(loginUrl), request);
  }

  if (pathname === "/") {
    return withNoCache(NextResponse.next(), request);
  }

  if (isPublicPath(pathname)) {
    return withNoCache(NextResponse.next(), request);
  }

  if (!hasAmplifySessionCookie(request)) {
    if (pathname.startsWith("/api/")) {
      return withNoCache(
        NextResponse.json(
          { error: "Authentication required." },
          { status: 401 }
        ),
        request
      );
    }
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    return withNoCache(NextResponse.redirect(loginUrl), request);
  }

  return withNoCache(
    NextResponse.next({
      request: {
        headers: request.headers,
      },
    }),
    request
  );
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|fonts/|favicon.ico|icon.svg|icon-192.png|icon-512.png|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|webmanifest|ttf|otf|woff|woff2)$).*)",
  ],
};
