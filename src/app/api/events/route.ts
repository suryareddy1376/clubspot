import { requireApiAuth } from "@/lib/auth/session";
import { listEventsWithCounts } from "@/lib/data/club-queries";
import { eventSchema, normalizeEventTeamConfig } from "@/lib/validation/schemas";
import { apiError, apiInternalError, apiOk } from "@/lib/utils/api-response";
import type { EventRecord } from "@/lib/types/database";
import { logActivity } from "@/lib/audit/log-activity";

export async function GET() {
  const auth = await requireApiAuth("member");
  if (!auth.ok) return auth.response;

  try {
    const events = await listEventsWithCounts(auth.supabase);
    return apiOk({ events });
  } catch (err) {
    return apiInternalError(
      "events.GET",
      err,
      "Failed to load events.",
      500
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Invalid JSON request body.", 400);
  }

  const parsed = eventSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message ?? "Invalid event details.",
      400
    );
  }

  const teamConfig = normalizeEventTeamConfig(parsed.data);
  if (!teamConfig.ok) {
    return apiError(teamConfig.error, 400);
  }

  const { data, error } = await auth.supabase
    .from("events")
    .insert({
      ...parsed.data,
      event_mode: teamConfig.event_mode,
      team_size_min: teamConfig.team_size_min,
      team_size_max: teamConfig.team_size_max,
      created_by: auth.member.id,
    })
    .select("*")
    .single<EventRecord>();

  if (error || !data) {
    return apiError(error?.message ?? "Could not create event.", 400);
  }

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "event.created",
    targetType: "event",
    targetId: data.id,
    targetLabel: data.name,
  });

  return apiOk({ event: data }, 201);
}
