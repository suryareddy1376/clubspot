export interface TeamNameEntry {
  teamName: string;
  count: number;
}

export interface DuplicateTeamSuggestion {
  key: string;
  canonicalName: string;
  membersToMerge: { teamName: string; count: number }[];
  combinedCount: number;
  exceedsMax: boolean;
  reason: string;
}

function normalizeTeamFingerprint(raw: string): string {
  const lower = raw.trim().toLowerCase();
  const withoutPrefix = lower
    .replace(/^(?:the\s+)?(?:team|group|squad|crew)\s*/i, "")
    .trim();
  const source = withoutPrefix || lower;
  return source.replace(/[^a-z0-9]/g, "");
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  const curr = new Array<number>(b.length + 1);

  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        (prev[j] ?? 0) + 1,
        (curr[j - 1] ?? 0) + 1,
        (prev[j - 1] ?? 0) + cost
      );
    }
    for (let j = 0; j <= b.length; j += 1) {
      prev[j] = curr[j] ?? 0;
    }
  }
  return prev[b.length] ?? Math.max(a.length, b.length);
}

function areNearDuplicates(fpA: string, fpB: string): { match: boolean; reason: string } {
  if (!fpA || !fpB) return { match: false, reason: "" };
  if (fpA === fpB) {
    return { match: true, reason: "Same name ignoring prefix, spaces, or casing" };
  }
  const minLen = Math.min(fpA.length, fpB.length);
  const maxLen = Math.max(fpA.length, fpB.length);
  if (Math.abs(fpA.length - fpB.length) > 2) return { match: false, reason: "" };

  const dist = levenshtein(fpA, fpB);
  if (minLen >= 4 && dist <= 1) {
    return { match: true, reason: "1-character spelling or spacing difference" };
  }
  if (maxLen >= 7 && dist <= 2) {
    return { match: true, reason: "Very similar spelling" };
  }
  return { match: false, reason: "" };
}

/**
 * Detects near-duplicate team names such as "Team Alpha" vs "Alpha",
 * "TeamA" vs "Team A", or small spelling typos ("Cluod Ninjas" vs "Cloud Ninjas").
 */
export function findDuplicateTeamSuggestions(
  teams: readonly TeamNameEntry[],
  teamSizeMax: number
): DuplicateTeamSuggestion[] {
  const clean = teams
    .filter((t) => t.teamName.trim().length > 0)
    .map((t) => ({
      teamName: t.teamName.trim(),
      count: t.count,
      fp: normalizeTeamFingerprint(t.teamName),
    }));

  const parent = clean.map((_, i) => i);
  const reasons = new Map<number, string>();

  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]!]!;
      x = parent[x]!;
    }
    return x;
  };
  const union = (a: number, b: number, reason: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra === rb) return;
    parent[rb] = ra;
    if (!reasons.has(ra)) reasons.set(ra, reason);
  };

  for (let i = 0; i < clean.length; i += 1) {
    for (let j = i + 1; j < clean.length; j += 1) {
      const check = areNearDuplicates(clean[i]!.fp, clean[j]!.fp);
      if (check.match) {
        union(i, j, check.reason);
      }
    }
  }

  const clusters = new Map<number, { teamName: string; count: number }[]>();
  for (let i = 0; i < clean.length; i += 1) {
    const root = find(i);
    const list = clusters.get(root) ?? [];
    list.push({ teamName: clean[i]!.teamName, count: clean[i]!.count });
    clusters.set(root, list);
  }

  const suggestions: DuplicateTeamSuggestion[] = [];
  for (const [root, group] of clusters.entries()) {
    if (group.length < 2) continue;

    // Pick canonical target: most members first, then readable "Team ..." label, then longest
    const sorted = [...group].sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      const aHasSpace = /\s/.test(a.teamName) ? 1 : 0;
      const bHasSpace = /\s/.test(b.teamName) ? 1 : 0;
      if (bHasSpace !== aHasSpace) return bHasSpace - aHasSpace;
      return b.teamName.length - a.teamName.length;
    });

    const canonical = sorted[0]!;
    const membersToMerge = sorted.slice(1);
    const combinedCount = group.reduce((sum, item) => sum + item.count, 0);

    suggestions.push({
      key: sorted
        .map((g) => g.teamName.toLowerCase())
        .sort()
        .join("::"),
      canonicalName: canonical.teamName,
      membersToMerge,
      combinedCount,
      exceedsMax: combinedCount > teamSizeMax,
      reason: reasons.get(root) ?? "Similar team name",
    });
  }

  return suggestions.sort((a, b) =>
    a.canonicalName.localeCompare(b.canonicalName)
  );
}
