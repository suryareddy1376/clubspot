"use client";

import * as React from "react";
import {
  DownloadSimple,
  GitMerge,
  MagnifyingGlass,
  UserMinus,
  UsersThree,
} from "@phosphor-icons/react";
import {
  findDuplicateTeamSuggestions,
  type DuplicateTeamSuggestion,
} from "@/lib/domain/teams";
import type {
  EventMarkRow,
  EventRoundRecord,
  RoundMarkRecord,
} from "@/lib/types/database";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { CompactStatStrip } from "@/components/ui/CompactStatStrip";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input, Select } from "@/components/ui/FormControls";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { OverflowMenu } from "@/components/ui/OverflowMenu";

type TeamSortMode =
  | "total_desc"
  | "total_asc"
  | "avg_desc"
  | "name_asc"
  | "size_desc";

interface TeamGroup {
  teamName: string;
  members: EventMarkRow[];
  presentCount: number;
  teamTotal: number;
  teamMaxPossible: number;
  teamAvg: number;
  gradedCount: number;
}

export function EventTeamsPanel({
  eventId,
  teamSizeMin,
  teamSizeMax,
  isSuperior,
  roster,
  rounds = [],
  roundMarks = [],
  onTeamsUpdated,
}: {
  eventId: string;
  teamSizeMin: number;
  teamSizeMax: number;
  isSuperior: boolean;
  roster: EventMarkRow[];
  rounds?: EventRoundRecord[];
  roundMarks?: RoundMarkRecord[];
  onTeamsUpdated: (registrationIds: string[], teamName: string) => void;
}) {
  const [query, setQuery] = React.useState("");
  const [sortMode, setSortMode] = React.useState<TeamSortMode>(
    isSuperior ? "total_desc" : "name_asc"
  );
  const [selectedUnassigned, setSelectedUnassigned] = React.useState<
    Set<string>
  >(() => new Set());
  const [targetTeamInput, setTargetTeamInput] = React.useState("");
  const [existingTeamPick, setExistingTeamPick] = React.useState("");
  const [assigning, setAssigning] = React.useState(false);
  const [mergingKey, setMergingKey] = React.useState<string | null>(null);
  const [busyRegId, setBusyRegId] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{
    tone: "success" | "danger";
    message: string;
  } | null>(null);

  const roundMarksByReg = React.useMemo(() => {
    const map = new Map<string, Map<string, RoundMarkRecord>>();
    for (const rm of roundMarks) {
      let inner = map.get(rm.registration_id);
      if (!inner) {
        inner = new Map();
        map.set(rm.registration_id, inner);
      }
      inner.set(rm.round_id, rm);
    }
    return map;
  }, [roundMarks]);

  const totalRoundMax = React.useMemo(
    () => rounds.reduce((sum, r) => sum + Number(r.max_marks), 0),
    [rounds]
  );

  const getIndividualScore = React.useCallback(
    (row: EventMarkRow): { scored: boolean; total: number; max: number } => {
      if (rounds.length > 0) {
        const inner = roundMarksByReg.get(row.registration_id);
        if (!inner || inner.size === 0) {
          return { scored: false, total: 0, max: totalRoundMax };
        }
        let sum = 0;
        for (const rm of inner.values()) {
          sum += Number(rm.marks);
        }
        return { scored: true, total: sum, max: totalRoundMax };
      }
      if (row.marks !== null) {
        return {
          scored: true,
          total: Number(row.marks),
          max: Number(row.max_marks),
        };
      }
      return { scored: false, total: 0, max: Number(row.max_marks) };
    },
    [rounds.length, roundMarksByReg, totalRoundMax]
  );

  const { teams, unassigned, teamNames } = React.useMemo(() => {
    const grouped = new Map<string, EventMarkRow[]>();
    const un: EventMarkRow[] = [];

    for (const row of roster) {
      const name = (row.team_name ?? "").trim();
      if (!name) {
        un.push(row);
        continue;
      }
      const list = grouped.get(name) ?? [];
      list.push(row);
      grouped.set(name, list);
    }

    const builtTeams: TeamGroup[] = [];
    for (const [teamName, members] of grouped.entries()) {
      const sortedMembers = [...members].sort((a, b) =>
        a.reg_no.localeCompare(b.reg_no)
      );
      let teamTotal = 0;
      let teamMaxPossible = 0;
      let gradedCount = 0;
      let presentCount = 0;

      for (const m of sortedMembers) {
        if (m.attended) presentCount += 1;
        if (isSuperior) {
          const s = getIndividualScore(m);
          teamMaxPossible += s.max;
          if (s.scored) {
            teamTotal += s.total;
            gradedCount += 1;
          }
        }
      }

      builtTeams.push({
        teamName,
        members: sortedMembers,
        presentCount,
        teamTotal,
        teamMaxPossible,
        teamAvg: gradedCount > 0 ? teamTotal / gradedCount : 0,
        gradedCount,
      });
    }

    return {
      teams: builtTeams,
      unassigned: [...un].sort((a, b) => a.reg_no.localeCompare(b.reg_no)),
      teamNames: Array.from(grouped.keys()).sort((a, b) => a.localeCompare(b)),
    };
  }, [roster, isSuperior, getIndividualScore]);

  const filteredTeams = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = !q
      ? teams
      : teams.filter(
          (t) =>
            t.teamName.toLowerCase().includes(q) ||
            t.members.some(
              (m) =>
                m.full_name.toLowerCase().includes(q) ||
                m.reg_no.toLowerCase().includes(q) ||
                m.department.toLowerCase().includes(q)
            )
        );

    return [...list].sort((a, b) => {
      switch (sortMode) {
        case "total_desc":
          return b.teamTotal - a.teamTotal || a.teamName.localeCompare(b.teamName);
        case "total_asc":
          return a.teamTotal - b.teamTotal || a.teamName.localeCompare(b.teamName);
        case "avg_desc":
          return b.teamAvg - a.teamAvg || a.teamName.localeCompare(b.teamName);
        case "size_desc":
          return (
            b.members.length - a.members.length ||
            a.teamName.localeCompare(b.teamName)
          );
        case "name_asc":
        default:
          return a.teamName.localeCompare(b.teamName);
      }
    });
  }, [teams, query, sortMode]);

  function toggleUnassigned(regId: string) {
    setSelectedUnassigned((prev) => {
      const next = new Set(prev);
      if (next.has(regId)) next.delete(regId);
      else next.add(regId);
      return next;
    });
  }

  async function assignSelectedToTeam(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const chosenName = (targetTeamInput.trim() || existingTeamPick).trim();
    if (!chosenName) {
      setFeedback({
        tone: "danger",
        message: "Enter a new team name or pick an existing team.",
      });
      return;
    }
    const ids = Array.from(selectedUnassigned);
    if (ids.length === 0) {
      setFeedback({
        tone: "danger",
        message: "Select at least one unassigned participant.",
      });
      return;
    }

    setAssigning(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/events/${eventId}/teams`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          registration_ids: ids,
          team_name: chosenName,
        }),
      });
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Failed to assign participants to team.",
        });
        return;
      }
      onTeamsUpdated(ids, chosenName);
      setSelectedUnassigned(new Set());
      setTargetTeamInput("");
      setExistingTeamPick("");
      setFeedback({
        tone: "success",
        message: `Assigned ${ids.length} participant(s) to "${chosenName}".`,
      });
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error while assigning team.",
      });
    } finally {
      setAssigning(false);
    }
  }

  async function removeFromTeam(row: EventMarkRow) {
    setBusyRegId(row.registration_id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/events/${eventId}/teams`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          registration_ids: [row.registration_id],
          team_name: "",
        }),
      });
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Could not remove member from team.",
        });
        return;
      }
      onTeamsUpdated([row.registration_id], "");
      setFeedback({
        tone: "success",
        message: `${row.full_name} moved back to Unassigned.`,
      });
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error while updating team.",
      });
    } finally {
      setBusyRegId(null);
    }
  }

  const duplicateSuggestions = React.useMemo(
    () =>
      isSuperior
        ? findDuplicateTeamSuggestions(
            teams.map((t) => ({
              teamName: t.teamName,
              count: t.members.length,
            })),
            teamSizeMax
          )
        : [],
    [isSuperior, teams, teamSizeMax]
  );

  async function mergeDuplicateTeam(suggestion: DuplicateTeamSuggestion) {
    const mergeNameSet = new Set(
      suggestion.membersToMerge.map((m) => m.teamName.toLowerCase())
    );
    const idsToMove = roster
      .filter((r) => mergeNameSet.has((r.team_name ?? "").trim().toLowerCase()))
      .map((r) => r.registration_id);

    if (idsToMove.length === 0) return;

    setMergingKey(suggestion.key);
    setFeedback(null);
    try {
      const res = await fetch(`/api/events/${eventId}/teams`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          registration_ids: idsToMove,
          team_name: suggestion.canonicalName,
        }),
      });
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Failed to merge duplicate teams.",
        });
        return;
      }
      onTeamsUpdated(idsToMove, suggestion.canonicalName);
      setFeedback({
        tone: "success",
        message: `Merged ${suggestion.membersToMerge.map((m) => `"${m.teamName}"`).join(", ")} into "${suggestion.canonicalName}".`,
      });
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error while merging teams.",
      });
    } finally {
      setMergingKey(null);
    }
  }

  const validTeamCount = teams.filter(
    (t) => t.members.length >= teamSizeMin && t.members.length <= teamSizeMax
  ).length;

  return (
    <div className="space-y-4">
      {/* Compact Summary Strip + Overflow Export Menu */}
      <div className="flex items-center gap-2">
        <CompactStatStrip
          ariaLabel="Team summary"
          className="flex-1"
          items={[
            { label: "Teams", value: teams.length },
            { label: "Size", value: `${teamSizeMin}–${teamSizeMax}` },
            { label: "Valid", value: validTeamCount, tone: "success" },
            { label: "Unassigned", value: unassigned.length },
          ]}
        />
        {isSuperior ? (
          <OverflowMenu
            label="Export follow-up sheets"
            items={[
              {
                id: "unassigned-xlsx",
                label: "Unassigned (.xlsx)",
                icon: <DownloadSimple size={16} weight="bold" aria-hidden="true" />,
                href: `/api/reports/event/${eventId}/followup?scope=unassigned&format=xlsx`,
              },
              {
                id: "unassigned-csv",
                label: "Unassigned (.csv)",
                icon: <DownloadSimple size={16} weight="bold" aria-hidden="true" />,
                href: `/api/reports/event/${eventId}/followup?scope=unassigned&format=csv`,
              },
              {
                id: "absent-xlsx",
                label: "Absent (.xlsx)",
                icon: <DownloadSimple size={16} weight="bold" aria-hidden="true" />,
                href: `/api/reports/event/${eventId}/followup?scope=absent&format=xlsx`,
              },
              {
                id: "absent-csv",
                label: "Absent (.csv)",
                icon: <DownloadSimple size={16} weight="bold" aria-hidden="true" />,
                href: `/api/reports/event/${eventId}/followup?scope=absent&format=csv`,
              },
            ]}
          />
        ) : null}
      </div>

      {feedback ? (
        <InlineAlert tone={feedback.tone} message={feedback.message} />
      ) : null}

      {isSuperior && duplicateSuggestions.length > 0 ? (
        <Card
          padding="sm"
          className="space-y-3 border-[var(--warning-border)] bg-[var(--warning-bg)]"
        >
          <div className="space-y-0.5">
            <h3 className="title-4 text-[var(--text-primary)] flex items-center gap-1.5">
              <GitMerge size={16} weight="bold" className="text-[var(--warning-text)]" aria-hidden="true" />
              <span>Possible duplicate team names detected</span>
            </h3>
            <p className="caption-4 text-[var(--text-secondary)]">
              Review near-duplicates and merge them in one click (respecting the max team size of {teamSizeMax}).
            </p>
          </div>
          <div className="space-y-2">
            {duplicateSuggestions.map((s) => (
              <div
                key={s.key}
                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5"
              >
                <div className="space-y-0.5 min-w-0">
                  <p className="caption-2 text-[var(--text-primary)]">
                    Merge{" "}
                    {s.membersToMerge.map((m, idx) => (
                      <React.Fragment key={m.teamName}>
                        {idx > 0 ? ", " : null}
                        <strong className="font-semibold">&ldquo;{m.teamName}&rdquo;</strong>{" "}
                        <span className="text-[var(--text-muted)]">({m.count})</span>
                      </React.Fragment>
                    ))}{" "}
                    →{" "}
                    <strong className="font-semibold text-[var(--accent-text)]">
                      &ldquo;{s.canonicalName}&rdquo;
                    </strong>{" "}
                    <span className="font-mono text-[var(--text-secondary)]">
                      ({s.combinedCount}/{teamSizeMax})
                    </span>
                  </p>
                  <p className="caption-5 text-[var(--text-muted)]">
                    {s.reason}
                    {s.exceedsMax
                      ? ` · Exceeds max size ${teamSizeMax}. Move members manually first.`
                      : ""}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={mergingKey === s.key}
                  disabled={s.exceedsMax}
                  onClick={() => void mergeDuplicateTeam(s)}
                  className="shrink-0"
                >
                  <GitMerge size={14} weight="bold" aria-hidden="true" />
                  <span>Merge into &ldquo;{s.canonicalName}&rdquo;</span>
                </Button>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      {/* Search & Sort */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
        <div className="relative sm:col-span-8">
          <MagnifyingGlass
            size={18}
            className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label="Search teams or members"
            placeholder="Search by team name, participant name, or reg no"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-11 rounded-full bg-[var(--bg-surface)]"
          />
        </div>

        <div className="sm:col-span-4">
          <Select
            aria-label="Sort teams"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as TeamSortMode)}
          >
            {isSuperior ? (
              <>
                <option value="total_desc">Team Total: High → Low</option>
                <option value="total_asc">Team Total: Low → High</option>
                <option value="avg_desc">Team Avg: High → Low</option>
              </>
            ) : null}
            <option value="name_asc">Team Name: A → Z</option>
            <option value="size_desc">Team Size: High → Low</option>
          </Select>
        </div>
      </div>

      {/* Team Split Cards */}
      {filteredTeams.length === 0 ? (
        <EmptyState
          icon={<UsersThree size={24} weight="bold" aria-hidden="true" />}
          title={teams.length === 0 ? "No teams created yet" : "No matching teams"}
          description={
            teams.length === 0
              ? isSuperior
                ? "Select unassigned participants below to create your first team."
                : "Superiors have not split participants into teams yet."
              : "Adjust your search query to find a team."
          }
        />
      ) : (
        <div className="space-y-4">
          {filteredTeams.map((team) => {
            const sizeValid =
              team.members.length >= teamSizeMin &&
              team.members.length <= teamSizeMax;

            return (
              <Card key={team.teamName} padding="none" className="overflow-hidden">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-4 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-2)]">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="title-3 text-[var(--text-primary)]">
                      {team.teamName}
                    </h3>
                    <Badge tone={sizeValid ? "success" : "warning"}>
                      {team.members.length} / {teamSizeMin}–{teamSizeMax} members
                    </Badge>
                    <Badge tone="neutral">
                      {team.presentCount} / {team.members.length} present
                    </Badge>
                  </div>

                  {isSuperior ? (
                    <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
                      <div className="text-right">
                        <span className="caption-5 text-[var(--text-muted)] block">
                          Team Total
                        </span>
                        <span className="body-4 text-[var(--text-primary)]">
                          {team.teamTotal}
                          {team.teamMaxPossible > 0
                            ? ` / ${team.teamMaxPossible}`
                            : ""}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="caption-5 text-[var(--text-muted)] block">
                          Avg / Member
                        </span>
                        <span className="body-4 text-[var(--accent-text)]">
                          {team.gradedCount > 0 ? team.teamAvg.toFixed(1) : "-"}
                        </span>
                      </div>
                    </div>
                  ) : null}
                </div>

                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                        <th className="py-2.5 px-4 caption-4 text-[var(--text-secondary)]">
                          Member
                        </th>
                        <th className="py-2.5 px-3 caption-4 text-[var(--text-secondary)]">
                          Status
                        </th>
                        {isSuperior && rounds.length > 0
                          ? rounds.map((r) => (
                              <th
                                key={r.id}
                                className="py-2.5 px-3 caption-4 text-[var(--text-secondary)] whitespace-nowrap"
                              >
                                {r.name}
                              </th>
                            ))
                          : null}
                        {isSuperior ? (
                          <th className="py-2.5 px-3 caption-4 text-[var(--text-secondary)] whitespace-nowrap">
                            Individual Total
                          </th>
                        ) : null}
                        {isSuperior ? (
                          <th className="py-2.5 px-4 text-right caption-4 text-[var(--text-secondary)]">
                            Action
                          </th>
                        ) : null}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {team.members.map((m) => {
                        const ind = getIndividualScore(m);
                        const perRound = roundMarksByReg.get(m.registration_id);
                        return (
                          <tr
                            key={m.registration_id}
                            className="hover:bg-[var(--bg-surface-2)]/50 club-transition"
                          >
                            <td className="py-2.5 px-4">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono caption-4 text-[var(--text-muted)]">
                                  {m.reg_no}
                                </span>
                                <span className="body-5 text-[var(--text-primary)]">
                                  {m.full_name}
                                </span>
                                <Badge tone="neutral">{m.department}</Badge>
                              </div>
                            </td>
                            <td className="py-2.5 px-3">
                              <Badge
                                tone={
                                  m.attended
                                    ? "success"
                                    : m.eligibleForMarks
                                      ? "accent"
                                      : "neutral"
                                }
                              >
                                {m.attended
                                  ? "Present"
                                  : m.eligibleForMarks
                                    ? "Eligible (Team)"
                                    : "Absent"}
                              </Badge>
                            </td>
                            {isSuperior && rounds.length > 0
                              ? rounds.map((r) => {
                                  const rm = perRound?.get(r.id);
                                  return (
                                    <td
                                      key={r.id}
                                      className="py-2.5 px-3 font-mono caption-3 tabular-nums text-[var(--text-secondary)]"
                                    >
                                      {rm ? `${rm.marks} / ${rm.max_marks}` : "-"}
                                    </td>
                                  );
                                })
                              : null}
                            {isSuperior ? (
                              <td className="py-2.5 px-3 font-mono caption-3 tabular-nums text-[var(--text-primary)]">
                                {ind.scored ? `${ind.total} / ${ind.max}` : "-"}
                              </td>
                            ) : null}
                            {isSuperior ? (
                              <td className="py-2.5 px-4 text-right">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  disabled={busyRegId === m.registration_id}
                                  aria-label={`Remove ${m.full_name} from ${team.teamName}`}
                                  onClick={() => void removeFromTeam(m)}
                                >
                                  <UserMinus
                                    size={15}
                                    weight="bold"
                                    aria-hidden="true"
                                  />
                                  <span>Remove</span>
                                </Button>
                              </td>
                            ) : null}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile stacked member rows (< md) */}
                <div className="md:hidden divide-y divide-[var(--border-subtle)]">
                  {team.members.map((m) => {
                    const ind = getIndividualScore(m);
                    const perRound = roundMarksByReg.get(m.registration_id);
                    return (
                      <div key={m.registration_id} className="p-4 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 space-y-0.5">
                            <p className="body-5 text-[var(--text-primary)] truncate">
                              {m.full_name}
                            </p>
                            <p className="font-mono caption-5 text-[var(--text-muted)]">
                              {m.reg_no} · {m.department}
                            </p>
                          </div>
                          <Badge
                            tone={
                              m.attended
                                ? "success"
                                : m.eligibleForMarks
                                  ? "accent"
                                  : "neutral"
                            }
                          >
                            {m.attended
                              ? "Present"
                              : m.eligibleForMarks
                                ? "Eligible"
                                : "Absent"}
                          </Badge>
                        </div>

                        {isSuperior && (rounds.length > 0 || ind.scored) ? (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs font-mono tabular-nums text-[var(--text-secondary)]">
                            <div className="flex flex-wrap gap-2">
                              {rounds.map((r) => {
                                const rm = perRound?.get(r.id);
                                return (
                                  <span key={r.id}>
                                    {r.name}: {rm ? `${rm.marks}/${rm.max_marks}` : "-"}
                                  </span>
                                );
                              })}
                            </div>
                            <span className="font-semibold text-[var(--text-primary)]">
                              Total: {ind.scored ? `${ind.total}/${ind.max}` : "-"}
                            </span>
                          </div>
                        ) : null}

                        {isSuperior ? (
                          <div className="flex justify-end">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={busyRegId === m.registration_id}
                              aria-label={`Remove ${m.full_name} from ${team.teamName}`}
                              onClick={() => void removeFromTeam(m)}
                            >
                              <UserMinus size={15} weight="bold" aria-hidden="true" />
                              <span>Remove</span>
                            </Button>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Unassigned Participants Section (Superior assigns them into teams) */}
      {unassigned.length > 0 ? (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="title-3 text-[var(--text-primary)]">
                Unassigned participants ({unassigned.length})
              </h3>
              <p className="caption-2 text-[var(--text-secondary)]">
                {isSuperior
                  ? `Select participants (team size ${teamSizeMin}–${teamSizeMax}) and assign them to a team.`
                  : "Participants who have not yet been placed in a team."}
              </p>
            </div>
            {isSuperior && selectedUnassigned.size > 0 ? (
              <Badge tone="accent">{selectedUnassigned.size} selected</Badge>
            ) : null}
          </div>

          {isSuperior ? (
            <form
              onSubmit={assignSelectedToTeam}
              className="flex flex-col sm:flex-row sm:items-end gap-3 p-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)]"
            >
              <div className="flex-1 min-w-[180px] space-y-1">
                <label
                  htmlFor="new-team-name"
                  className="caption-4 text-[var(--text-secondary)]"
                >
                  New team name
                </label>
                <Input
                  id="new-team-name"
                  placeholder="e.g. Team Alpha"
                  value={targetTeamInput}
                  onChange={(e) => {
                    setTargetTeamInput(e.target.value);
                    if (e.target.value.trim()) setExistingTeamPick("");
                  }}
                />
              </div>

              {teamNames.length > 0 ? (
                <div className="flex-1 min-w-[180px] space-y-1">
                  <label
                    htmlFor="existing-team-pick"
                    className="caption-4 text-[var(--text-secondary)]"
                  >
                    Or existing team
                  </label>
                  <Select
                    id="existing-team-pick"
                    value={existingTeamPick}
                    onChange={(e) => {
                      setExistingTeamPick(e.target.value);
                      if (e.target.value) setTargetTeamInput("");
                    }}
                  >
                    <option value="">Choose team…</option>
                    {teamNames.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </Select>
                </div>
              ) : null}

              <Button
                type="submit"
                variant="primary"
                loading={assigning}
                disabled={
                  selectedUnassigned.size === 0 ||
                  (!targetTeamInput.trim() && !existingTeamPick)
                }
              >
                Assign to team
              </Button>
            </form>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {unassigned.map((row) => {
              const checked = selectedUnassigned.has(row.registration_id);
              const ind = isSuperior ? getIndividualScore(row) : null;
              return (
                <label
                  key={row.registration_id}
                  className={[
                    "flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border club-transition",
                    isSuperior ? "cursor-pointer" : "",
                    checked
                      ? "border-[var(--accent-border)] bg-[var(--accent-primary)]/10"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface-2)]",
                  ].join(" ")}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {isSuperior ? (
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleUnassigned(row.registration_id)}
                        className="h-4 w-4 shrink-0 rounded border-[var(--border-default)] accent-[var(--accent-primary)]"
                      />
                    ) : null}
                    <div className="min-w-0">
                      <p className="body-5 text-[var(--text-primary)] truncate">
                        {row.full_name}
                      </p>
                      <p className="caption-5 font-mono text-[var(--text-muted)]">
                        {row.reg_no} · {row.department}
                      </p>
                    </div>
                  </div>
                  {isSuperior && ind?.scored ? (
                    <span className="font-mono caption-4 text-[var(--text-secondary)] shrink-0">
                      {ind.total} / {ind.max}
                    </span>
                  ) : (
                    <Badge tone={row.attended ? "success" : "neutral"}>
                      {row.attended ? "Present" : "Absent"}
                    </Badge>
                  )}
                </label>
              );
            })}
          </div>
        </Card>
      ) : null}
    </div>
  );
}
