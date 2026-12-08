import { cache } from "react";
import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSuperAdmin, isSuperiorOrAbove } from "@/lib/auth/roles";
import type { MemberRecord } from "@/lib/types/database";
import { apiError } from "@/lib/utils/api-response";
import type { NextResponse } from "next/server";

export type ApiAuthResult =
  | {
      ok: true;
      member: MemberRecord;
      supabase: SupabaseClient;
    }
  | {
      ok: false;
      response: NextResponse;
    };

/** Loads the authenticated active member profile using verified getUser(). */
export async function getCurrentMemberContext(): Promise<{
  member: MemberRecord | null;
  deactivated: boolean;
  configured: boolean;
}> {
  if (!isSupabaseConfigured()) {
    return { member: null, deactivated: false, configured: false };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { member: null, deactivated: false, configured: true };
  }

  const { data: memberRow, error: memberError } = await supabase
    .from("members")
    .select("*")
    .eq("id", user.id)
    .maybeSingle<MemberRecord>();

  if (memberError || !memberRow) {
    return { member: null, deactivated: false, configured: true };
  }

  if (!memberRow.is_active) {
    return { member: null, deactivated: true, configured: true };
  }

  return { member: memberRow, deactivated: false, configured: true };
}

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

/** Server Component guard requiring an active superior role. */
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
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      response: apiError(
        "Supabase credentials are not configured yet.",
        503
      ),
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      ok: false,
      response: apiError("Authentication required.", 401),
    };
  }

  const { data: memberRow, error: memberError } = await supabase
    .from("members")
    .select("*")
    .eq("id", user.id)
    .maybeSingle<MemberRecord>();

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

  return { ok: true, member: memberRow, supabase };
}
