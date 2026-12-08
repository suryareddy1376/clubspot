import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { apiError, apiOk } from "@/lib/utils/api-response";
import type { EventRecord } from "@/lib/types/database";
import { logActivity } from "@/lib/audit/log-activity";

const uuidSchema = z.string().uuid();
const archiveBodySchema = z.object({ archived: z.boolean() });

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

  const parsed = archiveBodySchema.safeParse(body);
  if (!parsed.success) {
    return apiError("Provide whether the event should be archived.", 400);
  }

  const { data, error } = await auth.supabase
    .from("events")
    .update({
      archived_at: parsed.data.archived ? new Date().toISOString() : null,
    })
    .eq("id", id)
    .select("*")
    .maybeSingle<EventRecord>();

  if (error) return apiError(error.message, 400);
  if (!data) return apiError("Event not found.", 404);

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "event.updated",
    targetType: "event",
    targetId: data.id,
    targetLabel: data.name,
    metadata: { archived: parsed.data.archived },
  });

  return apiOk({ event: data });
}
