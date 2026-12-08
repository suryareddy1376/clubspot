import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { isSupabaseConfigured } from "@/lib/env";

const PUBLIC_PATHS = new Set([
  "/",
  "/login",
  "/api/health",
  "/api/auth/login",
  "/api/auth/logout",
]);

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.has(pathname);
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

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (!isSupabaseConfigured()) {
    if (pathname === "/" || pathname === "/login" || pathname === "/api/health") {
      return withNoCache(NextResponse.next(), request);
    }
    if (pathname.startsWith("/api/")) {
      return withNoCache(
        NextResponse.json(
          { error: "Supabase credentials are not configured yet." },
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

  let response = withNoCache(
    NextResponse.next({
      request: {
        headers: request.headers,
      },
    }),
    request
  );

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = withNoCache(
          NextResponse.next({
            request,
          }),
          request
        );
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    if (isPublicPath(pathname)) {
      return response;
    }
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

  const { data: memberRow } = await supabase
    .from("members")
    .select("role, is_active")
    .eq("id", user.id)
    .maybeSingle<{ role: string; is_active: boolean }>();

  if (!memberRow || !memberRow.is_active) {
    await supabase.auth.signOut();
    if (pathname.startsWith("/api/")) {
      return withNoCache(
        NextResponse.json(
          { error: "Account is inactive or not registered." },
          { status: 403 }
        ),
        request
      );
    }
    if (pathname !== "/login") {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/login";
      loginUrl.searchParams.set("error", "deactivated");
      return withNoCache(NextResponse.redirect(loginUrl), request);
    }
    return response;
  }

  if (pathname === "/login") {
    const dest = request.nextUrl.clone();
    dest.pathname = memberRow.role === "superior" ? "/dashboard" : "/events";
    dest.search = "";
    return withNoCache(NextResponse.redirect(dest), request);
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
