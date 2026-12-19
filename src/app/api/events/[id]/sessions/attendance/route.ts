import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { isSuperiorOrAbove } from "@/lib/auth/roles";
import { sessionAttendanceBodySchema } from "@/lib/validation/schemas";
import { apiError, apiInternalError, apiOk } from "@/lib/utils/api-response";
import { logActivity } from "@/lib/audit/log-activity";
import type { SessionAttendanceRecord } from "@/lib/types/database";

const uuidSchema = z.string().uuid();

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("member");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError("Invalid event ID.", 400);
  }

  const url = new URL(request.url);
  const sessionId = url.searchParams.get("session_id");

  let query = auth.supabase
    .from("session_attendance")
    .select("*")
    .eq("event_id", id);

  if (sessionId) {
    if (!uuidSchema.safeParse(sessionId).success) {
      return apiError("Invalid session_id query parameter.", 400);
    }
    query = query.eq("session_id", sessionId);
  }

  const { data, error } = await query;
  if (error) {
    return apiInternalError(
      "events.sessions.attendance.GET",
      error,
      "Failed to load session attendance.",
      500
    );
  }
  return apiOk({ records: (data ?? []) as SessionAttendanceRecord[] });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("member");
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

  const parsed = sessionAttendanceBodySchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message ?? "Invalid session attendance payload.",
      400
    );
  }

  if (!isSuperiorOrAbove(auth.member.role)) {
    const { data: volunteerRow, error: volunteerError } = await auth.supabase
      .from("event_volunteers")
      .select("can_mark_attendance")
      .eq("event_id", eventId)
      .eq("member_id", auth.member.id)
      .maybeSingle<{ can_mark_attendance: boolean }>();

    if (volunteerError) {
      return apiInternalError(
        "events.sessions.attendance.permission",
        volunteerError,
        "Failed to verify attendance permission.",
        500
      );
    }
    if (!volunteerRow?.can_mark_attendance) {
      return apiError(
        "You do not have attendance permission for this event.",
        403
      );
    }
  }

  const uniqueRegIds = Array.from(new Set(parsed.data.registration_ids));

  const [eventRes, sessionRes, regsRes] = await Promise.all([
    auth.supabase
      .from("events")
      .select("name")
      .eq("id", eventId)
      .maybeSingle<{ name: string }>(),
    auth.supabase
      .from("event_sessions")
      .select("id, name")
      .eq("id", parsed.data.session_id)
      .eq("event_id", eventId)
      .maybeSingle<{ id: string; name: string }>(),
    auth.supabase
      .from("registrations")
      .select("id")
      .eq("event_id", eventId)
      .in("id", uniqueRegIds),
  ]);

  if (!eventRes.data) {
    return apiError("Event not found.", 404);
  }
  if (!sessionRes.data) {
    return apiError("Session not found for this event.", 404);
  }

  const validRegIds = new Set(
    ((regsRes.data ?? []) as { id: string }[]).map((r) => r.id)
  );
  const invalidRegIds = uniqueRegIds.filter((regId) => !validRegIds.has(regId));
  if (invalidRegIds.length > 0) {
    return apiError(
      "One or more registrations do not belong to this event.",
      400
    );
  }

  const eventName = eventRes.data.name;
  const sessionName = sessionRes.data.name;
  const targetLabel = `${eventName} · ${sessionName}`;

  // Snapshot previous session_attendance state for rollback if overall sync fails
  const { data: prevSessionRows } = await auth.supabase
    .from("session_attendance")
    .select("session_id, event_id, registration_id, attended, marked_at, marked_by")
    .eq("session_id", parsed.data.session_id)
    .in("registration_id", uniqueRegIds);
  const previousMap = new Map<string, Partial<SessionAttendanceRecord>>();
  for (const prev of (prevSessionRows ?? []) as Partial<SessionAttendanceRecord>[]) {
    if (prev.registration_id) {
      previousMap.set(prev.registration_id, prev);
    }
  }

  const restorePreviousSessionState = async () => {
    const toRestore: Array<{
      session_id: string;
      event_id: string;
      registration_id: string;
      attended: boolean;
      marked_at: string | null;
      marked_by: string | null;
    }> = [];
    const toDelete: string[] = [];

    for (const regId of uniqueRegIds) {
      const prev = previousMap.get(regId);
      if (prev) {
        toRestore.push({
          session_id: parsed.data.session_id,
          event_id: eventId,
          registration_id: regId,
          attended: Boolean(prev.attended),
          marked_at: prev.marked_at ?? null,
          marked_by: prev.marked_by ?? null,
        });
      } else {
        toDelete.push(regId);
      }
    }

    if (toRestore.length > 0) {
      await auth.supabase
        .from("session_attendance")
        .upsert(toRestore, { onConflict: "session_id,registration_id" });
    }
    if (toDelete.length > 0) {
      await auth.supabase
        .from("session_attendance")
        .delete()
        .eq("session_id", parsed.data.session_id)
        .in("registration_id", toDelete);
    }
  };

  const nowIso = new Date().toISOString();
  const rows = uniqueRegIds.map((regId) => ({
    session_id: parsed.data.session_id,
    event_id: eventId,
    registration_id: regId,
    attended: parsed.data.attended,
    marked_at: parsed.data.attended ? nowIso : null,
    marked_by: parsed.data.attended ? auth.member.id : null,
  }));

  const { data, error } = await auth.supabase
    .from("session_attendance")
    .upsert(rows, { onConflict: "session_id,registration_id" })
    .select("*");

  if (error) return apiError(error.message, 400);

  // Sync overall event attendance (`registrations.attended`) via audited RPCs
  // and roll back session_attendance on any failure so state never diverges.
  if (parsed.data.attended) {
    const { error: syncError } = await auth.supabase.rpc(
      "bulk_mark_event_attendance",
      {
        p_event_id: eventId,
        p_registration_ids: uniqueRegIds,
        p_note: `Synced from ${sessionName}`,
      }
    );
    if (syncError) {
      await restorePreviousSessionState();
      return apiError(
        syncError.message || "Failed to sync overall event attendance.",
        400
      );
    }
  } else {
    const { data: remainingAttended, error: remError } = await auth.supabase
      .from("session_attendance")
      .select("registration_id")
      .eq("event_id", eventId)
      .eq("attended", true)
      .in("registration_id", uniqueRegIds);

    if (remError) {
      await restorePreviousSessionState();
      return apiInternalError(
        "events.sessions.attendance.unmark",
        remError,
        "Failed to verify remaining session attendance.",
        500
      );
    }

    const stillAttendedSet = new Set(
      ((remainingAttended ?? []) as { registration_id: string }[]).map(
        (r) => r.registration_id
      )
    );
    const toUnmark = uniqueRegIds.filter((regId) => !stillAttendedSet.has(regId));
    for (const regId of toUnmark) {
      const { error: unmarkError } = await auth.supabase.rpc(
        "set_registration_attendance",
        {
          p_registration_id: regId,
          p_attended: false,
          p_note: `Unmarked across all sessions (${sessionName})`,
        }
      );
      if (unmarkError) {
        await restorePreviousSessionState();
        return apiError(
          unmarkError.message ||
            "Cannot unmark participant because overall attendance could not be updated.",
          400
        );
      }
    }
  }

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "attendance.marked",
    targetType: "event",
    targetId: eventId,
    targetLabel,
    metadata: {
      session_id: parsed.data.session_id,
      session_name: sessionName,
      count: uniqueRegIds.length,
      attended: parsed.data.attended,
    },
  });

  return apiOk({ records: (data ?? []) as SessionAttendanceRecord[] });
}
