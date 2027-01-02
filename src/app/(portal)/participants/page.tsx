import { requireActiveMember } from "@/lib/auth/session";
import { getServerBackendContext } from "@/lib/aws/server";
import type { ParticipantRecord } from "@/lib/types/database";
import {
  ParticipantsSearchClient,
  type ParticipantListItem,
} from "@/components/participants/ParticipantsSearchClient";
import { chunkForInQuery, withDbRetry } from "@/lib/utils/query-chunks";

export const dynamic = "force-dynamic";

export default async function ParticipantsPage() {
  const member = await requireActiveMember();
  const { client: supabase } = await getServerBackendContext();

  const { data: participants } = await withDbRetry(async () =>
    supabase
      .from("participants")
      .select("*")
      .order("reg_no", { ascending: true })
      .limit(100)
  );

  const list = (participants ?? []) as ParticipantRecord[];
  const ids = list.map((p) => p.id);

  const countsMap = new Map<string, { registered: number; attended: number }>();
  for (const idBatch of chunkForInQuery(ids)) {
    const { data: regs } = await withDbRetry(async () =>
      supabase
        .from("registrations")
        .select("participant_id, attended")
        .in("participant_id", idBatch)
    );

    for (const r of (regs ?? []) as {
      participant_id: string;
      attended: boolean;
    }[]) {
      const curr = countsMap.get(r.participant_id) ?? {
        registered: 0,
        attended: 0,
      };
      curr.registered += 1;
      if (r.attended) curr.attended += 1;
      countsMap.set(r.participant_id, curr);
    }
  }

  const initialParticipants: ParticipantListItem[] = list.map((p) => {
    const counts = countsMap.get(p.id) ?? { registered: 0, attended: 0 };
    return {
      ...p,
      eventsRegistered: counts.registered,
      eventsAttended: counts.attended,
    };
  });

  return (
    <ParticipantsSearchClient
      initialParticipants={initialParticipants}
      role={member.role}
    />
  );
}
