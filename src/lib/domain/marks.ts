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
  marks: number | null;
  maxMarks: number;
  roundBreakdown: RoundScoreBreakdownItem[];
}

/**
 * Single shared rule for event marks across Event Dashboard, Participant History,
 * and Excel report exports:
 * - If the event has custom rounds (`rounds.length > 0`), total marks = SUM(round scores)
 *   out of SUM(round.max_marks), counting only participants with >= 1 scored round.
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

    const roundBreakdown: RoundScoreBreakdownItem[] = rounds.map((r) => {
      const rm = byRound.get(r.id);
      if (rm) {
        scoredCount += 1;
        totalMarks += Number(rm.marks);
        return {
          roundId: r.id,
          roundName: r.name,
          marks: Number(rm.marks),
          maxMarks: Number(rm.max_marks),
        };
      }
      return {
        roundId: r.id,
        roundName: r.name,
        marks: null,
        maxMarks: Number(r.max_marks),
      };
    });

    if (scoredCount === 0) {
      return {
        scored: false,
        marks: null,
        maxMarks: totalMax,
        roundBreakdown,
      };
    }

    return {
      scored: true,
      marks: Math.round(totalMarks * 100) / 100,
      maxMarks: Math.round(totalMax * 100) / 100,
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
