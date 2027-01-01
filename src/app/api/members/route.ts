import crypto from "crypto";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { requireApiAuth } from "@/lib/auth/session";
import { listClubMembers } from "@/lib/data/club-queries";
import { getBackendPublicConfig, isBackendConfigured } from "@/lib/env";
import {
  createBackendAdminDataClient,
  createBackendAuthAdmin,
} from "@/lib/aws/admin";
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

  const parsed = memberCreateSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message ?? "Invalid member details.",
      400
    );
  }

  const initialPassword =
    parsed.data.password && parsed.data.password.length >= 8
      ? parsed.data.password
      : `${crypto.randomBytes(18).toString("base64url")}Aa1!`;

  const authAdmin = createBackendAuthAdmin();
  const { data: createdAuth, error: createAuthError } =
    await authAdmin.createUser({
      email: parsed.data.email,
      password: initialPassword,
      name: parsed.data.full_name,
      data: { emailVerified: true },
    });

  if (createAuthError || !createdAuth?.user) {
    return apiError(
      createAuthError?.message ?? "Could not create authentication user.",
      400
    );
  }

  const userId = createdAuth.user.id;
  const adminDb = createBackendAdminDataClient();
  const { data: insertedMember, error: insertError } = await adminDb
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
    await authAdmin.deleteUser({ userId }).catch(() => undefined);
    return apiInternalError(
      "members.POST.insert",
      insertError,
      "Failed to create member profile record.",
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

  // Best-effort onboarding password-setup email via Amplify Auth public client
  let onboardingEmailSent = false;
  let onboardingEmailError: string | undefined;
  try {
    const { url, publishableKey } = getBackendPublicConfig();
    const publicClient = createClient(url, publishableKey);
    const origin =
      request.headers.get("origin") || new URL(request.url).origin;
    const redirectTo = `${origin}/reset-password`;
    const { error: resetError } = await publicClient.auth.requestPasswordReset({
      email: insertedMember.email,
      redirectTo,
    });
    onboardingEmailSent = !resetError;
    if (resetError) {
      onboardingEmailError =
        (resetError as { message?: string })?.message ??
        "Auth server declined password-setup email.";
      console.error("[members.POST.onboardingEmail]", resetError);
    }
  } catch (err) {
    onboardingEmailError =
      err instanceof Error ? err.message : "Could not send setup email.";
    console.error("[members.POST.onboardingEmail]", err);
    onboardingEmailSent = false;
  }

  return apiOk(
    {
      member: insertedMember,
      onboarding_email_sent: onboardingEmailSent,
      onboarding_email_error: onboardingEmailError,
    },
    201
  );
}
