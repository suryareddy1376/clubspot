import { describe, expect, it } from "vitest";
import { computeMarksEligibility } from "./marks";

describe("computeMarksEligibility", () => {
  it("marks an individual present only in Session 2 as eligible", () => {
    const result = computeMarksEligibility({
      eventMode: "individual",
      roster: [
        { registration_id: "r1", attended: false, team_name: "" },
        { registration_id: "r2", attended: false, team_name: "" },
      ],
      sessionAttendance: [
        { registration_id: "r1", attended: false },
        { registration_id: "r2", attended: true },
      ],
    });

    expect(result.eligibleIds.has("r1")).toBe(false);
    expect(result.eligibleIds.has("r2")).toBe(true);
    expect(result.sourceByRegId.get("r2")).toBe("session");
    expect(result.sourceByRegId.get("r1")).toBeUndefined();
  });

  it("makes all 4 teammates eligible when only 1 member is present in Session 1", () => {
    const result = computeMarksEligibility({
      eventMode: "team",
      roster: [
        { registration_id: "r1", attended: false, team_name: "Team Alpha" },
        { registration_id: "r2", attended: false, team_name: "Team Alpha" },
        { registration_id: "r3", attended: false, team_name: "team alpha" },
        { registration_id: "r4", attended: false, team_name: "Team Alpha" },
        { registration_id: "r5", attended: false, team_name: "Team Beta" },
      ],
      sessionAttendance: [{ registration_id: "r1", attended: true }],
    });

    expect(result.eligibleIds.has("r1")).toBe(true);
    expect(result.sourceByRegId.get("r1")).toBe("session");
    expect(result.eligibleIds.has("r2")).toBe(true);
    expect(result.sourceByRegId.get("r2")).toBe("team");
    expect(result.eligibleIds.has("r3")).toBe(true);
    expect(result.sourceByRegId.get("r3")).toBe("team");
    expect(result.eligibleIds.has("r4")).toBe(true);
    expect(result.sourceByRegId.get("r4")).toBe("team");
    expect(result.eligibleIds.has("r5")).toBe(false);
  });

  it("marks participant/team absent everywhere as ineligible", () => {
    const result = computeMarksEligibility({
      eventMode: "team",
      roster: [
        { registration_id: "r1", attended: false, team_name: "Team Gamma" },
        { registration_id: "r2", attended: false, team_name: "" },
      ],
      sessionAttendance: [{ registration_id: "r1", attended: false }],
    });

    expect(result.eligibleIds.size).toBe(0);
    expect(result.sourceByRegId.size).toBe(0);
  });

  it("keeps 'present' precedence when marked overall present", () => {
    const result = computeMarksEligibility({
      eventMode: "individual",
      roster: [{ registration_id: "r1", attended: true, team_name: "" }],
      sessionAttendance: [{ registration_id: "r1", attended: true }],
    });

    expect(result.sourceByRegId.get("r1")).toBe("present");
  });
});
