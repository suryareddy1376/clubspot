import type {
  EventMarkRow,
  EventRoundRecord,
  RoundMarkRecord,
} from "@/lib/types/database";

export interface TeamMarkGroup {
  teamKey: string;
  teamName: string;
  members: EventMarkRow[];
  eligibleMembers: EventMarkRow[];
  directlyPresentCount: number;
  isEligible: boolean;
  /** True if teammates have differing saved marks in the active view/round */
  hasMixedScores: boolean;
  /** Average/shared score summary for sorting */
  totalScore: number | null;
  totalMax: number;
}

export function cellKey(regId: string, roundId: string): string {
  return `${regId}::${roundId}`;
}

export const UNASSIGNED_TEAM_FILTER = "__unassigned__";

export function getTeamFilterKey(teamName: string | null | undefined): string {
  const clean = (teamName ?? "").trim();
  return clean ? clean.toLowerCase() : UNASSIGNED_TEAM_FILTER;
}

export function collectTeamFilterOptions(
  roster: readonly EventMarkRow[]
): { options: { key: string; label: string; count: number }[]; unassignedCount: number } {
  const map = new Map<string, { label: string; count: number }>();
  let unassignedCount = 0;

  for (const row of roster) {
    const clean = (row.team_name ?? "").trim();
    if (!clean) {
      unassignedCount += 1;
      continue;
    }
    const key = clean.toLowerCase();
    const existing = map.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      map.set(key, { label: clean, count: 1 });
    }
  }

  const options = Array.from(map.entries())
    .map(([key, value]) => ({ key, ...value }))
    .sort((a, b) => a.label.localeCompare(b.label));

  return { options, unassignedCount };
}

export function buildTeamMarkGroups(params: {
  roster: readonly EventMarkRow[];
  eligibleIds: ReadonlySet<string>;
  directlyPresentIds: ReadonlySet<string>;
  rounds: readonly EventRoundRecord[];
  roundMarks: readonly RoundMarkRecord[];
  activeRoundId: string | null; // null => all_rounds (when rounds > 0) or base
  useBaseMarks: boolean;
  defaultMaxMarks: number;
}): { groups: TeamMarkGroup[]; unassignedCount: number } {
  const byTeam = new Map<string, { displayName: string; members: EventMarkRow[] }>();
  let unassignedCount = 0;

  for (const row of params.roster) {
    const clean = (row.team_name ?? "").trim();
    if (!clean) {
      unassignedCount += 1;
      continue;
    }
    const key = clean.toLowerCase();
    let bucket = byTeam.get(key);
    if (!bucket) {
      bucket = { displayName: clean, members: [] };
      byTeam.set(key, bucket);
    }
    bucket.members.push(row);
  }

  const rmMap = new Map<string, RoundMarkRecord>();
  for (const rm of params.roundMarks) {
    rmMap.set(cellKey(rm.registration_id, rm.round_id), rm);
  }

  const allRoundsMax = params.rounds.reduce(
    (sum, r) => sum + Number(r.max_marks),
    0
  );
  const activeRound = params.activeRoundId
    ? params.rounds.find((r) => r.id === params.activeRoundId) ?? null
    : null;

  const groups: TeamMarkGroup[] = [];
  for (const [teamKey, { displayName, members }] of byTeam.entries()) {
    const eligibleMembers = members.filter((m) =>
      params.eligibleIds.has(m.registration_id)
    );
    const directlyPresentCount = members.filter((m) =>
      params.directlyPresentIds.has(m.registration_id)
    ).length;

    let hasMixedScores = false;
    let totalScore: number | null = null;
    let totalMax = params.defaultMaxMarks;

    if (params.useBaseMarks) {
      totalMax = params.defaultMaxMarks;
      const scores = members
        .map((m) => (m.marks !== null ? Number(m.marks) : null))
        .filter((v): v is number => v !== null);
      if (scores.length > 0) {
        const distinct = new Set(scores.map((s) => String(s)));
        hasMixedScores = distinct.size > 1;
        totalScore =
          scores.reduce((sum, s) => sum + s, 0) / scores.length;
      }
    } else if (activeRound) {
      totalMax = Number(activeRound.max_marks);
      const scores = members
        .map((m) => {
          const rm = rmMap.get(cellKey(m.registration_id, activeRound.id));
          return rm ? Number(rm.marks) : null;
        })
        .filter((v): v is number => v !== null);
      if (scores.length > 0) {
        hasMixedScores = new Set(scores.map((s) => String(s))).size > 1;
        totalScore =
          scores.reduce((sum, s) => sum + s, 0) / scores.length;
      }
    } else {
      // Matrix across all rounds
      totalMax = allRoundsMax;
      for (const r of params.rounds) {
        const roundScores = members
          .map((m) => {
            const rm = rmMap.get(cellKey(m.registration_id, r.id));
            return rm ? Number(rm.marks) : null;
          })
          .filter((v): v is number => v !== null);
        if (new Set(roundScores.map((s) => String(s))).size > 1) {
          hasMixedScores = true;
        }
      }
      const memberTotals = members
        .map((m) => {
          let sum = 0;
          let count = 0;
          for (const r of params.rounds) {
            const rm = rmMap.get(cellKey(m.registration_id, r.id));
            if (rm) {
              sum += Number(rm.marks);
              count += 1;
            }
          }
          return count > 0 ? sum : null;
        })
        .filter((v): v is number => v !== null);
      if (memberTotals.length > 0) {
        totalScore =
          memberTotals.reduce((sum, s) => sum + s, 0) / memberTotals.length;
      }
    }

    groups.push({
      teamKey,
      teamName: displayName,
      members,
      eligibleMembers,
      directlyPresentCount,
      isEligible: eligibleMembers.length > 0,
      hasMixedScores,
      totalScore,
      totalMax,
    });
  }

  return { groups, unassignedCount };
}

/**
 * Generates batch round_marks payloads applying each team's round scores to
 * every eligible member of that team.
 */
export function buildTeamRoundMarkEntries(params: {
  groups: readonly TeamMarkGroup[];
  rounds: readonly EventRoundRecord[];
  drafts: Record<string, string>; // key: `${teamKey}::${roundId}`
  remarksDrafts?: Record<string, string>; // key: `${teamKey}::${roundId}`
}): {
  entries: {
    round_id: string;
    registration_id: string;
    marks: number;
    max_marks: number;
    remarks: string;
  }[];
  error: string | null;
} {
  const entries: {
    round_id: string;
    registration_id: string;
    marks: number;
    max_marks: number;
    remarks: string;
  }[] = [];

  for (const group of params.groups) {
    if (!group.isEligible) continue;
    for (const r of params.rounds) {
      const k = cellKey(group.teamKey, r.id);
      const raw = (params.drafts[k] ?? "").trim();
      if (raw === "") continue;
      const num = Number(raw);
      const maxVal = Number(r.max_marks);
      if (!Number.isFinite(num) || num < 0) {
        return {
          entries: [],
          error: `Enter a valid non-negative score for ${r.name} (${group.teamName}).`,
        };
      }
      if (num > maxVal) {
        return {
          entries: [],
          error: `${r.name} marks (${num}) exceed max marks (${maxVal}) for ${group.teamName}.`,
        };
      }
      const remarks = (params.remarksDrafts?.[k] ?? "").trim();
      for (const m of group.eligibleMembers) {
        entries.push({
          round_id: r.id,
          registration_id: m.registration_id,
          marks: num,
          max_marks: maxVal,
          remarks,
        });
      }
    }
  }

  return { entries, error: null };
}
