import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { getEventRoster } from "@/lib/data/club-queries";
import { markEntrySchema } from "@/lib/validation/schemas";
import { apiError, apiOk } from "@/lib/utils/api-response";
import type { EventMarkRecord, EventRecord } from "@/lib/types/database";
import { logActivity } from "@/lib/audit/log-activity";

const uuidSchema = z.string().uuid();

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  const { id: eventId } = await context.params;
  if (!uuidSchema.safeParse(eventId).success) {
    return apiError("Invalid event ID.", 400);
  }

  const { data: event } = await auth.supabase
    .from("events")
    .select("*")
    .eq("id", eventId)
    .maybeSingle<EventRecord>();

  if (!event) return apiError("Event not found.", 404);

  try {
    const { roster } = await getEventRoster(
      auth.supabase,
      eventId,
      "superior",
      Number(event.default_max_marks)
    );
    return apiOk({
      presentRoster: roster.filter((row) => row.attended),
    });
  } catch (err) {
    return apiError(
      err instanceof Error ? err.message : "Failed to load marks.",
      500
    );
  }
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  const { id: eventId } = await context.params;
  if (!uuidSchema.safeParse(eventId).success) {
    return apiError("Invalid event ID.", 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Invalid JSON request body.", 400);
  }

  const parsed = markEntrySchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message ?? "Invalid marks entry.",
      400
    );
  }

  const { data: regRow } = await auth.supabase
    .from("registrations")
    .select("id, event_id, attended")
    .eq("id", parsed.data.registration_id)
    .eq("event_id", eventId)
    .maybeSingle<{ id: string; event_id: string; attended: boolean }>();

  if (!regRow) {
    return apiError("Registration does not belong to this event.", 404);
  }

  if (!regRow.attended) {
    return apiError(
      "Marks can only be entered for participants marked present.",
      400
    );
  }

  const { data: savedMark, error } = await auth.supabase
    .from("event_marks")
    .upsert(
      {
        registration_id: parsed.data.registration_id,
        marks: parsed.data.marks,
        max_marks: parsed.data.max_marks,
        remarks: parsed.data.remarks,
        entered_by: auth.member.id,
      },
      { onConflict: "registration_id" }
    )
    .select("*")
    .single<EventMarkRecord>();

  if (error || !savedMark) {
    return apiError(error?.message ?? "Failed to save marks.", 400);
  }

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "marks.updated",
    targetType: "event",
    targetId: eventId,
    targetLabel: "Event marks",
    metadata: {
      registration_id: parsed.data.registration_id,
      marks: parsed.data.marks,
      max_marks: parsed.data.max_marks,
    },
  });

  return apiOk({ mark: savedMark });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  const { id: eventId } = await context.params;
  if (!uuidSchema.safeParse(eventId).success) {
    return apiError("Invalid event ID.", 400);
  }

  const url = new URL(request.url);
  const registrationId = url.searchParams.get("registrationId") ?? "";
  if (!uuidSchema.safeParse(registrationId).success) {
    return apiError("Invalid registrationId query parameter.", 400);
  }

  const { data: regRow } = await auth.supabase
    .from("registrations")
    .select("id")
    .eq("id", registrationId)
    .eq("event_id", eventId)
    .maybeSingle();

  if (!regRow) {
    return apiError("Registration not found for this event.", 404);
  }

  const { error } = await auth.supabase
    .from("event_marks")
    .delete()
    .eq("registration_id", registrationId);

  if (error) {
    return apiError(error.message, 400);
  }

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "marks.updated",
    targetType: "event",
    targetId: eventId,
    targetLabel: "Event marks",
    metadata: { registration_id: registrationId, deleted: true },
  });

  return apiOk({ deleted: true });
}
