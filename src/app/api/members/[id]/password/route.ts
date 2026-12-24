import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { isSuperAdmin } from "@/lib/auth/roles";
import { isBackendConfigured } from "@/lib/env";
import {
  createBackendAdminDataClient,
  createBackendAuthAdmin,
} from "@/lib/aws/admin";
import { adminResetPasswordSchema } from "@/lib/validation/schemas";
import { apiError, apiInternalError, apiOk } from "@/lib/utils/api-response";
import { logActivity } from "@/lib/audit/log-activity";
import type { MemberRecord } from "@/lib/types/database";

const memberIdSchema = z.string().trim().min(1).max(128);

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  if (!isBackendConfigured()) {
    return apiError("Amplify Gen 3 backend is not configured yet.", 503);
  }

  const { id } = await context.params;
  if (!memberIdSchema.safeParse(id).success) {
    return apiError("Invalid member ID.", 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Invalid JSON request body.", 400);
  }

  const parsed = adminResetPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message ?? "Invalid password reset request.",
      400
    );
  }

  const adminDb = createBackendAdminDataClient();
  const { data: targetMember, error: lookupError } = await adminDb
    .from("members")
    .select("id, email, full_name, role")
    .eq("id", id)
    .maybeSingle<Pick<MemberRecord, "id" | "email" | "full_name" | "role">>();

  if (lookupError) {
    return apiInternalError(
      "members.password.POST.lookup",
      lookupError,
      "Failed to load member account.",
      500
    );
  }
  if (!targetMember) {
    return apiError("Member not found.", 404);
  }

  if (targetMember.role === "super_admin" && !isSuperAdmin(auth.member.role)) {
    return apiError("Forbidden. Super Admin accounts are protected.", 403);
  }

  const authAdmin = createBackendAuthAdmin();
  const { error: resetErr } = await authAdmin.setUserPassword({
    userId: id,
    newPassword: parsed.data.newPassword,
  });

  if (resetErr) {
    return apiInternalError(
      "members.password.POST.reset",
      resetErr,
      "Could not reset member password.",
      400
    );
  }

  let sessionsRevoked = false;
  if (parsed.data.revokeSessions) {
    const { error: revokeErr } = await authAdmin.revokeUserSessions({
      userId: id,
    });
    sessionsRevoked = !revokeErr;
  }

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "member.updated",
    targetType: "member",
    targetId: targetMember.id,
    targetLabel: targetMember.full_name || targetMember.email,
    metadata: {
      changed_fields: ["password"],
      sessions_revoked: sessionsRevoked,
    },
  });

  return apiOk({ updated: true, sessionsRevoked });
}
