import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/session";
import { getOverallClubReportData } from "@/lib/data/club-queries";
import { buildOverallClubReportWorkbook } from "@/lib/excel/workbook";
import { apiInternalError } from "@/lib/utils/api-response";

export async function GET() {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  try {
    const report = await getOverallClubReportData(auth.supabase);
    const buffer = await buildOverallClubReportWorkbook(report.summary, {
      details: {
        events: report.events,
        departments: report.departments,
        participants: report.participants,
      },
    });

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition":
          'attachment; filename="clubspot_overall_report.xlsx"',
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    return apiInternalError(
      "reports.overall.GET",
      err,
      "Failed to generate club report.",
      500
    );
  }
}
