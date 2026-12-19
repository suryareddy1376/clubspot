import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { isSuperiorOrAbove } from "@/lib/auth/roles";
import { DEFAULT_CLUB_TIMEZONE } from "@/lib/utils/timezone";
import { apiError, apiInternalError, apiOk } from "@/lib/utils/api-response";
import { logActivity } from "@/lib/audit/log-activity";
import type { AttendanceLogRecord } from "@/lib/types/database";

const uuidSchema = z.string().uuid();

interface AttendanceRpcResult {
  changed: boolean;
  id: string;
  attended: boolean;
  marked_at: string | null;
  marked_by: string | null;
  action_type?: string;
}

const attendanceBodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("toggle"),
    registrationId: z.string().uuid("Invalid registration ID"),
    attended: z.boolean(),
    note: z.string().trim().max(300).optional(),
  }),
  z.object({
    action: z.literal("bulk_mark"),
    registrationIds: z.array(z.string().uuid()).optional(),
    note: z.string().trim().max(300).optional(),
  }),
]);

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

  const parsed = attendanceBodySchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message ?? "Invalid attendance request.",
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
        "events.attendance.permission",
        volunteerError,
        "Failed to verify attendance permission.",
        500
      );
    }
    if (!volunteerRow?.can_mark_attendance) {
      return apiError(
        "You do not have attendance permission for this event. Ask a superior to assign you as a volunteer.",
        403
      );
    }
  }

  if (parsed.data.action === "toggle") {
    const { data, error } = await auth.supabase.rpc(
      "set_registration_attendance",
      {
        p_registration_id: parsed.data.registrationId,
        p_attended: parsed.data.attended,
        p_timezone: DEFAULT_CLUB_TIMEZONE,
        p_note: parsed.data.note ?? "",
      }
    );

    if (error) {
      return apiError(error.message, 400);
    }

    const result = data as AttendanceRpcResult;
    await logActivity({
      supabase: auth.supabase,
      actor: auth.member,
      action: "attendance.marked",
      targetType: "event",
      targetId: eventId,
      targetLabel: "Event attendance",
      metadata: {
        registration_id: parsed.data.registrationId,
        attended: parsed.data.attended,
      },
    });

    let log: AttendanceLogRecord | null = null;
    let warning: string | undefined;
    if (result.changed) {
      const { data: logEntry, error: logError } = await auth.supabase
        .from("attendance_log")
        .select("*")
        .eq("registration_id", parsed.data.registrationId)
        .eq("changed_by", auth.member.id)
        .eq("new_attended", result.attended)
        .order("changed_at", { ascending: false })
        .limit(1)
        .maybeSingle<AttendanceLogRecord>();

      if (logError) {
        warning =
          "Attendance was updated, but its audit log could not be retrieved.";
      } else if (!logEntry) {
        warning =
          "Attendance was updated, but its audit log entry was not found.";
      } else {
        log = logEntry;
      }
    }

    return apiOk({
      result,
      registration: {
        registration_id: result.id,
        attended: result.attended,
        marked_at: result.marked_at,
        marked_by: result.marked_by,
        marked_by_name:
          result.marked_by === auth.member.id ? auth.member.full_name : null,
      },
      log,
      warning,
    });
  }

  const { data, error } = await auth.supabase.rpc(
    "bulk_mark_event_attendance",
    {
      p_event_id: eventId,
      p_registration_ids:
        parsed.data.registrationIds && parsed.data.registrationIds.length > 0
          ? parsed.data.registrationIds
          : null,
      p_note: parsed.data.note ?? "Bulk mark present",
    }
  );

  if (error) {
    return apiError(error.message, 400);
  }

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "attendance.marked",
    targetType: "event",
    targetId: eventId,
    targetLabel: "Event attendance",
    metadata: {
      action: "bulk_mark",
      registration_count: parsed.data.registrationIds?.length ?? null,
    },
  });

  return apiOk({ result: data });
}
