import crypto from "crypto";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { apiError, apiInternalError, apiOk } from "@/lib/utils/api-response";
import { logActivity } from "@/lib/audit/log-activity";
import type { EventRecord } from "@/lib/types/database";

const uuidSchema = z.string().uuid();
const settingsPatchSchema = z.object({
  marks_locked: z.boolean().optional(),
  share_enabled: z.boolean().optional(),
  regenerate_share_token: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError("Invalid event ID.", 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Invalid JSON request body.", 400);
  }

  const parsed = settingsPatchSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message ?? "Invalid settings payload.",
      400
    );
  }

  const { data: existing, error: fetchError } = await auth.supabase
    .from("events")
    .select("id, name, marks_locked, share_enabled, share_token")
    .eq("id", id)
    .maybeSingle<
      Pick<
        EventRecord,
        "id" | "name" | "marks_locked" | "share_enabled" | "share_token"
      >
    >();

  if (fetchError) {
    return apiInternalError(
      "events.settings.PATCH.fetch",
      fetchError,
      "Failed to load event settings.",
      500
    );
  }
  if (!existing) return apiError("Event not found.", 404);

  const patch: Record<string, unknown> = {};
  if (typeof parsed.data.marks_locked === "boolean") {
    patch.marks_locked = parsed.data.marks_locked;
  }
  if (typeof parsed.data.share_enabled === "boolean") {
    patch.share_enabled = parsed.data.share_enabled;
    if (parsed.data.share_enabled && !existing.share_token) {
      patch.share_token = crypto.randomBytes(16).toString("hex");
    }
  }
  if (parsed.data.regenerate_share_token) {
    patch.share_token = crypto.randomBytes(16).toString("hex");
  }

  if (Object.keys(patch).length === 0) {
    return apiError("No setting changes provided.", 400);
  }

  const { data: updated, error: updateError } = await auth.supabase
    .from("events")
    .update(patch)
    .eq("id", id)
    .select("*")
    .single<EventRecord>();

  if (updateError || !updated) {
    return apiInternalError(
      "events.settings.PATCH.update",
      updateError,
      "Failed to update event settings.",
      500
    );
  }

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "event.updated",
    targetType: "event",
    targetId: id,
    targetLabel: updated.name,
    metadata: {
      marks_locked: updated.marks_locked,
      share_enabled: updated.share_enabled,
    },
  });

  return apiOk({ event: updated });
}
