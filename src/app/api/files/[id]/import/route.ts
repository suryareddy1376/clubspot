import { Readable } from "node:stream";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { vaultStorageProvider } from "@/lib/storage/s3-storage";
import {
  computeTeamImportSummary,
  parseParticipantMatrix,
} from "@/lib/excel/column-mapping";
import { normalizeDepartment } from "@/lib/domain/departments";
import { readSpreadsheetMatrix } from "@/lib/excel/workbook";
import { apiError, apiInternalError, apiOk } from "@/lib/utils/api-response";
import type { ConfidentialFileRecord, EventMode } from "@/lib/types/database";
import { logActivity } from "@/lib/audit/log-activity";

const uuidSchema = z.string().uuid();

interface ImportRpcResult {
  new_participants: number;
  existing_participants: number;
  new_registrations: number;
  already_registered_skipped: number;
  duplicate_in_sheet_skipped: number;
}

async function streamToBuffer(stream: NodeJS.ReadableStream): Promise<Buffer> {
  const readable =
    stream instanceof Readable ? stream : Readable.from(stream);
  const chunks: Buffer[] = [];
  for await (const chunk of readable) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError("Invalid file ID.", 400);
  }

  if (!vaultStorageProvider.isConfigured()) {
    return apiError(
      "Private S3 Vault bucket is not configured yet.",
      503
    );
  }

  const { data: fileRow, error } = await auth.supabase
    .from("files")
    .select("*")
    .eq("id", id)
    .maybeSingle<ConfidentialFileRecord>();

  if (error) {
    return apiInternalError(
      "files.import.POST",
      error,
      "Failed to load file metadata.",
      500
    );
  }
  if (!fileRow) return apiError("File not found.", 404);

  let requestedEventId: string | null = null;
  try {
    const body = (await request.json()) as { event_id?: unknown };
    if (typeof body?.event_id === "string" && body.event_id.trim()) {
      requestedEventId = body.event_id.trim();
    }
  } catch {
    // Optional JSON body
  }

  const targetEventId = requestedEventId ?? fileRow.event_id;
  if (!targetEventId || !uuidSchema.safeParse(targetEventId).success) {
    return apiError(
      "Link this participant sheet to an event before importing.",
      400
    );
  }

  if (fileRow.file_category !== "participant_excel") {
    return apiError(
      "Only Participant Sheet files can be imported into an event roster.",
      400
    );
  }

  try {
    const downloaded = await vaultStorageProvider.downloadPrivateFile(
      fileRow.drive_file_id
    );
    const buffer = await streamToBuffer(downloaded.stream);
    const matrix = await readSpreadsheetMatrix(buffer, fileRow.original_filename);
    const parsed = parseParticipantMatrix(matrix);

    if (!parsed.ok) {
      return apiError(
        `Missing required column(s): ${parsed.missingColumns.join(", ")}`,
        400
      );
    }

    if (parsed.validRows.length === 0) {
      return apiError(
        "No valid participant rows were found in this file.",
        400
      );
    }

    const { data: eventRow } = await auth.supabase
      .from("events")
      .select("id, event_mode, team_size_min, team_size_max")
      .eq("id", targetEventId)
      .maybeSingle<{
        id: string;
        event_mode: EventMode;
        team_size_min: number;
        team_size_max: number;
      }>();

    if (!eventRow) {
      return apiError("Target event not found.", 404);
    }

    if (eventRow.event_mode === "team") {
      const { data: existingTeamRegs } = await auth.supabase
        .from("registrations")
        .select("team_name, participants(reg_no)")
        .eq("event_id", targetEventId)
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
          400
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

    const { data, error: rpcError } = await auth.supabase.rpc(
      "import_event_participants",
      {
        p_event_id: targetEventId,
        p_rows: payload,
      }
    );

    if (rpcError) {
      return apiError(rpcError.message, 400);
    }

    const summary = data as ImportRpcResult;
    await logActivity({
      supabase: auth.supabase,
      actor: auth.member,
      action: "participants.imported",
      targetType: "event",
      targetId: targetEventId,
      targetLabel: fileRow.display_name,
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
        errorCount: parsed.errorRows.length,
      },
    });
  } catch (err) {
    return apiInternalError(
      "files.import.POST",
      err,
      "Failed to import Vault spreadsheet.",
      502
    );
  }
}
