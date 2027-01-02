import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { apiError, apiOk } from "@/lib/utils/api-response";
import { chunkForInQuery, withDbRetry } from "@/lib/utils/query-chunks";
import { logActivity } from "@/lib/audit/log-activity";
import type { EventRecord } from "@/lib/types/database";

const uuidSchema = z.string().uuid();

const assignTeamSchema = z.object({
  registration_ids: z
    .array(z.string().uuid("Each registration ID must be a valid UUID."))
    .min(1, "Select at least one participant.")
    .max(200),
  team_name: z
    .string()
    .trim()
    .max(100, "Team name must be 100 characters or fewer."),
});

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

  const parsed = assignTeamSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message ?? "Invalid team assignment payload.",
      400
    );
  }

  const { data: event } = await auth.supabase
    .from("events")
    .select("id, name, event_mode, team_size_min, team_size_max")
    .eq("id", id)
    .maybeSingle<
      Pick<
        EventRecord,
        "id" | "name" | "event_mode" | "team_size_min" | "team_size_max"
      >
    >();

  if (!event) {
    return apiError("Event not found.", 404);
  }
  if (event.event_mode !== "team") {
    return apiError("Team assignment is only available for team-based events.", 400);
  }

  const uniqueRegIds = Array.from(new Set(parsed.data.registration_ids));
  const cleanTeamName = parsed.data.team_name.trim();

  // Enforce max team size when assigning to a named team
  if (cleanTeamName) {
    const { data: existingInTeam } = await auth.supabase
      .from("registrations")
      .select("id")
      .eq("event_id", id)
      .ilike("team_name", cleanTeamName);

    const existingIds = new Set(
      ((existingInTeam ?? []) as { id: string }[]).map((r) => r.id)
    );
    for (const regId of uniqueRegIds) {
      existingIds.add(regId);
    }

    if (existingIds.size > event.team_size_max) {
      return apiError(
        `"${cleanTeamName}" would have ${existingIds.size} members, which exceeds the maximum team size of ${event.team_size_max}.`,
        400
      );
    }
  }

  let updatedCount = 0;
  for (const idBatch of chunkForInQuery(uniqueRegIds)) {
    const { data, error } = await withDbRetry(async () =>
      auth.supabase
        .from("registrations")
        .update({ team_name: cleanTeamName })
        .eq("event_id", id)
        .in("id", idBatch)
        .select("id, team_name")
    );

    if (error) {
      return apiError(error.message, 400);
    }
    updatedCount += (data ?? []).length;
  }

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "event.updated",
    targetType: "event",
    targetId: id,
    targetLabel: event.name,
    metadata: {
      team_name: cleanTeamName || "(unassigned)",
      updated_count: updatedCount,
    },
  });

  return apiOk({
    updatedCount,
    registrationIds: uniqueRegIds,
    team_name: cleanTeamName,
  });
}
