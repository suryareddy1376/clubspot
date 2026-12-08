import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { DEFAULT_CLUB_TIMEZONE } from "@/lib/utils/timezone";
import { apiError, apiOk } from "@/lib/utils/api-response";
import { logActivity } from "@/lib/audit/log-activity";

const uuidSchema = z.string().uuid();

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

    return apiOk({ result: data });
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
