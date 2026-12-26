import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import {
  computeTeamImportSummary,
  parseParticipantMatrix,
} from "@/lib/excel/column-mapping";
import { normalizeDepartment } from "@/lib/domain/departments";
import { extractSpreadsheetFromFormData } from "@/lib/excel/import-service";
import { apiError, apiOk } from "@/lib/utils/api-response";
import { logActivity } from "@/lib/audit/log-activity";
import type { EventMode } from "@/lib/types/database";

const uuidSchema = z.string().uuid();

interface ImportRpcResult {
  new_participants: number;
  existing_participants: number;
  new_registrations: number;
  already_registered_skipped: number;
  duplicate_in_sheet_skipped: number;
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

  const formData = await request.formData();
  const skipErrors = formData.get("skipErrors") === "true";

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

  if (parsed.errorRows.length > 0 && !skipErrors) {
    return apiError(
      `Import aborted because ${parsed.errorRows.length} row(s) contain errors. No records were changed.`,
      400,
      { errorRows: parsed.errorRows }
    );
  }

  if (parsed.validRows.length === 0) {
    return apiError(
      "No valid participant rows were found to import.",
      400,
      { errorRows: parsed.errorRows }
    );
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

    const teamSummary = computeTeamImportSummary({
      rows: parsed.validRows,
      minSize: eventRow.team_size_min,
      maxSize: eventRow.team_size_max,
      existingTeamMembers,
    });

    if (teamSummary.oversizedTeams.length > 0) {
      const detail = teamSummary.oversizedTeams
        .map((t) => `${t.teamName} (${t.totalCount})`)
        .join(", ");
      return apiError(
        `Import aborted because team size exceeds max ${teamSummary.maxSize}: ${detail}.`,
        400,
        { teamSummary }
      );
    }
  }

  const payload = parsed.validRows.map((row) => ({
    reg_no: row.reg_no,
    full_name: row.full_name,
    department: normalizeDepartment(row.department),
    year_of_study: row.year_of_study,
    email: row.email,
    phone: row.phone,
    team_name: eventRow.event_mode === "team" ? row.team_name : "",
  }));

  const { data, error } = await auth.supabase.rpc(
    "import_event_participants",
    {
      p_event_id: eventId,
      p_rows: payload,
    }
  );

  if (error) {
    return apiError(error.message, 400);
  }

  const summary = data as ImportRpcResult;

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "participants.imported",
    targetType: "event",
    targetId: eventId,
    targetLabel: "Event participants",
    metadata: {
      inserted: summary.new_participants,
      updated: summary.existing_participants,
      registrations: summary.new_registrations,
    },
  });

  return apiOk({
    summary: {
      newParticipants: summary.new_participants,
      existingParticipants: summary.existing_participants,
      newRegistrations: summary.new_registrations,
      alreadyRegisteredSkipped: summary.already_registered_skipped,
      duplicateInSheetSkipped:
        parsed.duplicateInSheetSkipped + summary.duplicate_in_sheet_skipped,
      skippedCount:
        summary.already_registered_skipped +
        parsed.duplicateInSheetSkipped +
        summary.duplicate_in_sheet_skipped,
      errorCount: parsed.errorRows.length,
    },
    errorRows: parsed.errorRows,
  });
}
