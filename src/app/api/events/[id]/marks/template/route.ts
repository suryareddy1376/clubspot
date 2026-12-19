import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/session";
import { getEventRoster } from "@/lib/data/club-queries";
import { buildEventMarksTemplateWorkbook } from "@/lib/excel/workbook";
import { apiError, apiInternalError } from "@/lib/utils/api-response";
import type { EventRecord } from "@/lib/types/database";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  const { id: eventId } = await context.params;
  const { data: event, error } = await auth.supabase
    .from("events")
    .select("*")
    .eq("id", eventId)
    .maybeSingle<EventRecord>();

  if (error) {
    return apiInternalError(
      "events.marks.template",
      error,
      "Failed to load event.",
      500
    );
  }
  if (!event) return apiError("Event not found.", 404);

  try {
    const { roster } = await getEventRoster(
      auth.supabase,
      eventId,
      "superior",
      Number(event.default_max_marks)
    );
    const buffer = await buildEventMarksTemplateWorkbook({
      roster,
      defaultMaxMarks: Number(event.default_max_marks),
    });

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition":
          'attachment; filename="clubspot-marks-template.xlsx"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return apiError(
      error instanceof Error ? error.message : "Failed to build marks template.",
      500
    );
  }
}
