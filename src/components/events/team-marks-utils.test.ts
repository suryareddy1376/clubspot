import { describe, expect, it } from "vitest";
import type { EventMarkRow, EventRoundRecord, RoundMarkRecord } from "@/lib/types/database";
import {
  buildTeamMarkGroups,
  buildTeamRoundMarkEntries,
  cellKey,
  collectTeamFilterOptions,
  getTeamFilterKey,
  UNASSIGNED_TEAM_FILTER,
} from "./team-marks-utils";

const baseRow = (overrides: Partial<EventMarkRow>): EventMarkRow => ({
  registration_id: "r1",
  participant_id: "p1",
  event_id: "e1",
  reg_no: "REG001",
  full_name: "Aarav",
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

const rounds: EventRoundRecord[] = [
  {
    id: "rnd-1",
    event_id: "e1",
    name: "Round 1",
    round_order: 1,
    max_marks: 100,
    created_by: null,
    created_at: "2026-12-26T00:00:00Z",
  },
  {
    id: "rnd-2",
    event_id: "e1",
    name: "Round 2",
    round_order: 2,
    max_marks: 50,
    created_by: null,
    created_at: "2026-12-26T00:00:00Z",
  },
];

describe("team-marks-utils", () => {
  it("groups teams case-insensitively, detects mixed overrides, and counts unassigned members", () => {
    const roster: EventMarkRow[] = [
      baseRow({ registration_id: "r1", team_name: "Team Alpha", attended: true }),
      baseRow({ registration_id: "r2", team_name: "team alpha", attended: false }),
      baseRow({ registration_id: "r3", team_name: "Team Beta", attended: false }),
      baseRow({ registration_id: "r4", team_name: "", attended: true }),
    ];

    const roundMarks: RoundMarkRecord[] = [
      {
        id: "m1",
        round_id: "rnd-1",
        event_id: "e1",
        registration_id: "r1",
        marks: 90,
        max_marks: 100,
        remarks: "",
        entered_by: null,
        created_at: "",
        updated_at: "",
      },
      {
        id: "m2",
        round_id: "rnd-1",
        event_id: "e1",
        registration_id: "r2",
        marks: 85, // individual override
        max_marks: 100,
        remarks: "",
        entered_by: null,
        created_at: "",
        updated_at: "",
      },
    ];

    const { groups, unassignedCount } = buildTeamMarkGroups({
      roster,
      eligibleIds: new Set(["r1", "r2", "r4"]),
      directlyPresentIds: new Set(["r1", "r4"]),
      rounds,
      roundMarks,
      activeRoundId: null,
      useBaseMarks: false,
      defaultMaxMarks: 100,
    });

    expect(unassignedCount).toBe(1);
    expect(groups).toHaveLength(2);

    const alpha = groups.find((g) => g.teamKey === "team alpha");
    expect(alpha?.eligibleMembers).toHaveLength(2);
    expect(alpha?.directlyPresentCount).toBe(1);
    expect(alpha?.isEligible).toBe(true);
    expect(alpha?.hasMixedScores).toBe(true);
    expect(alpha?.totalScore).toBe(87.5);
    expect(alpha?.totalMax).toBe(150);

    const beta = groups.find((g) => g.teamKey === "team beta");
    expect(beta?.isEligible).toBe(false);
  });

  it("fans out team round scores to all eligible teammates and blocks out-of-range marks", () => {
    const roster: EventMarkRow[] = [
      baseRow({ registration_id: "r1", team_name: "Team Alpha", attended: true }),
      baseRow({ registration_id: "r2", team_name: "Team Alpha", attended: false }),
    ];

    const { groups } = buildTeamMarkGroups({
      roster,
      eligibleIds: new Set(["r1", "r2"]),
      directlyPresentIds: new Set(["r1"]),
      rounds,
      roundMarks: [],
      activeRoundId: null,
      useBaseMarks: false,
      defaultMaxMarks: 100,
    });

    const ok = buildTeamRoundMarkEntries({
      groups,
      rounds,
      drafts: {
        [cellKey("team alpha", "rnd-1")]: "92",
        [cellKey("team alpha", "rnd-2")]: "44",
      },
    });
    expect(ok.error).toBeNull();
    expect(ok.entries).toHaveLength(4);
    expect(ok.entries.map((e) => e.registration_id).sort()).toEqual([
      "r1",
      "r1",
      "r2",
      "r2",
    ]);

    const overflow = buildTeamRoundMarkEntries({
      groups,
      rounds,
      drafts: {
        [cellKey("team alpha", "rnd-2")]: "75", // max is 50
      },
    });
    expect(overflow.error).toContain("exceed max marks (50)");
    expect(overflow.entries).toHaveLength(0);
  });

  it("collects sorted case-insensitive team filter options and maps unassigned rows", () => {
    const roster: EventMarkRow[] = [
      baseRow({ registration_id: "r1", team_name: "Team Beta" }),
      baseRow({ registration_id: "r2", team_name: "Team Alpha" }),
      baseRow({ registration_id: "r3", team_name: "team alpha" }),
      baseRow({ registration_id: "r4", team_name: "" }),
      baseRow({ registration_id: "r5", team_name: "   " }),
    ];

    const { options, unassignedCount } = collectTeamFilterOptions(roster);
    expect(unassignedCount).toBe(2);
    expect(options).toEqual([
      { key: "team alpha", label: "Team Alpha", count: 2 },
      { key: "team beta", label: "Team Beta", count: 1 },
    ]);
    expect(getTeamFilterKey("Team Alpha")).toBe("team alpha");
    expect(getTeamFilterKey("")).toBe(UNASSIGNED_TEAM_FILTER);
    expect(getTeamFilterKey(null)).toBe(UNASSIGNED_TEAM_FILTER);
  });
});
