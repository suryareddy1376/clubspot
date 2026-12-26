import { describe, expect, it } from "vitest";
import type { EventMarkRow } from "@/lib/types/database";
import { cleanScannedRegNo, lookupScannedParticipant } from "./barcode";

const makeRow = (overrides: Partial<EventMarkRow>): EventMarkRow => ({
  registration_id: "r1",
  participant_id: "p1",
  event_id: "e1",
  reg_no: "99230041001",
  full_name: "Aarav Kumar",
  department: "CSE",
  year_of_study: "3rd Year",
  email: "",
  phone: "",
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
  ...overrides,
});

describe("barcode scanner helpers", () => {
  it("cleans Code 39 wrappers, whitespace, and HID control characters", () => {
    expect(cleanScannedRegNo("  *99230041001*\r\n")).toBe("99230041001");
    expect(cleanScannedRegNo("kare 2026 001\t")).toBe("KARE2026001");
    expect(cleanScannedRegNo("   ")).toBe("");
  });

  it("classifies scanned participants as ready, already_present, or not_found with team counts", () => {
    const roster = [
      makeRow({ registration_id: "r1", reg_no: "99230041001", team_name: "Team Alpha", attended: false }),
      makeRow({ registration_id: "r2", reg_no: "99230041002", team_name: "team alpha", attended: true }),
      makeRow({ registration_id: "r3", reg_no: "99230041003", team_name: "Team Beta", attended: true }),
    ];

    const ready = lookupScannedParticipant({
      rawValue: "*99230041001*",
      roster,
      isPresent: (r) => r.attended,
    });
    expect(ready.status).toBe("ready");
    if (ready.status === "ready") {
      expect(ready.teamMembers).toHaveLength(2);
      expect(ready.teamPresentCount).toBe(1);
    }

    const already = lookupScannedParticipant({
      rawValue: "99230041003",
      roster,
      isPresent: (r) => r.attended,
    });
    expect(already.status).toBe("already_present");

    const missing = lookupScannedParticipant({
      rawValue: "99230049999",
      roster,
      isPresent: (r) => r.attended,
    });
    expect(missing.status).toBe("not_found");
    if (missing.status === "not_found") {
      expect(missing.regNo).toBe("99230049999");
    }
  });
});
