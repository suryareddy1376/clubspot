import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { buildParticipantTemplateWorkbook } from "@/lib/excel/workbook";
import { apiError } from "@/lib/utils/api-response";
import type { EventMode } from "@/lib/types/database";

const uuidSchema = z.string().uuid();

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  const { id: eventId } = await context.params;
  if (!uuidSchema.safeParse(eventId).success) {
    return apiError("Invalid event ID.", 400);
  }

  const { data: eventRow } = await auth.supabase
    .from("events")
    .select("name, event_mode, team_size_min, team_size_max")
    .eq("id", eventId)
    .maybeSingle<{
      name: string;
      event_mode: EventMode;
      team_size_min: number;
      team_size_max: number;
    }>();

  if (!eventRow) {
    return apiError("Event not found.", 404);
  }

  const isTeam = eventRow.event_mode === "team";
  const buffer = await buildParticipantTemplateWorkbook({
    eventName: eventRow.name,
    eventMode: eventRow.event_mode,
    teamSizeMin: eventRow.team_size_min,
    teamSizeMax: eventRow.team_size_max,
  });

  const fileName = isTeam
    ? "clubspot-team-participants-template.xlsx"
    : "clubspot-participants-template.xlsx";

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "no-store",
    },
  });
}
