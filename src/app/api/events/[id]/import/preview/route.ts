import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import {
  computeTeamImportSummary,
  parseParticipantMatrix,
  type TeamImportSummary,
} from "@/lib/excel/column-mapping";
import { extractSpreadsheetFromFormData } from "@/lib/excel/import-service";
import { apiError, apiOk } from "@/lib/utils/api-response";
import type { EventMode } from "@/lib/types/database";

const uuidSchema = z.string().uuid();
// Keep PostgREST `in.(...)` query strings safely below AWS WAF's 2,048-byte
// SizeRestrictions_QUERYSTRING limit (accounting for URL-encoding overhead).
const MAX_IN_QUERY_BYTES = 1100;

function chunkValues(items: string[], maxBytes = MAX_IN_QUERY_BYTES): string[][] {
  const chunks: string[][] = [];
  let current: string[] = [];
  let currentBytes = 0;

  for (const item of items) {
    const encodedLen = encodeURIComponent(item).length + 1; // +1 for comma
    if (current.length > 0 && currentBytes + encodedLen > maxBytes) {
      chunks.push(current);
      current = [];
      currentBytes = 0;
    }
    current.push(item);
    currentBytes += encodedLen;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  const { id: eventId } = await context.params;
  if (!uuidSchema.safeParse(eventId).success) {
    return apiError("Invalid event ID.", 400);
  }

  const { data: eventRow } = await auth.supabase
    .from("events")
    .select("id, event_mode, team_size_min, team_size_max")
    .eq("id", eventId)
    .maybeSingle<{
      id: string;
      event_mode: EventMode;
      team_size_min: number;
      team_size_max: number;
    }>();

  if (!eventRow) {
    return apiError("Event not found.", 404);
  }

  const formData = await request.formData();
  const extracted = await extractSpreadsheetFromFormData(formData);
  if (!extracted.ok) {
    return apiError(extracted.error, extracted.status);
  }

  const parsed = parseParticipantMatrix(extracted.matrix);
  if (!parsed.ok) {
    return apiError(
      `Missing required column(s): ${parsed.missingColumns.join(", ")}`,
      400,
      {
        missingColumns: parsed.missingColumns,
        detectedHeaders: parsed.detectedHeaders,
      }
    );
  }

  const regNos = parsed.validRows.map((row) => row.reg_no);
  const existingParticipantMap = new Map<string, string>();
  const alreadyRegisteredIds = new Set<string>();

  if (regNos.length > 0) {
    for (const batch of chunkValues(regNos)) {
      const { data: existingParticipants, error: partErr } = await auth.supabase
        .from("participants")
        .select("id, reg_no")
        .in("reg_no", batch);

      if (partErr) {
        return apiError(partErr.message, 500);
      }

      for (const p of (existingParticipants ?? []) as {
        id: string;
        reg_no: string;
      }[]) {
        existingParticipantMap.set(p.reg_no, p.id);
      }
    }

    const existingIds = Array.from(existingParticipantMap.values());
    if (existingIds.length > 0) {
      for (const idBatch of chunkValues(existingIds)) {
        const { data: existingRegs, error: regErr } = await auth.supabase
          .from("registrations")
          .select("participant_id")
          .eq("event_id", eventId)
          .in("participant_id", idBatch);

        if (regErr) {
          return apiError(regErr.message, 500);
        }

        for (const r of (existingRegs ?? []) as { participant_id: string }[]) {
          alreadyRegisteredIds.add(r.participant_id);
        }
      }
    }
  }

  let newParticipants = 0;
  let existingParticipants = 0;
  let alreadyRegisteredSkipped = 0;

  for (const row of parsed.validRows) {
    const existingId = existingParticipantMap.get(row.reg_no);
    if (existingId) {
      existingParticipants += 1;
      if (alreadyRegisteredIds.has(existingId)) {
        alreadyRegisteredSkipped += 1;
      }
    } else {
      newParticipants += 1;
    }
  }

  const skippedCount =
    parsed.duplicateInSheetSkipped + alreadyRegisteredSkipped;

  let teamSummary: TeamImportSummary | null = null;
  if (eventRow.event_mode === "team") {
    const { data: existingTeamRegs } = await auth.supabase
      .from("registrations")
      .select("team_name, participants(reg_no)")
      .eq("event_id", eventId)
      .neq("team_name", "");

    const existingTeamMembers: { reg_no: string; team_name: string }[] = [];
    for (const r of (existingTeamRegs ?? []) as {
      team_name: string;
      participants: { reg_no: string } | { reg_no: string }[] | null;
    }[]) {
      const p = Array.isArray(r.participants)
        ? r.participants[0]
        : r.participants;
      if (p?.reg_no && r.team_name) {
        existingTeamMembers.push({
          reg_no: p.reg_no,
          team_name: r.team_name,
        });
      }
    }

    teamSummary = computeTeamImportSummary({
      rows: parsed.validRows,
      minSize: eventRow.team_size_min,
      maxSize: eventRow.team_size_max,
      existingTeamMembers,
    });
  }

  return apiOk({
    fileName: extracted.fileName,
    totalValidRows: parsed.validRows.length,
    newParticipants,
    existingParticipants,
    newRegistrations: parsed.validRows.length - alreadyRegisteredSkipped,
    alreadyRegisteredSkipped,
    duplicateInSheetSkipped: parsed.duplicateInSheetSkipped,
    skippedCount,
    errorCount: parsed.errorRows.length,
    errorRows: parsed.errorRows,
    sampleRows: parsed.validRows.slice(0, 15),
    teamSummary,
  });
}
