import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { isSupabaseAdminConfigured } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  memberAdminUpdateSchema,
  memberProfileUpdateSchema,
} from "@/lib/validation/schemas";
import { apiError, apiOk } from "@/lib/utils/api-response";
import type { MemberRecord } from "@/lib/types/database";

const uuidSchema = z.string().uuid();

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("member");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError("Invalid member ID.", 400);
  }

  const { data: member, error } = await auth.supabase
    .from("members")
    .select("*")
    .eq("id", id)
    .maybeSingle<MemberRecord>();

  if (error) return apiError(error.message, 500);
  if (!member) return apiError("Member not found.", 404);
  if (!member.is_active && auth.member.role !== "superior") {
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
  if (!uuidSchema.safeParse(id).success) {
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

  const isAdminMutation =
    "role" in rawBody || "is_active" in rawBody;

  if (isAdminMutation) {
    if (auth.member.role !== "superior") {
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

    const { data: updated, error } = await auth.supabase
      .from("members")
      .update(parsedAdmin.data)
      .eq("id", id)
      .select("*")
      .maybeSingle<MemberRecord>();

    if (error) return apiError(error.message, 400);
    if (!updated) return apiError("Member not found.", 404);

    if (
      parsedAdmin.data.is_active !== undefined &&
      isSupabaseAdminConfigured()
    ) {
      const admin = createSupabaseAdminClient();
      await admin.auth.admin.updateUserById(id, {
        ban_duration: parsedAdmin.data.is_active ? "none" : "876000h",
      });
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
      department: parsedProfile.data.department,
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

  return apiOk({ member: updatedProfile });
}
