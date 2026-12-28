import type {
  EventMode,
  EventRoundRecord,
  EventStatus,
  RoundMarkRecord,
} from "@/lib/types/database";
import { normalizeDepartment } from "@/lib/domain/departments";
import { aggregateParticipantEventScore } from "@/lib/domain/marks";

export interface DepartmentBreakdownItem {
  department: string;
  registered: number;
  attended: number;
  attendanceRate: number;
}

export interface MarksBandItem {
  label: string;
  count: number;
}

export interface EventAnalyticsSummary {
  registeredCount: number;
  attendedCount: number;
  absentCount: number;
  attendanceRate: number;
  departmentSplit: DepartmentBreakdownItem[];
  marksSummary: {
    gradedCount: number;
    pendingGradeCount: number;
    averageMarks: number | null;
    averagePercent: number | null;
    highestMarks: number | null;
    lowestMarks: number | null;
    bands: MarksBandItem[];
  };
}

export interface EventTrendPoint {
  eventId: string;
  eventName: string;
  eventDate: string;
  status: EventStatus;
  registeredCount: number;
  attendedCount: number;
  attendanceRate: number;
}

export interface OverallDashboardSummary {
  totalParticipants: number;
  totalEvents: number;
  completedEvents: number;
  ongoingEvents: number;
  upcomingEvents: number;
  repeatParticipants: number;
  repeatParticipantRate: number;
  repeatAttendedParticipants: number;
  repeatAttendedRate: number;
  repeatRegisteredParticipants?: number;
  repeatRegisteredRate?: number;
  totalRegistrations: number;
  totalAttended: number;
  overallAttendanceRate: number;
  eventTrend: EventTrendPoint[];
  departmentSplit: DepartmentBreakdownItem[];
}

export interface EventAnalyticsInputRow {
  department: string;
  attended: boolean;
  marks: number | null;
  maxMarks: number | null;
}

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Computes event dashboard statistics from registration and mark rows. */
export function computeEventAnalytics(
  rows: readonly EventAnalyticsInputRow[]
): EventAnalyticsSummary {
  const registeredCount = rows.length;
  let attendedCount = 0;

  const deptMap = new Map<string, { registered: number; attended: number }>();
  const gradedMarks: number[] = [];
  const gradedPercentages: number[] = [];

  let bandExcellent = 0; // >= 80%
  let bandGood = 0; // 60% - 79.99%
  let bandFair = 0; // 40% - 59.99%
  let bandNeedsSupport = 0; // < 40%

  for (const row of rows) {
    const dept = normalizeDepartment(row.department) || "Unspecified";
    const current = deptMap.get(dept) ?? { registered: 0, attended: 0 };
    current.registered += 1;

    if (row.attended) {
      attendedCount += 1;
      current.attended += 1;
    }

    deptMap.set(dept, current);

    if (row.marks !== null && row.maxMarks !== null && row.maxMarks > 0) {
      gradedMarks.push(row.marks);
      const pct = (row.marks / row.maxMarks) * 100;
      gradedPercentages.push(pct);

      if (pct >= 80) bandExcellent += 1;
      else if (pct >= 60) bandGood += 1;
      else if (pct >= 40) bandFair += 1;
      else bandNeedsSupport += 1;
    }
  }

  const departmentSplit: DepartmentBreakdownItem[] = Array.from(deptMap.entries())
    .map(([department, counts]) => ({
      department,
      registered: counts.registered,
      attended: counts.attended,
      attendanceRate:
        counts.registered > 0
          ? roundOneDecimal((counts.attended / counts.registered) * 100)
          : 0,
    }))
    .sort((a, b) => b.registered - a.registered || a.department.localeCompare(b.department));

  const gradedCount = gradedMarks.length;
  const averageMarks =
    gradedCount > 0
      ? roundOneDecimal(gradedMarks.reduce((acc, m) => acc + m, 0) / gradedCount)
      : null;
  const averagePercent =
    gradedCount > 0
      ? roundOneDecimal(
          gradedPercentages.reduce((acc, p) => acc + p, 0) / gradedCount
        )
      : null;
  const highestMarks = gradedCount > 0 ? Math.max(...gradedMarks) : null;
  const lowestMarks = gradedCount > 0 ? Math.min(...gradedMarks) : null;

  return {
    registeredCount,
    attendedCount,
    absentCount: Math.max(registeredCount - attendedCount, 0),
    attendanceRate:
      registeredCount > 0
        ? roundOneDecimal((attendedCount / registeredCount) * 100)
        : 0,
    departmentSplit,
    marksSummary: {
      gradedCount,
      pendingGradeCount: Math.max(attendedCount - gradedCount, 0),
      averageMarks,
      averagePercent,
      highestMarks,
      lowestMarks,
      bands: [
        { label: "80% to 100%", count: bandExcellent },
        { label: "60% to 79%", count: bandGood },
        { label: "40% to 59%", count: bandFair },
        { label: "Below 40%", count: bandNeedsSupport },
      ],
    },
  };
}

/** Computes club-wide metrics, repeat participants, and chronological attendance trends. */
export function computeOverallDashboard(params: {
  participants: readonly { id: string; department: string }[];
  events: readonly {
    id: string;
    name: string;
    event_date: string;
    status: EventStatus;
  }[];
  registrations: readonly {
    participant_id: string;
    event_id: string;
    attended: boolean;
  }[];
}): OverallDashboardSummary {
  const participantDeptMap = new Map<string, string>();
  for (const p of params.participants) {
    participantDeptMap.set(
      p.id,
      normalizeDepartment(p.department) || "Unspecified"
    );
  }

  const eventStatsMap = new Map<
    string,
    { registered: number; attended: number }
  >();
  for (const ev of params.events) {
    eventStatsMap.set(ev.id, { registered: 0, attended: 0 });
  }

  const participantRegisteredEvents = new Map<string, Set<string>>();
  const participantAttendedEvents = new Map<string, Set<string>>();
  const deptCounts = new Map<string, { registered: number; attended: number }>();

  let totalRegistrations = 0;
  let totalAttended = 0;

  for (const reg of params.registrations) {
    const evStat = eventStatsMap.get(reg.event_id);
    if (!evStat) continue;

    totalRegistrations += 1;
    evStat.registered += 1;
    const registeredEvents =
      participantRegisteredEvents.get(reg.participant_id) ?? new Set<string>();
    registeredEvents.add(reg.event_id);
    participantRegisteredEvents.set(reg.participant_id, registeredEvents);

    const dept = participantDeptMap.get(reg.participant_id) ?? "Unspecified";
    const deptStat = deptCounts.get(dept) ?? { registered: 0, attended: 0 };
    deptStat.registered += 1;

    if (reg.attended) {
      evStat.attended += 1;
      totalAttended += 1;
      deptStat.attended += 1;
      const attendedEvents =
        participantAttendedEvents.get(reg.participant_id) ?? new Set<string>();
      attendedEvents.add(reg.event_id);
      participantAttendedEvents.set(reg.participant_id, attendedEvents);
    }

    deptCounts.set(dept, deptStat);
  }

  let repeatRegisteredParticipants = 0;
  for (const registeredEvents of participantRegisteredEvents.values()) {
    if (registeredEvents.size >= 2) {
      repeatRegisteredParticipants += 1;
    }
  }

  let repeatAttendedParticipants = 0;
  for (const attendedEvents of participantAttendedEvents.values()) {
    if (attendedEvents.size >= 2) {
      repeatAttendedParticipants += 1;
    }
  }

  let completedEvents = 0;
  let ongoingEvents = 0;
  let upcomingEvents = 0;
  for (const ev of params.events) {
    if (ev.status === "completed") completedEvents += 1;
    else if (ev.status === "ongoing") ongoingEvents += 1;
    else upcomingEvents += 1;
  }

  const eventTrend: EventTrendPoint[] = [...params.events]
    .sort((a, b) => a.event_date.localeCompare(b.event_date))
    .map((ev) => {
      const counts = eventStatsMap.get(ev.id) ?? { registered: 0, attended: 0 };
      return {
        eventId: ev.id,
        eventName: ev.name,
        eventDate: ev.event_date,
        status: ev.status,
        registeredCount: counts.registered,
        attendedCount: counts.attended,
        attendanceRate:
          counts.registered > 0
            ? roundOneDecimal((counts.attended / counts.registered) * 100)
            : 0,
      };
    });

  const departmentSplit: DepartmentBreakdownItem[] = Array.from(deptCounts.entries())
    .map(([department, counts]) => ({
      department,
      registered: counts.registered,
      attended: counts.attended,
      attendanceRate:
        counts.registered > 0
          ? roundOneDecimal((counts.attended / counts.registered) * 100)
          : 0,
    }))
    .sort((a, b) => b.registered - a.registered || a.department.localeCompare(b.department));

  const totalParticipants = params.participants.length;

  return {
    totalParticipants,
    totalEvents: params.events.length,
    completedEvents,
    ongoingEvents,
    upcomingEvents,
    // Headline Repeat participants metric strictly counts actual attendance (>= 2 events)
    repeatParticipants: repeatAttendedParticipants,
    repeatParticipantRate:
      totalParticipants > 0
        ? roundOneDecimal((repeatAttendedParticipants / totalParticipants) * 100)
        : 0,
    repeatAttendedParticipants,
    repeatAttendedRate:
      totalParticipants > 0
        ? roundOneDecimal((repeatAttendedParticipants / totalParticipants) * 100)
        : 0,
    repeatRegisteredParticipants,
    repeatRegisteredRate:
      totalParticipants > 0
        ? roundOneDecimal((repeatRegisteredParticipants / totalParticipants) * 100)
        : 0,
    totalRegistrations,
    totalAttended,
    overallAttendanceRate:
      totalRegistrations > 0
        ? roundOneDecimal((totalAttended / totalRegistrations) * 100)
        : 0,
    eventTrend,
    departmentSplit,
  };
}

export interface OverallEventReportRow {
  eventId: string;
  eventName: string;
  eventDate: string;
  venue: string;
  status: EventStatus;
  eventMode: EventMode;
  sessionCount: number;
  teamCount: number;
  registeredCount: number;
  attendedCount: number;
  attendanceRate: number;
  gradedCount: number;
  averageMarks: number | null;
  highestMarks: number | null;
  maxMarks: number;
}

export interface OverallDepartmentReportRow {
  department: string;
  uniqueParticipants: number;
  registered: number;
  attended: number;
  attendanceRate: number;
}

export interface OverallParticipantReportRow {
  participantId: string;
  regNo: string;
  fullName: string;
  department: string;
  yearOfStudy: string;
  email: string;
  phone: string;
  eventsRegistered: number;
  eventsAttended: number;
  attendanceRate: number;
  eventsGraded: number;
  totalMarks: number | null;
  totalMaxMarks: number | null;
  averagePercent: number | null;
}

export interface OverallClubReportData {
  summary: OverallDashboardSummary;
  events: OverallEventReportRow[];
  departments: OverallDepartmentReportRow[];
  participants: OverallParticipantReportRow[];
}

function roundTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Computes the complete enriched club-wide report dataset (overview KPIs,
 * per-event marks/format/session/team trend, department unique counts, and
 * per-participant summary) using the shared multi-round marks aggregator.
 */
export function computeOverallClubReport(params: {
  participants: readonly {
    id: string;
    reg_no: string;
    full_name: string;
    department: string;
    year_of_study: string;
    email: string;
    phone: string;
  }[];
  events: readonly {
    id: string;
    name: string;
    event_date: string;
    venue: string;
    status: EventStatus;
    event_mode?: EventMode | null;
    default_max_marks: number;
  }[];
  registrations: readonly {
    id: string;
    participant_id: string;
    event_id: string;
    attended: boolean;
    team_name?: string | null;
  }[];
  sessions: readonly { id: string; event_id: string }[];
  rounds: readonly EventRoundRecord[];
  eventMarks: readonly {
    registration_id: string;
    marks: number;
    max_marks: number;
  }[];
  roundMarks: readonly RoundMarkRecord[];
}): OverallClubReportData {
  // Single-pass aggregation: computes summary, eventTrend, departmentSplit,
  // and per-participant report rows without re-scanning participants/events/registrations.
  const activeEventMap = new Map(params.events.map((ev) => [ev.id, ev]));

  let completedEvents = 0;
  let ongoingEvents = 0;
  let upcomingEvents = 0;
  const eventAgg = new Map<
    string,
    {
      registered: number;
      attended: number;
      teams: Set<string>;
      gradedScores: number[];
    }
  >();
  for (const ev of params.events) {
    if (ev.status === "completed") completedEvents += 1;
    else if (ev.status === "ongoing") ongoingEvents += 1;
    else upcomingEvents += 1;

    eventAgg.set(ev.id, {
      registered: 0,
      attended: 0,
      teams: new Set(),
      gradedScores: [],
    });
  }

  const sessionsByEvent = new Map<string, number>();
  for (const s of params.sessions) {
    if (!activeEventMap.has(s.event_id)) continue;
    sessionsByEvent.set(s.event_id, (sessionsByEvent.get(s.event_id) ?? 0) + 1);
  }

  const roundsByEvent = new Map<string, EventRoundRecord[]>();
  for (const r of params.rounds) {
    if (!activeEventMap.has(r.event_id)) continue;
    let list = roundsByEvent.get(r.event_id);
    if (!list) {
      list = [];
      roundsByEvent.set(r.event_id, list);
    }
    list.push(r);
  }

  const legacyMarkByReg = new Map<
    string,
    { marks: number; max_marks: number }
  >();
  for (const m of params.eventMarks) {
    legacyMarkByReg.set(m.registration_id, {
      marks: Number(m.marks),
      max_marks: Number(m.max_marks),
    });
  }

  const roundMarksByReg = new Map<string, RoundMarkRecord[]>();
  for (const rm of params.roundMarks) {
    let list = roundMarksByReg.get(rm.registration_id);
    if (!list) {
      list = [];
      roundMarksByReg.set(rm.registration_id, list);
    }
    list.push(rm);
  }

  const participantAgg = new Map<
    string,
    {
      eventsRegistered: number;
      eventsAttended: number;
      eventsGraded: number;
      totalMarks: number;
      totalMaxMarks: number;
    }
  >();
  const deptMap = new Map<
    string,
    { uniqueIds: Set<string>; registered: number; attended: number }
  >();
  const participantDeptMap = new Map<string, string>();
  for (const p of params.participants) {
    const dept = normalizeDepartment(p.department) || "Unspecified";
    participantDeptMap.set(p.id, dept);
    participantAgg.set(p.id, {
      eventsRegistered: 0,
      eventsAttended: 0,
      eventsGraded: 0,
      totalMarks: 0,
      totalMaxMarks: 0,
    });
    let entry = deptMap.get(dept);
    if (!entry) {
      entry = {
        uniqueIds: new Set<string>(),
        registered: 0,
        attended: 0,
      };
      deptMap.set(dept, entry);
    }
    entry.uniqueIds.add(p.id);
  }

  const participantRegisteredEvents = new Map<string, Set<string>>();
  const participantAttendedEvents = new Map<string, Set<string>>();
  let totalRegistrations = 0;
  let totalAttended = 0;

  for (const reg of params.registrations) {
    const ev = activeEventMap.get(reg.event_id);
    if (!ev) continue;

    totalRegistrations += 1;
    const evStats = eventAgg.get(ev.id)!;
    evStats.registered += 1;

    let regSet = participantRegisteredEvents.get(reg.participant_id);
    if (!regSet) {
      regSet = new Set<string>();
      participantRegisteredEvents.set(reg.participant_id, regSet);
    }
    regSet.add(reg.event_id);

    const pStats = participantAgg.get(reg.participant_id);
    if (pStats) {
      pStats.eventsRegistered += 1;
    }

    const dept = participantDeptMap.get(reg.participant_id) ?? "Unspecified";
    let dStats = deptMap.get(dept);
    if (!dStats) {
      dStats = {
        uniqueIds: new Set<string>([reg.participant_id]),
        registered: 0,
        attended: 0,
      };
      deptMap.set(dept, dStats);
    }
    dStats.registered += 1;

    if (reg.attended) {
      totalAttended += 1;
      evStats.attended += 1;
      dStats.attended += 1;
      if (pStats) pStats.eventsAttended += 1;

      let attSet = participantAttendedEvents.get(reg.participant_id);
      if (!attSet) {
        attSet = new Set<string>();
        participantAttendedEvents.set(reg.participant_id, attSet);
      }
      attSet.add(reg.event_id);
    }

    if ((ev.event_mode ?? "individual") === "team") {
      const team = (reg.team_name ?? "").trim().toLowerCase();
      if (team) evStats.teams.add(team);
    }

    const score = aggregateParticipantEventScore({
      rounds: roundsByEvent.get(ev.id) ?? [],
      roundMarksForRegistration: roundMarksByReg.get(reg.id) ?? [],
      legacyMark: legacyMarkByReg.get(reg.id) ?? null,
      defaultMaxMarks: Number(ev.default_max_marks) || 100,
    });

    if (score.scored && score.marks !== null) {
      evStats.gradedScores.push(score.marks);
      if (pStats) {
        pStats.eventsGraded += 1;
        pStats.totalMarks += score.marks;
        pStats.totalMaxMarks += score.maxMarks;
      }
    }
  }

  let repeatRegisteredParticipants = 0;
  for (const registeredEvents of participantRegisteredEvents.values()) {
    if (registeredEvents.size >= 2) repeatRegisteredParticipants += 1;
  }

  let repeatAttendedParticipants = 0;
  for (const attendedEvents of participantAttendedEvents.values()) {
    if (attendedEvents.size >= 2) repeatAttendedParticipants += 1;
  }

  const sortedEvents = [...params.events].sort((a, b) =>
    a.event_date.localeCompare(b.event_date)
  );
  const eventTrend: EventTrendPoint[] = [];
  const events: OverallEventReportRow[] = [];

  for (const ev of sortedEvents) {
    const stats = eventAgg.get(ev.id)!;
    const evRounds = roundsByEvent.get(ev.id) ?? [];
    const maxMarks =
      evRounds.length > 0 ? 100 : Number(ev.default_max_marks) || 100;
    const gradedCount = stats.gradedScores.length;
    const averageMarks =
      gradedCount > 0
        ? roundOneDecimal(
            stats.gradedScores.reduce((sum, s) => sum + s, 0) / gradedCount
          )
        : null;
    const highestMarks =
      gradedCount > 0 ? roundTwoDecimals(Math.max(...stats.gradedScores)) : null;
    const attendanceRate =
      stats.registered > 0
        ? roundOneDecimal((stats.attended / stats.registered) * 100)
        : 0;

    eventTrend.push({
      eventId: ev.id,
      eventName: ev.name,
      eventDate: ev.event_date,
      status: ev.status,
      registeredCount: stats.registered,
      attendedCount: stats.attended,
      attendanceRate,
    });

    events.push({
      eventId: ev.id,
      eventName: ev.name,
      eventDate: ev.event_date,
      venue: ev.venue,
      status: ev.status,
      eventMode: ev.event_mode ?? "individual",
      sessionCount: sessionsByEvent.get(ev.id) ?? 0,
      teamCount:
        (ev.event_mode ?? "individual") === "team" ? stats.teams.size : 0,
      registeredCount: stats.registered,
      attendedCount: stats.attended,
      attendanceRate,
      gradedCount,
      averageMarks,
      highestMarks,
      maxMarks,
    });
  }

  const departmentSplit: DepartmentBreakdownItem[] = [];
  const departments: OverallDepartmentReportRow[] = Array.from(deptMap.entries())
    .map(([department, counts]) => {
      const attendanceRate =
        counts.registered > 0
          ? roundOneDecimal((counts.attended / counts.registered) * 100)
          : 0;
      departmentSplit.push({
        department,
        registered: counts.registered,
        attended: counts.attended,
        attendanceRate,
      });
      return {
        department,
        uniqueParticipants: counts.uniqueIds.size,
        registered: counts.registered,
        attended: counts.attended,
        attendanceRate,
      };
    })
    .sort(
      (a, b) =>
        b.registered - a.registered ||
        b.uniqueParticipants - a.uniqueParticipants ||
        a.department.localeCompare(b.department)
    );
  departmentSplit.sort(
    (a, b) => b.registered - a.registered || a.department.localeCompare(b.department)
  );

  const totalParticipants = params.participants.length;
  const summary: OverallDashboardSummary = {
    totalParticipants,
    totalEvents: params.events.length,
    completedEvents,
    ongoingEvents,
    upcomingEvents,
    repeatParticipants: repeatAttendedParticipants,
    repeatParticipantRate:
      totalParticipants > 0
        ? roundOneDecimal((repeatAttendedParticipants / totalParticipants) * 100)
        : 0,
    repeatAttendedParticipants,
    repeatAttendedRate:
      totalParticipants > 0
        ? roundOneDecimal((repeatAttendedParticipants / totalParticipants) * 100)
        : 0,
    repeatRegisteredParticipants,
    repeatRegisteredRate:
      totalParticipants > 0
        ? roundOneDecimal((repeatRegisteredParticipants / totalParticipants) * 100)
        : 0,
    totalRegistrations,
    totalAttended,
    overallAttendanceRate:
      totalRegistrations > 0
        ? roundOneDecimal((totalAttended / totalRegistrations) * 100)
        : 0,
    eventTrend,
    departmentSplit,
  };

  const participants: OverallParticipantReportRow[] = params.participants
    .map((p) => {
      const stats = participantAgg.get(p.id)!;
      const attendanceRate =
        stats.eventsRegistered > 0
          ? roundOneDecimal(
              (stats.eventsAttended / stats.eventsRegistered) * 100
            )
          : 0;
      const totalMarks =
        stats.eventsGraded > 0 ? roundTwoDecimals(stats.totalMarks) : null;
      const totalMaxMarks =
        stats.eventsGraded > 0 ? roundTwoDecimals(stats.totalMaxMarks) : null;
      const averagePercent =
        stats.eventsGraded > 0 && stats.totalMaxMarks > 0
          ? roundOneDecimal((stats.totalMarks / stats.totalMaxMarks) * 100)
          : null;

      return {
        participantId: p.id,
        regNo: p.reg_no,
        fullName: p.full_name,
        department: participantDeptMap.get(p.id) ?? "Unspecified",
        yearOfStudy: p.year_of_study,
        email: p.email,
        phone: p.phone,
        eventsRegistered: stats.eventsRegistered,
        eventsAttended: stats.eventsAttended,
        attendanceRate,
        eventsGraded: stats.eventsGraded,
        totalMarks,
        totalMaxMarks,
        averagePercent,
      };
    })
    .sort(
      (a, b) =>
        b.eventsAttended - a.eventsAttended ||
        (b.averagePercent ?? -1) - (a.averagePercent ?? -1) ||
        a.regNo.localeCompare(b.regNo)
    );

  return { summary, events, departments, participants };
}
