import { notFound } from "next/navigation";
import { z } from "zod";
import { requireActiveMember } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getEventRoster, listConfidentialFiles } from "@/lib/data/club-queries";
import { computeEventAnalytics } from "@/lib/domain/analytics";
import type { EventRecord } from "@/lib/types/database";
import { EventWorkspaceClient } from "@/components/events/EventWorkspaceClient";
import { isSuperiorOrAbove } from "@/lib/auth/roles";
import { logActivity } from "@/lib/audit/log-activity";

export const dynamic = "force-dynamic";

export default async function EventDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) {
    notFound();
  }

  const member = await requireActiveMember();
  const supabase = await createSupabaseServerClient();

  const { data: event } = await supabase
    .from("events")
    .select("*")
    .eq("id", id)
    .maybeSingle<EventRecord>();

  if (!event) {
    notFound();
  }

  await logActivity({
    supabase,
    actor: member,
    action: "event.viewed",
    targetType: "event",
    targetId: event.id,
    targetLabel: event.name,
    dedupeWindowSeconds: 60,
  });

  const [{ roster, logs }, allFiles] = await Promise.all([
    getEventRoster(supabase, id, member.role, Number(event.default_max_marks)),
    isSuperiorOrAbove(member.role)
      ? listConfidentialFiles(supabase)
      : Promise.resolve([]),
  ]);

  const analytics =
    isSuperiorOrAbove(member.role)
      ? computeEventAnalytics(
          roster.map((r) => ({
            department: r.department,
            attended: r.attended,
            marks: r.marks,
            maxMarks: r.max_marks,
          }))
        )
      : null;

  const linkedFiles = allFiles.filter((file) => file.event_id === id);
  const vaultParticipantSheets = allFiles.filter(
    (file) => file.file_category === "participant_excel"
  );

  return (
    <EventWorkspaceClient
      initialEvent={event}
      initialRoster={roster}
      initialLogs={logs}
      initialAnalytics={analytics}
      currentMember={member}
      linkedFiles={linkedFiles}
      vaultParticipantSheets={vaultParticipantSheets}
    />
  );
}
