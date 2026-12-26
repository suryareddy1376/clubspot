"use client";

import * as React from "react";
import { FloppyDisk, MagnifyingGlass, UsersThree } from "@phosphor-icons/react";
import type {
  EventMarkRow,
  EventRoundRecord,
  RoundMarkRecord,
} from "@/lib/types/database";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input, Select } from "@/components/ui/FormControls";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { RollingNumber } from "@/components/ui/RollingNumber";
import {
  buildTeamMarkGroups,
  buildTeamRoundMarkEntries,
  cellKey,
  type TeamMarkGroup,
} from "./team-marks-utils";

type TeamSort = "total_desc" | "total_asc" | "name_asc";

export function TeamMarksPanel({
  eventId,
  defaultMaxMarks,
  roster,
  eligibleIds,
  directlyPresentIds,
  rounds,
  roundMarks,
  activeRound,
  useBaseMarks,
  onRoundMarksSaved,
  onAnySaved,
  onSwitchToMemberMode,
}: {
  eventId: string;
  defaultMaxMarks: number;
  roster: EventMarkRow[];
  eligibleIds: Set<string>;
  directlyPresentIds: Set<string>;
  rounds: EventRoundRecord[];
  roundMarks: RoundMarkRecord[];
  activeRound: EventRoundRecord | null;
  useBaseMarks: boolean;
  onRoundMarksSaved: (saved: RoundMarkRecord[]) => void;
  onAnySaved: () => Promise<void>;
  onSwitchToMemberMode: () => void;
}) {
  const [query, setQuery] = React.useState("");
  const [sortMode, setSortMode] = React.useState<TeamSort>("total_desc");
  const [presenceFilter, setPresenceFilter] = React.useState<"eligible" | "all">(
    "eligible"
  );
  const [roundDrafts, setRoundDrafts] = React.useState<Record<string, string>>({});
  const [baseDrafts, setBaseDrafts] = React.useState<
    Record<string, { marks: string; remarks: string }>
  >({});
  const [dirtyTeams, setDirtyTeams] = React.useState<Set<string>>(() => new Set());
  const [savingKey, setSavingKey] = React.useState<string | null>(null);
  const [savingAll, setSavingAll] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{
    tone: "success" | "danger";
    message: string;
  } | null>(null);

  const visibleRounds = React.useMemo(
    () => (useBaseMarks ? [] : activeRound ? [activeRound] : rounds),
    [useBaseMarks, activeRound, rounds]
  );

  const { groups, unassignedCount } = React.useMemo(
    () =>
      buildTeamMarkGroups({
        roster,
        eligibleIds,
        directlyPresentIds,
        rounds,
        roundMarks,
        activeRoundId: activeRound?.id ?? null,
        useBaseMarks,
        defaultMaxMarks,
      }),
    [
      roster,
      eligibleIds,
      directlyPresentIds,
      rounds,
      roundMarks,
      activeRound?.id,
      useBaseMarks,
      defaultMaxMarks,
    ]
  );

  // Seed team drafts from saved member scores without clobbering unsaved edits
  React.useEffect(() => {
    const rmMap = new Map<string, RoundMarkRecord>();
    for (const rm of roundMarks) {
      rmMap.set(cellKey(rm.registration_id, rm.round_id), rm);
    }

    setRoundDrafts((prev) => {
      const next: Record<string, string> = {};
      for (const group of groups) {
        for (const r of visibleRounds) {
          const k = cellKey(group.teamKey, r.id);
          if (dirtyTeams.has(k) && prev[k] !== undefined) {
            next[k] = prev[k];
            continue;
          }
          const firstSaved = group.members
            .map((m) => rmMap.get(cellKey(m.registration_id, r.id)))
            .find(Boolean);
          next[k] = firstSaved ? String(firstSaved.marks) : "";
        }
      }
      return next;
    });

    setBaseDrafts((prev) => {
      const next: Record<string, { marks: string; remarks: string }> = {};
      for (const group of groups) {
        if (dirtyTeams.has(`base::${group.teamKey}`) && prev[group.teamKey]) {
          next[group.teamKey] = prev[group.teamKey]!;
          continue;
        }
        const firstSaved = group.members.find((m) => m.marks !== null);
        next[group.teamKey] = {
          marks:
            firstSaved && firstSaved.marks !== null
              ? String(firstSaved.marks)
              : "",
          remarks: firstSaved?.remarks ?? "",
        };
      }
      return next;
    });
  }, [groups, visibleRounds, roundMarks, dirtyTeams]);

  const filteredGroups = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = groups.filter((g) => {
      if (presenceFilter === "eligible" && !g.isEligible) return false;
      if (!q) return true;
      return (
        g.teamName.toLowerCase().includes(q) ||
        g.members.some(
          (m) =>
            m.full_name.toLowerCase().includes(q) ||
            m.reg_no.toLowerCase().includes(q)
        )
      );
    });

    return [...list].sort((a, b) => {
      if (sortMode === "name_asc") return a.teamName.localeCompare(b.teamName);
      if (sortMode === "total_asc") {
        if (a.totalScore === null && b.totalScore === null) {
          return a.teamName.localeCompare(b.teamName);
        }
        if (a.totalScore === null) return 1;
        if (b.totalScore === null) return -1;
        return a.totalScore - b.totalScore;
      }
      // total_desc
      if (a.totalScore === null && b.totalScore === null) {
        return a.teamName.localeCompare(b.teamName);
      }
      if (a.totalScore === null) return 1;
      if (b.totalScore === null) return -1;
      return b.totalScore - a.totalScore;
    });
  }, [groups, query, presenceFilter, sortMode]);

  async function saveRoundEntriesForGroups(
    targetGroups: TeamMarkGroup[],
    busyId: string
  ) {
    const { entries, error } = buildTeamRoundMarkEntries({
      groups: targetGroups,
      rounds: visibleRounds,
      drafts: roundDrafts,
    });
    if (error) {
      setFeedback({ tone: "danger", message: error });
      return;
    }
    if (entries.length === 0) {
      setFeedback({
        tone: "danger",
        message: "Enter at least one score before saving.",
      });
      return;
    }

    setFeedback(null);
    if (busyId === "all") setSavingAll(true);
    else setSavingKey(busyId);

    try {
      const res = await fetch(`/api/events/${eventId}/rounds/marks`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entries }),
      });
      const payload = (await res.json()) as {
        error?: string;
        marks?: RoundMarkRecord[];
      };
      if (!res.ok || !payload.marks) {
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Failed to save team marks.",
        });
        return;
      }

      onRoundMarksSaved(payload.marks);
      setDirtyTeams((prev) => {
        const next = new Set(prev);
        for (const g of targetGroups) {
          for (const r of visibleRounds) {
            next.delete(cellKey(g.teamKey, r.id));
          }
        }
        return next;
      });
      setFeedback({
        tone: "success",
        message:
          targetGroups.length === 1
            ? `Saved marks for ${targetGroups[0]?.teamName} (${targetGroups[0]?.eligibleMembers.length} member(s)).`
            : `Saved marks across ${targetGroups.length} team(s) (${payload.marks.length} member entries).`,
      });
      void onAnySaved();
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error while saving team marks.",
      });
    } finally {
      setSavingKey(null);
      setSavingAll(false);
    }
  }

  async function saveBaseMarksForTeam(group: TeamMarkGroup) {
    if (!group.isEligible) return;
    const draft = baseDrafts[group.teamKey] ?? { marks: "", remarks: "" };
    const raw = draft.marks.trim();
    const num = Number(raw);
    if (raw === "" || !Number.isFinite(num) || num < 0) {
      setFeedback({
        tone: "danger",
        message: `Enter a valid non-negative score for ${group.teamName}.`,
      });
      return;
    }
    if (num > defaultMaxMarks) {
      setFeedback({
        tone: "danger",
        message: `Marks (${num}) exceed max marks (${defaultMaxMarks}) for ${group.teamName}.`,
      });
      return;
    }

    setFeedback(null);
    setSavingKey(group.teamKey);
    try {
      const results = await Promise.all(
        group.eligibleMembers.map((m) =>
          fetch(`/api/events/${eventId}/marks`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              registration_id: m.registration_id,
              marks: num,
              max_marks: defaultMaxMarks,
              remarks: draft.remarks.trim(),
            }),
          })
        )
      );
      const failed = results.find((r) => !r.ok);
      if (failed) {
        const errPayload = (await failed.json().catch(() => ({}))) as {
          error?: string;
        };
        setFeedback({
          tone: "danger",
          message: errPayload.error ?? "Failed to save marks for one or more teammates.",
        });
        return;
      }
      setDirtyTeams((prev) => {
        const next = new Set(prev);
        next.delete(`base::${group.teamKey}`);
        return next;
      });
      setFeedback({
        tone: "success",
        message: `Applied ${num}/${defaultMaxMarks} to all ${group.eligibleMembers.length} member(s) in ${group.teamName}.`,
      });
      await onAnySaved();
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error while saving team marks.",
      });
    } finally {
      setSavingKey(null);
    }
  }

  return (
    <div className="space-y-4">
      {feedback ? (
        <InlineAlert tone={feedback.tone} message={feedback.message} />
      ) : null}

      {unassignedCount > 0 ? (
        <InlineAlert
          tone="info"
          message={`${unassignedCount} participant(s) are not assigned to a team yet. Switch to "By member" to score them individually or assign them in the Teams tab.`}
          action={
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onSwitchToMemberMode}
            >
              Switch to By member
            </Button>
          }
        />
      ) : null}

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
        <div className="sm:col-span-5 relative">
          <MagnifyingGlass
            size={18}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label="Search teams or members"
            placeholder="Search team name, member, or reg no…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-10"
          />
        </div>
        <div className="sm:col-span-3">
          <Select
            aria-label="Filter teams by eligibility"
            value={presenceFilter}
            onChange={(e) =>
              setPresenceFilter(e.target.value as "eligible" | "all")
            }
          >
            <option value="eligible">Eligible teams</option>
            <option value="all">All teams</option>
          </Select>
        </div>
        <div className="sm:col-span-4">
          <Select
            aria-label="Sort teams"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as TeamSort)}
          >
            <option value="total_desc">Total: High → Low</option>
            <option value="total_asc">Total: Low → High</option>
            <option value="name_asc">Team Name: A → Z</option>
          </Select>
        </div>
      </div>

      {!useBaseMarks && filteredGroups.some((g) => g.isEligible) ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="caption-2 text-[var(--text-secondary)]">
            Entering a score applies to all teammates automatically. You can override any individual score under <strong>By member</strong>.
          </p>
          <Button
            type="button"
            variant="primary"
            size="sm"
            loading={savingAll}
            onClick={() =>
              void saveRoundEntriesForGroups(
                filteredGroups.filter((g) => g.isEligible),
                "all"
              )
            }
          >
            <FloppyDisk size={16} weight="bold" aria-hidden="true" />
            <span>Save all teams</span>
          </Button>
        </div>
      ) : null}

      {filteredGroups.length === 0 ? (
        <EmptyState
          icon={<UsersThree size={24} weight="bold" aria-hidden="true" />}
          title="No teams available"
          description={
            groups.length === 0
              ? "Assign participants to teams in the Teams tab or import a team Excel sheet first."
              : "No teams match your current filter. Mark at least one teammate present in Attendance to unlock scoring."
          }
        />
      ) : (
        <div className="stagger-grid space-y-3">
          {filteredGroups.map((group) => {
            const isSaving = savingKey === group.teamKey;
            const liveTotal = useBaseMarks
              ? Number(baseDrafts[group.teamKey]?.marks || 0)
              : visibleRounds.reduce((sum, r) => {
                  const val = Number(
                    roundDrafts[cellKey(group.teamKey, r.id)] ?? ""
                  );
                  return Number.isFinite(val) ? sum + val : sum;
                }, 0);
            const liveMax = useBaseMarks
              ? defaultMaxMarks
              : visibleRounds.reduce((sum, r) => sum + Number(r.max_marks), 0);

            return (
              <Card
                key={group.teamKey}
                padding="sm"
                className="space-y-3 hover:border-[var(--border-strong)] club-transition"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="title-2 text-[var(--text-primary)]">
                        {group.teamName}
                      </h3>
                      <Badge tone={group.isEligible ? "success" : "neutral"}>
                        {group.isEligible
                          ? `${group.directlyPresentCount}/${group.members.length} present · Eligible`
                          : "No member present"}
                      </Badge>
                      {group.hasMixedScores ? (
                        <Badge tone="warning">Mixed / Override</Badge>
                      ) : null}
                    </div>
                    <p className="caption-4 text-[var(--text-muted)]">
                      {group.members
                        .map((m) => `${m.full_name} (${m.reg_no})`)
                        .join(" · ")}
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <p className="caption-5 text-[var(--text-muted)]">
                      Team score
                    </p>
                    <p className="heading-6 font-mono tabular-nums text-[var(--text-primary)]">
                      <RollingNumber
                        value={liveTotal}
                        decimals={Number.isInteger(liveTotal) ? 0 : 1}
                      />{" "}
                      <span className="caption-3 text-[var(--text-muted)]">
                        / {liveMax}
                      </span>
                    </p>
                  </div>
                </div>

                {useBaseMarks ? (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                    <div className="sm:col-span-3 space-y-1">
                      <label className="caption-4 text-[var(--text-secondary)]">
                        Marks (/ {defaultMaxMarks})
                      </label>
                      <Input
                        type="number"
                        min={0}
                        max={defaultMaxMarks}
                        step="0.5"
                        disabled={!group.isEligible}
                        value={baseDrafts[group.teamKey]?.marks ?? ""}
                        onChange={(e) => {
                          const val = e.target.value;
                          setBaseDrafts((prev) => ({
                            ...prev,
                            [group.teamKey]: {
                              marks: val,
                              remarks: prev[group.teamKey]?.remarks ?? "",
                            },
                          }));
                          setDirtyTeams((prev) => {
                            const next = new Set(prev);
                            next.add(`base::${group.teamKey}`);
                            return next;
                          });
                        }}
                        placeholder={`0–${defaultMaxMarks}`}
                      />
                    </div>
                    <div className="sm:col-span-7 space-y-1">
                      <label className="caption-4 text-[var(--text-secondary)]">
                        Remarks (optional)
                      </label>
                      <Input
                        disabled={!group.isEligible}
                        value={baseDrafts[group.teamKey]?.remarks ?? ""}
                        onChange={(e) => {
                          const val = e.target.value;
                          setBaseDrafts((prev) => ({
                            ...prev,
                            [group.teamKey]: {
                              marks: prev[group.teamKey]?.marks ?? "",
                              remarks: val,
                            },
                          }));
                          setDirtyTeams((prev) => {
                            const next = new Set(prev);
                            next.add(`base::${group.teamKey}`);
                            return next;
                          });
                        }}
                        placeholder="Applied to all team members"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Button
                        type="button"
                        variant="primary"
                        loading={isSaving}
                        disabled={!group.isEligible}
                        onClick={() => void saveBaseMarksForTeam(group)}
                        className="w-full"
                      >
                        <FloppyDisk size={16} weight="bold" aria-hidden="true" />
                        <span>Save team</span>
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                    <div className="flex-1 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                      {visibleRounds.map((r) => {
                        const k = cellKey(group.teamKey, r.id);
                        return (
                          <div key={r.id} className="space-y-1">
                            <label className="caption-4 text-[var(--text-secondary)] block truncate">
                              {r.name} (/ {r.max_marks})
                            </label>
                            <Input
                              type="number"
                              min={0}
                              max={Number(r.max_marks)}
                              step="0.5"
                              disabled={!group.isEligible}
                              value={roundDrafts[k] ?? ""}
                              onChange={(e) => {
                                const val = e.target.value;
                                setRoundDrafts((prev) => ({
                                  ...prev,
                                  [k]: val,
                                }));
                                setDirtyTeams((prev) => {
                                  const next = new Set(prev);
                                  next.add(k);
                                  return next;
                                });
                              }}
                              placeholder={`0–${r.max_marks}`}
                            />
                          </div>
                        );
                      })}
                    </div>
                    <Button
                      type="button"
                      variant="primary"
                      loading={isSaving}
                      disabled={!group.isEligible}
                      onClick={() =>
                        void saveRoundEntriesForGroups([group], group.teamKey)
                      }
                      className="sm:w-36 shrink-0"
                    >
                      <FloppyDisk size={16} weight="bold" aria-hidden="true" />
                      <span>Save team</span>
                    </Button>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
