import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { buildErrorReportWorkbook } from "@/lib/excel/workbook";
import { apiError } from "@/lib/utils/api-response";

const errorRowsBodySchema = z.object({
  errors: z.array(
    z.object({
      rowNumber: z.number().int().positive(),
      regNo: z.string(),
      reason: z.string(),
      raw: z.record(z.string()),
    })
  ),
});

export async function POST(request: Request) {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Invalid JSON request body.", 400);
  }

  const parsed = errorRowsBodySchema.safeParse(body);
  if (!parsed.success) {
    return apiError("Invalid error report payload.", 400);
  }

  const buffer = await buildErrorReportWorkbook(parsed.data.errors);

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition":
        'attachment; filename="clubspot-import-errors.xlsx"',
      "Cache-Control": "no-store",
    },
  });
}
