import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import {
  buildErrorReportWorkbook,
  buildEventMarksTemplateWorkbook,
  buildEventReportWorkbook,
  buildOverallClubReportWorkbook,
  buildParticipantTemplateWorkbook,
  readSpreadsheetMatrix,
} from "./workbook";
import { parseParticipantMatrix } from "./column-mapping";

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

    const overallBuf = await buildOverallClubReportWorkbook({
      totalParticipants: 120,
      totalEvents: 4,
      completedEvents: 3,
      ongoingEvents: 1,
      upcomingEvents: 0,
      repeatParticipants: 42,
      repeatParticipantRate: 35,
      repeatAttendedParticipants: 30,
      repeatAttendedRate: 25,
      totalRegistrations: 210,
      totalAttended: 185,
      overallAttendanceRate: 88.1,
      eventTrend: [],
      departmentSplit: [],
    });
    expect(overallBuf.byteLength).toBeGreaterThan(0);

    const loadedOverallWb = new ExcelJS.Workbook();
    await loadedOverallWb.xlsx.read(
      (await import("node:stream")).Readable.from(overallBuf)
    );
    const overviewSheet = loadedOverallWb.getWorksheet("Club Overview");
    expect(overviewSheet?.getCell("A9").value).toBe(
      "Repeat Attended (2+ Events)"
    );
    expect(overviewSheet?.getCell("B9").value).toBe(30);
  });
});
