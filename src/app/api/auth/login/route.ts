import { NextResponse } from "next/server";
import { z } from "zod";
import { isBackendConfigured } from "@/lib/env";
import { getServerBackendContext } from "@/lib/aws/server";
import { apiError, apiOk } from "@/lib/utils/api-response";
import type { MemberRecord } from "@/lib/types/database";

// Bounded in-memory sliding-window limiter for single-instance protection.
// Amplify Gen 3 also applies AWS WAF managed rules at the edge by default.
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 10;
const MAX_TRACKED_KEYS = 5000;
const attemptLog = new Map<string, number[]>();

const checkSchema = z.object({
  email: z.string().trim().email("Enter a valid club email address.").toLowerCase(),
  action: z.enum(["check", "verify"]).optional().default("check"),
});

function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

function checkLoginRateLimit(key: string): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  const now = Date.now();
  const cutoff = now - LOGIN_WINDOW_MS;
  const recent = (attemptLog.get(key) ?? []).filter((ts) => ts > cutoff);

  if (recent.length >= LOGIN_MAX_ATTEMPTS) {
    const oldest = recent[0] ?? now;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + LOGIN_WINDOW_MS - now) / 1000)
    );
    attemptLog.set(key, recent);
    return { allowed: false, retryAfterSeconds };
  }

  recent.push(now);
  if (!attemptLog.has(key) && attemptLog.size >= MAX_TRACKED_KEYS) {
    const oldestKey = attemptLog.keys().next().value;
    if (oldestKey !== undefined) attemptLog.delete(oldestKey);
  }
  attemptLog.set(key, recent);
  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Coordinates login rate limiting and server-side active-member verification.
 * - action "check": validates rate limit before browser calls Amplify Auth signIn.email().
 * - action "verify": validates the signed-in session cookie, confirms members record is active,
 *   and returns the member summary for role-based navigation.
 */
export async function POST(request: Request) {
  if (!isBackendConfigured()) {
    return apiError(
      "Amplify Gen 3 backend is not configured yet.",
      503
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Invalid JSON request body.", 400);
  }

  const parsed = checkSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message ?? "Invalid login request.",
      400
    );
  }

  const clientIp = getClientIp(request);
  const rateLimitKey = `${clientIp}:${parsed.data.email}`;

  if (parsed.data.action === "check") {
    const limit = checkLoginRateLimit(rateLimitKey);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many login attempts. Please wait and try again." },
        {
          status: 429,
          headers: {
            "Cache-Control": "no-store",
            "Retry-After": String(limit.retryAfterSeconds),
          },
        }
      );
    }
    return apiOk({ allowed: true });
  }

  // action === "verify": check the Amplify Auth cookie set by the browser client
  const { user, client } = await getServerBackendContext();
  if (!user) {
    return apiError("Invalid email or password.", 401);
  }

  const { data: memberRow, error: memberError } = await client
    .from("members")
    .select("*")
    .eq("id", user.id)
    .maybeSingle<MemberRecord>();

  if (memberError || !memberRow) {
    return apiError(
      "Your email is not registered as a club member. Ask a superior to create your account.",
      403
    );
  }

  if (!memberRow.is_active) {
    return apiError(
      "Your account has been deactivated. Contact a club superior.",
      403
    );
  }

  attemptLog.delete(rateLimitKey);

  return apiOk({
    member: {
      id: memberRow.id,
      email: memberRow.email,
      role: memberRow.role,
      full_name: memberRow.full_name,
    },
  });
}
