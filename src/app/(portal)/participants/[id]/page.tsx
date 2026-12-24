import { notFound } from "next/navigation";
import { z } from "zod";
import { requireActiveMember } from "@/lib/auth/session";
import { getServerBackendContext } from "@/lib/aws/server";
import { getParticipantDetail } from "@/lib/data/club-queries";
import { ParticipantDetailClient } from "@/components/participants/ParticipantDetailClient";

export const dynamic = "force-dynamic";

export default async function ParticipantDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) {
    notFound();
  }

  const member = await requireActiveMember();
  const { client: supabase } = await getServerBackendContext();
  const detail = await getParticipantDetail(supabase, id, member.role);

  if (!detail.participant) {
    notFound();
  }

  return (
    <ParticipantDetailClient
      initialParticipant={detail.participant}
      history={detail.history}
      role={member.role}
    />
  );
}
