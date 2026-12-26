"use client";

import * as React from "react";
import {
  CaretDown,
  CaretUp,
  Check,
  FloppyDisk,
  MagnifyingGlass,
  UsersThree,
} from "@phosphor-icons/react";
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
  const [teamFilter, setTeamFilter] = React.useState("all");
  const [sortMode, setSortMode] = React.useState<TeamSort>("total_desc");
  const [presenceFilter, setPresenceFilter] = React.useState<"eligible" | "all">(
    "eligible"
  );
  const [expandedTeams, setExpandedTeams] = React.useState<Set<string>>(
    () => new Set()
  );
  const [roundDrafts, setRoundDrafts] = React.useState<Record<string, string>>({});
  const [baseDrafts, setBaseDrafts] = React.useState<
    Record<string, { marks: string; remarks: string }>
  >({});
  const [memberRoundDrafts, setMemberRoundDrafts] = React.useState<
    Record<string, string>
  >({});
  const [memberBaseDrafts, setMemberBaseDrafts] = React.useState<
    Record<string, { marks: string; remarks: string }>
  >({});
  const [dirtyTeams, setDirtyTeams] = React.useState<Set<string>>(() => new Set());
  const [dirtyMembers, setDirtyMembers] = React.useState<Set<string>>(
    () => new Set()
  );
  const [savingKey, setSavingKey] = React.useState<string | null>(null);
  const [savingMemberId, setSavingMemberId] = React.useState<string | null>(null);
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

    setMemberRoundDrafts((prev) => {
      const next: Record<string, string> = {};
      for (const group of groups) {
        for (const m of group.members) {
          for (const r of visibleRounds) {
            const mk = cellKey(m.registration_id, r.id);
            if (dirtyMembers.has(mk) && prev[mk] !== undefined) {
              next[mk] = prev[mk]!;
            } else {
              const saved = rmMap.get(mk);
              next[mk] = saved ? String(saved.marks) : "";
            }
          }
        }
      }
      return next;
    });

    setMemberBaseDrafts((prev) => {
      const next: Record<string, { marks: string; remarks: string }> = {};
      for (const group of groups) {
        for (const m of group.members) {
          const bk = `base::${m.registration_id}`;
          if (dirtyMembers.has(bk) && prev[m.registration_id]) {
            next[m.registration_id] = prev[m.registration_id]!;
          } else {
            next[m.registration_id] = {
              marks: m.marks !== null ? String(m.marks) : "",
              remarks: m.remarks ?? "",
            };
          }
        }
      }
      return next;
    });
  }, [groups, visibleRounds, roundMarks, dirtyTeams, dirtyMembers]);

  const teamOptions = React.useMemo(
    () =>
      [...groups].sort((a, b) => a.teamName.localeCompare(b.teamName)),
    [groups]
  );

  const filteredGroups = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = groups.filter((g) => {
      if (teamFilter !== "all" && g.teamKey !== teamFilter) return false;
      if (teamFilter === "all" && presenceFilter === "eligible" && !g.isEligible) {
        return false;
      }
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
  }, [groups, query, teamFilter, presenceFilter, sortMode]);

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
      setDirtyMembers((prev) => {
        const next = new Set(prev);
        for (const g of targetGroups) {
          for (const m of g.eligibleMembers) {
            for (const r of visibleRounds) {
              next.delete(cellKey(m.registration_id, r.id));
            }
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
      setDirtyMembers((prev) => {
        const next = new Set(prev);
        for (const m of group.eligibleMembers) {
          next.delete(`base::${m.registration_id}`);
        }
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

  function toggleTeamExpanded(teamKey: string) {
    setExpandedTeams((prev) => {
      const next = new Set(prev);
      if (next.has(teamKey)) next.delete(teamKey);
      else next.add(teamKey);
      return next;
    });
  }

  async function saveIndividualMemberMarks(
    group: TeamMarkGroup,
    member: EventMarkRow
  ) {
    const memberEligible = eligibleIds.has(member.registration_id);
    if (!memberEligible) return;
    setFeedback(null);

    if (useBaseMarks) {
      const draft = memberBaseDrafts[member.registration_id] ?? {
        marks: "",
        remarks: "",
      };
      const raw = draft.marks.trim();
      const num = Number(raw);
      if (raw === "" || !Number.isFinite(num) || num < 0) {
        setFeedback({
          tone: "danger",
          message: `Enter a valid non-negative score for ${member.full_name}.`,
        });
        return;
      }
      if (num > defaultMaxMarks) {
        setFeedback({
          tone: "danger",
          message: `Marks (${num}) exceed max marks (${defaultMaxMarks}) for ${member.full_name}.`,
        });
        return;
      }

      setSavingMemberId(member.registration_id);
      try {
        const res = await fetch(`/api/events/${eventId}/marks`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            registration_id: member.registration_id,
            marks: num,
            max_marks: defaultMaxMarks,
            remarks: draft.remarks.trim(),
          }),
        });
        const payload = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        if (!res.ok) {
          setFeedback({
            tone: "danger",
            message: payload.error ?? `Failed to save marks for ${member.full_name}.`,
          });
          return;
        }
        setDirtyMembers((prev) => {
          const next = new Set(prev);
          next.delete(`base::${member.registration_id}`);
          return next;
        });
        setFeedback({
          tone: "success",
          message: `Saved ${num}/${defaultMaxMarks} for ${member.full_name} (${group.teamName}).`,
        });
        await onAnySaved();
      } catch {
        setFeedback({
          tone: "danger",
          message: "Network error while saving member marks.",
        });
      } finally {
        setSavingMemberId(null);
      }
      return;
    }

    const entries: {
      round_id: string;
      registration_id: string;
      marks: number;
      max_marks: number;
      remarks: string;
    }[] = [];
    const savedKeys: string[] = [];

    for (const r of visibleRounds) {
      const mk = cellKey(member.registration_id, r.id);
      const raw = (memberRoundDrafts[mk] ?? "").trim();
      if (raw === "") continue;
      const num = Number(raw);
      const maxVal = Number(r.max_marks);
      if (!Number.isFinite(num) || num < 0) {
        setFeedback({
          tone: "danger",
          message: `Enter a valid non-negative score for ${r.name} (${member.full_name}).`,
        });
        return;
      }
      if (num > maxVal) {
        setFeedback({
          tone: "danger",
          message: `${r.name} marks (${num}) exceed max marks (${maxVal}) for ${member.full_name}.`,
        });
        return;
      }
      const existing = roundMarks.find(
        (rm) => rm.registration_id === member.registration_id && rm.round_id === r.id
      );
      entries.push({
        round_id: r.id,
        registration_id: member.registration_id,
        marks: num,
        max_marks: maxVal,
        remarks: existing?.remarks ?? "",
      });
      savedKeys.push(mk);
    }

    if (entries.length === 0) {
      setFeedback({
        tone: "danger",
        message: `Enter at least one score for ${member.full_name} before saving.`,
      });
      return;
    }

    setSavingMemberId(member.registration_id);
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
          message: payload.error ?? `Failed to save marks for ${member.full_name}.`,
        });
        return;
      }
      onRoundMarksSaved(payload.marks);
      setDirtyMembers((prev) => {
        const next = new Set(prev);
        for (const k of savedKeys) next.delete(k);
        return next;
      });
      setFeedback({
        tone: "success",
        message: `Saved ${entries.length} round score(s) for ${member.full_name} (${group.teamName}).`,
      });
      void onAnySaved();
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error while saving member marks.",
      });
    } finally {
      setSavingMemberId(null);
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
        <div className="sm:col-span-4 relative">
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
            aria-label="Select team"
            value={teamFilter}
            onChange={(e) => {
              const val = e.target.value;
              setTeamFilter(val);
              if (val !== "all") {
                setExpandedTeams((prev) => {
                  const next = new Set(prev);
                  next.add(val);
                  return next;
                });
              }
            }}
          >
            <option value="all">All teams ({groups.length})</option>
            {teamOptions.map((g) => (
              <option key={g.teamKey} value={g.teamKey}>
                {g.teamName} ({g.members.length})
              </option>
            ))}
          </Select>
        </div>
        <div className="sm:col-span-2">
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
        <div className="sm:col-span-3">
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
            Save a shared team score or expand <strong>Individual marks</strong> on any team to score members separately.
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
            const isExpanded =
              teamFilter === group.teamKey || expandedTeams.has(group.teamKey);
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

                <div className="pt-2 border-t border-[var(--border-subtle)] space-y-3">
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => toggleTeamExpanded(group.teamKey)}
                    className="inline-flex items-center gap-2 min-h-[40px] px-2 -ml-2 rounded-lg caption-3 font-medium text-[var(--accent-text)] hover:bg-[var(--bg-surface-2)] club-transition"
                  >
                    {isExpanded ? (
                      <CaretUp size={15} weight="bold" aria-hidden="true" />
                    ) : (
                      <CaretDown size={15} weight="bold" aria-hidden="true" />
                    )}
                    <span>
                      {isExpanded ? "Hide" : "Add / edit"} individual marks (
                      {group.members.length} members)
                    </span>
                  </button>

                  {isExpanded ? (
                    <div className="space-y-2.5">
                      {group.members.map((member) => {
                        const memberEligible = eligibleIds.has(
                          member.registration_id
                        );
                        const memberDirectlyPresent = directlyPresentIds.has(
                          member.registration_id
                        );
                        const isSavingMember =
                          savingMemberId === member.registration_id;
                        const memberTotal = useBaseMarks
                          ? (memberBaseDrafts[member.registration_id]?.marks ??
                            "")
                          : visibleRounds.reduce((sum, r) => {
                              const raw = (
                                memberRoundDrafts[
                                  cellKey(member.registration_id, r.id)
                                ] ?? ""
                              ).trim();
                              const n = raw === "" ? 0 : Number(raw);
                              return sum + (Number.isFinite(n) ? n : 0);
                            }, 0);
                        const hasMemberScore = useBaseMarks
                          ? String(memberTotal).trim() !== ""
                          : visibleRounds.some(
                              (r) =>
                                (
                                  memberRoundDrafts[
                                    cellKey(member.registration_id, r.id)
                                  ] ?? ""
                                ).trim() !== ""
                            );

                        return (
                          <div
                            key={member.registration_id}
                            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)]/60 p-3 space-y-2.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                <span className="font-mono caption-4 px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                                  {member.reg_no}
                                </span>
                                <span className="title-4 text-[var(--text-primary)] truncate">
                                  {member.full_name}
                                </span>
                                <span className="caption-5 text-[var(--text-muted)]">
                                  · {member.department}
                                </span>
                                {memberDirectlyPresent ? (
                                  <Badge tone="success">Present</Badge>
                                ) : memberEligible ? (
                                  <Badge tone="accent">Team eligible</Badge>
                                ) : (
                                  <Badge tone="neutral">Absent</Badge>
                                )}
                              </div>
                              <span className="caption-3 font-mono tabular-nums text-[var(--text-primary)]">
                                {hasMemberScore
                                  ? `${memberTotal} / ${liveMax}`
                                  : `— / ${liveMax}`}
                              </span>
                            </div>

                            {useBaseMarks ? (
                              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                                <div className="sm:col-span-3 space-y-1">
                                  <label
                                    htmlFor={`team-member-base-${member.registration_id}`}
                                    className="caption-5 text-[var(--text-secondary)]"
                                  >
                                    Marks (/ {defaultMaxMarks})
                                  </label>
                                  <Input
                                    id={`team-member-base-${member.registration_id}`}
                                    type="number"
                                    min={0}
                                    max={defaultMaxMarks}
                                    step="0.5"
                                    disabled={!memberEligible}
                                    value={
                                      memberBaseDrafts[member.registration_id]
                                        ?.marks ?? ""
                                    }
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setMemberBaseDrafts((prev) => ({
                                        ...prev,
                                        [member.registration_id]: {
                                          marks: val,
                                          remarks:
                                            prev[member.registration_id]
                                              ?.remarks ?? "",
                                        },
                                      }));
                                      setDirtyMembers((prev) => {
                                        const next = new Set(prev);
                                        next.add(
                                          `base::${member.registration_id}`
                                        );
                                        return next;
                                      });
                                    }}
                                    placeholder={`0–${defaultMaxMarks}`}
                                  />
                                </div>
                                <div className="sm:col-span-7 space-y-1">
                                  <label
                                    htmlFor={`team-member-remarks-${member.registration_id}`}
                                    className="caption-5 text-[var(--text-secondary)]"
                                  >
                                    Remarks (optional)
                                  </label>
                                  <Input
                                    id={`team-member-remarks-${member.registration_id}`}
                                    disabled={!memberEligible}
                                    value={
                                      memberBaseDrafts[member.registration_id]
                                        ?.remarks ?? ""
                                    }
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setMemberBaseDrafts((prev) => ({
                                        ...prev,
                                        [member.registration_id]: {
                                          marks:
                                            prev[member.registration_id]
                                              ?.marks ?? "",
                                          remarks: val,
                                        },
                                      }));
                                      setDirtyMembers((prev) => {
                                        const next = new Set(prev);
                                        next.add(
                                          `base::${member.registration_id}`
                                        );
                                        return next;
                                      });
                                    }}
                                    placeholder="Individual notes"
                                  />
                                </div>
                                <div className="sm:col-span-2">
                                  <Button
                                    type="button"
                                    variant="secondary"
                                    loading={isSavingMember}
                                    disabled={!memberEligible}
                                    onClick={() =>
                                      void saveIndividualMemberMarks(
                                        group,
                                        member
                                      )
                                    }
                                    className="w-full min-h-[44px]"
                                  >
                                    <Check
                                      size={15}
                                      weight="bold"
                                      aria-hidden="true"
                                    />
                                    <span>Save</span>
                                  </Button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
                                <div className="flex-1 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                                  {visibleRounds.map((r) => {
                                    const mk = cellKey(
                                      member.registration_id,
                                      r.id
                                    );
                                    const isDirty = dirtyMembers.has(mk);
                                    return (
                                      <div key={r.id} className="space-y-1">
                                        <label
                                          htmlFor={`team-member-${member.registration_id}-${r.id}`}
                                          className="caption-5 text-[var(--text-secondary)] block truncate"
                                        >
                                          {r.name} (/ {r.max_marks})
                                        </label>
                                        <Input
                                          id={`team-member-${member.registration_id}-${r.id}`}
                                          type="number"
                                          min={0}
                                          max={Number(r.max_marks)}
                                          step="0.5"
                                          disabled={!memberEligible}
                                          value={memberRoundDrafts[mk] ?? ""}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            setMemberRoundDrafts((prev) => ({
                                              ...prev,
                                              [mk]: val,
                                            }));
                                            setDirtyMembers((prev) => {
                                              const next = new Set(prev);
                                              next.add(mk);
                                              return next;
                                            });
                                          }}
                                          placeholder={`0–${r.max_marks}`}
                                          className={
                                            isDirty
                                              ? "border-[var(--accent-border)] font-mono"
                                              : "font-mono"
                                          }
                                        />
                                      </div>
                                    );
                                  })}
                                </div>
                                <Button
                                  type="button"
                                  variant="secondary"
                                  loading={isSavingMember}
                                  disabled={!memberEligible}
                                  onClick={() =>
                                    void saveIndividualMemberMarks(
                                      group,
                                      member
                                    )
                                  }
                                  className="sm:w-28 shrink-0 min-h-[44px]"
                                >
                                  <Check
                                    size={15}
                                    weight="bold"
                                    aria-hidden="true"
                                  />
                                  <span>Save</span>
                                </Button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
