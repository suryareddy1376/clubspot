import { requireApiAuth } from "@/lib/auth/session";
import { listClubMembers } from "@/lib/data/club-queries";
import { isBackendConfigured } from "@/lib/env";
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

  const authAdmin = createBackendAuthAdmin();
  const { data: createdAuth, error: createAuthError } =
    await authAdmin.createUser({
      email: parsed.data.email,
      password: parsed.data.password,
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

  // Best-effort onboarding password-setup email (non-fatal if email service isn't configured)
  let onboardingEmailSent = false;
  try {
    const origin = new URL(request.url).origin;
    const redirectTo = `${origin}/reset-password`;
    const maybeReset = authAdmin as unknown as {
      requestPasswordReset?: (opts: {
        email: string;
        redirectTo?: string;
      }) => Promise<{ error?: unknown }>;
    };
    if (typeof maybeReset.requestPasswordReset === "function") {
      const resetRes = await maybeReset.requestPasswordReset({
        email: insertedMember.email,
        redirectTo,
      });
      onboardingEmailSent = !resetRes?.error;
    }
  } catch {
    onboardingEmailSent = false;
  }

  return apiOk(
    { member: insertedMember, onboarding_email_sent: onboardingEmailSent },
    201
  );
}
