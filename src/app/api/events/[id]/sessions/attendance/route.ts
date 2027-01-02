import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { isSuperiorOrAbove } from "@/lib/auth/roles";
import { sessionAttendanceBodySchema } from "@/lib/validation/schemas";
import { DEFAULT_CLUB_TIMEZONE } from "@/lib/utils/timezone";
import { apiError, apiInternalError, apiOk } from "@/lib/utils/api-response";
import { chunkForInQuery, withDbRetry } from "@/lib/utils/query-chunks";
import { logActivity } from "@/lib/audit/log-activity";
import type { SessionAttendanceRecord } from "@/lib/types/database";

const uuidSchema = z.string().uuid();

interface AlreadyMarkedEntry {
  registration_id: string;
  reg_no: string;
  full_name: string;
  marked_by: string | null;
  marked_by_name: string;
  marked_at: string | null;
}

interface SetSessionAttendanceRpcResult {
  updated_count: number;
  records: SessionAttendanceRecord[];
  already_marked: AlreadyMarkedEntry[];
}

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

  const rawRecords = (data ?? []) as SessionAttendanceRecord[];
  const markerIds = Array.from(
    new Set(rawRecords.map((r) => r.marked_by).filter((m): m is string => Boolean(m)))
  );
  const nameMap = new Map<string, string>();
  for (const batch of chunkForInQuery(markerIds)) {
    const { data: members } = await withDbRetry(async () =>
      auth.supabase
        .from("members")
        .select("id, full_name, email")
        .in("id", batch)
    );
    for (const m of (members ?? []) as {
      id: string;
      full_name: string;
      email: string;
    }[]) {
      nameMap.set(m.id, m.full_name.trim() || m.email || "Member");
    }
  }

  const records = rawRecords.map((r) => ({
    ...r,
    marked_by_name: r.marked_by ? nameMap.get(r.marked_by) ?? "Member" : null,
  }));

  let sessionAttendanceOpen: boolean | undefined;
  let sessionOpensAt: string | null | undefined;
  let sessionClosesAt: string | null | undefined;
  if (sessionId) {
    const { data: sessionRow } = await auth.supabase
      .from("event_sessions")
      .select("attendance_open, opens_at, closes_at")
      .eq("id", sessionId)
      .eq("event_id", id)
      .maybeSingle<{
        attendance_open?: boolean;
        opens_at?: string | null;
        closes_at?: string | null;
      }>();
    if (typeof sessionRow?.attendance_open === "boolean") {
      sessionAttendanceOpen = sessionRow.attendance_open;
    }
    if (sessionRow) {
      sessionOpensAt = sessionRow.opens_at ?? null;
      sessionClosesAt = sessionRow.closes_at ?? null;
    }
  }

  return apiOk({
    records,
    session_attendance_open: sessionAttendanceOpen,
    session_opens_at: sessionOpensAt,
    session_closes_at: sessionClosesAt,
  });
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

    const { data: sessionRow } = await auth.supabase
      .from("event_sessions")
      .select("attendance_open, opens_at, closes_at")
      .eq("event_id", eventId)
      .eq("id", parsed.data.session_id)
      .maybeSingle<{
        attendance_open?: boolean;
        opens_at?: string | null;
        closes_at?: string | null;
      }>();

    if (sessionRow) {
      const nowMs = Date.now();
      if (sessionRow.attendance_open === false) {
        return apiError(
          "Attendance is currently turned off for this session. Ask a superior to turn it on.",
          403
        );
      }
      if (
        sessionRow.opens_at &&
        nowMs < new Date(sessionRow.opens_at).getTime()
      ) {
        return apiError(
          "Attendance for this session has not opened yet.",
          403
        );
      }
      if (
        sessionRow.closes_at &&
        nowMs > new Date(sessionRow.closes_at).getTime()
      ) {
        return apiError(
          "Scheduled attendance window for this session has closed.",
          403
        );
      }
    }
  }

  const uniqueRegIds = Array.from(new Set(parsed.data.registration_ids));

  // Single transactional RPC: validates same-event ownership, checks member
  // same-day undo rule, leaves already-marked entries untouched, logs who
  // changed what and when, and NEVER modifies overall registrations.attended.
  const { data: rpcData, error: rpcError } = await auth.supabase.rpc(
    "set_session_attendance",
    {
      p_event_id: eventId,
      p_session_id: parsed.data.session_id,
      p_registration_ids: uniqueRegIds,
      p_attended: parsed.data.attended,
      p_timezone: DEFAULT_CLUB_TIMEZONE,
      p_note: parsed.data.attended
        ? uniqueRegIds.length > 1
          ? "Session bulk mark present"
          : "Session mark present"
        : isSuperiorOrAbove(auth.member.role)
          ? "Superior session unmark"
          : "Member same-day session undo",
    }
  );

  if (rpcError) {
    const msg = rpcError.message || "Failed to update session attendance.";
    const status = msg.toLowerCase().includes("forbidden") ? 403 : 400;
    return apiError(msg, status);
  }

  const result = (rpcData ?? {
    updated_count: 0,
    records: [],
    already_marked: [],
  }) as SetSessionAttendanceRpcResult;

  if (result.updated_count > 0) {
    const [{ data: eventRow }, { data: sessionRow }] = await Promise.all([
      auth.supabase
        .from("events")
        .select("name")
        .eq("id", eventId)
        .maybeSingle<{ name: string }>(),
      auth.supabase
        .from("event_sessions")
        .select("name")
        .eq("id", parsed.data.session_id)
        .eq("event_id", eventId)
        .maybeSingle<{ name: string }>(),
    ]);

    const targetLabel = `${eventRow?.name ?? "Event"} · ${sessionRow?.name ?? "Session"}`;

    await logActivity({
      supabase: auth.supabase,
      actor: auth.member,
      action: "attendance.marked",
      targetType: "event",
      targetId: eventId,
      targetLabel,
      metadata: {
        session_id: parsed.data.session_id,
        session_name: sessionRow?.name ?? "Session",
        count: result.updated_count,
        attended: parsed.data.attended,
      },
    });
  }

  return apiOk({
    records: result.records ?? [],
    updated_count: result.updated_count ?? 0,
    already_marked: result.already_marked ?? [],
  });
}
