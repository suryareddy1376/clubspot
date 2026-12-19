import { Readable } from "node:stream";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { driveStorageProvider } from "@/lib/drive/google-drive-provider";
import { parseParticipantMatrix } from "@/lib/excel/column-mapping";
import { readSpreadsheetMatrix } from "@/lib/excel/workbook";
import { apiError, apiInternalError, apiOk } from "@/lib/utils/api-response";
import type { ConfidentialFileRecord } from "@/lib/types/database";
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

  if (!driveStorageProvider.isConfigured()) {
    return apiError(
      "Google Drive credentials are not configured yet.",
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
    const downloaded = await driveStorageProvider.downloadPrivateFile(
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

    const payload = parsed.validRows.map((row) => ({
      reg_no: row.reg_no,
      full_name: row.full_name,
      department: row.department,
      year_of_study: row.year_of_study,
      email: row.email,
      phone: row.phone,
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
      "Failed to import Drive spreadsheet.",
      502
    );
  }
}
