import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { roundMarksSaveSchema } from "@/lib/validation/schemas";
import { computeMarksEligibility } from "@/lib/domain/marks";
import { apiError, apiInternalError, apiOk } from "@/lib/utils/api-response";
import { chunkForInQuery, withDbRetry } from "@/lib/utils/query-chunks";
import { logActivity } from "@/lib/audit/log-activity";
import type { EventRecord, RoundMarkRecord } from "@/lib/types/database";

const uuidSchema = z.string().uuid();

export async function GET(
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
  const roundId = url.searchParams.get("round_id");

  let query = auth.supabase
    .from("round_marks")
    .select("*")
    .eq("event_id", id);

  if (roundId) {
    if (!uuidSchema.safeParse(roundId).success) {
      return apiError("Invalid round_id query parameter.", 400);
    }
    query = query.eq("round_id", roundId);
  }

  const { data, error } = await query;
  if (error) {
    return apiInternalError(
      "events.rounds.marks.GET",
      error,
      "Failed to load round marks.",
      500
    );
  }

  return apiOk({ marks: (data ?? []) as RoundMarkRecord[] });
}

export async function PUT(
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

  const parsed = roundMarksSaveSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message ?? "Invalid round marks payload.",
      400
    );
  }

  const normalizedEntries = (() => {
    if ("round_id" in parsed.data) {
      const roundId = parsed.data.round_id;
      return parsed.data.entries.map((entry) => ({
        round_id: roundId,
        ...entry,
      }));
    }
    return parsed.data.entries;
  })();

  for (const entry of normalizedEntries) {
    if (entry.marks > entry.max_marks) {
      return apiError(
        `Marks (${entry.marks}) cannot exceed max marks (${entry.max_marks}).`,
        400
      );
    }
  }

  const uniqueRoundIds = Array.from(
    new Set(normalizedEntries.map((r) => r.round_id))
  );

  const [eventRes, regsRes] = await Promise.all([
    withDbRetry(async () =>
      auth.supabase
        .from("events")
        .select("id, name, event_mode, marks_locked")
        .eq("id", id)
        .maybeSingle<
          Pick<EventRecord, "id" | "name" | "event_mode" | "marks_locked">
        >()
    ),
    withDbRetry(async () =>
      auth.supabase
        .from("registrations")
        .select("id, attended, team_name")
        .eq("event_id", id)
    ),
  ]);

  const eventRow = eventRes.data;
  if (!eventRow) {
    return apiError("Event not found.", 404);
  }
  if (eventRow.marks_locked) {
    return apiError(
      "Marks are locked for this event. Unlock marks to make changes.",
      423
    );
  }

  const sessAttRes = await withDbRetry(async () =>
    auth.supabase
      .from("session_attendance")
      .select("registration_id, attended")
      .eq("event_id", id)
      .eq("attended", true)
  );

  const validRounds: {
    id: string;
    name: string;
    max_marks: number;
  }[] = [];
  for (const batch of chunkForInQuery(uniqueRoundIds)) {
    const roundsRes = await withDbRetry(async () =>
      auth.supabase
        .from("event_rounds")
        .select("id, name, max_marks")
        .eq("event_id", id)
        .in("id", batch)
    );
    if (roundsRes.error) {
      return apiError(roundsRes.error.message, 500);
    }
    validRounds.push(
      ...((roundsRes.data ?? []) as {
        id: string;
        name: string;
        max_marks: number;
      }[])
    );
  }
  if (validRounds.length !== uniqueRoundIds.length) {
    return apiError("One or more rounds do not belong to this event.", 400);
  }
  const roundMaxMap = new Map(validRounds.map((r) => [r.id, Number(r.max_marks)]));
  for (const entry of normalizedEntries) {
    const allowedMax = roundMaxMap.get(entry.round_id);
    if (allowedMax !== undefined && entry.marks > allowedMax) {
      return apiError(
        `Marks (${entry.marks}) cannot exceed round max marks (${allowedMax}).`,
        400
      );
    }
  }

  const eligibility = computeMarksEligibility({
    eventMode: eventRow.event_mode ?? "individual",
    roster: ((regsRes.data ?? []) as {
      id: string;
      attended: boolean;
      team_name?: string | null;
    }[]).map((r) => ({
      registration_id: r.id,
      attended: r.attended,
      team_name: r.team_name ?? "",
    })),
    sessionAttendance: (sessAttRes.data ?? []) as {
      registration_id: string;
      attended: boolean;
    }[],
  });

  const ineligibleEntry = normalizedEntries.find(
    (entry) => !eligibility.eligibleIds.has(entry.registration_id)
  );
  if (ineligibleEntry) {
    return apiError(
      "Marks can only be entered for participants present overall, in any session, or with a present teammate.",
      400
    );
  }

  const rows = normalizedEntries.map((entry) => ({
    round_id: entry.round_id,
    event_id: id,
    registration_id: entry.registration_id,
    marks: entry.marks,
    max_marks: entry.max_marks,
    remarks: entry.remarks,
    entered_by: auth.member.id,
  }));

  const { data, error } = await auth.supabase
    .from("round_marks")
    .upsert(rows, { onConflict: "round_id,registration_id" })
    .select("*");

  if (error) return apiError(error.message, 400);

  const roundNames = validRounds.map((r) => r.name);
  const targetLabel =
    uniqueRoundIds.length === 1 && roundNames[0]
      ? `${eventRow.name} · ${roundNames[0]}`
      : `${eventRow.name} · ${uniqueRoundIds.length} rounds`;

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "round_marks.updated",
    targetType: "event",
    targetId: id,
    targetLabel,
    metadata: {
      round_ids: uniqueRoundIds,
      round_names: roundNames,
      updated_count: rows.length,
    },
  });

  return apiOk({ marks: (data ?? []) as RoundMarkRecord[] });
}
