import { notFound } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { requireActiveMember } from "@/lib/auth/session";
import { getServerBackendContext } from "@/lib/aws/server";
import { getEventRoster } from "@/lib/data/club-queries";
import { computeEventAnalytics } from "@/lib/domain/analytics";
import {
  applyAggregatedRoundTotalsToRoster,
  computeMarksEligibility,
} from "@/lib/domain/marks";
import type {
  ConfidentialFileRecord,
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
import {
  captureRequestAuditMeta,
  logActivity,
} from "@/lib/audit/log-activity";
import { chunkForInQuery, withDbRetry } from "@/lib/utils/query-chunks";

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
  const { client: supabase } = await getServerBackendContext();
  const isSuperior = isSuperiorOrAbove(member.role);

  // Empty map prevents getEventRoster() from issuing a duplicate members scan;
  // real names are resolved once from the single members query below.
  const emptyMemberNames = new Map<string, string>();

  // Throttle database concurrency into small sequential batches (max 3 queries
  // at once) so Amplify Gen 3 Postgres branch connections are never saturated.
  const [eventRes, membersRes] = await Promise.all([
    withDbRetry(async () =>
      supabase
        .from("events")
        .select("*")
        .eq("id", id)
        .maybeSingle<EventRecord>()
    ),
    withDbRetry(async () =>
      supabase
        .from("members")
        .select("id, full_name, email, role, department")
        .eq("is_active", true)
        .neq("role", "super_admin")
        .order("full_name", { ascending: true })
    ),
  ]);

  const event = eventRes.data;
  if (!event) {
    notFound();
  }

  const defaultMaxMarks = Number(event.default_max_marks);
  const { roster: rawRosterPre, logs: rawLogs } = await getEventRoster(
    supabase,
    id,
    member.role,
    defaultMaxMarks,
    emptyMemberNames
  );

  const [sessionsRes, volRes, sessAttRes] = await Promise.all([
    withDbRetry(async () =>
      supabase
        .from("event_sessions")
        .select("*")
        .eq("event_id", id)
        .order("session_order", { ascending: true })
        .order("created_at", { ascending: true })
    ),
    withDbRetry(async () =>
      supabase
        .from("event_volunteers")
        .select("id, event_id, member_id, can_mark_attendance, added_by, created_at")
        .eq("event_id", id)
        .order("created_at", { ascending: true })
    ),
    withDbRetry(async () =>
      supabase.from("session_attendance").select("*").eq("event_id", id)
    ),
  ]);

  const [roundsRes, roundMarksRes, filesRes] = await Promise.all([
    withDbRetry(async () =>
      supabase
        .from("event_rounds")
        .select("*")
        .eq("event_id", id)
        .order("round_order", { ascending: true })
        .order("created_at", { ascending: true })
    ),
    isSuperior
      ? withDbRetry(async () =>
          supabase.from("round_marks").select("*").eq("event_id", id)
        )
      : Promise.resolve({ data: [], error: null }),
    isSuperior
      ? withDbRetry(async () =>
          supabase
            .from("files")
            .select("*")
            .order("created_at", { ascending: false })
        )
      : Promise.resolve({ data: [], error: null }),
  ]);

  // Capture request headers during the active request and defer audit write
  // with Next.js 15 after() so Lambda finishes the write after sending the response.
  const requestMeta = await captureRequestAuditMeta();
  after(() =>
    logActivity({
      supabase,
      actor: member,
      action: "event.viewed",
      targetType: "event",
      targetId: event.id,
      targetLabel: event.name,
      dedupeWindowSeconds: 60,
      requestMeta,
    })
  );

  let availableMembers: Pick<
    MemberRecord,
    "id" | "full_name" | "email" | "role" | "department"
  >[] = [];
  if (!membersRes.error && membersRes.data) {
    availableMembers = membersRes.data as typeof availableMembers;
  }
  const memberLookup = new Map(availableMembers.map((m) => [m.id, m]));
  const memberNameMap = new Map(
    availableMembers.map((m) => [m.id, m.full_name.trim() || m.email])
  );

  // Backfill event default_max_marks and resolved member names from single fetch.
  const rawRoster = rawRosterPre.map((row) => ({
    ...row,
    max_marks: row.mark_id === null ? defaultMaxMarks : row.max_marks,
    marked_by_name: row.marked_by
      ? (memberNameMap.get(row.marked_by) ?? "Club Member")
      : null,
  }));
  const logs = rawLogs.map((log) => ({
    ...log,
    changedByName: memberNameMap.get(log.changed_by) ?? "Club Member",
  }));

  // Resolve file event names using only referenced event IDs.
  const rawFiles = ((filesRes.data ?? []) as ConfidentialFileRecord[]);
  const otherEventIds = Array.from(
    new Set(
      rawFiles
        .map((f) => f.event_id)
        .filter((evId): evId is string => Boolean(evId) && evId !== event.id)
    )
  );
  const eventNameMap = new Map<string, string>([[event.id, event.name]]);
  if (isSuperior && otherEventIds.length > 0) {
    for (const batch of chunkForInQuery(otherEventIds)) {
      const { data: extraEvents } = await withDbRetry(async () =>
        supabase.from("events").select("id, name").in("id", batch)
      );
      for (const ev of (extraEvents ?? []) as { id: string; name: string }[]) {
        eventNameMap.set(ev.id, ev.name);
      }
    }
  }
  const allFiles = rawFiles.map((file) => ({
    ...file,
    eventName: file.event_id ? (eventNameMap.get(file.event_id) ?? null) : null,
    uploadedByName: file.uploaded_by
      ? (memberNameMap.get(file.uploaded_by) ?? null)
      : null,
  }));

  const initialSessionAttendanceRaw = (sessAttRes.data ??
    []) as SessionAttendanceRecord[];

  const eligibility = computeMarksEligibility({
    eventMode: event.event_mode ?? "individual",
    roster: rawRoster,
    sessionAttendance: initialSessionAttendanceRaw,
  });

  const roster = rawRoster.map((row) => ({
    ...row,
    eligibleForMarks: eligibility.eligibleIds.has(row.registration_id),
    eligibilitySource:
      eligibility.sourceByRegId.get(row.registration_id) ?? null,
  }));

  const linkedFiles = allFiles.filter((file) => file.event_id === id);
  const vaultParticipantSheets = allFiles.filter(
    (file) => file.file_category === "participant_excel"
  );

  let volunteers: EventVolunteerViewItem[] = [];
  let initialRounds: EventRoundRecord[] = [];
  let initialRoundMarks: RoundMarkRecord[] = [];
  let initialSessions: EventSessionRecord[] = [];

  const initialSessionAttendance = initialSessionAttendanceRaw.map((rec) => {
    const marker = rec.marked_by ? memberLookup.get(rec.marked_by) : undefined;
    return {
      ...rec,
      marked_by_name: rec.marked_by
        ? marker?.full_name || marker?.email || "Member"
        : null,
    };
  });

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
    defaultMaxMarks,
  });

  const computedAnalytics = isSuperior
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
    isSuperior ||
    volunteers.some(
      (v) => v.member_id === member.id && v.can_mark_attendance
    );

  return (
    <EventWorkspaceClient
      initialEvent={event}
      initialRoster={roster}
      initialLogs={logs}
      initialAnalytics={computedAnalytics}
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
