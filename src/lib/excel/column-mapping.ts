import { normalizeRegNo } from "@/lib/validation/schemas";

export interface ParsedParticipantRow {
  rowNumber: number;
  reg_no: string;
  full_name: string;
  department: string;
  year_of_study: string;
  email: string;
  phone: string;
  team_name: string;
}

export interface TeamImportBucket {
  teamName: string;
  count: number;
  existingCount: number;
  totalCount: number;
  status: "valid" | "undersized" | "oversized";
}

export interface TeamImportSummary {
  totalTeams: number;
  unassignedCount: number;
  minSize: number;
  maxSize: number;
  teams: TeamImportBucket[];
  undersizedTeams: TeamImportBucket[];
  oversizedTeams: TeamImportBucket[];
}

export interface ExcelRowError {
  rowNumber: number;
  regNo: string;
  reason: string;
  raw: Record<string, string>;
}

export type ParticipantParseResult =
  | {
      ok: false;
      missingColumns: string[];
      detectedHeaders: string[];
    }
  | {
      ok: true;
      validRows: ParsedParticipantRow[];
      errorRows: ExcelRowError[];
      duplicateInSheetSkipped: number;
      duplicateRegNos: string[];
    };

export interface ParsedMarksRow {
  rowNumber: number;
  reg_no: string;
  marks: number;
  max_marks: number;
  remarks: string;
}

export type MarksParseResult =
  | {
      ok: false;
      missingColumns: string[];
      detectedHeaders: string[];
    }
  | {
      ok: true;
      validRows: ParsedMarksRow[];
      errorRows: ExcelRowError[];
      duplicateInSheetSkipped: number;
    };

function normalizeHeaderKey(header: string): string {
  return header
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");
}

/** Converts arbitrary Excel cell primitives or rich cell objects to clean trimmed strings. */
export function extractCellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "";
    return String(value).trim();
  }
  if (typeof value === "boolean") return value ? "true" : "false";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    if ("result" in obj && obj.result !== undefined) {
      return extractCellText(obj.result);
    }
    if ("text" in obj && typeof obj.text === "string") {
      return obj.text.trim();
    }
    if ("richText" in obj && Array.isArray(obj.richText)) {
      return obj.richText
        .map((part) => {
          if (
            part &&
            typeof part === "object" &&
            "text" in part &&
            typeof (part as Record<string, unknown>).text === "string"
          ) {
            return (part as Record<string, unknown>).text as string;
          }
          return "";
        })
        .join("")
        .trim();
    }
  }
  return String(value).trim();
}

const PARTICIPANT_HEADER_ALIASES = {
  reg_no: new Set([
    "reg no",
    "regno",
    "registration number",
    "registration no",
    "register number",
    "register no",
    "roll no",
    "roll number",
  ]),
  full_name: new Set([
    "full name",
    "fullname",
    "name",
    "student name",
    "participant name",
  ]),
  department: new Set(["department", "dept", "branch", "programme"]),
  year_of_study: new Set([
    "year of study",
    "year",
    "academic year",
    "study year",
    "sem",
    "semester",
  ]),
  email: new Set(["email", "email address", "e mail", "mail", "student email"]),
  phone: new Set([
    "phone",
    "phone number",
    "mobile",
    "mobile number",
    "contact",
    "contact number",
  ]),
  team_name: new Set([
    "team name",
    "team",
    "teamname",
    "group name",
    "group",
    "squad",
  ]),
} as const;

const MARKS_HEADER_ALIASES = {
  reg_no: PARTICIPANT_HEADER_ALIASES.reg_no,
  marks: new Set([
    "marks",
    "score",
    "obtained marks",
    "marks obtained",
    "points",
  ]),
  max_marks: new Set([
    "max marks",
    "maximum marks",
    "total marks",
    "out of",
    "max score",
  ]),
  remarks: new Set(["remarks", "remark", "notes", "note", "feedback", "comment"]),
} as const;

function mapHeaders<K extends string>(
  rawHeaders: readonly string[],
  aliases: Record<K, ReadonlySet<string>>
): Partial<Record<K, number>> {
  const indexMap: Partial<Record<K, number>> = {};
  const keys = Object.keys(aliases) as K[];

  rawHeaders.forEach((raw, idx) => {
    const normalized = normalizeHeaderKey(raw);
    if (!normalized) return;
    for (const key of keys) {
      if (indexMap[key] === undefined && aliases[key].has(normalized)) {
        indexMap[key] = idx;
        break;
      }
    }
  });

  return indexMap;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REG_NO_REGEX = /^[A-Z0-9][A-Z0-9/_-]{1,39}$/;

/** Validates headers and parses participant rows from worksheet matrix data. */
export function parseParticipantMatrix(
  matrix: readonly (readonly unknown[])[]
): ParticipantParseResult {
  if (matrix.length === 0) {
    return {
      ok: false,
      missingColumns: ["reg_no", "full_name (or name)", "department"],
      detectedHeaders: [],
    };
  }

  const headerRow = (matrix[0] ?? []).map((cell) => extractCellText(cell));
  const colIndex = mapHeaders(headerRow, PARTICIPANT_HEADER_ALIASES);

  const missingColumns: string[] = [];
  if (colIndex.reg_no === undefined) missingColumns.push("reg_no");
  if (colIndex.full_name === undefined) missingColumns.push("full_name (or name)");
  if (colIndex.department === undefined) missingColumns.push("department");

  if (missingColumns.length > 0) {
    return {
      ok: false,
      missingColumns,
      detectedHeaders: headerRow.filter(Boolean),
    };
  }

  const validRows: ParsedParticipantRow[] = [];
  const errorRows: ExcelRowError[] = [];
  const seenRegNos = new Set<string>();
  const duplicateRegNos: string[] = [];
  let duplicateInSheetSkipped = 0;

  for (let i = 1; i < matrix.length; i += 1) {
    const row = matrix[i] ?? [];
    const rowNumber = i + 1;

    const cellsAsText = headerRow.map((_, idx) => extractCellText(row[idx]));
    if (cellsAsText.every((cell) => cell === "")) {
      continue;
    }

    const rawRecord: Record<string, string> = {};
    headerRow.forEach((header, idx) => {
      if (header) {
        rawRecord[header] = cellsAsText[idx] ?? "";
      }
    });

    const rawRegNo =
      colIndex.reg_no !== undefined ? (cellsAsText[colIndex.reg_no] ?? "") : "";
    const regNo = normalizeRegNo(rawRegNo);
    const fullName =
      colIndex.full_name !== undefined
        ? (cellsAsText[colIndex.full_name] ?? "").replace(/\s+/g, " ")
        : "";
    const department =
      colIndex.department !== undefined
        ? (cellsAsText[colIndex.department] ?? "").replace(/\s+/g, " ")
        : "";
    const yearOfStudy =
      colIndex.year_of_study !== undefined
        ? (cellsAsText[colIndex.year_of_study] ?? "")
        : "";
    const email =
      colIndex.email !== undefined
        ? (cellsAsText[colIndex.email] ?? "").toLowerCase()
        : "";
    const phone =
      colIndex.phone !== undefined ? (cellsAsText[colIndex.phone] ?? "") : "";
    const teamName =
      colIndex.team_name !== undefined
        ? (cellsAsText[colIndex.team_name] ?? "").replace(/\s+/g, " ")
        : "";

    const reasons: string[] = [];
    if (!regNo) {
      reasons.push("Missing registration number");
    } else if (!REG_NO_REGEX.test(regNo)) {
      reasons.push("Invalid registration number format");
    }
    if (!fullName) {
      reasons.push("Missing participant name");
    }
    if (!department) {
      reasons.push("Missing department");
    }
    if (email && !EMAIL_REGEX.test(email)) {
      reasons.push("Invalid email format");
    }

    if (teamName.length > 100) {
      reasons.push("Team name must be 100 characters or fewer");
    }

    if (reasons.length > 0) {
      errorRows.push({
        rowNumber,
        regNo: regNo || rawRegNo,
        reason: reasons.join("; "),
        raw: rawRecord,
      });
      continue;
    }

    if (seenRegNos.has(regNo)) {
      duplicateInSheetSkipped += 1;
      duplicateRegNos.push(regNo);
      continue;
    }

    seenRegNos.add(regNo);
    validRows.push({
      rowNumber,
      reg_no: regNo,
      full_name: fullName,
      department,
      year_of_study: yearOfStudy,
      email,
      phone,
      team_name: teamName,
    });
  }

  return {
    ok: true,
    validRows,
    errorRows,
    duplicateInSheetSkipped,
    duplicateRegNos,
  };
}

/**
 * Computes per-team counts (sheet + existing event registrations not duplicated
 * by reg_no) and classifies each team against [minSize, maxSize].
 */
export function computeTeamImportSummary(params: {
  rows: readonly ParsedParticipantRow[];
  minSize: number;
  maxSize: number;
  existingTeamMembers?: readonly { reg_no: string; team_name: string }[];
}): TeamImportSummary {
  const minSize = Math.max(2, Math.min(6, params.minSize));
  const maxSize = Math.max(minSize, Math.min(6, params.maxSize));

  const teamMap = new Map<
    string,
    { displayName: string; sheetRegNos: Set<string>; existingRegNos: Set<string> }
  >();
  let unassignedCount = 0;

  for (const row of params.rows) {
    const clean = row.team_name.trim();
    if (!clean) {
      unassignedCount += 1;
      continue;
    }
    const key = clean.toLowerCase();
    let bucket = teamMap.get(key);
    if (!bucket) {
      bucket = {
        displayName: clean,
        sheetRegNos: new Set(),
        existingRegNos: new Set(),
      };
      teamMap.set(key, bucket);
    }
    bucket.sheetRegNos.add(row.reg_no);
  }

  for (const existing of params.existingTeamMembers ?? []) {
    const clean = existing.team_name.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    const bucket = teamMap.get(key);
    if (!bucket) continue;
    if (!bucket.sheetRegNos.has(existing.reg_no.toUpperCase())) {
      bucket.existingRegNos.add(existing.reg_no.toUpperCase());
    }
  }

  const teams: TeamImportBucket[] = Array.from(teamMap.values())
    .map((bucket) => {
      const count = bucket.sheetRegNos.size;
      const existingCount = bucket.existingRegNos.size;
      const totalCount = count + existingCount;
      const status: TeamImportBucket["status"] =
        totalCount > maxSize
          ? "oversized"
          : totalCount < minSize
            ? "undersized"
            : "valid";
      return {
        teamName: bucket.displayName,
        count,
        existingCount,
        totalCount,
        status,
      };
    })
    .sort((a, b) => a.teamName.localeCompare(b.teamName));

  return {
    totalTeams: teams.length,
    unassignedCount,
    minSize,
    maxSize,
    teams,
    undersizedTeams: teams.filter((t) => t.status === "undersized"),
    oversizedTeams: teams.filter((t) => t.status === "oversized"),
  };
}

/** Validates headers and parses marks rows from worksheet matrix data. */
export function parseMarksMatrix(
  matrix: readonly (readonly unknown[])[],
  defaultMaxMarks: number
): MarksParseResult {
  if (matrix.length === 0) {
    return {
      ok: false,
      missingColumns: ["reg_no", "marks"],
      detectedHeaders: [],
    };
  }

  const headerRow = (matrix[0] ?? []).map((cell) => extractCellText(cell));
  const colIndex = mapHeaders(headerRow, MARKS_HEADER_ALIASES);

  const missingColumns: string[] = [];
  if (colIndex.reg_no === undefined) missingColumns.push("reg_no");
  if (colIndex.marks === undefined) missingColumns.push("marks");

  if (missingColumns.length > 0) {
    return {
      ok: false,
      missingColumns,
      detectedHeaders: headerRow.filter(Boolean),
    };
  }

  const validRows: ParsedMarksRow[] = [];
  const errorRows: ExcelRowError[] = [];
  const seenRegNos = new Set<string>();
  let duplicateInSheetSkipped = 0;

  for (let i = 1; i < matrix.length; i += 1) {
    const row = matrix[i] ?? [];
    const rowNumber = i + 1;
    const cellsAsText = headerRow.map((_, idx) => extractCellText(row[idx]));
    if (cellsAsText.every((cell) => cell === "")) {
      continue;
    }

    const rawRecord: Record<string, string> = {};
    headerRow.forEach((header, idx) => {
      if (header) rawRecord[header] = cellsAsText[idx] ?? "";
    });

    const rawRegNo =
      colIndex.reg_no !== undefined ? (cellsAsText[colIndex.reg_no] ?? "") : "";
    const regNo = normalizeRegNo(rawRegNo);
    const rawMarks =
      colIndex.marks !== undefined ? (cellsAsText[colIndex.marks] ?? "") : "";
    const rawMaxMarks =
      colIndex.max_marks !== undefined
        ? (cellsAsText[colIndex.max_marks] ?? "")
        : "";
    const remarks =
      colIndex.remarks !== undefined
        ? (cellsAsText[colIndex.remarks] ?? "")
        : "";

    const marksNum = Number(rawMarks);
    const maxMarksNum =
      rawMaxMarks === "" ? defaultMaxMarks : Number(rawMaxMarks);

    const reasons: string[] = [];
    if (!regNo || !REG_NO_REGEX.test(regNo)) {
      reasons.push("Missing or invalid registration number");
    }
    if (rawMarks === "" || !Number.isFinite(marksNum) || marksNum < 0) {
      reasons.push("Marks must be a non-negative number");
    }
    if (!Number.isFinite(maxMarksNum) || maxMarksNum <= 0) {
      reasons.push("Max marks must be greater than 0");
    } else if (Number.isFinite(marksNum) && marksNum > maxMarksNum) {
      reasons.push(`Marks (${marksNum}) exceed max marks (${maxMarksNum})`);
    }

    if (reasons.length > 0) {
      errorRows.push({
        rowNumber,
        regNo: regNo || rawRegNo,
        reason: reasons.join("; "),
        raw: rawRecord,
      });
      continue;
    }

    if (seenRegNos.has(regNo)) {
      duplicateInSheetSkipped += 1;
      continue;
    }

    seenRegNos.add(regNo);
    validRows.push({
      rowNumber,
      reg_no: regNo,
      marks: marksNum,
      max_marks: maxMarksNum,
      remarks,
    });
  }

  return {
    ok: true,
    validRows,
    errorRows,
    duplicateInSheetSkipped,
  };
}
