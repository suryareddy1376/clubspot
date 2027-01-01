import { Readable } from "node:stream";
import ExcelJS from "exceljs";
import type { ExcelRowError } from "@/lib/excel/column-mapping";
import type {
  EventAnalyticsSummary,
  OverallClubReportData,
  OverallDashboardSummary,
} from "@/lib/domain/analytics";
import { DEFAULT_CLUB_TIMEZONE } from "@/lib/utils/timezone";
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
      header: rounds.length > 0 ? "Average Marks (%)" : "marks",
      key: "marks",
      width: 18,
    },
    {
      header: rounds.length > 0 ? "Out Of" : "max_marks",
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

function formatReportTimestamp(
  date: Date = new Date(),
  timeZone: string = DEFAULT_CLUB_TIMEZONE
): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZoneName: "short",
  }).format(date);
}

function applySheetPolish(
  sheet: ExcelJS.Worksheet,
  columnCount: number,
  enableFilter: boolean = true
): void {
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  if (enableFilter && columnCount > 0) {
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: Math.max(sheet.rowCount, 1), column: columnCount },
    };
  }
}

/** Generates a club-wide Overall Analytics Excel workbook for superiors. */
export async function buildOverallClubReportWorkbook(
  summary: OverallDashboardSummary,
  options?: {
    generatedAt?: Date;
    timeZone?: string;
    details?: Omit<OverallClubReportData, "summary">;
  }
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const generatedAt = formatReportTimestamp(
    options?.generatedAt,
    options?.timeZone
  );
  const details = options?.details;

  const overviewSheet = workbook.addWorksheet("Club Overview");
  overviewSheet.columns = [
    { header: "Metric", key: "metric", width: 34 },
    { header: "Value", key: "value", width: 28 },
  ];
  styleHeaderRow(overviewSheet.getRow(1));
  overviewSheet.addRows([
    { metric: "Report Generated At", value: sanitizeSpreadsheetCell(generatedAt) },
    { metric: "Total Unique Participants", value: summary.totalParticipants },
    { metric: "Total Events", value: summary.totalEvents },
    { metric: "Completed Events", value: summary.completedEvents },
    { metric: "Ongoing Events", value: summary.ongoingEvents },
    { metric: "Upcoming Events", value: summary.upcomingEvents },
    { metric: "Repeat Attended (2+ Events)", value: summary.repeatAttendedParticipants },
    { metric: "Repeat Attended Rate (%)", value: `${summary.repeatAttendedRate}%` },
    {
      metric: "Enrolled in 2+ Events",
      value: summary.repeatRegisteredParticipants ?? "N/A",
    },
    {
      metric: "Enrolled in 2+ Rate (%)",
      value:
        summary.repeatRegisteredRate !== undefined
          ? `${summary.repeatRegisteredRate}%`
          : "N/A",
    },
    { metric: "Total Registrations", value: summary.totalRegistrations },
    { metric: "Total Attended", value: summary.totalAttended },
    { metric: "Overall Attendance Rate (%)", value: `${summary.overallAttendanceRate}%` },
  ]);
  applySheetPolish(overviewSheet, 2, false);

  const trendSheet = workbook.addWorksheet("Event Attendance Trend");
  if (details) {
    trendSheet.columns = [
      { header: "Event Name", key: "eventName", width: 30 },
      { header: "Date", key: "eventDate", width: 14 },
      { header: "Venue", key: "venue", width: 24 },
      { header: "Status", key: "status", width: 14 },
      { header: "Format", key: "format", width: 14 },
      { header: "Sessions", key: "sessionCount", width: 12 },
      { header: "Teams", key: "teamCount", width: 10 },
      { header: "Registered", key: "registeredCount", width: 14 },
      { header: "Attended", key: "attendedCount", width: 14 },
      { header: "Attendance Rate (%)", key: "attendanceRate", width: 20 },
      { header: "Graded", key: "gradedCount", width: 12 },
      { header: "Avg Marks", key: "averageMarks", width: 14 },
      { header: "Highest Marks", key: "highestMarks", width: 14 },
      { header: "Max Marks", key: "maxMarks", width: 12 },
    ];
    styleHeaderRow(trendSheet.getRow(1));
    for (const item of details.events) {
      trendSheet.addRow({
        eventName: sanitizeSpreadsheetCell(item.eventName),
        eventDate: sanitizeSpreadsheetCell(item.eventDate),
        venue: sanitizeSpreadsheetCell(item.venue),
        status: sanitizeSpreadsheetCell(item.status),
        format: item.eventMode === "team" ? "Team" : "Individual",
        sessionCount: item.sessionCount,
        teamCount: item.eventMode === "team" ? item.teamCount : "",
        registeredCount: item.registeredCount,
        attendedCount: item.attendedCount,
        attendanceRate: item.attendanceRate,
        gradedCount: item.gradedCount,
        averageMarks: item.averageMarks ?? "",
        highestMarks: item.highestMarks ?? "",
        maxMarks: item.maxMarks,
      });
    }
    applySheetPolish(trendSheet, 14);
  } else {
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
    applySheetPolish(trendSheet, 6);
  }

  const deptSheet = workbook.addWorksheet("Department Breakdown");
  if (details) {
    deptSheet.columns = [
      { header: "Department", key: "department", width: 34 },
      { header: "Unique Students", key: "uniqueParticipants", width: 18 },
      { header: "Registrations", key: "registered", width: 16 },
      { header: "Attended", key: "attended", width: 14 },
      { header: "Attendance Rate (%)", key: "attendanceRate", width: 20 },
    ];
    styleHeaderRow(deptSheet.getRow(1));
    for (const dept of details.departments) {
      deptSheet.addRow({
        ...dept,
        department: sanitizeSpreadsheetCell(dept.department),
      });
    }
    applySheetPolish(deptSheet, 5);
  } else {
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
    applySheetPolish(deptSheet, 4);
  }

  if (details) {
    const participantsSheet = workbook.addWorksheet("Participants Summary");
    participantsSheet.columns = [
      { header: "Reg No", key: "regNo", width: 18 },
      { header: "Name", key: "fullName", width: 28 },
      { header: "Department", key: "department", width: 32 },
      { header: "Year", key: "yearOfStudy", width: 14 },
      { header: "Email", key: "email", width: 28 },
      { header: "Phone", key: "phone", width: 16 },
      { header: "Events Enrolled", key: "eventsRegistered", width: 16 },
      { header: "Events Attended", key: "eventsAttended", width: 16 },
      { header: "Attendance Rate (%)", key: "attendanceRate", width: 20 },
      { header: "Events Graded", key: "eventsGraded", width: 14 },
      { header: "Total Marks", key: "totalMarks", width: 14 },
      { header: "Total Max", key: "totalMaxMarks", width: 14 },
      { header: "Avg Score (%)", key: "averagePercent", width: 14 },
    ];
    styleHeaderRow(participantsSheet.getRow(1));
    for (const p of details.participants) {
      participantsSheet.addRow({
        regNo: sanitizeSpreadsheetCell(p.regNo),
        fullName: sanitizeSpreadsheetCell(p.fullName),
        department: sanitizeSpreadsheetCell(p.department),
        yearOfStudy: sanitizeSpreadsheetCell(p.yearOfStudy),
        email: sanitizeSpreadsheetCell(p.email),
        phone: sanitizeSpreadsheetCell(p.phone),
        eventsRegistered: p.eventsRegistered,
        eventsAttended: p.eventsAttended,
        attendanceRate: p.attendanceRate,
        eventsGraded: p.eventsGraded,
        totalMarks: p.totalMarks ?? "",
        totalMaxMarks: p.totalMaxMarks ?? "",
        averagePercent: p.averagePercent ?? "",
      });
    }
    applySheetPolish(participantsSheet, 13);
  }

  const raw = await workbook.xlsx.writeBuffer();
  return toNodeBuffer(raw);
}

/**
 * Generates a dedicated Marks Export workbook with individual round breakdown
 * and (for team events) a Team Summary worksheet.
 */
export async function buildMarksExportWorkbook(params: {
  event: EventRecord;
  roster: readonly EventMarkRow[];
  rounds?: readonly EventRoundRecord[];
  roundMarks?: readonly RoundMarkRecord[];
}): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const isTeam = params.event.event_mode === "team";
  const rounds = params.rounds ?? [];
  const roundMarks = params.roundMarks ?? [];

  const roundMarksByReg = new Map<string, Map<string, RoundMarkRecord>>();
  for (const rm of roundMarks) {
    let byRound = roundMarksByReg.get(rm.registration_id);
    if (!byRound) {
      byRound = new Map();
      roundMarksByReg.set(rm.registration_id, byRound);
    }
    byRound.set(rm.round_id, rm);
  }

  const sheet = workbook.addWorksheet("Marks");
  sheet.columns = [
    { header: "Reg No", key: "reg_no", width: 18 },
    { header: "Name", key: "full_name", width: 26 },
    ...(isTeam ? [{ header: "Team", key: "team_name", width: 22 }] : []),
    { header: "Department", key: "department", width: 28 },
    { header: "Year", key: "year_of_study", width: 14 },
    { header: "Attendance", key: "attendance", width: 14 },
    ...rounds.map((r) => ({
      header: `${r.name} (/${r.max_marks})`,
      key: `round_${r.id}`,
      width: 16,
    })),
    {
      header: rounds.length > 0 ? "Average Marks (%)" : "Marks",
      key: "marks",
      width: 18,
    },
    { header: rounds.length > 0 ? "Out Of" : "Max Marks", key: "max_marks", width: 14 },
    { header: "Percent (%)", key: "percent", width: 14 },
    { header: "Remarks", key: "remarks", width: 30 },
  ];
  styleHeaderRow(sheet.getRow(1));

  const sortedRoster = [...params.roster].sort((a, b) => {
    const aScored = a.marks !== null;
    const bScored = b.marks !== null;
    if (aScored && !bScored) return -1;
    if (!aScored && bScored) return 1;
    if (aScored && bScored && b.marks !== a.marks) {
      return Number(b.marks) - Number(a.marks);
    }
    return a.reg_no.localeCompare(b.reg_no);
  });

  for (const row of sortedRoster) {
    const perRound: Record<string, number | string> = {};
    const byRound = roundMarksByReg.get(row.registration_id);
    for (const r of rounds) {
      const rm = byRound?.get(r.id);
      perRound[`round_${r.id}`] = rm ? Number(rm.marks) : "";
    }
    const maxMarks = Number(row.max_marks);
    const percent =
      row.marks !== null && maxMarks > 0
        ? Math.round((Number(row.marks) / maxMarks) * 1000) / 10
        : "";

    sheet.addRow({
      reg_no: sanitizeSpreadsheetCell(row.reg_no),
      full_name: sanitizeSpreadsheetCell(row.full_name),
      ...(isTeam
        ? { team_name: sanitizeSpreadsheetCell(row.team_name ?? "") }
        : {}),
      department: sanitizeSpreadsheetCell(row.department),
      year_of_study: sanitizeSpreadsheetCell(row.year_of_study),
      attendance: row.attended ? "Present" : "Absent",
      ...perRound,
      marks: row.marks !== null ? Number(row.marks) : "",
      max_marks: maxMarks,
      percent,
      remarks: sanitizeSpreadsheetCell(row.remarks ?? ""),
    });
  }

  if (isTeam) {
    const teamSheet = workbook.addWorksheet("Team Summary");
    teamSheet.columns = [
      { header: "Team", key: "team_name", width: 24 },
      { header: "Members", key: "members", width: 12 },
      { header: "Present", key: "present", width: 12 },
      { header: "Graded", key: "graded", width: 12 },
      ...rounds.map((r) => ({
        header: `${r.name} Avg`,
        key: `round_avg_${r.id}`,
        width: 14,
      })),
      { header: "Team Avg Total", key: "avg_total", width: 16 },
      { header: "Team Sum Total", key: "sum_total", width: 16 },
      { header: "Max Marks", key: "max_marks", width: 14 },
      { header: "Avg Percent (%)", key: "percent", width: 16 },
    ];
    styleHeaderRow(teamSheet.getRow(1));

    const grouped = new Map<string, EventMarkRow[]>();
    for (const r of params.roster) {
      const name = (r.team_name ?? "").trim();
      if (!name) continue;
      const list = grouped.get(name) ?? [];
      list.push(r);
      grouped.set(name, list);
    }

    const defaultRoundMax =
      rounds.length > 0
        ? rounds.reduce((sum, r) => sum + Number(r.max_marks), 0)
        : Number(params.event.default_max_marks);

    const summaries = Array.from(grouped.entries())
      .map(([teamName, members]) => {
        const present = members.filter((m) => m.attended).length;
        const gradedMembers = members.filter((m) => m.marks !== null);
        const totalRoundMax =
          gradedMembers.find((m) => Number(m.max_marks) > 0)?.max_marks ??
          defaultRoundMax;
        const sumTotal = gradedMembers.reduce(
          (sum, m) => sum + Number(m.marks ?? 0),
          0
        );
        const avgTotal =
          gradedMembers.length > 0
            ? Math.round((sumTotal / gradedMembers.length) * 100) / 100
            : null;

        const roundAvgs: Record<string, number | string> = {};
        for (const r of rounds) {
          const vals = members
            .map((m) => roundMarksByReg.get(m.registration_id)?.get(r.id))
            .filter((v): v is RoundMarkRecord => Boolean(v))
            .map((v) => Number(v.marks));
          roundAvgs[`round_avg_${r.id}`] =
            vals.length > 0
              ? Math.round((vals.reduce((s, v) => s + v, 0) / vals.length) * 100) /
                100
              : "";
        }

        return {
          team_name: teamName,
          members: members.length,
          present,
          graded: gradedMembers.length,
          roundAvgs,
          avgTotal,
          sumTotal:
            gradedMembers.length > 0 ? Math.round(sumTotal * 100) / 100 : "",
          max_marks: totalRoundMax,
          percent:
            avgTotal !== null && totalRoundMax > 0
              ? Math.round((avgTotal / totalRoundMax) * 1000) / 10
              : "",
        };
      })
      .sort((a, b) => {
        if (a.avgTotal === null && b.avgTotal === null) {
          return a.team_name.localeCompare(b.team_name);
        }
        if (a.avgTotal === null) return 1;
        if (b.avgTotal === null) return -1;
        return b.avgTotal - a.avgTotal;
      });

    for (const s of summaries) {
      teamSheet.addRow({
        team_name: sanitizeSpreadsheetCell(s.team_name),
        members: s.members,
        present: s.present,
        graded: s.graded,
        ...s.roundAvgs,
        avg_total: s.avgTotal ?? "",
        sum_total: s.sumTotal,
        max_marks: s.max_marks,
        percent: s.percent,
      });
    }
  }

  const raw = await workbook.xlsx.writeBuffer();
  return toNodeBuffer(raw);
}

export type FollowupScope = "absent" | "unassigned" | "all";

function filterFollowupRows(
  roster: readonly EventMarkRow[],
  scope: FollowupScope,
  isTeam: boolean
) {
  const rows: { category: string; row: EventMarkRow }[] = [];
  for (const row of roster) {
    const isAbsent = !row.attended;
    const isUnassigned = isTeam && !(row.team_name ?? "").trim();

    if (scope === "absent" && !isAbsent) continue;
    if (scope === "unassigned" && !isUnassigned) continue;
    if (scope === "all" && !isAbsent && !isUnassigned) continue;

    const category =
      isAbsent && isUnassigned
        ? "Absent & Unassigned"
        : isAbsent
          ? "Absent"
          : "Unassigned";
    rows.push({ category, row });
  }
  return rows.sort((a, b) => a.row.reg_no.localeCompare(b.row.reg_no));
}

/**
 * Generates an Excel follow-up workbook for Absent and/or Unassigned students
 * (useful for reminders, team cleanup, or faculty OD clearance).
 */
export async function buildFollowupExportWorkbook(params: {
  event: EventRecord;
  roster: readonly EventMarkRow[];
  scope: FollowupScope;
}): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const isTeam = params.event.event_mode === "team";
  const filtered = filterFollowupRows(params.roster, params.scope, isTeam);

  const sheetTitle =
    params.scope === "absent"
      ? "Absent Students"
      : params.scope === "unassigned"
        ? "Unassigned Students"
        : "Follow-up List";
  const sheet = workbook.addWorksheet(sheetTitle);
  sheet.columns = [
    { header: "Status", key: "category", width: 22 },
    { header: "Reg No", key: "reg_no", width: 18 },
    { header: "Name", key: "full_name", width: 26 },
    ...(isTeam ? [{ header: "Team", key: "team_name", width: 22 }] : []),
    { header: "Department", key: "department", width: 28 },
    { header: "Year", key: "year_of_study", width: 14 },
    { header: "Email", key: "email", width: 28 },
    { header: "Phone", key: "phone", width: 16 },
    { header: "Attendance", key: "attendance", width: 14 },
  ];
  styleHeaderRow(sheet.getRow(1));

  for (const { category, row } of filtered) {
    sheet.addRow({
      category,
      reg_no: sanitizeSpreadsheetCell(row.reg_no),
      full_name: sanitizeSpreadsheetCell(row.full_name),
      ...(isTeam
        ? { team_name: sanitizeSpreadsheetCell(row.team_name ?? "") }
        : {}),
      department: sanitizeSpreadsheetCell(row.department),
      year_of_study: sanitizeSpreadsheetCell(row.year_of_study),
      email: sanitizeSpreadsheetCell(row.email),
      phone: sanitizeSpreadsheetCell(row.phone),
      attendance: row.attended ? "Present" : "Absent",
    });
  }

  const raw = await workbook.xlsx.writeBuffer();
  return toNodeBuffer(raw);
}

function escapeCsvCell(value: unknown): string {
  const safe = String(sanitizeSpreadsheetCell(value ?? ""));
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/** Generates a UTF-8 BOM CSV for Absent and/or Unassigned students. */
export function buildFollowupCsv(params: {
  event: EventRecord;
  roster: readonly EventMarkRow[];
  scope: FollowupScope;
}): string {
  const isTeam = params.event.event_mode === "team";
  const filtered = filterFollowupRows(params.roster, params.scope, isTeam);

  const headers = [
    "Status",
    "Reg No",
    "Name",
    ...(isTeam ? ["Team"] : []),
    "Department",
    "Year",
    "Email",
    "Phone",
    "Attendance",
  ];

  const lines = [headers.map(escapeCsvCell).join(",")];
  for (const { category, row } of filtered) {
    lines.push(
      [
        category,
        row.reg_no,
        row.full_name,
        ...(isTeam ? [row.team_name ?? ""] : []),
        row.department,
        row.year_of_study,
        row.email,
        row.phone,
        row.attended ? "Present" : "Absent",
      ]
        .map(escapeCsvCell)
        .join(",")
    );
  }
  return `\uFEFF${lines.join("\r\n")}`;
}
