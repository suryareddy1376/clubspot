import type { EventStatus } from "@/lib/types/database";
import { normalizeDepartment } from "@/lib/domain/departments";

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
