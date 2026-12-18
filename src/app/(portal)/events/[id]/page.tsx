import { notFound } from "next/navigation";
import { z } from "zod";
import { requireActiveMember } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getEventRoster, listConfidentialFiles } from "@/lib/data/club-queries";
import { computeEventAnalytics } from "@/lib/domain/analytics";
import {
  applyAggregatedRoundTotalsToRoster,
  computeMarksEligibility,
} from "@/lib/domain/marks";
import type {
  EventRecord,
  EventRoundRecord,
  EventSessionRecord,
  EventVolunteerViewItem,
  MemberRecord,
  RoundMarkRecord,
  SessionAttendanceRecord,
} from "@/lib/types/database";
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

  // Non-blocking audit log so it never delays page render
  void logActivity({
    supabase,
    actor: member,
    action: "event.viewed",
    targetType: "event",
    targetId: event.id,
    targetLabel: event.name,
    dedupeWindowSeconds: 60,
  });

  // Single parallel batch for all independent event queries (session_attendance is lazy-loaded on demand)
  const [
    { roster: rawRoster, logs },
    allFiles,
    volRes,
    membersRes,
    roundsRes,
    roundMarksRes,
    sessionsRes,
    sessAttRes,
  ] = await Promise.all([
    getEventRoster(supabase, id, member.role, Number(event.default_max_marks)),
    isSuperiorOrAbove(member.role)
      ? listConfidentialFiles(supabase)
      : Promise.resolve([]),
    supabase
      .from("event_volunteers")
      .select("id, event_id, member_id, can_mark_attendance, added_by, created_at")
      .eq("event_id", id)
      .order("created_at", { ascending: true }),
    supabase
      .from("members")
      .select("id, full_name, email, role, department")
      .eq("is_active", true)
      .neq("role", "super_admin")
      .order("full_name", { ascending: true }),
    supabase
      .from("event_rounds")
      .select("*")
      .eq("event_id", id)
      .order("round_order", { ascending: true })
      .order("created_at", { ascending: true }),
    isSuperiorOrAbove(member.role)
      ? supabase.from("round_marks").select("*").eq("event_id", id)
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from("event_sessions")
      .select("*")
      .eq("event_id", id)
      .order("session_order", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("session_attendance")
      .select("registration_id, attended")
      .eq("event_id", id)
      .eq("attended", true),
  ]);

  const eligibility = computeMarksEligibility({
    eventMode: event.event_mode ?? "individual",
    roster: rawRoster,
    sessionAttendance: (sessAttRes.data ?? []) as {
      registration_id: string;
      attended: boolean;
    }[],
  });

  const roster = rawRoster.map((row) => ({
    ...row,
    eligibleForMarks: eligibility.eligibleIds.has(row.registration_id),
    eligibilitySource:
      eligibility.sourceByRegId.get(row.registration_id) ?? null,
  }));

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

  let volunteers: EventVolunteerViewItem[] = [];
  let availableMembers: Pick<
    MemberRecord,
    "id" | "full_name" | "email" | "role" | "department"
  >[] = [];
  let initialRounds: EventRoundRecord[] = [];
  let initialRoundMarks: RoundMarkRecord[] = [];
  let initialSessions: EventSessionRecord[] = [];
  const initialSessionAttendance: SessionAttendanceRecord[] = [];

  if (!membersRes.error && membersRes.data) {
    availableMembers = membersRes.data as typeof availableMembers;
  }
  const memberLookup = new Map(availableMembers.map((m) => [m.id, m]));

  if (!volRes.error && volRes.data) {
    volunteers = volRes.data.map((r) => {
      const m = memberLookup.get(r.member_id as string);
      return {
        id: r.id as string,
        event_id: r.event_id as string,
        member_id: r.member_id as string,
        can_mark_attendance: Boolean(r.can_mark_attendance),
        added_by: (r.added_by as string | null) ?? null,
        created_at: r.created_at as string,
        member_name: m?.full_name || m?.email || "Club Member",
        member_email: m?.email || "",
        member_role: m?.role ?? "member",
        member_department: m?.department || "",
      };
    });
  }

  if (!roundsRes.error && roundsRes.data) {
    initialRounds = roundsRes.data as EventRoundRecord[];
  }
  if (!roundMarksRes.error && roundMarksRes.data) {
    initialRoundMarks = roundMarksRes.data as RoundMarkRecord[];
  }
  if (!sessionsRes.error && sessionsRes.data) {
    initialSessions = sessionsRes.data as EventSessionRecord[];
  }

  const aggregatedRosterForAnalytics = applyAggregatedRoundTotalsToRoster({
    roster,
    rounds: initialRounds,
    roundMarks: initialRoundMarks,
    defaultMaxMarks: Number(event.default_max_marks),
  });

  const computedAnalytics = isSuperiorOrAbove(member.role)
    ? computeEventAnalytics(
        aggregatedRosterForAnalytics.map((r) => ({
          department: r.department,
          attended: r.attended,
          marks: r.marks,
          maxMarks: r.max_marks,
        }))
      )
    : null;

  const canMarkAttendance =
    isSuperiorOrAbove(member.role) ||
    volunteers.some(
      (v) => v.member_id === member.id && v.can_mark_attendance
    );

  return (
    <EventWorkspaceClient
      initialEvent={event}
      initialRoster={roster}
      initialLogs={logs}
      initialAnalytics={computedAnalytics ?? analytics}
      currentMember={member}
      linkedFiles={linkedFiles}
      vaultParticipantSheets={vaultParticipantSheets}
      initialVolunteers={volunteers}
      availableMembers={availableMembers}
      initialRounds={initialRounds}
      initialRoundMarks={initialRoundMarks}
      initialSessions={initialSessions}
      initialSessionAttendance={initialSessionAttendance}
      initialCanMarkAttendance={canMarkAttendance}
    />
  );
}
