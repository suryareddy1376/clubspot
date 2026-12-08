import { describe, expect, it } from "vitest";
import { parseMarksMatrix, parseParticipantMatrix } from "./column-mapping";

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
});
