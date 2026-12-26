import { describe, expect, it } from "vitest";
import { findDuplicateTeamSuggestions } from "./teams";

describe("findDuplicateTeamSuggestions", () => {
  it("groups prefix, spacing, casing, and minor typo variants cleanly", () => {
    const suggestions = findDuplicateTeamSuggestions(
      [
        { teamName: "Team Alpha", count: 2 },
        { teamName: "Alpha", count: 1 },
        { teamName: "TeamA", count: 2 },
        { teamName: "Team A", count: 1 },
        { teamName: "Cloud Ninjas", count: 3 },
        { teamName: "Cluod Ninjas", count: 2 },
        { teamName: "Bedrock Labs", count: 2 },
      ],
      4
    );

    expect(suggestions).toHaveLength(3);

    const alpha = suggestions.find((s) => s.canonicalName === "Team Alpha");
    expect(alpha?.combinedCount).toBe(3);
    expect(alpha?.exceedsMax).toBe(false);
    expect(alpha?.membersToMerge.map((m) => m.teamName)).toEqual(["Alpha"]);

    const teamA = suggestions.find((s) => s.canonicalName === "TeamA");
    expect(teamA?.combinedCount).toBe(3);
    expect(teamA?.membersToMerge.map((m) => m.teamName)).toEqual(["Team A"]);

    const ninjas = suggestions.find((s) => s.canonicalName === "Cloud Ninjas");
    expect(ninjas?.combinedCount).toBe(5);
    expect(ninjas?.exceedsMax).toBe(true);
  });

  it("ignores distinct teams with no similarity", () => {
    const suggestions = findDuplicateTeamSuggestions(
      [
        { teamName: "Nova Builders", count: 3 },
        { teamName: "Lambda Force", count: 3 },
        { teamName: "Bedrock Labs", count: 2 },
      ],
      4
    );
    expect(suggestions).toEqual([]);
  });
});
