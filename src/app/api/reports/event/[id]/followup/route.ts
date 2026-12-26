import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { getEventRoster } from "@/lib/data/club-queries";
import {
  buildFollowupCsv,
  buildFollowupExportWorkbook,
  type FollowupScope,
} from "@/lib/excel/workbook";
import { apiError, apiInternalError } from "@/lib/utils/api-response";
import type { EventRecord } from "@/lib/types/database";

const uuidSchema = z.string().uuid();
const scopeSchema = z.enum(["absent", "unassigned", "all"]);
const formatSchema = z.enum(["xlsx", "csv"]);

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
  const scopeParsed = scopeSchema.safeParse(url.searchParams.get("scope") ?? "all");
  const formatParsed = formatSchema.safeParse(url.searchParams.get("format") ?? "xlsx");
  const scope: FollowupScope = scopeParsed.success ? scopeParsed.data : "all";
  const format = formatParsed.success ? formatParsed.data : "xlsx";

  const { data: event, error } = await auth.supabase
    .from("events")
    .select("*")
    .eq("id", id)
    .maybeSingle<EventRecord>();

  if (error) {
    return apiInternalError(
      "reports.event.followup.GET",
      error,
      "Failed to load event.",
      500
    );
  }
  if (!event) return apiError("Event not found.", 404);

  try {
    const { roster } = await getEventRoster(
      auth.supabase,
      id,
      "superior",
      Number(event.default_max_marks)
    );

    const safeSlug = event.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 48);
    const suffix =
      scope === "absent"
        ? "absent"
        : scope === "unassigned"
          ? "unassigned"
          : "followup";

    if (format === "csv") {
      const csv = buildFollowupCsv({ event, roster, scope });
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${safeSlug || "event"}_${suffix}.csv"`,
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    const buffer = await buildFollowupExportWorkbook({ event, roster, scope });
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${safeSlug || "event"}_${suffix}.xlsx"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    return apiInternalError(
      "reports.event.followup.export",
      err,
      "Failed to generate follow-up export.",
      500
    );
  }
}
