import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { getEventRoster } from "@/lib/data/club-queries";
import { computeMarksEligibility } from "@/lib/domain/marks";
import { markEntrySchema } from "@/lib/validation/schemas";
import { apiError, apiInternalError, apiOk } from "@/lib/utils/api-response";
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
    const [{ roster }, sessAttRes] = await Promise.all([
      getEventRoster(
        auth.supabase,
        eventId,
        "superior",
        Number(event.default_max_marks)
      ),
      auth.supabase
        .from("session_attendance")
        .select("registration_id, attended")
        .eq("event_id", eventId)
        .eq("attended", true),
    ]);

    const eligibility = computeMarksEligibility({
      eventMode: event.event_mode ?? "individual",
      roster,
      sessionAttendance: (sessAttRes.data ?? []) as {
        registration_id: string;
        attended: boolean;
      }[],
    });

    return apiOk({
      presentRoster: roster
        .filter((row) => eligibility.eligibleIds.has(row.registration_id))
        .map((row) => ({
          ...row,
          eligibleForMarks: true,
          eligibilitySource:
            eligibility.sourceByRegId.get(row.registration_id) ?? "present",
        })),
    });
  } catch (err) {
    return apiInternalError(
      "events.marks.GET",
      err,
      "Failed to load marks.",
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

  const [eventRes, regsRes, sessAttRes] = await Promise.all([
    auth.supabase
      .from("events")
      .select("id, name, event_mode, marks_locked")
      .eq("id", eventId)
      .maybeSingle<
        Pick<EventRecord, "id" | "name" | "event_mode" | "marks_locked">
      >(),
    auth.supabase
      .from("registrations")
      .select("id, event_id, attended, team_name")
      .eq("event_id", eventId),
    auth.supabase
      .from("session_attendance")
      .select("registration_id, attended")
      .eq("event_id", eventId)
      .eq("attended", true),
  ]);

  const eventRow = eventRes.data;
  if (!eventRow) {
    return apiError("Event not found.", 404);
  }
  if (eventRow.marks_locked) {
    return apiError(
      "Marks are locked for this event. Unlock marks to make changes.",
      423
    );
  }

  const allRegs = (regsRes.data ?? []) as {
    id: string;
    event_id: string;
    attended: boolean;
    team_name?: string | null;
  }[];
  const regRow = allRegs.find((r) => r.id === parsed.data.registration_id);

  if (!regRow) {
    return apiError("Registration does not belong to this event.", 404);
  }

  const eligibility = computeMarksEligibility({
    eventMode: eventRow.event_mode ?? "individual",
    roster: allRegs.map((r) => ({
      registration_id: r.id,
      attended: r.attended,
      team_name: r.team_name ?? "",
    })),
    sessionAttendance: (sessAttRes.data ?? []) as {
      registration_id: string;
      attended: boolean;
    }[],
  });

  if (!eligibility.eligibleIds.has(parsed.data.registration_id)) {
    return apiError(
      "Marks can only be entered for participants present in Overall attendance, any session, or with a present teammate.",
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

  const [{ data: eventRow }, { data: regRow }] = await Promise.all([
    auth.supabase
      .from("events")
      .select("id, marks_locked")
      .eq("id", eventId)
      .maybeSingle<{ id: string; marks_locked?: boolean }>(),
    auth.supabase
      .from("registrations")
      .select("id")
      .eq("id", registrationId)
      .eq("event_id", eventId)
      .maybeSingle(),
  ]);

  if (!eventRow) {
    return apiError("Event not found.", 404);
  }
  if (eventRow.marks_locked) {
    return apiError(
      "Marks are locked for this event. Unlock marks to make changes.",
      423
    );
  }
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
