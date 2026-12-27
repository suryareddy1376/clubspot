import { describe, expect, it } from "vitest";
import {
  aggregateParticipantEventScore,
  computeMarksEligibility,
} from "./marks";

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

describe("aggregateParticipantEventScore (All Rounds Average)", () => {
  const makeRound = (id: string, name: string, maxMarks: number, order: number) => ({
    id,
    event_id: "e1",
    name,
    max_marks: maxMarks,
    round_order: order,
    created_by: null,
    created_at: "",
  });

  const makeMark = (roundId: string, marks: number, maxMarks: number) => ({
    id: `m-${roundId}`,
    round_id: roundId,
    event_id: "e1",
    registration_id: "r1",
    marks,
    max_marks: maxMarks,
    remarks: "",
    entered_by: null,
    created_at: "",
    updated_at: "",
  });

  it("computes normalized average across equal max-mark rounds", () => {
    const score = aggregateParticipantEventScore({
      rounds: [makeRound("s1", "Session 1", 100, 1), makeRound("s2", "Session 2", 100, 2)],
      roundMarksForRegistration: [makeMark("s1", 80, 100), makeMark("s2", 90, 100)],
      legacyMark: null,
      defaultMaxMarks: 100,
    });
    expect(score).toMatchObject({
      scored: true,
      marks: 85,
      maxMarks: 100,
      totalMarks: 170,
      totalMaxMarks: 200,
      scoredRounds: 2,
      totalRounds: 2,
    });
  });

  it("averages fairly when rounds have different max marks", () => {
    const score = aggregateParticipantEventScore({
      rounds: [makeRound("s1", "Session 1", 50, 1), makeRound("s2", "Session 2", 100, 2)],
      roundMarksForRegistration: [makeMark("s1", 40, 50), makeMark("s2", 80, 100)],
      legacyMark: null,
      defaultMaxMarks: 100,
    });
    expect(score).toMatchObject({
      scored: true,
      marks: 80,
      maxMarks: 100,
      totalMarks: 120,
      totalMaxMarks: 150,
    });
  });

  it("divides only by scored rounds when a round is left blank", () => {
    const score = aggregateParticipantEventScore({
      rounds: [makeRound("s1", "Session 1", 100, 1), makeRound("s2", "Session 2", 100, 2)],
      roundMarksForRegistration: [makeMark("s1", 70, 100)],
      legacyMark: null,
      defaultMaxMarks: 100,
    });
    expect(score).toMatchObject({
      scored: true,
      marks: 70,
      maxMarks: 100,
      scoredRounds: 1,
      totalRounds: 2,
    });
  });

  it("falls back to legacy event_marks only when 0 rounds exist", () => {
    const score = aggregateParticipantEventScore({
      rounds: [],
      roundMarksForRegistration: [],
      legacyMark: { marks: 45, max_marks: 50 },
      defaultMaxMarks: 50,
    });
    expect(score).toMatchObject({
      scored: true,
      marks: 45,
      maxMarks: 50,
    });
  });
});
