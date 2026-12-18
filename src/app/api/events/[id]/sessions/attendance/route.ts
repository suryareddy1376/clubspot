import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { isSuperiorOrAbove } from "@/lib/auth/roles";
import { sessionAttendanceBodySchema } from "@/lib/validation/schemas";
import { apiError, apiOk } from "@/lib/utils/api-response";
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
  if (error) return apiError(error.message, 500);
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

    if (volunteerError) return apiError(volunteerError.message, 500);
    if (!volunteerRow?.can_mark_attendance) {
      return apiError(
        "You do not have attendance permission for this event.",
        403
      );
    }
  }

  const uniqueRegIds = Array.from(new Set(parsed.data.registration_ids));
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

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "attendance.marked",
    targetType: "event",
    targetId: eventId,
    targetLabel: parsed.data.session_id,
    metadata: {
      session_id: parsed.data.session_id,
      count: uniqueRegIds.length,
      attended: parsed.data.attended,
    },
  });

  return apiOk({ records: (data ?? []) as SessionAttendanceRecord[] });
}
