import { describe, expect, it } from "vitest";
import { computeEventAnalytics, computeOverallDashboard } from "./analytics";

describe("dashboard analytics", () => {
  it("computes event attendance rate, department split, and marks summary", () => {
    const summary = computeEventAnalytics([
      { department: "CSE", attended: true, marks: 85, maxMarks: 100 },
      { department: "CSE", attended: true, marks: 72, maxMarks: 100 },
      { department: "ECE", attended: false, marks: null, maxMarks: 100 },
      { department: "ECE", attended: true, marks: null, maxMarks: 100 },
    ]);

    expect(summary.registeredCount).toBe(4);
    expect(summary.attendedCount).toBe(3);
    expect(summary.absentCount).toBe(1);
    expect(summary.attendanceRate).toBe(75);
    expect(summary.departmentSplit).toEqual([
      {
        department: "Computer Science and Engineering",
        registered: 2,
        attended: 2,
        attendanceRate: 100,
      },
      {
        department: "Electronics and Communication Engineering",
        registered: 2,
        attended: 1,
        attendanceRate: 50,
      },
    ]);
    expect(summary.marksSummary.gradedCount).toBe(2);
    expect(summary.marksSummary.pendingGradeCount).toBe(1);
    expect(summary.marksSummary.averageMarks).toBe(78.5);
    expect(summary.marksSummary.highestMarks).toBe(85);
    expect(summary.marksSummary.lowestMarks).toBe(72);
  });

  it("computes overall club repeat participants and chronological event trend", () => {
    const overall = computeOverallDashboard({
      participants: [
        { id: "p1", department: "CSE" },
        { id: "p2", department: "ECE" },
        { id: "p3", department: "IT" },
      ],
      events: [
        {
          id: "e2",
          name: "Workshop B",
          event_date: "2026-11-15",
          status: "completed",
        },
        {
          id: "e1",
          name: "Workshop A",
          event_date: "2026-10-01",
          status: "completed",
        },
      ],
      registrations: [
        { participant_id: "p1", event_id: "e1", attended: true },
        { participant_id: "p1", event_id: "e2", attended: true },
        { participant_id: "p2", event_id: "e1", attended: true },
        { participant_id: "p2", event_id: "e2", attended: false },
        { participant_id: "p3", event_id: "e2", attended: false },
        { participant_id: "p1", event_id: "archived-event", attended: true },
      ],
    });

    expect(overall.totalParticipants).toBe(3);
    expect(overall.totalEvents).toBe(2);
    expect(overall.totalRegistrations).toBe(5);
    expect(overall.totalAttended).toBe(3);
    expect(overall.repeatParticipants).toBe(1);
    expect(overall.repeatParticipantRate).toBe(33.3);
    expect(overall.repeatAttendedParticipants).toBe(1);
    expect(overall.repeatAttendedRate).toBe(33.3);
    expect(overall.repeatRegisteredParticipants).toBe(2);
    expect(overall.overallAttendanceRate).toBe(60);
    expect(overall.eventTrend.map((e) => e.eventId)).toEqual(["e1", "e2"]);
  });

  it("counts distinct active registrations even when attendance is not yet marked", () => {
    const overall = computeOverallDashboard({
      participants: [{ id: "p1", department: "CSE" }],
      events: [
        {
          id: "e1",
          name: "Workshop A",
          event_date: "2026-10-01",
          status: "completed",
        },
        {
          id: "e2",
          name: "Workshop B",
          event_date: "2026-11-15",
          status: "upcoming",
        },
      ],
      registrations: [
        { participant_id: "p1", event_id: "e1", attended: false },
        { participant_id: "p1", event_id: "e2", attended: false },
        { participant_id: "p1", event_id: "e1", attended: true },
      ],
    });

    expect(overall.repeatParticipants).toBe(0);
    expect(overall.repeatParticipantRate).toBe(0);
    expect(overall.repeatAttendedParticipants).toBe(0);
    expect(overall.repeatAttendedRate).toBe(0);
    expect(overall.repeatRegisteredParticipants).toBe(1);
  });
});
