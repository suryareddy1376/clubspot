import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";
import { loginSchema } from "@/lib/validation/schemas";
import { apiError, apiOk } from "@/lib/utils/api-response";
import type { MemberRecord } from "@/lib/types/database";

// Bounded in-memory sliding-window limiter for single-instance / dev protection.
// For multi-instance production scaling, pair this with Vercel Firewall rate limiting
// or Upstash Redis (@upstash/ratelimit).
const LOGIN_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const LOGIN_MAX_ATTEMPTS = 10;
const MAX_TRACKED_KEYS = 5000;
const attemptLog = new Map<string, number[]>();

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

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return apiError(
      "Supabase credentials are not configured yet. Copy .env.example to .env.local and add your keys.",
      503
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Invalid JSON request body.", 400);
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message ?? "Invalid login credentials.",
      400
    );
  }

  const clientIp = getClientIp(request);
  const rateLimitKey = `${clientIp}:${parsed.data.email}`;
  const limit = checkLoginRateLimit(rateLimitKey);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: "Too many login attempts. Please wait and try again.",
      },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(limit.retryAfterSeconds),
        },
      }
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data: signInData, error: signInError } =
    await supabase.auth.signInWithPassword({
      email: parsed.data.email,
      password: parsed.data.password,
    });

  if (signInError || !signInData.user) {
    return apiError("Invalid email or password.", 401);
  }

  const { data: memberRow, error: memberError } = await supabase
    .from("members")
    .select("*")
    .eq("id", signInData.user.id)
    .maybeSingle<MemberRecord>();

  if (memberError || !memberRow) {
    await supabase.auth.signOut();
    return apiError(
      "Your email is not registered as a club member. Ask a superior to create your account.",
      403
    );
  }

  if (!memberRow.is_active) {
    await supabase.auth.signOut();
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
