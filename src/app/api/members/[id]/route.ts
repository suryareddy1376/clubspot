import { z } from "zod";
import { invalidateMemberCache, requireApiAuth } from "@/lib/auth/session";
import { isBackendConfigured } from "@/lib/env";
import {
  createBackendAdminDataClient,
  createBackendAuthAdmin,
} from "@/lib/aws/admin";
import {
  memberAdminUpdateSchema,
  memberProfileUpdateSchema,
} from "@/lib/validation/schemas";
import { normalizeDepartment } from "@/lib/domain/departments";
import { apiError, apiInternalError, apiOk } from "@/lib/utils/api-response";
import type { MemberRecord } from "@/lib/types/database";
import { isSuperAdmin, isSuperiorOrAbove } from "@/lib/auth/roles";
import { logActivity } from "@/lib/audit/log-activity";

const memberIdSchema = z.string().trim().min(1).max(128);

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("member");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!memberIdSchema.safeParse(id).success) {
    return apiError("Invalid member ID.", 400);
  }

  const { data: member, error } = await auth.supabase
    .from("members")
    .select("*")
    .eq("id", id)
    .maybeSingle<MemberRecord>();

  if (error) {
    return apiInternalError(
      "members.GET",
      error,
      "Failed to load member.",
      500
    );
  }
  if (!member) return apiError("Member not found.", 404);
  if (!member.is_active && !isSuperiorOrAbove(auth.member.role)) {
    return apiError("Member not found.", 404);
  }

  return apiOk({ member });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("member");
  if (!auth.ok) return auth.response;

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

  const rawBody =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)
      : {};

  const isAdminMutation = "role" in rawBody || "is_active" in rawBody;

  if (isAdminMutation) {
    if (!isSuperiorOrAbove(auth.member.role)) {
      return apiError(
        "Forbidden. Only superiors can change member roles or active status.",
        403
      );
    }

    const parsedAdmin = memberAdminUpdateSchema.safeParse(rawBody);
    if (!parsedAdmin.success) {
      return apiError(
        parsedAdmin.error.issues[0]?.message ?? "Invalid member update.",
        400
      );
    }

    let targetMember: Pick<MemberRecord, "id" | "role" | "full_name"> | null = null;
    if (isSuperAdmin(auth.member.role)) {
      const { data, error } = await auth.supabase
        .from("members")
        .select("id, role, full_name")
        .eq("id", id)
        .maybeSingle<Pick<MemberRecord, "id" | "role" | "full_name">>();
      if (error) {
        return apiInternalError(
          "members.PATCH.lookup",
          error,
          "Failed to load member.",
          500
        );
      }
      targetMember = data;
    } else if (isBackendConfigured()) {
      const adminDb = createBackendAdminDataClient();
      const { data, error } = await adminDb
        .from("members")
        .select("id, role, full_name")
        .eq("id", id)
        .maybeSingle<Pick<MemberRecord, "id" | "role" | "full_name">>();
      if (error) {
        return apiInternalError(
          "members.PATCH.lookup",
          error,
          "Failed to load member.",
          500
        );
      }
      targetMember = data;
    }

    if (targetMember?.role === "super_admin" && !isSuperAdmin(auth.member.role)) {
      return apiError("Forbidden. Super Admin accounts are protected.", 403);
    }

    const { data: updated, error } = await auth.supabase
      .from("members")
      .update(parsedAdmin.data)
      .eq("id", id)
      .select("*")
      .maybeSingle<MemberRecord>();

    if (error) return apiError(error.message, 400);
    if (!updated) return apiError("Member not found.", 404);
    invalidateMemberCache(updated.id);

    let authUpdateError: string | null = null;
    if (parsedAdmin.data.is_active !== undefined && isBackendConfigured()) {
      const authAdmin = createBackendAuthAdmin();
      const { error: banErr } = parsedAdmin.data.is_active
        ? await authAdmin.unbanUser({ userId: id })
        : await authAdmin.banUser({
            userId: id,
            reason: "Deactivated by ClubSpot superior",
          });
      authUpdateError = banErr?.message ?? null;
    }

    await logActivity({
      supabase: auth.supabase,
      actor: auth.member,
      action:
        parsedAdmin.data.is_active === false
          ? "member.deactivated"
          : "member.updated",
      targetType: "member",
      targetId: updated.id,
      targetLabel: updated.full_name,
      metadata: {
        role: updated.role,
        is_active: updated.is_active,
        changed_fields: Object.keys(parsedAdmin.data),
      },
    });

    if (authUpdateError) {
      return apiError(
        "Member status was updated, but the sign-in ban could not be changed.",
        502
      );
    }

    return apiOk({ member: updated });
  }

  if (auth.member.id !== id) {
    return apiError("You can only edit your own member profile.", 403);
  }

  const parsedProfile = memberProfileUpdateSchema.safeParse(rawBody);
  if (!parsedProfile.success) {
    return apiError(
      parsedProfile.error.issues[0]?.message ?? "Invalid profile fields.",
      400
    );
  }

  const { data: updatedProfile, error: updateError } = await auth.supabase
    .from("members")
    .update({
      full_name: parsedProfile.data.full_name,
      department: normalizeDepartment(parsedProfile.data.department),
      year_of_study: parsedProfile.data.year_of_study,
      about: parsedProfile.data.about,
      skills: parsedProfile.data.skills,
      github_url: parsedProfile.data.github_url || null,
      linkedin_url: parsedProfile.data.linkedin_url || null,
    })
    .eq("id", id)
    .select("*")
    .single<MemberRecord>();

  if (updateError || !updatedProfile) {
    return apiError(
      updateError?.message ?? "Failed to update profile.",
      400
    );
  }
  invalidateMemberCache(updatedProfile.id);

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "profile.updated",
    targetType: "member",
    targetId: updatedProfile.id,
    targetLabel: updatedProfile.full_name,
    metadata: {
      changed_fields: Object.keys(parsedProfile.data),
    },
  });

  return apiOk({ member: updatedProfile });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!memberIdSchema.safeParse(id).success) {
    return apiError("Invalid member ID.", 400);
  }

  if (id === auth.member.id) {
    return apiError("You cannot remove your own account.", 400);
  }

  if (!isBackendConfigured()) {
    return apiError("Amplify Gen 3 backend is not configured yet.", 503);
  }

  const adminDb = createBackendAdminDataClient();
  const { data: target, error: lookupError } = await adminDb
    .from("members")
    .select("id, email, full_name, role, photo_path")
    .eq("id", id)
    .maybeSingle<
      Pick<MemberRecord, "id" | "email" | "full_name" | "role" | "photo_path">
    >();

  if (lookupError) {
    return apiInternalError(
      "members.DELETE.lookup",
      lookupError,
      "Failed to look up member.",
      500
    );
  }
  if (!target) return apiError("Member not found.", 404);
  if (target.role === "super_admin") {
    return apiError("Member not found.", 404);
  }
  if (target.role === "superior" && !isSuperAdmin(auth.member.role)) {
    return apiError("Forbidden. Only a Super Admin can remove another superior.", 403);
  }

  const authAdmin = createBackendAuthAdmin();
  await authAdmin
    .banUser({ userId: id, reason: "Removed from ClubSpot" })
    .catch(() => undefined);
  await authAdmin.revokeUserSessions({ userId: id }).catch(() => undefined);

  const { error: deleteMemberError } = await adminDb
    .from("members")
    .delete()
    .eq("id", id)
    .neq("role", "super_admin");

  if (deleteMemberError) {
    await authAdmin.unbanUser({ userId: id }).catch(() => undefined);
    return apiInternalError(
      "members.DELETE.db",
      deleteMemberError,
      "Failed to remove member record.",
      500
    );
  }

  invalidateMemberCache(id);

  const { error: deleteAuthError } = await authAdmin.deleteUser({ userId: id });
  if (deleteAuthError) {
    console.error("[members.DELETE.auth]", deleteAuthError);
    return apiError(
      "Member record removed, but sign-in account cleanup failed. Contact a Super Admin.",
      502
    );
  }

  if (target.photo_path) {
    try {
      const { deleteMemberPhoto } = await import("@/lib/storage/s3-storage");
      await deleteMemberPhoto(target.photo_path);
    } catch {
      // Non-fatal S3 cleanup
    }
  }

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "member.deactivated",
    targetType: "member",
    targetId: id,
    targetLabel: target.full_name || target.email,
    metadata: { email: target.email, role: target.role, removed: true },
  });

  return apiOk({ deletedId: id });
}
