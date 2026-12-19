import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { getEventRoster } from "@/lib/data/club-queries";
import { computeEventAnalytics } from "@/lib/domain/analytics";
import { applyAggregatedRoundTotalsToRoster } from "@/lib/domain/marks";
import { buildEventReportWorkbook } from "@/lib/excel/workbook";
import { apiError, apiInternalError } from "@/lib/utils/api-response";
import type {
  EventRecord,
  EventRoundRecord,
  RoundMarkRecord,
} from "@/lib/types/database";

const uuidSchema = z.string().uuid();

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError("Invalid event ID.", 400);
  }

  const { data: event, error } = await auth.supabase
    .from("events")
    .select("*")
    .eq("id", id)
    .maybeSingle<EventRecord>();

  if (error) {
    return apiInternalError(
      "reports.event.GET",
      error,
      "Failed to load event.",
      500
    );
  }
  if (!event) return apiError("Event not found.", 404);

  try {
    const [{ roster: rawRoster }, roundsRes, roundMarksRes] = await Promise.all([
      getEventRoster(
        auth.supabase,
        id,
        "superior",
        Number(event.default_max_marks)
      ),
      auth.supabase
        .from("event_rounds")
        .select("*")
        .eq("event_id", id)
        .order("round_order", { ascending: true })
        .order("created_at", { ascending: true }),
      auth.supabase.from("round_marks").select("*").eq("event_id", id),
    ]);

    const rounds = (roundsRes.data ?? []) as EventRoundRecord[];
    const roundMarks = (roundMarksRes.data ?? []) as RoundMarkRecord[];
    const roster = applyAggregatedRoundTotalsToRoster({
      roster: rawRoster,
      rounds,
      roundMarks,
      defaultMaxMarks: Number(event.default_max_marks),
    });

    const analytics = computeEventAnalytics(
      roster.map((r) => ({
        department: r.department,
        attended: r.attended,
        marks: r.marks,
        maxMarks: r.max_marks,
      }))
    );

    const buffer = await buildEventReportWorkbook({
      event,
      roster,
      analytics,
      rounds,
      roundMarks,
    });
    const safeSlug = event.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 48);

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${safeSlug || "event"}_report.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return apiInternalError(
      "reports.event.export",
      err,
      "Failed to generate event report.",
      500
    );
  }
}
