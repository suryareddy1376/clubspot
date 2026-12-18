import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { parseParticipantMatrix } from "@/lib/excel/column-mapping";
import { normalizeDepartment } from "@/lib/domain/departments";
import { extractSpreadsheetFromFormData } from "@/lib/excel/import-service";
import { apiError, apiOk } from "@/lib/utils/api-response";
import { logActivity } from "@/lib/audit/log-activity";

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

  const payload = parsed.validRows.map((row) => ({
    reg_no: row.reg_no,
    full_name: row.full_name,
    department: normalizeDepartment(row.department),
    year_of_study: row.year_of_study,
    email: row.email,
    phone: row.phone,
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
