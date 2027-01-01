import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { eventSessionCreateSchema } from "@/lib/validation/schemas";
import { apiError, apiInternalError, apiOk } from "@/lib/utils/api-response";
import { logActivity } from "@/lib/audit/log-activity";
import type { EventSessionRecord } from "@/lib/types/database";

const uuidSchema = z.string().uuid();
const sessionToggleSchema = z.object({
  session_id: z.string().uuid(),
  attendance_open: z.boolean().optional(),
  opens_at: z.string().datetime().nullable().optional(),
  closes_at: z.string().datetime().nullable().optional(),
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

  const { data, error } = await auth.supabase
    .from("event_sessions")
    .select("*")
    .eq("event_id", id)
    .order("session_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) {
    return apiInternalError(
      "events.sessions.GET",
      error,
      "Failed to load event sessions.",
      500
    );
  }
  return apiOk({ sessions: (data ?? []) as EventSessionRecord[] });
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

  const parsed = eventSessionCreateSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message ?? "Invalid session details.",
      400
    );
  }

  const { data: existing } = await auth.supabase
    .from("event_sessions")
    .select("session_order")
    .eq("event_id", id)
    .order("session_order", { ascending: false })
    .limit(1);

  const nextOrder =
    existing && existing.length > 0
      ? Number((existing[0] as { session_order: number }).session_order) + 1
      : 1;

  const { data, error } = await auth.supabase
    .from("event_sessions")
    .insert({
      event_id: id,
      name: parsed.data.name,
      session_date: parsed.data.session_date || null,
      session_order: nextOrder,
      created_by: auth.member.id,
    })
    .select("*")
    .single<EventSessionRecord>();

  if (error || !data) {
    return apiError(error?.message ?? "Could not create session.", 400);
  }

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "event.updated",
    targetType: "event",
    targetId: id,
    targetLabel: data.name,
    metadata: { session_id: data.id, session_date: data.session_date },
  });

  return apiOk({ session: data }, 201);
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

  const parsed = sessionToggleSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message ?? "Invalid session toggle payload.",
      400
    );
  }

  const patch: Record<string, unknown> = {};
  if (typeof parsed.data.attendance_open === "boolean") {
    patch.attendance_open = parsed.data.attendance_open;
  }
  if (parsed.data.opens_at !== undefined) {
    patch.opens_at = parsed.data.opens_at;
  }
  if (parsed.data.closes_at !== undefined) {
    patch.closes_at = parsed.data.closes_at;
  }
  if (Object.keys(patch).length === 0) {
    return apiError("No session changes provided.", 400);
  }
  if (
    typeof patch.opens_at === "string" &&
    typeof patch.closes_at === "string" &&
    new Date(patch.closes_at).getTime() <= new Date(patch.opens_at).getTime()
  ) {
    return apiError("Close time must be after open time.", 400);
  }

  const { data, error } = await auth.supabase
    .from("event_sessions")
    .update(patch)
    .eq("event_id", id)
    .eq("id", parsed.data.session_id)
    .select("*")
    .maybeSingle<EventSessionRecord>();

  if (error) {
    return apiInternalError(
      "events.sessions.PATCH",
      error,
      "Failed to update session attendance status.",
      500
    );
  }
  if (!data) return apiError("Session not found.", 404);

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "event.updated",
    targetType: "event",
    targetId: id,
    targetLabel: data.name,
    metadata: {
      session_id: data.id,
      attendance_open: data.attendance_open,
      opens_at: data.opens_at ?? null,
      closes_at: data.closes_at ?? null,
    },
  });

  return apiOk({ session: data });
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
  const sessionId = url.searchParams.get("session_id") ?? "";
  if (!uuidSchema.safeParse(sessionId).success) {
    return apiError("Invalid session_id query parameter.", 400);
  }

  const { data, error } = await auth.supabase
    .from("event_sessions")
    .delete()
    .eq("event_id", id)
    .eq("id", sessionId)
    .select("id, name")
    .maybeSingle<Pick<EventSessionRecord, "id" | "name">>();

  if (error) return apiError(error.message, 400);
  if (!data) return apiError("Session not found.", 404);

  return apiOk({ deletedId: data.id });
}
