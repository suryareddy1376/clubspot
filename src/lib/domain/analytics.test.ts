import { describe, expect, it } from "vitest";
import {
  computeEventAnalytics,
  computeOverallClubReport,
  computeOverallDashboard,
} from "./analytics";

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

  it("computes enriched overall club report with multi-round marks, unique department counts, teams, and sessions", () => {
    const report = computeOverallClubReport({
      participants: [
        {
          id: "p1",
          reg_no: "REG001",
          full_name: "Aarav Kumar",
          department: "CSE",
          year_of_study: "3rd Year",
          email: "aarav@klu.ac.in",
          phone: "9876543210",
        },
        {
          id: "p2",
          reg_no: "REG002",
          full_name: "Divya Nair",
          department: "Computer Science and Engineering",
          year_of_study: "2nd Year",
          email: "divya@klu.ac.in",
          phone: "9876543211",
        },
        {
          id: "p3",
          reg_no: "REG003",
          full_name: "Karthik R",
          department: "ECE",
          year_of_study: "2nd Year",
          email: "",
          phone: "",
        },
      ],
      events: [
        {
          id: "e1",
          name: "Hackathon 2027",
          event_date: "2027-01-10",
          venue: "Main Hall",
          status: "completed",
          event_mode: "team",
          default_max_marks: 100,
        },
        {
          id: "e2",
          name: "Cloud Lab",
          event_date: "2027-01-20",
          venue: "Lab 2",
          status: "completed",
          event_mode: "individual",
          default_max_marks: 50,
        },
      ],
      registrations: [
        { id: "r1", participant_id: "p1", event_id: "e1", attended: true, team_name: "Team Alpha" },
        { id: "r2", participant_id: "p2", event_id: "e1", attended: true, team_name: "team alpha" },
        { id: "r3", participant_id: "p3", event_id: "e1", attended: false, team_name: "Team Beta" },
        { id: "r4", participant_id: "p1", event_id: "e2", attended: true, team_name: "" },
        // Archived event registration should be ignored
        { id: "r5", participant_id: "p1", event_id: "archived", attended: true, team_name: "" },
      ],
      sessions: [
        { id: "s1", event_id: "e1" },
        { id: "s2", event_id: "e1" },
        { id: "s3", event_id: "archived" },
      ],
      rounds: [
        {
          id: "rnd1",
          event_id: "e1",
          name: "Round 1",
          round_order: 1,
          max_marks: 100,
          created_by: null,
          created_at: "",
        },
        {
          id: "rnd2",
          event_id: "e1",
          name: "Round 2",
          round_order: 2,
          max_marks: 100,
          created_by: null,
          created_at: "",
        },
      ],
      eventMarks: [{ registration_id: "r4", marks: 45, max_marks: 50 }],
      roundMarks: [
        {
          id: "rm1",
          round_id: "rnd1",
          event_id: "e1",
          registration_id: "r1",
          marks: 80,
          max_marks: 100,
          remarks: "",
          entered_by: null,
          created_at: "",
          updated_at: "",
        },
        {
          id: "rm2",
          round_id: "rnd2",
          event_id: "e1",
          registration_id: "r1",
          marks: 90,
          max_marks: 100,
          remarks: "",
          entered_by: null,
          created_at: "",
          updated_at: "",
        },
        {
          id: "rm3",
          round_id: "rnd1",
          event_id: "e1",
          registration_id: "r2",
          marks: 70,
          max_marks: 100,
          remarks: "",
          entered_by: null,
          created_at: "",
          updated_at: "",
        },
      ],
    });

    // Multi-round event averages (normalized % across scored rounds):
    // p1 = avg(80%, 90%) = 85, p2 = avg(70%) = 70 -> event avg = 77.5, max = 100
    expect(report.events[0]).toMatchObject({
      eventId: "e1",
      venue: "Main Hall",
      eventMode: "team",
      sessionCount: 2,
      teamCount: 2,
      registeredCount: 3,
      attendedCount: 2,
      gradedCount: 2,
      averageMarks: 77.5,
      highestMarks: 85,
      maxMarks: 100,
    });
    // Legacy base marks fallback for event without rounds
    expect(report.events[1]).toMatchObject({
      eventId: "e2",
      eventMode: "individual",
      sessionCount: 0,
      teamCount: 0,
      gradedCount: 1,
      averageMarks: 45,
      highestMarks: 45,
      maxMarks: 50,
    });

    // CSE + Computer Science and Engineering merged cleanly
    expect(report.departments).toEqual([
      {
        department: "Computer Science and Engineering",
        uniqueParticipants: 2,
        registered: 3,
        attended: 3,
        attendanceRate: 100,
      },
      {
        department: "Electronics and Communication Engineering",
        uniqueParticipants: 1,
        registered: 1,
        attended: 0,
        attendanceRate: 0,
      },
    ]);

    // p1 sorted first (2 attended: e1 avg 85/100 + e2 legacy 45/50 = 130/150 = 86.7%)
    expect(report.participants[0]).toMatchObject({
      regNo: "REG001",
      eventsRegistered: 2,
      eventsAttended: 2,
      attendanceRate: 100,
      eventsGraded: 2,
      totalMarks: 130,
      totalMaxMarks: 150,
      averagePercent: 86.7,
    });
    expect(report.participants[2]).toMatchObject({
      regNo: "REG003",
      eventsRegistered: 1,
      eventsAttended: 0,
      eventsGraded: 0,
      totalMarks: null,
      totalMaxMarks: null,
      averagePercent: null,
    });
  });
});
