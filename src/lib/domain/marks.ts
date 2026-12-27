import type {
  EventRoundRecord,
  RoundMarkRecord,
} from "@/lib/types/database";

export interface RoundScoreBreakdownItem {
  roundId: string;
  roundName: string;
  marks: number | null;
  maxMarks: number;
}

export interface AggregatedParticipantScore {
  scored: boolean;
  /** Average score across scored rounds (normalized percentage 0-100 when rounds exist). */
  marks: number | null;
  /** 100 when rounds exist, or default/legacy max marks for older single-score events. */
  maxMarks: number;
  /** Raw sum of scored round marks (kept as secondary context). */
  totalMarks?: number;
  /** Sum of all round max_marks (kept as secondary context). */
  totalMaxMarks?: number;
  /** Number of rounds with recorded marks for this participant. */
  scoredRounds?: number;
  /** Total number of rounds configured on the event. */
  totalRounds?: number;
  roundBreakdown: RoundScoreBreakdownItem[];
}

export type MarksEligibilitySource = "present" | "session" | "team" | null;

export interface MarksEligibilityResult {
  eligibleIds: Set<string>;
  sourceByRegId: Map<string, Exclude<MarksEligibilitySource, null>>;
}

/**
 * Computes which registrations are eligible for marks (Base marks, Round marks,
 * and Excel marks import):
 * - Directly present in Overall attendance (`attended = true`) -> `"present"`
 * - Present in any session (`sessionAttendance.attended = true`) -> `"session"`
 * - For `eventMode = "team"` with non-empty `team_name`, any teammate present
 *   in Overall attendance or any session -> `"team"`
 */
export function computeMarksEligibility(params: {
  eventMode: "individual" | "team";
  roster: readonly {
    registration_id: string;
    attended: boolean;
    team_name?: string | null;
  }[];
  sessionAttendance: readonly {
    registration_id: string;
    attended: boolean;
  }[];
}): MarksEligibilityResult {
  const { eventMode, roster, sessionAttendance } = params;

  const sessionPresentIds = new Set<string>();
  for (const rec of sessionAttendance) {
    if (rec.attended) {
      sessionPresentIds.add(rec.registration_id);
    }
  }

  const eligibleIds = new Set<string>();
  const sourceByRegId = new Map<
    string,
    Exclude<MarksEligibilitySource, null>
  >();
  const eligibleTeams = new Set<string>();

  for (const row of roster) {
    if (row.attended) {
      eligibleIds.add(row.registration_id);
      sourceByRegId.set(row.registration_id, "present");
      const team = (row.team_name ?? "").trim().toLowerCase();
      if (eventMode === "team" && team) {
        eligibleTeams.add(team);
      }
    } else if (sessionPresentIds.has(row.registration_id)) {
      eligibleIds.add(row.registration_id);
      sourceByRegId.set(row.registration_id, "session");
      const team = (row.team_name ?? "").trim().toLowerCase();
      if (eventMode === "team" && team) {
        eligibleTeams.add(team);
      }
    }
  }

  if (eventMode === "team" && eligibleTeams.size > 0) {
    for (const row of roster) {
      if (eligibleIds.has(row.registration_id)) continue;
      const team = (row.team_name ?? "").trim().toLowerCase();
      if (team && eligibleTeams.has(team)) {
        eligibleIds.add(row.registration_id);
        sourceByRegId.set(row.registration_id, "team");
      }
    }
  }

  return { eligibleIds, sourceByRegId };
}

/**
 * Single shared rule for event marks across Event Dashboard, Participant History,
 * and Excel report exports:
 * - If the event has custom rounds (`rounds.length > 0`), score = normalized AVERAGE % across scored rounds (0-100); raw sums kept as context.
 * - Otherwise, fall back to legacy `event_marks` (`marks / defaultMaxMarks`).
 */
export function aggregateParticipantEventScore(params: {
  rounds: readonly EventRoundRecord[];
  roundMarksForRegistration: readonly RoundMarkRecord[];
  legacyMark: { marks: number; max_marks: number } | null;
  defaultMaxMarks: number;
}): AggregatedParticipantScore {
  const { rounds, roundMarksForRegistration, legacyMark, defaultMaxMarks } =
    params;

  if (rounds.length > 0) {
    const byRound = new Map<string, RoundMarkRecord>();
    for (const rm of roundMarksForRegistration) {
      byRound.set(rm.round_id, rm);
    }

    const totalMax = rounds.reduce((sum, r) => sum + Number(r.max_marks), 0);
    let scoredCount = 0;
    let totalMarks = 0;
    let pctSum = 0;

    const roundBreakdown: RoundScoreBreakdownItem[] = rounds.map((r) => {
      const rm = byRound.get(r.id);
      const maxVal = Number(r.max_marks);
      if (rm) {
        const val = Number(rm.marks);
        scoredCount += 1;
        totalMarks += val;
        if (maxVal > 0) {
          pctSum += (val / maxVal) * 100;
        }
        return {
          roundId: r.id,
          roundName: r.name,
          marks: val,
          maxMarks: maxVal,
        };
      }
      return {
        roundId: r.id,
        roundName: r.name,
        marks: null,
        maxMarks: maxVal,
      };
    });

    if (scoredCount === 0) {
      return {
        scored: false,
        marks: null,
        maxMarks: 100,
        totalMarks: 0,
        totalMaxMarks: Math.round(totalMax * 100) / 100,
        scoredRounds: 0,
        totalRounds: rounds.length,
        roundBreakdown,
      };
    }

    const avgPct = Math.round((pctSum / scoredCount) * 100) / 100;

    return {
      scored: true,
      marks: avgPct,
      maxMarks: 100,
      totalMarks: Math.round(totalMarks * 100) / 100,
      totalMaxMarks: Math.round(totalMax * 100) / 100,
      scoredRounds: scoredCount,
      totalRounds: rounds.length,
      roundBreakdown,
    };
  }

  if (legacyMark) {
    return {
      scored: true,
      marks: Number(legacyMark.marks),
      maxMarks: Number(legacyMark.max_marks) || defaultMaxMarks,
      roundBreakdown: [],
    };
  }

  return {
    scored: false,
    marks: null,
    maxMarks: defaultMaxMarks,
    roundBreakdown: [],
  };
}

/**
 * Applies multi-round score aggregation to an event's roster rows so that
 * `computeEventAnalytics` and `.xlsx` exports match the Marks Matrix totals.
 */
export function applyAggregatedRoundTotalsToRoster<
  T extends {
    registration_id: string;
    marks: number | null;
    max_marks: number;
  },
>(params: {
  roster: readonly T[];
  rounds: readonly EventRoundRecord[];
  roundMarks: readonly RoundMarkRecord[];
  defaultMaxMarks: number;
}): T[] {
  const { roster, rounds, roundMarks, defaultMaxMarks } = params;
  if (rounds.length === 0) {
    return [...roster];
  }

  const byReg = new Map<string, RoundMarkRecord[]>();
  for (const rm of roundMarks) {
    const list = byReg.get(rm.registration_id) ?? [];
    list.push(rm);
    byReg.set(rm.registration_id, list);
  }

  return roster.map((row) => {
    const agg = aggregateParticipantEventScore({
      rounds,
      roundMarksForRegistration: byReg.get(row.registration_id) ?? [],
      legacyMark:
        row.marks !== null
          ? { marks: row.marks, max_marks: row.max_marks }
          : null,
      defaultMaxMarks,
    });
    return {
      ...row,
      marks: agg.marks,
      max_marks: agg.maxMarks,
    };
  });
}
