import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { getEventRoster } from "@/lib/data/club-queries";
import { computeEventAnalytics } from "@/lib/domain/analytics";
import {
  applyAggregatedRoundTotalsToRoster,
  computeMarksEligibility,
} from "@/lib/domain/marks";
import { eventSchema } from "@/lib/validation/schemas";
import { apiError, apiInternalError, apiOk } from "@/lib/utils/api-response";
import type {
  EventRecord,
  EventRoundRecord,
  EventSessionRecord,
  RoundMarkRecord,
  SessionAttendanceRecord,
} from "@/lib/types/database";
import { isSuperiorOrAbove } from "@/lib/auth/roles";
import { logActivity } from "@/lib/audit/log-activity";

const uuidSchema = z.string().uuid();
const deleteEventSchema = z.object({
  event_name: z.string().trim().min(1, "Event name confirmation is required."),
});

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

  const { data: event, error } = await auth.supabase
    .from("events")
    .select("*")
    .eq("id", id)
    .maybeSingle<EventRecord>();

  if (error) {
    return apiInternalError("events.GET", error, "Failed to load event.", 500);
  }
  if (!event) return apiError("Event not found.", 404);

  try {
    const isElevated = isSuperiorOrAbove(auth.member.role);
    const [
      { roster: rawRoster, logs },
      roundsRes,
      roundMarksRes,
      sessionsRes,
      sessAttRes,
    ] = await Promise.all([
      getEventRoster(
        auth.supabase,
        id,
        auth.member.role,
        Number(event.default_max_marks)
      ),
      isElevated
        ? auth.supabase
            .from("event_rounds")
            .select("*")
            .eq("event_id", id)
            .order("round_order", { ascending: true })
            .order("created_at", { ascending: true })
        : Promise.resolve({ data: [], error: null }),
      isElevated
        ? auth.supabase.from("round_marks").select("*").eq("event_id", id)
        : Promise.resolve({ data: [], error: null }),
      auth.supabase
        .from("event_sessions")
        .select("*")
        .eq("event_id", id)
        .order("session_order", { ascending: true })
        .order("created_at", { ascending: true }),
      auth.supabase
        .from("session_attendance")
        .select("*")
        .eq("event_id", id),
    ]);

    const sessions = (sessionsRes.data ?? []) as EventSessionRecord[];
    const sessionAttendance = (sessAttRes.data ??
      []) as SessionAttendanceRecord[];

    const eligibility = computeMarksEligibility({
      eventMode: event.event_mode ?? "individual",
      roster: rawRoster,
      sessionAttendance: sessionAttendance.filter((r) => r.attended),
    });
    const roster = rawRoster.map((row) => ({
      ...row,
      eligibleForMarks: eligibility.eligibleIds.has(row.registration_id),
      eligibilitySource:
        eligibility.sourceByRegId.get(row.registration_id) ?? null,
    }));

    const rounds = (roundsRes.data ?? []) as EventRoundRecord[];
    const roundMarks = (roundMarksRes.data ?? []) as RoundMarkRecord[];
    const aggregatedRoster = applyAggregatedRoundTotalsToRoster({
      roster,
      rounds,
      roundMarks,
      defaultMaxMarks: Number(event.default_max_marks),
    });

    const analytics = isElevated
      ? computeEventAnalytics(
          aggregatedRoster.map((r) => ({
            department: r.department,
            attended: r.attended,
            marks: r.marks,
            maxMarks: r.max_marks,
          }))
        )
      : null;

    return apiOk({
      event,
      roster,
      logs,
      analytics,
      sessions,
      sessionAttendance,
      rounds,
      roundMarks,
    });
  } catch (err) {
    return apiInternalError(
      "events.GET",
      err,
      "Failed to load event roster.",
      500
    );
  }
}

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

  const parsed = eventSchema.partial().safeParse(body);
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message ?? "Invalid event update fields.",
      400
    );
  }

  const updatePayload = { ...parsed.data };
  if (
    updatePayload.event_mode !== undefined ||
    updatePayload.team_size_min !== undefined ||
    updatePayload.team_size_max !== undefined
  ) {
    const mode = updatePayload.event_mode ?? "individual";
    if (mode === "individual") {
      updatePayload.team_size_min = 1;
      updatePayload.team_size_max = 1;
    } else {
      const min = updatePayload.team_size_min ?? 2;
      const max = updatePayload.team_size_max ?? min;
      if (min < 2 || max > 6 || min > max) {
        return apiError(
          "Team size must be between 2 and 6, with minimum ≤ maximum.",
          400
        );
      }
      updatePayload.team_size_min = min;
      updatePayload.team_size_max = max;
    }
  }

  const { data, error } = await auth.supabase
    .from("events")
    .update(updatePayload)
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
    metadata: { changed_fields: Object.keys(parsed.data) },
  });

  return apiOk({ event: data });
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Type the event name to confirm deletion.", 400);
  }
  const parsed = deleteEventSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message ?? "Invalid event name confirmation.",
      400
    );
  }

  const { data: event, error: eventError } = await auth.supabase
    .from("events")
    .select("name")
    .eq("id", id)
    .maybeSingle<{ name: string }>();
  if (eventError) {
    return apiInternalError(
      "events.DELETE.lookup",
      eventError,
      "Failed to load event.",
      500
    );
  }
  if (!event) return apiError("Event not found.", 404);
  if (parsed.data.event_name !== event.name) {
    return apiError("Event name confirmation does not match.", 400);
  }

  const { error } = await auth.supabase.from("events").delete().eq("id", id);
  if (error) return apiError(error.message, 400);

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "event.deleted",
    targetType: "event",
    targetId: id,
    targetLabel: event.name,
  });

  return apiOk({ deleted: true });
}
