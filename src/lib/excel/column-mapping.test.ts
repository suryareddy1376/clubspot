import { describe, expect, it } from "vitest";
import {
  computeTeamImportSummary,
  parseMarksMatrix,
  parseParticipantMatrix,
} from "./column-mapping";

describe("Excel column mapping and validation", () => {
  it("rejects files missing required columns and names them", () => {
    const result = parseParticipantMatrix([
      ["Registration Number", "Email"],
      ["99220041001", "student@example.com"],
    ]);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.missingColumns).toEqual([
        "full_name (or name)",
        "department",
      ]);
    }
  });

  it("parses valid rows, deduplicates repeated registration numbers, and flags error rows", () => {
    const result = parseParticipantMatrix([
      ["Reg No", "Full Name", "Dept", "Year", "Email", "Phone"],
      [" 99220041001 ", "Karthik R", "CSE", "3rd Year", "karthik@example.com", "9876543210"],
      ["99220041001", "Karthik R Duplicate", "CSE", "3rd Year", "", ""],
      ["99220041002", "", "ECE", "2nd Year", "bad-email", ""],
      ["", "", "", "", "", ""],
      [{ richText: [{ text: "21bec015" }] }, "Divya S", "ECE", "4th Year", "", ""],
    ]);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.validRows).toHaveLength(2);
      expect(result.validRows[0]?.reg_no).toBe("99220041001");
      expect(result.validRows[1]?.reg_no).toBe("21BEC015");
      expect(result.duplicateInSheetSkipped).toBe(1);
      expect(result.errorRows).toHaveLength(1);
      expect(result.errorRows[0]?.rowNumber).toBe(4);
      expect(result.errorRows[0]?.reason).toContain("Missing participant name");
      expect(result.errorRows[0]?.reason).toContain("Invalid email format");
    }
  });

  it("validates marks sheet headers and enforces marks <= max_marks", () => {
    const missing = parseMarksMatrix([["Reg No", "Remarks"]], 100);
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.missingColumns).toEqual(["marks"]);
    }

    const parsed = parseMarksMatrix(
      [
        ["reg_no", "marks", "max_marks", "remarks"],
        ["99220041001", 88, 100, "Winner"],
        ["99220041002", 110, 100, "Overflow"],
        ["99220041003", -5, "", "Negative"],
      ],
      100
    );

    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.validRows).toHaveLength(1);
      expect(parsed.errorRows).toHaveLength(2);
    }
  });

  it("parses team_name aliases and classifies valid, undersized, oversized, and unassigned teams", () => {
    const parsed = parseParticipantMatrix([
      ["Squad", "Reg No", "Name", "Dept"],
      ["Team Alpha", "REG001", "Aarav", "CSE"],
      ["team alpha", "REG002", "Divya", "IT"],
      ["Team Beta", "REG003", "Karthik", "ECE"],
      ["Team Gamma", "REG004", "Meera", "AIDS"],
      ["Team Gamma", "REG005", "Rohan", "EEE"],
      ["Team Gamma", "REG006", "Sneha", "MECH"],
      ["", "REG007", "Solo Student", "CSE"],
    ]);

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.validRows[0]?.team_name).toBe("Team Alpha");
    expect(parsed.validRows[6]?.team_name).toBe("");

    const summary = computeTeamImportSummary({
      rows: parsed.validRows,
      minSize: 2,
      maxSize: 3,
      existingTeamMembers: [
        { reg_no: "REG001", team_name: "Team Alpha" }, // duplicate reg_no: not double counted
        { reg_no: "REG099", team_name: "Team Gamma" }, // pushes Gamma from 3 -> 4 (oversized)
      ],
    });

    expect(summary.totalTeams).toBe(3);
    expect(summary.unassignedCount).toBe(1);
    expect(summary.undersizedTeams.map((t) => t.teamName)).toEqual(["Team Beta"]);
    expect(summary.oversizedTeams.map((t) => t.teamName)).toEqual(["Team Gamma"]);
    const alpha = summary.teams.find((t) => t.teamName === "Team Alpha");
    expect(alpha?.totalCount).toBe(2);
    expect(alpha?.status).toBe("valid");
  });
});
