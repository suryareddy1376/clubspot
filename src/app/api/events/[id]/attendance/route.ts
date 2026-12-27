import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { DEFAULT_CLUB_TIMEZONE } from "@/lib/utils/timezone";
import { apiError, apiOk } from "@/lib/utils/api-response";
import { logActivity } from "@/lib/audit/log-activity";
import type { AttendanceLogRecord } from "@/lib/types/database";

const uuidSchema = z.string().uuid();

interface AttendanceRpcResult {
  changed: boolean;
  id: string;
  attended: boolean;
  marked_at: string | null;
  marked_by: string | null;
  marked_by_name?: string | null;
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
  // Overall attendance (single or bulk) is strictly superior-only.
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

  const parsed = attendanceBodySchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message ?? "Invalid attendance request.",
      400
    );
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
      const status = error.message?.toLowerCase().includes("forbidden")
        ? 403
        : 400;
      return apiError(error.message, status);
    }

    const result = data as AttendanceRpcResult;
    if (result.changed) {
      await logActivity({
        supabase: auth.supabase,
        actor: auth.member,
        action: "attendance.marked",
        targetType: "event",
        targetId: eventId,
        targetLabel: "Overall event attendance",
        metadata: {
          registration_id: parsed.data.registrationId,
          attended: parsed.data.attended,
        },
      });
    }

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
      already_marked_by_name:
        !result.changed && result.attended
          ? result.marked_by_name ?? "Member"
          : null,
      registration: {
        registration_id: result.id,
        attended: result.attended,
        marked_at: result.marked_at,
        marked_by: result.marked_by,
        marked_by_name:
          result.marked_by === auth.member.id
            ? auth.member.full_name
            : result.marked_by_name ?? null,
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
    const status = error.message?.toLowerCase().includes("forbidden")
      ? 403
      : 400;
    return apiError(error.message, status);
  }

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "attendance.marked",
    targetType: "event",
    targetId: eventId,
    targetLabel: "Overall event attendance",
    metadata: {
      action: "bulk_mark",
      registration_count: parsed.data.registrationIds?.length ?? null,
    },
  });

  return apiOk({ result: data });
}
