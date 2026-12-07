import { requireApiAuth } from "@/lib/auth/session";
import { normalizeRegNo } from "@/lib/validation/schemas";
import { apiError, apiOk } from "@/lib/utils/api-response";
import type { ParticipantRecord } from "@/lib/types/database";

export async function GET(request: Request) {
  const auth = await requireApiAuth("member");
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const rawQuery = (url.searchParams.get("q") ?? "").trim();
  const limitParam = Number(url.searchParams.get("limit") ?? "50");
  const limit = Number.isFinite(limitParam)
    ? Math.min(Math.max(limitParam, 1), 200)
    : 50;

  let query = auth.supabase
    .from("participants")
    .select("*")
    .order("reg_no", { ascending: true })
    .limit(limit);

  if (rawQuery) {
    const cleanText = rawQuery.replace(/[,%()]/g, " ").trim();
    const cleanReg = normalizeRegNo(cleanText);
    query = query.or(
      `reg_no.ilike.%${cleanReg}%,full_name.ilike.%${cleanText}%`
    );
  }

  const { data: participants, error } = await query;
  if (error) {
    return apiError(error.message, 500);
  }

  const list = (participants ?? []) as ParticipantRecord[];
  if (list.length === 0) {
    return apiOk({ participants: [] });
  }

  const participantIds = list.map((p) => p.id);
  const { data: regs } = await auth.supabase
    .from("registrations")
    .select("participant_id, attended")
    .in("participant_id", participantIds);

  const statsMap = new Map<string, { registered: number; attended: number }>();
  for (const r of (regs ?? []) as {
    participant_id: string;
    attended: boolean;
  }[]) {
    const current = statsMap.get(r.participant_id) ?? {
      registered: 0,
      attended: 0,
    };
    current.registered += 1;
    if (r.attended) current.attended += 1;
    statsMap.set(r.participant_id, current);
  }

  return apiOk({
    participants: list.map((p) => {
      const counts = statsMap.get(p.id) ?? { registered: 0, attended: 0 };
      return {
        ...p,
        eventsRegistered: counts.registered,
        eventsAttended: counts.attended,
      };
    }),
  });
}
