import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { eventRoundCreateSchema } from "@/lib/validation/schemas";
import { apiError, apiInternalError, apiOk } from "@/lib/utils/api-response";
import { logActivity } from "@/lib/audit/log-activity";
import type { EventRoundRecord } from "@/lib/types/database";

const uuidSchema = z.string().uuid();

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("member");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError("Invalid event ID.", 400);
  }

  const { data, error } = await auth.supabase
    .from("event_rounds")
    .select("*")
    .eq("event_id", id)
    .order("round_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) {
    return apiInternalError(
      "events.rounds.GET",
      error,
      "Failed to load event rounds.",
      500
    );
  }
  return apiOk({ rounds: (data ?? []) as EventRoundRecord[] });
}

export async function POST(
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

  const parsed = eventRoundCreateSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message ?? "Invalid round details.",
      400
    );
  }

  const [{ data: eventRow }, { data: existing }] = await Promise.all([
    auth.supabase
      .from("events")
      .select("id, marks_locked")
      .eq("id", id)
      .maybeSingle<{ id: string; marks_locked?: boolean }>(),
    auth.supabase
      .from("event_rounds")
      .select("round_order")
      .eq("event_id", id)
      .order("round_order", { ascending: false })
      .limit(1),
  ]);

  if (!eventRow) return apiError("Event not found.", 404);
  if (eventRow.marks_locked) {
    return apiError(
      "Marks are locked for this event. Unlock marks to add rounds.",
      423
    );
  }

  const nextOrder =
    existing && existing.length > 0
      ? Number((existing[0] as { round_order: number }).round_order) + 1
      : 1;

  const { data, error } = await auth.supabase
    .from("event_rounds")
    .insert({
      event_id: id,
      name: parsed.data.name,
      max_marks: parsed.data.max_marks,
      round_order: nextOrder,
      created_by: auth.member.id,
    })
    .select("*")
    .single<EventRoundRecord>();

  if (error || !data) {
    return apiError(error?.message ?? "Could not create round.", 400);
  }

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "round.created",
    targetType: "event",
    targetId: id,
    targetLabel: data.name,
    metadata: { round_id: data.id, max_marks: data.max_marks },
  });

  return apiOk({ round: data }, 201);
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError("Invalid event ID.", 400);
  }

  const url = new URL(request.url);
  const roundId = url.searchParams.get("round_id") ?? "";
  if (!uuidSchema.safeParse(roundId).success) {
    return apiError("Invalid round_id query parameter.", 400);
  }

  const { data: eventRow } = await auth.supabase
    .from("events")
    .select("id, marks_locked")
    .eq("id", id)
    .maybeSingle<{ id: string; marks_locked?: boolean }>();

  if (!eventRow) return apiError("Event not found.", 404);
  if (eventRow.marks_locked) {
    return apiError(
      "Marks are locked for this event. Unlock marks to delete rounds.",
      423
    );
  }

  const { data, error } = await auth.supabase
    .from("event_rounds")
    .delete()
    .eq("event_id", id)
    .eq("id", roundId)
    .select("id, name")
    .maybeSingle<Pick<EventRoundRecord, "id" | "name">>();

  if (error) return apiError(error.message, 400);
  if (!data) return apiError("Round not found.", 404);

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "round.deleted",
    targetType: "event",
    targetId: id,
    targetLabel: data.name,
    metadata: { round_id: data.id },
  });

  return apiOk({ deletedId: data.id });
}
