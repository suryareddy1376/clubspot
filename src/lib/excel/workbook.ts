import { Readable } from "node:stream";
import ExcelJS from "exceljs";
import type { ExcelRowError } from "@/lib/excel/column-mapping";
import type { EventAnalyticsSummary, OverallDashboardSummary } from "@/lib/domain/analytics";
import type {
  EventMarkRow,
  EventRecord,
  EventRoundRecord,
  RoundMarkRecord,
} from "@/lib/types/database";

/**
 * Neutralizes spreadsheet formula injection (CSV/Excel Injection) by prefixing
 * strings beginning with =, +, -, @, tab, or carriage return with a single quote.
 */
export function sanitizeSpreadsheetCell<T>(value: T): T | string {
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(value)) {
    return `'${value}`;
  }
  return value;
}

function normalizeWorksheetMatrix(worksheet: ExcelJS.Worksheet): unknown[][] {
  const matrix: unknown[][] = [];
  worksheet.eachRow({ includeEmpty: false }, (row) => {
    const values = Array.isArray(row.values) ? row.values.slice(1) : [];
    matrix.push(values);
  });
  return matrix;
}

/** Reads the first worksheet from an .xlsx or .csv Buffer into a row matrix. */
export async function readSpreadsheetMatrix(
  buffer: Buffer,
  fileName: string
): Promise<unknown[][]> {
  const workbook = new ExcelJS.Workbook();
  const lowerName = fileName.toLowerCase();

  if (lowerName.endsWith(".csv")) {
    const worksheet = await workbook.csv.read(Readable.from(buffer));
    return normalizeWorksheetMatrix(worksheet);
  }

  await workbook.xlsx.read(Readable.from(buffer));
  const worksheet = workbook.worksheets[0];
  if (!worksheet) {
    return [];
  }
  return normalizeWorksheetMatrix(worksheet);
}

function toNodeBuffer(raw: ArrayBuffer | Uint8Array): Buffer {
  return Buffer.isBuffer(raw) ? raw : Buffer.from(new Uint8Array(raw));
}

function styleHeaderRow(row: ExcelJS.Row): void {
  row.font = { bold: true };
  row.eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFF1F2F4" },
    };
  });
}

export interface ParticipantTemplateOptions {
  eventName?: string;
  eventMode?: "individual" | "team";
  teamSizeMin?: number;
  teamSizeMax?: number;
}

/** Generates a clean participant Excel template tailored for individual or team events. */
export async function buildParticipantTemplateWorkbook(
  options?: ParticipantTemplateOptions
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const isTeam = options?.eventMode === "team";
  const minSize = Math.max(2, Math.min(6, options?.teamSizeMin ?? 2));
  const maxSize = Math.max(minSize, Math.min(6, options?.teamSizeMax ?? 4));

  const sheet = workbook.addWorksheet("Participants");
  if (isTeam) {
    sheet.columns = [
      { header: "team_name", key: "team_name", width: 22 },
      { header: "reg_no", key: "reg_no", width: 18 },
      { header: "full_name", key: "full_name", width: 28 },
      { header: "department", key: "department", width: 18 },
      { header: "year_of_study", key: "year_of_study", width: 16 },
      { header: "email", key: "email", width: 28 },
      { header: "phone", key: "phone", width: 16 },
    ];
    styleHeaderRow(sheet.getRow(1));

    const sampleNames = [
      ["Aarav Subramanian", "CSE", "3rd Year", "aarav@klu.ac.in", "9876543210"],
      ["Divya Krishnan", "IT", "3rd Year", "divya@klu.ac.in", "9876543211"],
      ["Karthik Reddy", "ECE", "2nd Year", "karthik@klu.ac.in", "9876543212"],
      ["Meera Nair", "AIDS", "2nd Year", "meera@klu.ac.in", "9876543213"],
      ["Rohan Verma", "EEE", "4th Year", "rohan@klu.ac.in", "9876543214"],
      ["Sneha Patel", "MECH", "1st Year", "sneha@klu.ac.in", "9876543215"],
    ];

    for (let i = 0; i < minSize; i += 1) {
      const sample = sampleNames[i]!;
      sheet.addRow({
        team_name: "Team Alpha",
        reg_no: `9922004100${i + 1}`,
        full_name: sample[0],
        department: sample[1],
        year_of_study: sample[2],
        email: sample[3],
        phone: sample[4],
      });
    }

    const instructions = workbook.addWorksheet("Instructions");
    instructions.columns = [
      { header: "Rule", key: "rule", width: 28 },
      { header: "Details", key: "details", width: 72 },
    ];
    styleHeaderRow(instructions.getRow(1));
    instructions.addRows([
      {
        rule: "Event",
        details: sanitizeSpreadsheetCell(options?.eventName || "Team Event"),
      },
      {
        rule: "Team size limit",
        details: `${minSize} to ${maxSize} members per team (teams above ${maxSize} are blocked on import).`,
      },
      {
        rule: "One row per student",
        details:
          "List every teammate on their own row and repeat the exact same team_name for teammates.",
      },
      {
        rule: "Required columns",
        details: "reg_no, full_name (or name), and department.",
      },
      {
        rule: "Optional columns",
        details:
          "team_name (can also be assigned later in the Teams tab), year_of_study, email, phone.",
      },
      {
        rule: "Departments",
        details:
          "Short forms like CSE, IT, AIDS, ECE, EEE, MECH, CIVIL, BIOTECH are normalized automatically.",
      },
      {
        rule: "Re-uploading a sheet",
        details:
          "Existing registrations with a blank team_name are backfilled without overwriting manual team assignments.",
      },
    ]);
  } else {
    sheet.columns = [
      { header: "reg_no", key: "reg_no", width: 18 },
      { header: "full_name", key: "full_name", width: 28 },
      { header: "department", key: "department", width: 16 },
      { header: "year_of_study", key: "year_of_study", width: 16 },
      { header: "email", key: "email", width: 28 },
      { header: "phone", key: "phone", width: 16 },
    ];
    styleHeaderRow(sheet.getRow(1));
    sheet.addRow({
      reg_no: "99220041001",
      full_name: "Aarav Subramanian",
      department: "CSE",
      year_of_study: "3rd Year",
      email: "aarav@klu.ac.in",
      phone: "9876543210",
    });
  }

  const raw = await workbook.xlsx.writeBuffer();
  return toNodeBuffer(raw);
}

/** Generates a marks template containing only the participants marked present. */
export async function buildEventMarksTemplateWorkbook(params: {
  roster: readonly EventMarkRow[];
  defaultMaxMarks: number;
}): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Marks");
  sheet.columns = [
    { header: "reg_no", key: "reg_no", width: 18 },
    { header: "full_name", key: "full_name", width: 28 },
    { header: "marks", key: "marks", width: 14 },
    { header: "max_marks", key: "max_marks", width: 14 },
    { header: "remarks", key: "remarks", width: 32 },
  ];
  styleHeaderRow(sheet.getRow(1));

  for (const row of params.roster) {
    if (!row.attended) continue;
    sheet.addRow({
      reg_no: sanitizeSpreadsheetCell(row.reg_no),
      full_name: sanitizeSpreadsheetCell(row.full_name),
      marks: "",
      max_marks: params.defaultMaxMarks,
      remarks: "",
    });
  }

  const raw = await workbook.xlsx.writeBuffer();
  return toNodeBuffer(raw);
}

/** Generates an error report workbook listing failed Excel rows and reasons. */
export async function buildErrorReportWorkbook(
  errors: readonly ExcelRowError[]
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Import Errors");
  sheet.columns = [
    { header: "row_number", key: "rowNumber", width: 14 },
    { header: "reg_no", key: "regNo", width: 20 },
    { header: "error_reason", key: "reason", width: 48 },
    { header: "raw_row_json", key: "rawJson", width: 60 },
  ];
  styleHeaderRow(sheet.getRow(1));

  for (const err of errors) {
    sheet.addRow({
      rowNumber: err.rowNumber,
      regNo: sanitizeSpreadsheetCell(err.regNo),
      reason: sanitizeSpreadsheetCell(err.reason),
      rawJson: sanitizeSpreadsheetCell(JSON.stringify(err.raw)),
    });
  }

  const raw = await workbook.xlsx.writeBuffer();
  return toNodeBuffer(raw);
}

/** Generates a full multi-sheet Event Report workbook for superiors. */
export async function buildEventReportWorkbook(params: {
  event: EventRecord;
  roster: readonly EventMarkRow[];
  analytics: EventAnalyticsSummary;
  rounds?: readonly EventRoundRecord[];
  roundMarks?: readonly RoundMarkRecord[];
}): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const rounds = params.rounds ?? [];
  const roundMarks = params.roundMarks ?? [];
  const isTeamEvent = params.event.event_mode === "team";

  const roundMarksByReg = new Map<string, Map<string, RoundMarkRecord>>();
  for (const rm of roundMarks) {
    let byRound = roundMarksByReg.get(rm.registration_id);
    if (!byRound) {
      byRound = new Map();
      roundMarksByReg.set(rm.registration_id, byRound);
    }
    byRound.set(rm.round_id, rm);
  }

  const summarySheet = workbook.addWorksheet("Event Summary");
  summarySheet.columns = [
    { header: "Metric", key: "metric", width: 32 },
    { header: "Value", key: "value", width: 32 },
  ];
  styleHeaderRow(summarySheet.getRow(1));
  summarySheet.addRows([
    { metric: "Event Name", value: sanitizeSpreadsheetCell(params.event.name) },
    { metric: "Date", value: sanitizeSpreadsheetCell(params.event.event_date) },
    { metric: "Venue", value: sanitizeSpreadsheetCell(params.event.venue) },
    { metric: "Status", value: sanitizeSpreadsheetCell(params.event.status) },
    { metric: "Registered Participants", value: params.analytics.registeredCount },
    { metric: "Attended Participants", value: params.analytics.attendedCount },
    { metric: "Attendance Rate (%)", value: `${params.analytics.attendanceRate}%` },
    { metric: "Graded Participants", value: params.analytics.marksSummary.gradedCount },
    {
      metric: "Average Marks",
      value: params.analytics.marksSummary.averageMarks ?? "N/A",
    },
    {
      metric: "Highest Marks",
      value: params.analytics.marksSummary.highestMarks ?? "N/A",
    },
    {
      metric: "Lowest Marks",
      value: params.analytics.marksSummary.lowestMarks ?? "N/A",
    },
  ]);

  const deptSheet = workbook.addWorksheet("Department Split");
  deptSheet.columns = [
    { header: "Department", key: "department", width: 22 },
    { header: "Registered", key: "registered", width: 14 },
    { header: "Attended", key: "attended", width: 14 },
    { header: "Attendance Rate (%)", key: "attendanceRate", width: 20 },
  ];
  styleHeaderRow(deptSheet.getRow(1));
  for (const dept of params.analytics.departmentSplit) {
    deptSheet.addRow({
      ...dept,
      department: sanitizeSpreadsheetCell(dept.department),
    });
  }

  const rosterSheet = workbook.addWorksheet("Attendance and Marks");
  rosterSheet.columns = [
    { header: "reg_no", key: "reg_no", width: 18 },
    { header: "full_name", key: "full_name", width: 26 },
    ...(isTeamEvent ? [{ header: "Team", key: "team_name", width: 20 }] : []),
    { header: "department", key: "department", width: 22 },
    { header: "year_of_study", key: "year_of_study", width: 14 },
    { header: "attended", key: "attended", width: 12 },
    { header: "marked_at", key: "marked_at", width: 24 },
    { header: "marked_by", key: "marked_by_name", width: 22 },
    ...rounds.map((r) => ({
      header: `${r.name} (/${r.max_marks})`,
      key: `round_${r.id}`,
      width: 16,
    })),
    {
      header: rounds.length > 0 ? "Total Marks" : "marks",
      key: "marks",
      width: 14,
    },
    {
      header: rounds.length > 0 ? "Max Marks" : "max_marks",
      key: "max_marks",
      width: 14,
    },
    { header: "remarks", key: "remarks", width: 32 },
  ];
  styleHeaderRow(rosterSheet.getRow(1));
  for (const row of params.roster) {
    const regRoundMap = roundMarksByReg.get(row.registration_id);
    const roundValues: Record<string, number | string> = {};
    for (const r of rounds) {
      const rm = regRoundMap?.get(r.id);
      roundValues[`round_${r.id}`] = rm ? Number(rm.marks) : "";
    }
    rosterSheet.addRow({
      reg_no: sanitizeSpreadsheetCell(row.reg_no),
      full_name: sanitizeSpreadsheetCell(row.full_name),
      ...(isTeamEvent
        ? { team_name: sanitizeSpreadsheetCell(row.team_name ?? "") }
        : {}),
      department: sanitizeSpreadsheetCell(row.department),
      year_of_study: sanitizeSpreadsheetCell(row.year_of_study),
      attended: row.attended ? "Present" : "Absent",
      marked_at: sanitizeSpreadsheetCell(row.marked_at ?? ""),
      marked_by_name: sanitizeSpreadsheetCell(row.marked_by_name ?? ""),
      ...roundValues,
      marks: row.marks ?? "",
      max_marks: row.marks !== null ? row.max_marks : "",
      remarks: sanitizeSpreadsheetCell(row.remarks),
    });
  }

  const raw = await workbook.xlsx.writeBuffer();
  return toNodeBuffer(raw);
}

/** Generates a club-wide Overall Analytics Excel workbook for superiors. */
export async function buildOverallClubReportWorkbook(
  summary: OverallDashboardSummary
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();

  const overviewSheet = workbook.addWorksheet("Club Overview");
  overviewSheet.columns = [
    { header: "Metric", key: "metric", width: 34 },
    { header: "Value", key: "value", width: 22 },
  ];
  styleHeaderRow(overviewSheet.getRow(1));
  overviewSheet.addRows([
    { metric: "Total Unique Participants", value: summary.totalParticipants },
    { metric: "Total Events", value: summary.totalEvents },
    { metric: "Completed Events", value: summary.completedEvents },
    { metric: "Ongoing Events", value: summary.ongoingEvents },
    { metric: "Upcoming Events", value: summary.upcomingEvents },
    { metric: "Repeat Participants (2+ Events)", value: summary.repeatParticipants },
    { metric: "Repeat Participant Rate (%)", value: `${summary.repeatParticipantRate}%` },
    { metric: "Repeat Attended (2+ Events)", value: summary.repeatAttendedParticipants },
    { metric: "Total Registrations", value: summary.totalRegistrations },
    { metric: "Total Attended", value: summary.totalAttended },
    { metric: "Overall Attendance Rate (%)", value: `${summary.overallAttendanceRate}%` },
  ]);

  const trendSheet = workbook.addWorksheet("Event Attendance Trend");
  trendSheet.columns = [
    { header: "Event Name", key: "eventName", width: 30 },
    { header: "Date", key: "eventDate", width: 14 },
    { header: "Status", key: "status", width: 14 },
    { header: "Registered", key: "registeredCount", width: 14 },
    { header: "Attended", key: "attendedCount", width: 14 },
    { header: "Attendance Rate (%)", key: "attendanceRate", width: 20 },
  ];
  styleHeaderRow(trendSheet.getRow(1));
  for (const item of summary.eventTrend) {
    trendSheet.addRow({
      ...item,
      eventName: sanitizeSpreadsheetCell(item.eventName),
    });
  }

  const deptSheet = workbook.addWorksheet("Department Breakdown");
  deptSheet.columns = [
    { header: "Department", key: "department", width: 24 },
    { header: "Registrations", key: "registered", width: 16 },
    { header: "Attended", key: "attended", width: 14 },
    { header: "Attendance Rate (%)", key: "attendanceRate", width: 20 },
  ];
  styleHeaderRow(deptSheet.getRow(1));
  for (const dept of summary.departmentSplit) {
    deptSheet.addRow({
      ...dept,
      department: sanitizeSpreadsheetCell(dept.department),
    });
  }

  const raw = await workbook.xlsx.writeBuffer();
  return toNodeBuffer(raw);
}
