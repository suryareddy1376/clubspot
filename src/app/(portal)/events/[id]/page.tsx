import { notFound } from "next/navigation";
import { z } from "zod";
import { requireActiveMember } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getEventRoster, listConfidentialFiles } from "@/lib/data/club-queries";
import { computeEventAnalytics } from "@/lib/domain/analytics";
import type { ConfidentialFileRecord, EventRecord } from "@/lib/types/database";
import { EventWorkspaceClient } from "@/components/events/EventWorkspaceClient";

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

  const { roster, logs } = await getEventRoster(
    supabase,
    id,
    member.role,
    Number(event.default_max_marks)
  );

  const analytics =
    member.role === "superior"
      ? computeEventAnalytics(
          roster.map((r) => ({
            department: r.department,
            attended: r.attended,
            marks: r.marks,
            maxMarks: r.max_marks,
          }))
        )
      : null;

  let linkedFiles: ConfidentialFileRecord[] = [];
  let vaultParticipantSheets: ConfidentialFileRecord[] = [];
  if (member.role === "superior") {
    const allFiles = await listConfidentialFiles(supabase);
    linkedFiles = allFiles.filter((file) => file.event_id === id);
    vaultParticipantSheets = allFiles.filter(
      (file) => file.file_category === "participant_excel"
    );
  }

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
