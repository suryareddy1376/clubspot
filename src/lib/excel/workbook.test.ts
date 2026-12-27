import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import {
  buildErrorReportWorkbook,
  buildEventMarksTemplateWorkbook,
  buildEventReportWorkbook,
  buildFollowupCsv,
  buildFollowupExportWorkbook,
  buildMarksExportWorkbook,
  buildOverallClubReportWorkbook,
  buildParticipantTemplateWorkbook,
  readSpreadsheetMatrix,
} from "./workbook";
import {
  computeTeamImportSummary,
  parseParticipantMatrix,
} from "./column-mapping";

describe("ExcelJS workbook generation and parsing round-trips", () => {
  it("generates a participant template that parses cleanly back through parseParticipantMatrix", async () => {
    const buffer = await buildParticipantTemplateWorkbook();
    expect(buffer.byteLength).toBeGreaterThan(0);

    const matrix = await readSpreadsheetMatrix(buffer, "template.xlsx");
    const parsed = parseParticipantMatrix(matrix);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.validRows).toHaveLength(1);
      expect(parsed.validRows[0]?.reg_no).toBe("99220041001");
      expect(parsed.validRows[0]?.department).toBe("CSE");
    }
  });

  it("generates a marks template for present participants with the event default max", async () => {
    const buffer = await buildEventMarksTemplateWorkbook({
      defaultMaxMarks: 80,
      roster: [
        {
          registration_id: "reg-1",
          participant_id: "participant-1",
          event_id: "event-1",
          reg_no: "REG001",
          full_name: "Present Student",
          department: "CSE",
          year_of_study: "3rd Year",
          email: "",
          phone: "",
          attended: true,
          marked_at: null,
          marked_by: null,
          marked_by_name: null,
          mark_id: null,
          marks: null,
          max_marks: 100,
          remarks: "",
          mark_updated_at: null,
        },
        {
          registration_id: "reg-2",
          participant_id: "participant-2",
          event_id: "event-1",
          reg_no: "REG002",
          full_name: "Absent Student",
          department: "CSE",
          year_of_study: "2nd Year",
          email: "",
          phone: "",
          attended: false,
          marked_at: null,
          marked_by: null,
          marked_by_name: null,
          mark_id: null,
          marks: null,
          max_marks: 100,
          remarks: "",
          mark_updated_at: null,
        },
      ],
    });

    const matrix = await readSpreadsheetMatrix(buffer, "marks-template.xlsx");
    expect(matrix).toEqual([
      ["reg_no", "full_name", "marks", "max_marks", "remarks"],
      ["REG001", "Present Student", "", 80, ""],
    ]);
  });

  it("builds downloadable error, event, and overall club workbooks with expected sheets", async () => {
    const errorBuf = await buildErrorReportWorkbook([
      {
        rowNumber: 3,
        regNo: "99220041099",
        reason: "Missing department",
        raw: { reg_no: "99220041099", full_name: "Test" },
      },
    ]);
    expect(errorBuf.byteLength).toBeGreaterThan(0);

    const eventBuf = await buildEventReportWorkbook({
      event: {
        id: "550e8400-e29b-41d4-a716-446655440000",
        name: "AI Workshop",
        event_date: "2026-12-07",
        venue: "Main Hall",
        description: "Hands on session",
        status: "completed",
        archived_at: null,
        default_max_marks: 100,
        event_mode: "individual",
        team_size_min: 1,
        team_size_max: 1,
        created_by: null,
        created_at: "2026-12-07T00:00:00Z",
        updated_at: "2026-12-07T00:00:00Z",
      },
      roster: [],
      analytics: {
        registeredCount: 0,
        attendedCount: 0,
        absentCount: 0,
        attendanceRate: 0,
        departmentSplit: [],
        marksSummary: {
          gradedCount: 0,
          pendingGradeCount: 0,
          averageMarks: null,
          averagePercent: null,
          highestMarks: null,
          lowestMarks: null,
          bands: [],
        },
      },
    });

    const loadedEventWb = new ExcelJS.Workbook();
    await loadedEventWb.xlsx.read(
      (await import("node:stream")).Readable.from(eventBuf)
    );
    expect(loadedEventWb.worksheets.map((w) => w.name)).toEqual([
      "Event Summary",
      "Department Split",
      "Attendance and Marks",
    ]);

    const overallBuf = await buildOverallClubReportWorkbook(
      {
        totalParticipants: 120,
        totalEvents: 4,
        completedEvents: 3,
        ongoingEvents: 1,
        upcomingEvents: 0,
        repeatParticipants: 30,
        repeatParticipantRate: 25,
        repeatAttendedParticipants: 30,
        repeatAttendedRate: 25,
        repeatRegisteredParticipants: 42,
        repeatRegisteredRate: 35,
        totalRegistrations: 210,
        totalAttended: 185,
        overallAttendanceRate: 88.1,
        eventTrend: [],
        departmentSplit: [],
      },
      { generatedAt: new Date("2026-12-26T13:15:00Z"), timeZone: "Asia/Kolkata" }
    );
    expect(overallBuf.byteLength).toBeGreaterThan(0);

    const loadedOverallWb = new ExcelJS.Workbook();
    await loadedOverallWb.xlsx.read(
      (await import("node:stream")).Readable.from(overallBuf)
    );
    const overviewSheet = loadedOverallWb.getWorksheet("Club Overview");
    const metricEntries = new Map<string, unknown>();
    overviewSheet?.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber === 1) return;
      metricEntries.set(String(row.getCell(1).value ?? ""), row.getCell(2).value);
    });
    expect(metricEntries.get("Report Generated At")).toContain("26 Dec 2026");
    expect(metricEntries.has("Repeat Participants (2+ Events)")).toBe(false);
    expect(metricEntries.has("Repeat Participant Rate (%)")).toBe(false);
    expect(metricEntries.get("Repeat Attended (2+ Events)")).toBe(30);
    expect(metricEntries.get("Repeat Attended Rate (%)")).toBe("25%");
    expect(metricEntries.get("Enrolled in 2+ Events")).toBe(42);
    expect(metricEntries.get("Enrolled in 2+ Rate (%)")).toBe("35%");
  });

  it("builds enriched overall club report with Event Trend metrics, Unique Students, and Participants Summary", async () => {
    const buffer = await buildOverallClubReportWorkbook(
      {
        totalParticipants: 2,
        totalEvents: 1,
        completedEvents: 1,
        ongoingEvents: 0,
        upcomingEvents: 0,
        repeatParticipants: 0,
        repeatParticipantRate: 0,
        repeatAttendedParticipants: 0,
        repeatAttendedRate: 0,
        repeatRegisteredParticipants: 0,
        repeatRegisteredRate: 0,
        totalRegistrations: 2,
        totalAttended: 1,
        overallAttendanceRate: 50,
        eventTrend: [],
        departmentSplit: [],
      },
      {
        generatedAt: new Date("2026-12-26T15:00:00Z"),
        timeZone: "Asia/Kolkata",
        details: {
          events: [
            {
              eventId: "e1",
              eventName: "Buildathon 2027",
              eventDate: "2027-01-10",
              venue: "Main Auditorium",
              status: "completed",
              eventMode: "team",
              sessionCount: 2,
              teamCount: 1,
              registeredCount: 2,
              attendedCount: 1,
              attendanceRate: 50,
              gradedCount: 2,
              averageMarks: 150,
              highestMarks: 170,
              maxMarks: 200,
            },
          ],
          departments: [
            {
              department: "Computer Science and Engineering",
              uniqueParticipants: 2,
              registered: 2,
              attended: 1,
              attendanceRate: 50,
            },
          ],
          participants: [
            {
              participantId: "p1",
              regNo: "REG001",
              fullName: "=SUM(A1:A2)",
              department: "Computer Science and Engineering",
              yearOfStudy: "3rd Year",
              email: "student@klu.ac.in",
              phone: "9876543210",
              eventsRegistered: 1,
              eventsAttended: 1,
              attendanceRate: 100,
              eventsGraded: 1,
              totalMarks: 170,
              totalMaxMarks: 200,
              averagePercent: 85,
            },
          ],
        },
      }
    );

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.read((await import("node:stream")).Readable.from(buffer));
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      "Club Overview",
      "Event Attendance Trend",
      "Department Breakdown",
      "Participants Summary",
    ]);

    const trendSheet = wb.getWorksheet("Event Attendance Trend");
    const trendHeaders = trendSheet?.getRow(1).values as unknown[];
    expect(trendHeaders).toContain("Venue");
    expect(trendHeaders).toContain("Format");
    expect(trendHeaders).toContain("Sessions");
    expect(trendHeaders).toContain("Teams");
    expect(trendHeaders).toContain("Avg Marks");
    expect(trendHeaders).toContain("Highest Marks");
    expect(trendHeaders).toContain("Max Marks");
    expect(trendSheet?.getRow(2).values).toContain("Main Auditorium");
    expect(trendSheet?.getRow(2).values).toContain("Team");
    expect(trendSheet?.getRow(2).values).toContain(170);

    const deptSheet = wb.getWorksheet("Department Breakdown");
    expect(deptSheet?.getRow(1).values).toContain("Unique Students");
    expect(deptSheet?.getRow(2).getCell(2).value).toBe(2);

    const participantsSheet = wb.getWorksheet("Participants Summary");
    expect(participantsSheet?.getRow(1).values).toContain("Reg No");
    expect(participantsSheet?.getRow(1).values).toContain("Avg Score (%)");
    // Formula injection neutralized
    expect(participantsSheet?.getRow(2).getCell(2).value).toBe("'=SUM(A1:A2)");
    expect(participantsSheet?.getRow(2).getCell(11).value).toBe(170);
    expect(participantsSheet?.getRow(2).getCell(13).value).toBe(85);
  });

  it("includes Team and per-round columns in team event reports", async () => {
    const teamEventBuf = await buildEventReportWorkbook({
      event: {
        id: "550e8400-e29b-41d4-a716-446655440000",
        name: "CIC 2027",
        event_date: "2027-01-15",
        venue: "Main Hall",
        description: "Team hackathon",
        status: "ongoing",
        archived_at: null,
        default_max_marks: 100,
        event_mode: "team",
        team_size_min: 2,
        team_size_max: 4,
        created_by: null,
        created_at: "2027-01-01T00:00:00Z",
        updated_at: "2027-01-01T00:00:00Z",
      },
      roster: [
        {
          registration_id: "reg-1",
          participant_id: "p-1",
          event_id: "550e8400-e29b-41d4-a716-446655440000",
          reg_no: "KARE2026001",
          full_name: "Aarav Kumar",
          department: "Computer Science and Engineering",
          year_of_study: "2",
          email: "aarav@klu.ac.in",
          phone: "",
          attended: false,
          team_name: "Team Alpha",
          marked_at: null,
          marked_by: null,
          marked_by_name: null,
          mark_id: null,
          marks: 154,
          max_marks: 200,
          remarks: "",
          mark_updated_at: null,
        },
      ],
      rounds: [
        {
          id: "round-1",
          event_id: "550e8400-e29b-41d4-a716-446655440000",
          name: "Round 1",
          round_order: 1,
          max_marks: 100,
          created_by: null,
          created_at: "2027-01-01T00:00:00Z",
        },
        {
          id: "round-2",
          event_id: "550e8400-e29b-41d4-a716-446655440000",
          name: "Round 2",
          round_order: 2,
          max_marks: 100,
          created_by: null,
          created_at: "2027-01-01T00:00:00Z",
        },
      ],
      roundMarks: [
        {
          id: "rm-1",
          round_id: "round-1",
          event_id: "550e8400-e29b-41d4-a716-446655440000",
          registration_id: "reg-1",
          marks: 98,
          max_marks: 100,
          remarks: "",
          entered_by: null,
          created_at: "2027-01-01T00:00:00Z",
          updated_at: "2027-01-01T00:00:00Z",
        },
        {
          id: "rm-2",
          round_id: "round-2",
          event_id: "550e8400-e29b-41d4-a716-446655440000",
          registration_id: "reg-1",
          marks: 56,
          max_marks: 100,
          remarks: "",
          entered_by: null,
          created_at: "2027-01-01T00:00:00Z",
          updated_at: "2027-01-01T00:00:00Z",
        },
      ],
      analytics: {
        registeredCount: 1,
        attendedCount: 0,
        absentCount: 1,
        attendanceRate: 0,
        departmentSplit: [],
        marksSummary: {
          gradedCount: 1,
          pendingGradeCount: 0,
          averageMarks: 154,
          averagePercent: 77,
          highestMarks: 154,
          lowestMarks: 154,
          bands: [],
        },
      },
    });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.read(
      (await import("node:stream")).Readable.from(teamEventBuf)
    );
    const sheet = wb.getWorksheet("Attendance and Marks");
    const headers = sheet?.getRow(1).values as unknown[];
    expect(headers).toContain("Team");
    expect(headers).toContain("Round 1 (/100)");
    expect(headers).toContain("Round 2 (/100)");
    expect(headers).toContain("Average Marks (%)");
    expect(headers).toContain("Out Of");
    const row2 = sheet?.getRow(2).values as unknown[];
    expect(row2).toContain("Team Alpha");
    expect(row2).toContain(98);
    expect(row2).toContain(56);
    expect(row2).toContain(154);
  });

  it("generates a team-wise participant template with Instructions sheet and valid sample team", async () => {
    const buffer = await buildParticipantTemplateWorkbook({
      eventName: "Buildathon 2027",
      eventMode: "team",
      teamSizeMin: 3,
      teamSizeMax: 5,
    });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.read(
      (await import("node:stream")).Readable.from(buffer)
    );
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      "Participants",
      "Instructions",
    ]);

    const matrix = await readSpreadsheetMatrix(buffer, "team-template.xlsx");
    const parsed = parseParticipantMatrix(matrix);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.validRows).toHaveLength(3);
    expect(parsed.validRows.every((r) => r.team_name === "Team Alpha")).toBe(true);
    const summary = computeTeamImportSummary({
      rows: parsed.validRows,
      minSize: 3,
      maxSize: 5,
    });
    expect(summary.totalTeams).toBe(1);
    expect(summary.teams[0]?.status).toBe("valid");
    expect(summary.oversizedTeams).toHaveLength(0);
  });

  it("builds marks export (with Team Summary) and absent/unassigned xlsx + csv exports", async () => {
    const teamEvent = {
      id: "550e8400-e29b-41d4-a716-446655440000",
      name: "Cloudathon 2027",
      event_date: "2027-01-15",
      venue: "Main Hall",
      description: "",
      status: "ongoing" as const,
      archived_at: null,
      default_max_marks: 100,
      event_mode: "team" as const,
      team_size_min: 2,
      team_size_max: 4,
      created_by: null,
      created_at: "2027-01-01T00:00:00Z",
      updated_at: "2027-01-01T00:00:00Z",
    };

    const roster = [
      {
        registration_id: "reg-1",
        participant_id: "p-1",
        event_id: teamEvent.id,
        reg_no: "REG001",
        full_name: "Aarav Kumar",
        department: "CSE",
        year_of_study: "3rd Year",
        email: "aarav@klu.ac.in",
        phone: "9840111001",
        attended: true,
        team_name: "Team Alpha",
        marked_at: null,
        marked_by: null,
        marked_by_name: null,
        mark_id: null,
        marks: 90,
        max_marks: 100,
        remarks: "",
        mark_updated_at: null,
      },
      {
        registration_id: "reg-2",
        participant_id: "p-2",
        event_id: teamEvent.id,
        reg_no: "REG002",
        full_name: "=SUM(A1:A2)",
        department: "IT",
        year_of_study: "2nd Year",
        email: "absent@klu.ac.in",
        phone: "9840111002",
        attended: false,
        team_name: "",
        marked_at: null,
        marked_by: null,
        marked_by_name: null,
        mark_id: null,
        marks: null,
        max_marks: 100,
        remarks: "",
        mark_updated_at: null,
      },
    ];

    const marksBuf = await buildMarksExportWorkbook({
      event: teamEvent,
      roster,
    });
    const marksWb = new ExcelJS.Workbook();
    await marksWb.xlsx.read(
      (await import("node:stream")).Readable.from(marksBuf)
    );
    expect(marksWb.worksheets.map((w) => w.name)).toEqual([
      "Marks",
      "Team Summary",
    ]);
    const teamRow2 = marksWb.getWorksheet("Team Summary")?.getRow(2).values as unknown[];
    expect(teamRow2).toContain("Team Alpha");
    expect(teamRow2).toContain(90);

    const followupBuf = await buildFollowupExportWorkbook({
      event: teamEvent,
      roster,
      scope: "unassigned",
    });
    const followupWb = new ExcelJS.Workbook();
    await followupWb.xlsx.read(
      (await import("node:stream")).Readable.from(followupBuf)
    );
    expect(followupWb.worksheets[0]?.rowCount).toBe(2);

    const csv = buildFollowupCsv({
      event: teamEvent,
      roster,
      scope: "absent",
    });
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("Absent & Unassigned");
    expect(csv).toContain("'=SUM(A1:A2)"); // formula neutralized
    expect(csv).not.toContain("REG001");
  });
});
