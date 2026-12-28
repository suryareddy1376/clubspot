import { cache } from "react";
import { redirect } from "next/navigation";
import type { NextResponse } from "next/server";
import { isBackendConfigured } from "@/lib/env";
import {
  getServerBackendContext,
  type BackendDataClient,
} from "@/lib/aws/server";
import { isSuperAdmin, isSuperiorOrAbove } from "@/lib/auth/roles";
import type { MemberRecord } from "@/lib/types/database";
import { apiError } from "@/lib/utils/api-response";

export type ApiAuthResult =
  | {
      ok: true;
      member: MemberRecord;
      supabase: BackendDataClient;
    }
  | {
      ok: false;
      response: NextResponse;
    };

// Single-instance best-effort TTL cache for authenticated member lookups.
// Avoids redundant /rest/members round-trips on rapid navigations and API bursts.
// Mutations invalidate entries immediately via invalidateMemberCache().
const MEMBER_CACHE_TTL_MS = 30_000;
const MEMBER_CACHE_MAX_ENTRIES = 500;
const memberCache = new Map<
  string,
  { member: MemberRecord; expiresAt: number }
>();

/** Invalidates one cached member entry, or clears the entire cache. */
export function invalidateMemberCache(userId?: string): void {
  if (userId) {
    memberCache.delete(userId);
  } else {
    memberCache.clear();
  }
}

async function fetchMemberCached(
  client: BackendDataClient,
  userId: string
): Promise<{ member: MemberRecord | null; error: unknown }> {
  const now = Date.now();
  const cached = memberCache.get(userId);
  if (cached && cached.expiresAt > now) {
    // Refresh insertion order for simple LRU eviction.
    memberCache.delete(userId);
    memberCache.set(userId, cached);
    return { member: cached.member, error: null };
  }
  if (cached) {
    memberCache.delete(userId);
  }

  const { data: memberRow, error: memberError } = await client
    .from("members")
    .select("*")
    .eq("id", userId)
    .maybeSingle<MemberRecord>();

  if (memberError || !memberRow) {
    return { member: null, error: memberError };
  }

  if (memberCache.size >= MEMBER_CACHE_MAX_ENTRIES) {
    const oldestKey = memberCache.keys().next().value;
    if (oldestKey !== undefined) {
      memberCache.delete(oldestKey);
    }
  }
  memberCache.set(userId, {
    member: memberRow,
    expiresAt: now + MEMBER_CACHE_TTL_MS,
  });
  return { member: memberRow, error: null };
}

/** Loads the authenticated active member profile (cached per request + 30s TTL). */
export const getCurrentMemberContext = cache(
  async (): Promise<{
    member: MemberRecord | null;
    deactivated: boolean;
    configured: boolean;
  }> => {
    if (!isBackendConfigured()) {
      return { member: null, deactivated: false, configured: false };
    }

    const { user, client } = await getServerBackendContext();
    if (!user) {
      return { member: null, deactivated: false, configured: true };
    }

    const { member: memberRow, error: memberError } = await fetchMemberCached(
      client,
      user.id
    );

    if (memberError || !memberRow) {
      return { member: null, deactivated: false, configured: true };
    }

    if (!memberRow.is_active) {
      return { member: null, deactivated: true, configured: true };
    }

    return { member: memberRow, deactivated: false, configured: true };
  }
);

/** Server Component guard requiring an active authenticated club member. */
export const requireActiveMember = cache(async (): Promise<MemberRecord> => {
  const ctx = await getCurrentMemberContext();
  if (!ctx.configured) {
    redirect("/login?setup=missing");
  }
  if (ctx.deactivated) {
    redirect("/login?error=deactivated");
  }
  if (!ctx.member) {
    redirect("/login");
  }
  return ctx.member;
});

/** Server Component guard requiring an active superior (or super_admin) role. */
export async function requireActiveSuperior(): Promise<MemberRecord> {
  const member = await requireActiveMember();
  if (!isSuperiorOrAbove(member.role)) {
    redirect("/events?error=forbidden");
  }
  return member;
}

/** Server Component guard requiring the private super-admin role. */
export async function requireSuperAdmin(): Promise<MemberRecord> {
  const member = await requireActiveMember();
  if (!isSuperAdmin(member.role)) {
    redirect("/events?error=forbidden");
  }
  return member;
}

/** API Route guard validating active session and optional superior role. */
export async function requireApiAuth(
  requiredRole: "member" | "superior" = "member"
): Promise<ApiAuthResult> {
  if (!isBackendConfigured()) {
    return {
      ok: false,
      response: apiError(
        "Amplify Gen 3 backend is not configured yet.",
        503
      ),
    };
  }

  const { user, client } = await getServerBackendContext();
  if (!user) {
    return {
      ok: false,
      response: apiError("Authentication required.", 401),
    };
  }

  const { member: memberRow, error: memberError } = await fetchMemberCached(
    client,
    user.id
  );

  if (memberError || !memberRow) {
    return {
      ok: false,
      response: apiError("Member account record was not found.", 403),
    };
  }

  if (!memberRow.is_active) {
    return {
      ok: false,
      response: apiError(
        "Your account has been deactivated. Contact a club superior.",
        403
      ),
    };
  }

  if (requiredRole === "superior" && !isSuperiorOrAbove(memberRow.role)) {
    return {
      ok: false,
      response: apiError(
        "Forbidden. Superior role is required for this action.",
        403
      ),
    };
  }

  return { ok: true, member: memberRow, supabase: client };
}
