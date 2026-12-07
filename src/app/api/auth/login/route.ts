import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";
import { loginSchema } from "@/lib/validation/schemas";
import { apiError, apiOk } from "@/lib/utils/api-response";
import type { MemberRecord } from "@/lib/types/database";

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

  return apiOk({
    member: {
      id: memberRow.id,
      email: memberRow.email,
      role: memberRow.role,
      full_name: memberRow.full_name,
    },
  });
}
