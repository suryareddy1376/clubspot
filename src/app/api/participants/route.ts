import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { normalizeRegNo } from "@/lib/validation/schemas";
import { apiError, apiInternalError, apiOk } from "@/lib/utils/api-response";
import { chunkForInQuery, withDbRetry } from "@/lib/utils/query-chunks";
import type { ParticipantRecord } from "@/lib/types/database";
import { logActivity } from "@/lib/audit/log-activity";

const bulkDeleteSchema = z.object({
  ids: z
    .array(z.string().uuid("Each participant ID must be a valid UUID."))
    .min(1, "Select at least one participant to delete.")
    .max(200, "Cannot delete more than 200 participants in one request."),
});

export async function GET(request: Request) {
  const auth = await requireApiAuth("member");
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const rawQuery = (url.searchParams.get("q") ?? "").trim();
  const limitParam = Number(url.searchParams.get("limit") ?? "50");
  const limit = Number.isFinite(limitParam)
    ? Math.min(Math.max(limitParam, 1), 200)
    : 50;

  let query = auth.supabase
    .from("participants")
    .select("*")
    .order("reg_no", { ascending: true })
    .limit(limit);

  if (rawQuery) {
    const cleanText = rawQuery.replace(/[,%()]/g, " ").trim();
    const cleanReg = normalizeRegNo(cleanText);
    query = query.or(
      `reg_no.ilike.${cleanReg}%,full_name.ilike.%${cleanText}%`
    );
  }

  const { data: participants, error } = await query;
  if (error) {
    return apiInternalError(
      "participants.GET",
      error,
      "Failed to load participants.",
      500
    );
  }

  const list = (participants ?? []) as ParticipantRecord[];
  if (list.length === 0) {
    return apiOk({ participants: [] });
  }

  const participantIds = list.map((p) => p.id);
  const statsMap = new Map<string, { registered: number; attended: number }>();
  for (const idBatch of chunkForInQuery(participantIds)) {
    const { data: regs } = await withDbRetry(async () =>
      auth.supabase
        .from("registrations")
        .select("participant_id, attended")
        .in("participant_id", idBatch)
    );

    for (const r of (regs ?? []) as {
      participant_id: string;
      attended: boolean;
    }[]) {
      const current = statsMap.get(r.participant_id) ?? {
        registered: 0,
        attended: 0,
      };
      current.registered += 1;
      if (r.attended) current.attended += 1;
      statsMap.set(r.participant_id, current);
    }
  }

  return apiOk({
    participants: list.map((p) => {
      const counts = statsMap.get(p.id) ?? { registered: 0, attended: 0 };
      return {
        ...p,
        eventsRegistered: counts.registered,
        eventsAttended: counts.attended,
      };
    }),
  });
}

export async function DELETE(request: Request) {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Invalid JSON request body.", 400);
  }

  const parsed = bulkDeleteSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message ?? "Invalid participant IDs.",
      400
    );
  }

  const uniqueIds = Array.from(new Set(parsed.data.ids));
  const deletedRows: Pick<ParticipantRecord, "id" | "reg_no" | "full_name">[] = [];
  for (const idBatch of chunkForInQuery(uniqueIds)) {
    const { data, error } = await withDbRetry(async () =>
      auth.supabase
        .from("participants")
        .delete()
        .in("id", idBatch)
        .select("id, reg_no, full_name")
    );

    if (error) {
      return apiError(error.message, 400);
    }

    deletedRows.push(
      ...((data ?? []) as Pick<
        ParticipantRecord,
        "id" | "reg_no" | "full_name"
      >[])
    );
  }
  if (deletedRows.length === 0) {
    return apiError("No matching participants found to delete.", 404);
  }

  const singleDeleted = deletedRows.length === 1 ? deletedRows[0] : undefined;
  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "participant.bulk_deleted",
    targetType: "participant",
    targetId: singleDeleted?.id,
    targetLabel: singleDeleted
      ? singleDeleted.full_name
      : `${deletedRows.length} participants`,
    metadata: {
      deleted_count: deletedRows.length,
      deleted_ids: deletedRows.map((row) => row.id),
      reg_nos: deletedRows.map((row) => row.reg_no),
    },
  });

  return apiOk({
    deletedCount: deletedRows.length,
    deletedIds: deletedRows.map((row) => row.id),
  });
}
