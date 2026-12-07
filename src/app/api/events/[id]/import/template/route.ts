import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/session";
import { buildParticipantTemplateWorkbook } from "@/lib/excel/workbook";

export async function GET() {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  const buffer = await buildParticipantTemplateWorkbook();

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition":
        'attachment; filename="clubspot-participants-template.xlsx"',
      "Cache-Control": "no-store",
    },
  });
}
