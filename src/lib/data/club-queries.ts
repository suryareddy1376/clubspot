import type { BackendDataClient } from "@/lib/aws/server";
import { chunkForInQuery, withDbRetry } from "@/lib/utils/query-chunks";
import { normalizeRegNo } from "@/lib/validation/schemas";
import { isSuperiorOrAbove } from "@/lib/auth/roles";
import {
  computeOverallClubReport,
  type DepartmentBreakdownItem,
  type EventTrendPoint,
  type OverallClubReportData,
  type OverallDashboardSummary,
} from "@/lib/domain/analytics";
import { normalizeDepartment } from "@/lib/domain/departments";
import {
  aggregateParticipantEventScore,
  type RoundScoreBreakdownItem,
} from "@/lib/domain/marks";
import type {
  AttendanceLogRecord,
  ConfidentialFileRecord,
  EventMarkRow,
  EventMode,
  EventRecord,
  EventRosterRow,
  EventRoundRecord,
  EventStatus,
  MemberRecord,
  MemberRole,
  ParticipantRecord,
  RoundMarkRecord,
} from "@/lib/types/database";

export interface EventWithCounts extends EventRecord {
  registeredCount: number;
  attendedCount: number;
}

export interface ParticipantHistoryItem {
  registrationId: string;
  eventId: string;
  eventName: string;
  eventDate: string;
  venue: string;
  status: EventRecord["status"];
  attended: boolean;
  markedAt: string | null;
  marks: number | null;
  maxMarks: number | null;
  remarks: string | null;
  roundBreakdown: RoundScoreBreakdownItem[];
}

export interface AttendanceLogViewItem extends AttendanceLogRecord {
  participantName: string;
  participantRegNo: string;
  changedByName: string;
}

/** Fetches all non-archived events ordered newest first via v_events_with_counts. */
export async function listEventsWithCounts(
  supabase: BackendDataClient
): Promise<EventWithCounts[]> {
  const { data, error } = await supabase
    .from("v_events_with_counts")
    .select("*")
    .order("event_date", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  type EventCountViewRow = EventRecord & {
    registered_count?: number | string | null;
    attended_count?: number | string | null;
  };

  return ((data ?? []) as EventCountViewRow[]).map((row) => {
    const { registered_count, attended_count, ...event } = row;
    return {
      ...event,
      registeredCount: Number(registered_count ?? 0),
      attendedCount: Number(attended_count ?? 0),
    };
  });
}

/** Fetches the full registration roster for an event, including marks only for superiors. */
export async function getEventRoster(
  supabase: BackendDataClient,
  eventId: string,
  role: MemberRole,
  defaultMaxMarks: number,
  preloadedMemberNameMap?: ReadonlyMap<string, string>
): Promise<{
  roster: EventMarkRow[];
  logs: AttendanceLogViewItem[];
}> {
  // Max 2 concurrent queries inside getEventRoster to avoid saturating branch connections.
  const [regRes, logsRes] = await Promise.all([
    withDbRetry(async () =>
      supabase
        .from("registrations")
        .select(
          `
          id,
          participant_id,
          event_id,
          attended,
          team_name,
          marked_at,
          marked_by,
          participants!inner (
            id,
            reg_no,
            full_name,
            department,
            year_of_study,
            email,
            phone
          )
        `
        )
        .eq("event_id", eventId)
    ),
    withDbRetry(async () =>
      supabase
        .from("attendance_log")
        .select("*")
        .eq("event_id", eventId)
        .order("changed_at", { ascending: false })
        .limit(100)
    ),
  ]);

  const [membersRes, marksRes] = await Promise.all([
    preloadedMemberNameMap
      ? Promise.resolve({ data: null, error: null })
      : withDbRetry(async () =>
          supabase.from("members").select("id, full_name, email")
        ),
    isSuperiorOrAbove(role)
      ? withDbRetry(async () =>
          supabase
            .from("event_marks")
            .select(
              "id, registration_id, marks, max_marks, remarks, updated_at, registrations!inner(event_id)"
            )
            .eq("registrations.event_id", eventId)
        )
      : Promise.resolve({ data: [], error: null }),
  ]);

  const { data: regRows, error: regError } = regRes;
  if (regError) {
    throw new Error(regError.message);
  }
  if (marksRes.error) {
    throw new Error(marksRes.error.message);
  }

  const logsData = logsRes.data;

  const memberNameMap: ReadonlyMap<string, string> =
    preloadedMemberNameMap ??
    (() => {
      const map = new Map<string, string>();
      for (const m of (membersRes.data ?? []) as {
        id: string;
        full_name: string;
        email: string;
      }[]) {
        map.set(m.id, m.full_name.trim() || m.email);
      }
      return map;
    })();

  type RawRegJoin = {
    id: string;
    participant_id: string;
    event_id: string;
    attended: boolean;
    team_name?: string | null;
    marked_at: string | null;
    marked_by: string | null;
    participants:
      | {
          id: string;
          reg_no: string;
          full_name: string;
          department: string;
          year_of_study: string;
          email: string;
          phone: string;
        }
      | {
          id: string;
          reg_no: string;
          full_name: string;
          department: string;
          year_of_study: string;
          email: string;
          phone: string;
        }[];
  };

  const marksByReg = new Map<
    string,
    {
      id: string;
      marks: number;
      max_marks: number;
      remarks: string;
      updated_at: string;
    }
  >();

  const typedRegs = (regRows ?? []) as unknown as RawRegJoin[];

  if (isSuperiorOrAbove(role)) {
    for (const m of (marksRes.data ?? []) as {
      id: string;
      registration_id: string;
      marks: number;
      max_marks: number;
      remarks: string;
      updated_at: string;
    }[]) {
      marksByReg.set(m.registration_id, {
        id: m.id,
        marks: Number(m.marks),
        max_marks: Number(m.max_marks),
        remarks: m.remarks,
        updated_at: m.updated_at,
      });
    }
  }

  const participantLookup = new Map<
    string,
    { reg_no: string; full_name: string }
  >();

  const roster: EventMarkRow[] = typedRegs
    .map((row) => {
      const p = Array.isArray(row.participants)
        ? row.participants[0]
        : row.participants;
      if (!p) {
        return null;
      }
      participantLookup.set(p.id, {
        reg_no: p.reg_no,
        full_name: p.full_name,
      });

      const mark = isSuperiorOrAbove(role) ? marksByReg.get(row.id) : undefined;
      const baseRow: EventRosterRow = {
        registration_id: row.id,
        participant_id: row.participant_id,
        event_id: row.event_id,
        reg_no: p.reg_no,
        full_name: p.full_name,
        department: p.department,
        year_of_study: p.year_of_study,
        email: p.email,
        phone: p.phone,
        attended: row.attended,
        team_name: (row.team_name ?? "").trim(),
        marked_at: row.marked_at,
        marked_by: row.marked_by,
        marked_by_name: row.marked_by
          ? (memberNameMap.get(row.marked_by) ?? "Club Member")
          : null,
      };

      return {
        ...baseRow,
        mark_id: mark?.id ?? null,
        marks: mark ? mark.marks : null,
        max_marks: mark?.max_marks ?? defaultMaxMarks,
        remarks: mark?.remarks ?? "",
        mark_updated_at: mark?.updated_at ?? null,
      };
    })
    .filter((item): item is EventMarkRow => item !== null)
    .sort((a, b) => a.reg_no.localeCompare(b.reg_no));

  const logs: AttendanceLogViewItem[] = (
    (logsData ?? []) as AttendanceLogRecord[]
  ).map((log) => {
    const participant = participantLookup.get(log.participant_id);
    return {
      ...log,
      participantName: participant?.full_name ?? "Participant",
      participantRegNo: participant?.reg_no ?? "",
      changedByName: memberNameMap.get(log.changed_by) ?? "Club Member",
    };
  });

  return { roster, logs };
}

/** Fetches a participant's profile and event participation history. */
export async function getParticipantDetail(
  supabase: BackendDataClient,
  participantId: string,
  role: MemberRole
): Promise<{
  participant: ParticipantRecord | null;
  history: ParticipantHistoryItem[];
}> {
  const { data: participant, error } = await supabase
    .from("participants")
    .select("*")
    .eq("id", participantId)
    .maybeSingle<ParticipantRecord>();

  if (error) {
    throw new Error(error.message);
  }
  if (!participant) {
    return { participant: null, history: [] };
  }

  const { data: regs, error: regsError } = await supabase
    .from("registrations")
    .select(
      `
      id,
      event_id,
      attended,
      marked_at,
      events!inner (
        id,
        name,
        event_date,
        venue,
        status
      )
    `
    )
    .eq("participant_id", participantId);

  if (regsError) {
    throw new Error(regsError.message);
  }

  type RawHistoryJoin = {
    id: string;
    event_id: string;
    attended: boolean;
    marked_at: string | null;
    events:
      | {
          id: string;
          name: string;
          event_date: string;
          venue: string;
          status: EventRecord["status"];
        }
      | {
          id: string;
          name: string;
          event_date: string;
          venue: string;
          status: EventRecord["status"];
        }[];
  };

  const typedRegs = (regs ?? []) as unknown as RawHistoryJoin[];
  const marksMap = new Map<
    string,
    { marks: number; max_marks: number; remarks: string }
  >();
  const roundsByEvent = new Map<string, EventRoundRecord[]>();
  const roundMarksByReg = new Map<string, RoundMarkRecord[]>();

  if (isSuperiorOrAbove(role) && typedRegs.length > 0) {
    const regIds = typedRegs.map((r) => r.id);
    const eventIds = Array.from(new Set(typedRegs.map((r) => r.event_id)));
    for (const batch of chunkForInQuery(regIds)) {
      const { data: marks } = await withDbRetry(async () =>
        supabase
          .from("event_marks")
          .select("registration_id, marks, max_marks, remarks")
          .in("registration_id", batch)
      );

      for (const m of (marks ?? []) as {
        registration_id: string;
        marks: number;
        max_marks: number;
        remarks: string;
      }[]) {
        marksMap.set(m.registration_id, {
          marks: Number(m.marks),
          max_marks: Number(m.max_marks),
          remarks: m.remarks,
        });
      }
    }

    for (const batch of chunkForInQuery(eventIds)) {
      const roundsRes = await withDbRetry(async () =>
        supabase
          .from("event_rounds")
          .select("*")
          .in("event_id", batch)
          .order("round_order", { ascending: true })
          .order("created_at", { ascending: true })
      );

      if (!roundsRes.error && roundsRes.data) {
        for (const r of roundsRes.data as EventRoundRecord[]) {
          const list = roundsByEvent.get(r.event_id) ?? [];
          list.push(r);
          roundsByEvent.set(r.event_id, list);
        }
      }
    }

    for (const batch of chunkForInQuery(regIds)) {
      const roundMarksRes = await withDbRetry(async () =>
        supabase.from("round_marks").select("*").in("registration_id", batch)
      );

      if (!roundMarksRes.error && roundMarksRes.data) {
        for (const rm of roundMarksRes.data as RoundMarkRecord[]) {
          const list = roundMarksByReg.get(rm.registration_id) ?? [];
          list.push(rm);
          roundMarksByReg.set(rm.registration_id, list);
        }
      }
    }
  }

  const history: ParticipantHistoryItem[] = typedRegs
    .map((reg) => {
      const ev = Array.isArray(reg.events) ? reg.events[0] : reg.events;
      if (!ev) return null;
      const legacyMark = isSuperiorOrAbove(role) ? marksMap.get(reg.id) ?? null : null;
      const eventRounds = isSuperiorOrAbove(role)
        ? roundsByEvent.get(reg.event_id) ?? []
        : [];
      const regRoundMarks = isSuperiorOrAbove(role)
        ? roundMarksByReg.get(reg.id) ?? []
        : [];

      const aggregated = isSuperiorOrAbove(role)
        ? aggregateParticipantEventScore({
            rounds: eventRounds,
            roundMarksForRegistration: regRoundMarks,
            legacyMark: legacyMark
              ? { marks: legacyMark.marks, max_marks: legacyMark.max_marks }
              : null,
            defaultMaxMarks: 100,
          })
        : null;

      return {
        registrationId: reg.id,
        eventId: ev.id,
        eventName: ev.name,
        eventDate: ev.event_date,
        venue: ev.venue,
        status: ev.status,
        attended: reg.attended,
        markedAt: reg.marked_at,
        marks: aggregated ? aggregated.marks : null,
        maxMarks: aggregated ? aggregated.maxMarks : null,
        remarks: legacyMark ? legacyMark.remarks : null,
        roundBreakdown: aggregated ? aggregated.roundBreakdown : [],
      };
    })
    .filter((item): item is ParticipantHistoryItem => item !== null)
    .sort((a, b) => b.eventDate.localeCompare(a.eventDate));

  return { participant, history };
}

/** Lists confidential files for superiors with optional search and category filters. */
export async function listConfidentialFiles(
  supabase: BackendDataClient,
  filters?: { query?: string; category?: string; eventId?: string },
  preloadedLookups?: {
    memberNameMap?: ReadonlyMap<string, string>;
    eventNameMap?: ReadonlyMap<string, string>;
  }
): Promise<
  (ConfidentialFileRecord & {
    eventName: string | null;
    uploadedByName: string | null;
  })[]
> {
  let req = supabase
    .from("files")
    .select("*")
    .order("created_at", { ascending: false });

  if (filters?.query?.trim()) {
    req = req.ilike("display_name", `%${filters.query.trim()}%`);
  }
  if (filters?.category && filters.category !== "all") {
    req = req.eq("file_category", filters.category);
  }
  if (filters?.eventId && filters.eventId !== "all") {
    req = req.eq("event_id", filters.eventId);
  }

  const { data: filesData, error } = await req;
  if (error) {
    throw new Error(error.message);
  }

  const files = (filesData ?? []) as ConfidentialFileRecord[];
  if (files.length === 0) return [];

  const referencedEventIds = Array.from(
    new Set(
      files
        .map((f) => f.event_id)
        .filter((id): id is string => Boolean(id) && !preloadedLookups?.eventNameMap?.has(id!))
    )
  );
  const referencedMemberIds = Array.from(
    new Set(
      files
        .map((f) => f.uploaded_by)
        .filter(
          (id): id is string =>
            Boolean(id) && !preloadedLookups?.memberNameMap?.has(id!)
        )
    )
  );

  const eventMap = new Map<string, string>(preloadedLookups?.eventNameMap ?? []);
  for (const batch of chunkForInQuery(referencedEventIds)) {
    const eventsRes = await withDbRetry(async () =>
      supabase.from("events").select("id, name").in("id", batch)
    );
    for (const ev of (eventsRes.data ?? []) as { id: string; name: string }[]) {
      eventMap.set(ev.id, ev.name);
    }
  }

  const memberMap = new Map<string, string>(
    preloadedLookups?.memberNameMap ?? []
  );
  for (const batch of chunkForInQuery(referencedMemberIds)) {
    const membersRes = await withDbRetry(async () =>
      supabase
        .from("members")
        .select("id, full_name, email")
        .in("id", batch)
    );
    for (const m of (membersRes.data ?? []) as {
      id: string;
      full_name: string;
      email: string;
    }[]) {
      memberMap.set(m.id, m.full_name.trim() || m.email);
    }
  }

  return files.map((file) => ({
    ...file,
    eventName: file.event_id ? (eventMap.get(file.event_id) ?? null) : null,
    uploadedByName: file.uploaded_by
      ? (memberMap.get(file.uploaded_by) ?? null)
      : null,
  }));
}

/** Lists visible club accounts, excluding Super Admin records. */
export async function listClubMembers(
  supabase: BackendDataClient,
  includeInactive: boolean,
  viewerRole: MemberRole = "member",
  viewerId?: string
): Promise<MemberRecord[]> {
  void viewerRole;
  void viewerId;

  let query = supabase
    .from("members")
    .select("*")
    .order("role", { ascending: false })
    .order("full_name", { ascending: true });

  query = query.neq("role", "super_admin");

  if (!includeInactive) {
    query = query.eq("is_active", true);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(error.message);
  }
  return (data ?? []) as MemberRecord[];
}

/** Fetches club-wide dashboard metrics aggregated in SQL (avoids full-table scans & 1k row caps). */
export async function getOverallDashboardSummary(
  supabase: BackendDataClient
): Promise<OverallDashboardSummary> {
  const { data, error } = await supabase.rpc("get_overall_dashboard_summary");
  if (error) {
    throw new Error(error.message);
  }

  type RawDashboardRpc = {
    total_participants?: number;
    total_events?: number;
    completed_events?: number;
    ongoing_events?: number;
    upcoming_events?: number;
    repeat_attended_participants?: number;
    repeat_attended_rate?: number;
    repeat_registered_participants?: number;
    repeat_registered_rate?: number;
    total_registrations?: number;
    total_attended?: number;
    overall_attendance_rate?: number;
    event_trend?: EventTrendPoint[];
    department_split?: {
      department: string;
      registered: number;
      attended: number;
    }[];
  };

  const raw = (data ?? {}) as RawDashboardRpc;

  // Merge any legacy department aliases using the canonical normalizer.
  const deptCounts = new Map<string, { registered: number; attended: number }>();
  for (const row of raw.department_split ?? []) {
    const dept = normalizeDepartment(row.department) || "Unspecified";
    const entry = deptCounts.get(dept) ?? { registered: 0, attended: 0 };
    entry.registered += Number(row.registered ?? 0);
    entry.attended += Number(row.attended ?? 0);
    deptCounts.set(dept, entry);
  }

  const departmentSplit: DepartmentBreakdownItem[] = Array.from(
    deptCounts.entries()
  )
    .map(([department, counts]) => ({
      department,
      registered: counts.registered,
      attended: counts.attended,
      attendanceRate:
        counts.registered > 0
          ? Math.round((counts.attended / counts.registered) * 1000) / 10
          : 0,
    }))
    .sort(
      (a, b) =>
        b.registered - a.registered || a.department.localeCompare(b.department)
    );

  const eventTrend: EventTrendPoint[] = (raw.event_trend ?? []).map((ev) => ({
    eventId: ev.eventId,
    eventName: ev.eventName,
    eventDate: ev.eventDate,
    status: ev.status,
    registeredCount: Number(ev.registeredCount ?? 0),
    attendedCount: Number(ev.attendedCount ?? 0),
    attendanceRate: Number(ev.attendanceRate ?? 0),
  }));

  const repeatAttendedParticipants = Number(
    raw.repeat_attended_participants ?? 0
  );
  const repeatAttendedRate = Number(raw.repeat_attended_rate ?? 0);

  return {
    totalParticipants: Number(raw.total_participants ?? 0),
    totalEvents: Number(raw.total_events ?? 0),
    completedEvents: Number(raw.completed_events ?? 0),
    ongoingEvents: Number(raw.ongoing_events ?? 0),
    upcomingEvents: Number(raw.upcoming_events ?? 0),
    repeatParticipants: repeatAttendedParticipants,
    repeatParticipantRate: repeatAttendedRate,
    repeatAttendedParticipants,
    repeatAttendedRate,
    repeatRegisteredParticipants: Number(
      raw.repeat_registered_participants ?? 0
    ),
    repeatRegisteredRate: Number(raw.repeat_registered_rate ?? 0),
    totalRegistrations: Number(raw.total_registrations ?? 0),
    totalAttended: Number(raw.total_attended ?? 0),
    overallAttendanceRate: Number(raw.overall_attendance_rate ?? 0),
    eventTrend,
    departmentSplit,
  };
}

/** Fetches the enriched dataset for the downloadable overall club Excel report. */
export async function getOverallClubReportData(
  supabase: BackendDataClient
): Promise<OverallClubReportData> {
  // Throttle report queries into small batches (max 3 concurrent connections).
  const [participantsRes, eventsRes] = await Promise.all([
    withDbRetry(async () =>
      supabase
        .from("participants")
        .select("id, reg_no, full_name, department, year_of_study, email, phone")
    ),
    withDbRetry(async () =>
      supabase
        .from("events")
        .select("id, name, event_date, venue, status, event_mode, default_max_marks")
        .is("archived_at", null)
    ),
  ]);
  const [registrationsRes, sessionsRes] = await Promise.all([
    withDbRetry(async () =>
      supabase
        .from("registrations")
        .select("id, participant_id, event_id, attended, team_name")
    ),
    withDbRetry(async () =>
      supabase.from("event_sessions").select("id, event_id")
    ),
  ]);
  const [roundsRes, eventMarksRes, roundMarksRes] = await Promise.all([
    withDbRetry(async () =>
      supabase
        .from("event_rounds")
        .select("*")
        .order("round_order", { ascending: true })
    ),
    withDbRetry(async () =>
      supabase
        .from("event_marks")
        .select("registration_id, marks, max_marks")
    ),
    withDbRetry(async () => supabase.from("round_marks").select("*")),
  ]);

  if (participantsRes.error) throw new Error(participantsRes.error.message);
  if (eventsRes.error) throw new Error(eventsRes.error.message);
  if (registrationsRes.error) throw new Error(registrationsRes.error.message);
  if (sessionsRes.error) throw new Error(sessionsRes.error.message);
  if (roundsRes.error) throw new Error(roundsRes.error.message);
  if (eventMarksRes.error) throw new Error(eventMarksRes.error.message);
  if (roundMarksRes.error) throw new Error(roundMarksRes.error.message);

  return computeOverallClubReport({
    participants: (participantsRes.data ?? []) as {
      id: string;
      reg_no: string;
      full_name: string;
      department: string;
      year_of_study: string;
      email: string;
      phone: string;
    }[],
    events: (eventsRes.data ?? []) as {
      id: string;
      name: string;
      event_date: string;
      venue: string;
      status: EventStatus;
      event_mode?: EventMode | null;
      default_max_marks: number;
    }[],
    registrations: (registrationsRes.data ?? []) as {
      id: string;
      participant_id: string;
      event_id: string;
      attended: boolean;
      team_name?: string | null;
    }[],
    sessions: (sessionsRes.data ?? []) as { id: string; event_id: string }[],
    rounds: (roundsRes.data ?? []) as EventRoundRecord[],
    eventMarks: (eventMarksRes.data ?? []) as {
      registration_id: string;
      marks: number;
      max_marks: number;
    }[],
    roundMarks: (roundMarksRes.data ?? []) as RoundMarkRecord[],
  });
}

export interface MemberAttendanceEventItem {
  eventId: string;
  eventName: string;
  eventDate: string;
  attended: boolean;
}

export interface MemberAttendanceStats {
  participantId: string | null;
  regNo: string;
  registeredCount: number;
  attendedCount: number;
  history: MemberAttendanceEventItem[];
}

/**
 * Resolves multi-event attendance history by matching member emails or
 * registration numbers inferred from institutional email addresses.
 */
export function extractRegNoFromEmail(email: string): string | null {
  const match = email.trim().match(/^(\d{6,})@klu\.ac\.in$/i);
  return match?.[1] ? normalizeRegNo(match[1]) : null;
}

export async function getMemberAttendanceStatsMap(
  supabase: BackendDataClient,
  emails: string[]
): Promise<Map<string, MemberAttendanceStats>> {
  const result = new Map<string, MemberAttendanceStats>();
  const normalizedEmails = Array.from(
    new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean))
  );
  if (normalizedEmails.length === 0) return result;

  const emailByRegNo = new Map<string, string[]>();
  for (const email of normalizedEmails) {
    const regNo = extractRegNoFromEmail(email);
    if (!regNo) continue;
    const matches = emailByRegNo.get(regNo) ?? [];
    matches.push(email);
    emailByRegNo.set(regNo, matches);
  }

  for (const email of normalizedEmails) {
    result.set(email, {
      participantId: null,
      regNo: extractRegNoFromEmail(email) ?? "",
      registeredCount: 0,
      attendedCount: 0,
      history: [],
    });
  }

  const regNos = Array.from(emailByRegNo.keys());
  const participantsById = new Map<
    string,
    { id: string; reg_no: string; email: string }
  >();
  for (const batch of chunkForInQuery(normalizedEmails)) {
    const byEmailRes = await withDbRetry(async () =>
      supabase.from("participants").select("id, reg_no, email").in("email", batch)
    );
    if (byEmailRes.error) {
      throw new Error(byEmailRes.error.message);
    }
    for (const p of (byEmailRes.data ?? []) as {
      id: string;
      reg_no: string;
      email: string;
    }[]) {
      participantsById.set(p.id, p);
    }
  }
  for (const batch of chunkForInQuery(regNos)) {
    const byRegRes = await withDbRetry(async () =>
      supabase
        .from("participants")
        .select("id, reg_no, email")
        .in("reg_no", batch)
    );
    if (byRegRes.error) {
      throw new Error(byRegRes.error.message);
    }
    for (const p of (byRegRes.data ?? []) as {
      id: string;
      reg_no: string;
      email: string;
    }[]) {
      participantsById.set(p.id, p);
    }
  }
  const participants = Array.from(participantsById.values());

  const matchedByParticipantId = new Map<
    string,
    { emailKeys: string[] }
  >();
  const emailSet = new Set(normalizedEmails);

  for (const p of (participants ?? []) as {
    id: string;
    reg_no: string;
    email: string;
  }[]) {
    const emailLower = (p.email ?? "").trim().toLowerCase();
    const emailKeys = emailSet.has(emailLower)
      ? [emailLower]
      : emailByRegNo.get(normalizeRegNo(p.reg_no)) ?? [];
    if (emailKeys.length === 0) continue;

    matchedByParticipantId.set(p.id, { emailKeys });
    for (const emailKey of emailKeys) {
      const stats = result.get(emailKey);
      if (stats) {
        stats.participantId = p.id;
        stats.regNo = p.reg_no;
      }
    }
  }

  if (matchedByParticipantId.size === 0) return result;

  const participantIds = Array.from(matchedByParticipantId.keys());
  type RawReg = {
    participant_id: string;
    attended: boolean;
    events:
      | { id: string; name: string; event_date: string }
      | { id: string; name: string; event_date: string }[]
      | null;
  };
  const allRegs: RawReg[] = [];
  for (const batch of chunkForInQuery(participantIds)) {
    const { data: regs, error: registrationsError } = await withDbRetry(
      async () =>
        supabase
          .from("registrations")
          .select("participant_id, attended, events ( id, name, event_date )")
          .in("participant_id", batch)
    );
    if (registrationsError) {
      throw new Error(registrationsError.message);
    }
    allRegs.push(...((regs ?? []) as unknown as RawReg[]));
  }

  for (const reg of allRegs) {
    const match = matchedByParticipantId.get(reg.participant_id);
    const ev = Array.isArray(reg.events) ? reg.events[0] : reg.events;
    if (!match || !ev) continue;

    for (const emailKey of match.emailKeys) {
      const entry = result.get(emailKey);
      if (!entry) continue;

      entry.registeredCount += 1;
      if (reg.attended) entry.attendedCount += 1;
      entry.history.push({
        eventId: ev.id,
        eventName: ev.name,
        eventDate: ev.event_date,
        attended: reg.attended,
      });
    }
  }

  for (const stats of result.values()) {
    stats.history.sort((a, b) => b.eventDate.localeCompare(a.eventDate));
  }

  return result;
}

export interface MemberVolunteeredEventItem {
  eventId: string;
  eventName: string;
  eventDate: string;
  roles: string[];
}

export interface MemberVolunteeringStats {
  memberId: string;
  volunteeredCount: number;
  events: MemberVolunteeredEventItem[];
}

/** Computes which events each club member has volunteered in (created or marked attendance). */
export async function getMemberVolunteeringStatsMap(
  supabase: BackendDataClient,
  memberIds: string[]
): Promise<Map<string, MemberVolunteeringStats>> {
  const result = new Map<string, MemberVolunteeringStats>();
  const uniqueIds = Array.from(new Set(memberIds.filter(Boolean)));
  if (uniqueIds.length === 0) return result;

  for (const memberId of uniqueIds) {
    result.set(memberId, {
      memberId,
      volunteeredCount: 0,
      events: [],
    });
  }

  const { data: eventsData, error: eventsError } = await withDbRetry(async () =>
    supabase
      .from("events")
      .select("id, name, event_date, created_by")
      .is("archived_at", null)
  );
  if (eventsError) throw new Error(eventsError.message);

  const logsRows: { event_id: string; changed_by: string | null }[] = [];
  for (const batch of chunkForInQuery(uniqueIds)) {
    const { data: logsData, error: logsError } = await withDbRetry(async () =>
      supabase
        .from("attendance_log")
        .select("event_id, changed_by")
        .in("changed_by", batch)
    );
    if (logsError) throw new Error(logsError.message);
    logsRows.push(
      ...((logsData ?? []) as { event_id: string; changed_by: string | null }[])
    );
  }

  const volunteerRows: {
    event_id: string;
    member_id: string;
    can_mark_attendance: boolean;
  }[] = [];
  for (const batch of chunkForInQuery(uniqueIds)) {
    const volunteersRes = await withDbRetry(async () =>
      supabase
        .from("event_volunteers")
        .select("event_id, member_id, can_mark_attendance")
        .in("member_id", batch)
    );
    if (volunteersRes && !volunteersRes.error && volunteersRes.data) {
      volunteerRows.push(
        ...(volunteersRes.data as {
          event_id: string;
          member_id: string;
          can_mark_attendance: boolean;
        }[])
      );
    }
  }

  const eventMap = new Map<
    string,
    { id: string; name: string; event_date: string; created_by: string | null }
  >();
  for (const ev of (eventsData ?? []) as {
    id: string;
    name: string;
    event_date: string;
    created_by: string | null;
  }[]) {
    eventMap.set(ev.id, ev);
  }

  const memberEvents = new Map<string, Map<string, Set<string>>>();
  const addRole = (memberId: string | null, eventId: string, roleLabel: string) => {
    if (!memberId || !result.has(memberId) || !eventMap.has(eventId)) return;
    let byEvent = memberEvents.get(memberId);
    if (!byEvent) {
      byEvent = new Map();
      memberEvents.set(memberId, byEvent);
    }
    let roles = byEvent.get(eventId);
    if (!roles) {
      roles = new Set();
      byEvent.set(eventId, roles);
    }
    roles.add(roleLabel);
  };

  for (const ev of eventMap.values()) {
    addRole(ev.created_by, ev.id, "Created event");
  }

  for (const log of logsRows) {
    addRole(log.changed_by, log.event_id, "Marked attendance");
  }

  for (const v of volunteerRows) {
    addRole(
      v.member_id,
      v.event_id,
      v.can_mark_attendance ? "Attendance volunteer" : "Volunteer"
    );
  }

  for (const [memberId, byEvent] of memberEvents.entries()) {
    const items: MemberVolunteeredEventItem[] = [];
    for (const [eventId, roles] of byEvent.entries()) {
      const ev = eventMap.get(eventId);
      if (!ev) continue;
      items.push({
        eventId: ev.id,
        eventName: ev.name,
        eventDate: ev.event_date,
        roles: Array.from(roles),
      });
    }
    items.sort((a, b) => b.eventDate.localeCompare(a.eventDate));
    result.set(memberId, {
      memberId,
      volunteeredCount: items.length,
      events: items,
    });
  }

  return result;
}
