import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { getEventRoster } from "@/lib/data/club-queries";
import { computeMarksEligibility } from "@/lib/domain/marks";
import { parseMarksMatrix, type ExcelRowError } from "@/lib/excel/column-mapping";
import { extractSpreadsheetFromFormData } from "@/lib/excel/import-service";
import { apiError, apiOk } from "@/lib/utils/api-response";
import type { EventRecord } from "@/lib/types/database";
import { logActivity } from "@/lib/audit/log-activity";

const uuidSchema = z.string().uuid();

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

  const { data: event } = await auth.supabase
    .from("events")
    .select("*")
    .eq("id", eventId)
    .maybeSingle<EventRecord>();

  if (!event) return apiError("Event not found.", 404);

  const formData = await request.formData();
  const skipErrors = formData.get("skipErrors") === "true";

  const extracted = await extractSpreadsheetFromFormData(formData);
  if (!extracted.ok) {
    return apiError(extracted.error, extracted.status);
  }

  const parsed = parseMarksMatrix(
    extracted.matrix,
    Number(event.default_max_marks)
  );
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

  const [{ roster }, sessAttRes] = await Promise.all([
    getEventRoster(
      auth.supabase,
      eventId,
      "superior",
      Number(event.default_max_marks)
    ),
    auth.supabase
      .from("session_attendance")
      .select("registration_id, attended")
      .eq("event_id", eventId)
      .eq("attended", true),
  ]);

  const eligibility = computeMarksEligibility({
    eventMode: event.event_mode ?? "individual",
    roster,
    sessionAttendance: (sessAttRes.data ?? []) as {
      registration_id: string;
      attended: boolean;
    }[],
  });

  const rosterByRegNo = new Map(roster.map((row) => [row.reg_no, row]));
  const eligibleRows = [];
  const toSyncOverallIds: string[] = [];
  const allErrors: ExcelRowError[] = [...parsed.errorRows];

  for (const row of parsed.validRows) {
    const match = rosterByRegNo.get(row.reg_no);
    if (!match) {
      allErrors.push({
        rowNumber: row.rowNumber,
        regNo: row.reg_no,
        reason: "Participant is not registered for this event",
        raw: { reg_no: row.reg_no, marks: String(row.marks) },
      });
      continue;
    }
    if (!eligibility.eligibleIds.has(match.registration_id)) {
      allErrors.push({
        rowNumber: row.rowNumber,
        regNo: row.reg_no,
        reason:
          "Marks can only be entered for participants present overall, in any session, or with a present teammate",
        raw: { reg_no: row.reg_no, marks: String(row.marks) },
      });
      continue;
    }
    if (!match.attended) {
      toSyncOverallIds.push(match.registration_id);
    }
    eligibleRows.push({
      reg_no: row.reg_no,
      marks: row.marks,
      max_marks: row.max_marks,
      remarks: row.remarks,
    });
  }

  if (toSyncOverallIds.length > 0 && formData.get("preview") !== "true") {
    await auth.supabase.rpc("bulk_mark_event_attendance", {
      p_event_id: eventId,
      p_registration_ids: Array.from(new Set(toSyncOverallIds)),
      p_note: "Synced for marks import eligibility",
    });
  }

  const maxMarksWarnings = eligibleRows
    .filter((row) => row.max_marks !== Number(event.default_max_marks))
    .map(
      (row) =>
        `${row.reg_no} uses max_marks ${row.max_marks}, different from the event default of ${event.default_max_marks}.`
    );

  if (allErrors.length > 0 && !skipErrors) {
    return apiError(
      `Marks import aborted because ${allErrors.length} row(s) failed validation.`,
      400,
      { errorRows: allErrors }
    );
  }

  if (eligibleRows.length === 0) {
    return apiError("No eligible present participants found to grade.", 400, {
      errorRows: allErrors,
    });
  }

  if (formData.get("preview") === "true") {
    return apiOk({
      preview: {
        eligibleCount: eligibleRows.length,
        errorRows: allErrors,
        maxMarksWarnings,
      },
    });
  }

  const { data, error } = await auth.supabase.rpc("import_event_marks", {
    p_event_id: eventId,
    p_rows: eligibleRows,
  });

  if (error) {
    return apiError(error.message, 400);
  }

  const rpcRes = data as { inserted_count: number; updated_count: number };

  await logActivity({
    supabase: auth.supabase,
    actor: auth.member,
    action: "marks.updated",
    targetType: "event",
    targetId: eventId,
    targetLabel: event.name,
    metadata: {
      inserted: rpcRes.inserted_count,
      updated: rpcRes.updated_count,
    },
  });

  return apiOk({
    summary: {
      insertedCount: rpcRes.inserted_count,
      updatedCount: rpcRes.updated_count,
      skippedCount: parsed.duplicateInSheetSkipped,
      errorCount: allErrors.length,
      maxMarksWarnings,
    },
    errorRows: allErrors,
  });
}
