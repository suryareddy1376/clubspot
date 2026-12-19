import { requireApiAuth } from "@/lib/auth/session";
import { listClubMembers } from "@/lib/data/club-queries";
import { isSupabaseAdminConfigured } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { memberCreateSchema } from "@/lib/validation/schemas";
import { normalizeDepartment } from "@/lib/domain/departments";
import { apiError, apiInternalError, apiOk } from "@/lib/utils/api-response";
import type { MemberRecord } from "@/lib/types/database";
import { isSuperiorOrAbove } from "@/lib/auth/roles";
import { logActivity } from "@/lib/audit/log-activity";

export async function GET() {
  const auth = await requireApiAuth("member");
  if (!auth.ok) return auth.response;

  try {
    const members = await listClubMembers(
      auth.supabase,
      isSuperiorOrAbove(auth.member.role),
      auth.member.role,
      auth.member.id
    );
    return apiOk({ members });
  } catch (err) {
    return apiInternalError(
      "members.GET",
      err,
      "Failed to load members.",
      500
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  if (!isSupabaseAdminConfigured()) {
    return apiError(
      "SUPABASE_SERVICE_ROLE_KEY is required in .env.local to provision new member accounts.",
      503
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Invalid JSON request body.", 400);
  }

  const parsed = memberCreateSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message ?? "Invalid member details.",
      400
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: createdAuth, error: createAuthError } =
    await admin.auth.admin.createUser({
      email: parsed.data.email,
      password: parsed.data.password,
      email_confirm: true,
    });

  if (createAuthError || !createdAuth.user) {
    return apiError(
      createAuthError?.message ?? "Could not create authentication user.",
      400
    );
  }

  const userId = createdAuth.user.id;
  const { data: insertedMember, error: insertError } = await admin
    .from("members")
    .insert({
      id: userId,
      email: parsed.data.email,
      full_name: parsed.data.full_name,
      role: parsed.data.role,
      department: normalizeDepartment(parsed.data.department),
      year_of_study: parsed.data.year_of_study,
      is_active: true,
    })
    .select("*")
    .single<MemberRecord>();

  if (insertError || !insertedMember) {
    await admin.auth.admin.deleteUser(userId).catch(() => undefined);
    return apiError(
      insertError?.message ?? "Failed to create member profile record.",
      400
    );
  }

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "member.created",
    targetType: "member",
    targetId: insertedMember.id,
    targetLabel: insertedMember.full_name,
    metadata: { role: insertedMember.role },
  });

  return apiOk({ member: insertedMember }, 201);
}
