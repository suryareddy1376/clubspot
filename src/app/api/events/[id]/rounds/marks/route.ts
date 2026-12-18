import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { roundMarksSaveSchema } from "@/lib/validation/schemas";
import { apiError, apiOk } from "@/lib/utils/api-response";
import { logActivity } from "@/lib/audit/log-activity";
import type { RoundMarkRecord } from "@/lib/types/database";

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
  if (error) return apiError(error.message, 500);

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

  const uniqueRoundIds = Array.from(new Set(rows.map((r) => r.round_id)));
  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "round_marks.updated",
    targetType: "event",
    targetId: id,
    targetLabel:
      uniqueRoundIds.length === 1
        ? uniqueRoundIds[0]
        : `${uniqueRoundIds.length} rounds`,
    metadata: {
      round_ids: uniqueRoundIds,
      updated_count: rows.length,
    },
  });

  return apiOk({ marks: (data ?? []) as RoundMarkRecord[] });
}
