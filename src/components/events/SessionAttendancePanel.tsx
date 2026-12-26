"use client";

import * as React from "react";
import {
  Barcode,
  CheckCircle,
  MagnifyingGlass,
  Plus,
  Trash,
  UsersThree,
  XCircle,
} from "@phosphor-icons/react";
import dynamic from "next/dynamic";

const BarcodeScannerModal = dynamic(
  () => import("./BarcodeScannerModal").then((m) => m.BarcodeScannerModal),
  { ssr: false }
);
import type {
  EventMarkRow,
  EventSessionRecord,
  SessionAttendanceRecord,
} from "@/lib/types/database";
import { formatDisplayDate } from "@/lib/utils/format";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/FormControls";
import { InlineAlert } from "@/components/ui/InlineAlert";

export function SessionAttendancePanel({
  eventId,
  isTeamEvent,
  isSuperior,
  canMarkAttendance,
  roster,
  initialSessions = [],
  initialSessionAttendance = [],
  activeSessionId,
  onActiveSessionChange,
  onSessionsChanged,
  onSessionAttendanceChanged,
  onOverallBulkMarked,
}: {
  eventId: string;
  isTeamEvent: boolean;
  isSuperior: boolean;
  canMarkAttendance: boolean;
  roster: EventMarkRow[];
  initialSessions?: EventSessionRecord[];
  initialSessionAttendance?: SessionAttendanceRecord[];
  activeSessionId: string; // "overall" or session.id
  onActiveSessionChange: (id: string) => void;
  onSessionsChanged?: (sessions: EventSessionRecord[]) => void;
  onSessionAttendanceChanged?: (records: SessionAttendanceRecord[]) => void;
  onOverallBulkMarked: () => Promise<void>;
}) {
  const [sessions, setSessions] =
    React.useState<EventSessionRecord[]>(initialSessions);
  const [records, setRecords] = React.useState<SessionAttendanceRecord[]>(
    initialSessionAttendance
  );

  React.useEffect(() => {
    setSessions(initialSessions);
  }, [initialSessions]);

  React.useEffect(() => {
    setRecords(initialSessionAttendance);
  }, [initialSessionAttendance]);
  const loadedSessionsRef = React.useRef<Set<string>>(
    new Set(initialSessionAttendance.map((r) => r.session_id))
  );
  const [newName, setNewName] = React.useState("");
  const [newDate, setNewDate] = React.useState("");
  const [creating, setCreating] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [busyKey, setBusyKey] = React.useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{
    tone: "success" | "danger";
    message: string;
  } | null>(null);

  // Lazy-load session attendance only when a session pill is opened (cached thereafter)
  React.useEffect(() => {
    if (
      activeSessionId === "overall" ||
      loadedSessionsRef.current.has(activeSessionId)
    ) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(
          `/api/events/${eventId}/sessions/attendance?session_id=${encodeURIComponent(activeSessionId)}`,
          { cache: "no-store" }
        );
        if (!res.ok || cancelled) return;
        const payload = (await res.json()) as {
          records?: SessionAttendanceRecord[];
        };
        if (cancelled) return;
        loadedSessionsRef.current.add(activeSessionId);
        if (payload.records && payload.records.length > 0) {
          const fetched = payload.records;
          setRecords((prev) => {
            const keys = new Set(
              fetched.map((u) => `${u.session_id}::${u.registration_id}`)
            );
            return [
              ...prev.filter(
                (r) => !keys.has(`${r.session_id}::${r.registration_id}`)
              ),
              ...fetched,
            ];
          });
        }
      } catch {
        // Silent background retry on next selection
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeSessionId, eventId]);

  const activeSession = React.useMemo(
    () =>
      activeSessionId === "overall"
        ? null
        : sessions.find((s) => s.id === activeSessionId) ?? null,
    [activeSessionId, sessions]
  );

  const sessionAttendanceMap = React.useMemo(() => {
    const map = new Map<string, boolean>();
    if (!activeSession) return map;
    for (const r of records) {
      if (r.session_id === activeSession.id) {
        map.set(r.registration_id, r.attended);
      }
    }
    return map;
  }, [activeSession, records]);

  const filteredRoster = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return roster;
    return roster.filter(
      (r) =>
        r.full_name.toLowerCase().includes(q) ||
        r.reg_no.toLowerCase().includes(q) ||
        r.department.toLowerCase().includes(q) ||
        (r.team_name ?? "").toLowerCase().includes(q)
    );
  }, [roster, query]);

  const groupedByTeam = React.useMemo(() => {
    const map = new Map<string, EventMarkRow[]>();
    for (const row of filteredRoster) {
      const key = (row.team_name ?? "").trim() || "Unassigned";
      const list = map.get(key) ?? [];
      list.push(row);
      map.set(key, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => {
      if (a === "Unassigned") return 1;
      if (b === "Unassigned") return -1;
      return a.localeCompare(b);
    });
  }, [filteredRoster]);

  async function handleAddSession(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/events/${eventId}/sessions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName.trim(),
          session_date: newDate || "",
        }),
      });
      const payload = (await res.json()) as {
        error?: string;
        session?: EventSessionRecord;
      };
      if (!res.ok || !payload.session) {
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Could not create session.",
        });
        return;
      }
      const nextSessions = [...sessions, payload.session as EventSessionRecord];
      setSessions(nextSessions);
      onSessionsChanged?.(nextSessions);
      onActiveSessionChange(payload.session.id);
      setNewName("");
      setNewDate("");
      setFeedback({
        tone: "success",
        message: `Session "${payload.session.name}" created.`,
      });
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error while creating session.",
      });
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteSession(session: EventSessionRecord) {
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/events/${eventId}/sessions?session_id=${encodeURIComponent(session.id)}`,
        { method: "DELETE" }
      );
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Could not delete session.",
        });
        return;
      }
      const nextSessions = sessions.filter((s) => s.id !== session.id);
      const nextRecords = records.filter((r) => r.session_id !== session.id);
      setSessions(nextSessions);
      setRecords(nextRecords);
      onSessionsChanged?.(nextSessions);
      onSessionAttendanceChanged?.(nextRecords);
      void onOverallBulkMarked();
      if (activeSessionId === session.id) {
        onActiveSessionChange("overall");
      }
      setFeedback({
        tone: "success",
        message: `Session "${session.name}" deleted.`,
      });
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error while deleting session.",
      });
    }
  }

  async function updateSessionAttendance(
    registrationIds: string[],
    attended: boolean,
    label: string,
    key: string
  ) {
    if (!activeSession || registrationIds.length === 0) return;
    setBusyKey(key);
    setFeedback(null);

    // Optimistic update so toggles feel instant (0ms perceived latency)
    const snapshot = records;
    const targetSet = new Set(
      registrationIds.map((regId) => `${activeSession.id}::${regId}`)
    );
    const nowIso = new Date().toISOString();
    setRecords((prev) => [
      ...prev.filter(
        (r) => !targetSet.has(`${r.session_id}::${r.registration_id}`)
      ),
      ...registrationIds.map((regId) => ({
        id: `temp-${activeSession.id}-${regId}`,
        session_id: activeSession.id,
        event_id: eventId,
        registration_id: regId,
        attended,
        marked_at: attended ? nowIso : null,
        marked_by: null,
        created_at: nowIso,
        updated_at: nowIso,
      })),
    ]);

    try {
      const res = await fetch(`/api/events/${eventId}/sessions/attendance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: activeSession.id,
          registration_ids: registrationIds,
          attended,
        }),
      });
      const payload = (await res.json()) as {
        error?: string;
        records?: SessionAttendanceRecord[];
      };
      if (!res.ok || !payload.records) {
        setRecords(snapshot);
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Could not update session attendance.",
        });
        return;
      }
      loadedSessionsRef.current.add(activeSession.id);
      const updated = payload.records;
      const updatedSet = new Set(
        updated.map((u) => `${u.session_id}::${u.registration_id}`)
      );
      const nextRecords = [
        ...snapshot.filter(
          (r) => !updatedSet.has(`${r.session_id}::${r.registration_id}`)
        ),
        ...updated,
      ];
      setRecords(nextRecords);
      onSessionAttendanceChanged?.(nextRecords);
      void onOverallBulkMarked();
      setFeedback({
        tone: "success",
        message: `Marked ${label} ${attended ? "present" : "absent"} for ${activeSession.name}.`,
      });
    } catch {
      setRecords(snapshot);
      setFeedback({
        tone: "danger",
        message: "Network error while updating session attendance.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleOverallTeamBulkMark(
    teamName: string,
    registrationIds: string[]
  ) {
    setBusyKey(`overall-team-${teamName}`);
    setFeedback(null);
    try {
      const res = await fetch(`/api/events/${eventId}/attendance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "bulk_mark",
          registrationIds,
          note: `Bulk mark team present: ${teamName}`,
        }),
      });
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Could not mark team present.",
        });
        return;
      }
      await onOverallBulkMarked();
      setFeedback({
        tone: "success",
        message: `Marked team "${teamName}" present.`,
      });
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error while marking team present.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function confirmSessionScan(
    regIds: string[],
    label: string
  ): Promise<{ ok: boolean; error?: string }> {
    if (!activeSession || regIds.length === 0) {
      return { ok: false, error: "No active session selected." };
    }
    try {
      const res = await fetch(`/api/events/${eventId}/sessions/attendance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: activeSession.id,
          registration_ids: regIds,
          attended: true,
        }),
      });
      const payload = (await res.json()) as {
        error?: string;
        records?: SessionAttendanceRecord[];
      };
      if (!res.ok || !payload.records) {
        return {
          ok: false,
          error: payload.error ?? "Could not update session attendance.",
        };
      }
      loadedSessionsRef.current.add(activeSession.id);
      const updated = payload.records;
      const updatedSet = new Set(
        updated.map((u) => `${u.session_id}::${u.registration_id}`)
      );
      const nextRecords = [
        ...records.filter(
          (r) => !updatedSet.has(`${r.session_id}::${r.registration_id}`)
        ),
        ...updated,
      ];
      setRecords(nextRecords);
      onSessionAttendanceChanged?.(nextRecords);
      void onOverallBulkMarked();
      setFeedback({
        tone: "success",
        message: `Verified & marked ${label} present for ${activeSession.name}.`,
      });
      return { ok: true };
    } catch {
      return {
        ok: false,
        error: "Network error while saving session attendance.",
      };
    }
  }

  const sessionPresentCount = activeSession
    ? roster.filter((r) => sessionAttendanceMap.get(r.registration_id) === true)
        .length
    : 0;

  return (
    <div className="space-y-4">
      <Card padding="sm" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="title-4 text-[var(--text-primary)]">
              Attendance sessions
            </h2>
            <p className="caption-4 text-[var(--text-muted)]">
              Switch between Overall event attendance and individual sessions.
            </p>
          </div>
          <Badge tone="neutral">{sessions.length} session(s)</Badge>
        </div>

        <div className="scroll-snap-row flex items-center gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible">
          <button
            type="button"
            onClick={() => onActiveSessionChange("overall")}
            className={[
              "scroll-snap-item shrink-0 px-3 py-1.5 min-h-[38px] rounded-full caption-3 border motion-squash",
              activeSessionId === "overall"
                ? "border-[var(--accent-border)] bg-[var(--accent-primary)]/15 text-[var(--accent-text)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
            ].join(" ")}
          >
            Overall (Event)
          </button>

          {sessions.map((s) => {
            const selected = activeSessionId === s.id;
            return (
              <div
                key={s.id}
                className={[
                  "inline-flex items-center gap-1 rounded-full border pl-3 pr-1 py-1 club-transition",
                  selected
                    ? "border-[var(--accent-border)] bg-[var(--accent-primary)]/15 text-[var(--accent-text)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-secondary)]",
                ].join(" ")}
              >
                <button
                  type="button"
                  onClick={() => onActiveSessionChange(s.id)}
                  className="caption-3 whitespace-nowrap"
                >
                  {s.name}
                  {s.session_date ? (
                    <span className="opacity-70">
                      {" "}
                      · {formatDisplayDate(s.session_date)}
                    </span>
                  ) : null}
                </button>
                {isSuperior ? (
                  <button
                    type="button"
                    aria-label={`Delete session ${s.name}`}
                    onClick={() => void handleDeleteSession(s)}
                    className="p-1 rounded-full hover:bg-[var(--danger-bg)] hover:text-[var(--danger-text)] club-transition"
                  >
                    <Trash size={12} weight="bold" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>

        {isSuperior ? (
          <form
            onSubmit={handleAddSession}
            className="flex flex-col sm:flex-row sm:items-end gap-2 pt-2 border-t border-[var(--border-subtle)]"
          >
            <div className="flex-1 min-w-[180px] space-y-1">
              <label
                htmlFor="new-session-name"
                className="caption-4 text-[var(--text-secondary)]"
              >
                New session name
              </label>
              <Input
                id="new-session-name"
                placeholder={`e.g. Session ${sessions.length + 1} / Day 1 Morning`}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                required
              />
            </div>
            <div className="w-full sm:w-44 space-y-1">
              <label
                htmlFor="new-session-date"
                className="caption-4 text-[var(--text-secondary)]"
              >
                Date (optional)
              </label>
              <Input
                id="new-session-date"
                type="date"
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
              />
            </div>
            <Button
              type="submit"
              variant="secondary"
              loading={creating}
              disabled={!newName.trim()}
            >
              <Plus size={15} weight="bold" aria-hidden="true" />
              <span>Add session</span>
            </Button>
          </form>
        ) : null}
      </Card>

      {feedback ? (
        <InlineAlert tone={feedback.tone} message={feedback.message} />
      ) : null}

      {/* Quick bulk mark team present for Overall view */}
      {activeSessionId === "overall" && isTeamEvent && canMarkAttendance && groupedByTeam.length > 0 ? (
        <Card padding="sm" className="space-y-2.5">
          <div className="flex items-center gap-2">
            <UsersThree size={16} weight="bold" aria-hidden="true" className="text-[var(--accent-text)]" />
            <p className="caption-3 text-[var(--text-primary)]">
              Bulk mark team present (Overall)
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {groupedByTeam
              .filter(([teamName]) => teamName !== "Unassigned")
              .map(([teamName, members]) => {
                const absentIds = members
                  .filter((m) => !m.attended)
                  .map((m) => m.registration_id);
                const isBusy = busyKey === `overall-team-${teamName}`;
                return (
                  <Button
                    key={teamName}
                    type="button"
                    variant={absentIds.length > 0 ? "secondary" : "ghost"}
                    size="sm"
                    disabled={absentIds.length === 0 || isBusy}
                    onClick={() =>
                      void handleOverallTeamBulkMark(teamName, absentIds)
                    }
                  >
                    <CheckCircle size={14} weight="bold" aria-hidden="true" />
                    <span>
                      {teamName} ({members.length - absentIds.length}/{members.length})
                    </span>
                  </Button>
                );
              })}
          </div>
        </Card>
      ) : null}

      {/* Active Custom Session Attendance Roster */}
      {activeSession ? (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="heading-6 text-[var(--text-primary)]">
                {activeSession.name}
              </h3>
              <p className="caption-3 text-[var(--text-secondary)] tabular-nums">
                {sessionPresentCount} of {roster.length} present in this session
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canMarkAttendance ? (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() => setScannerOpen(true)}
                >
                  <Barcode size={16} weight="bold" aria-hidden="true" />
                  <span>Scan ID</span>
                </Button>
              ) : null}
              {canMarkAttendance && !isTeamEvent && filteredRoster.length > 0 ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={busyKey === "session-all"}
                  onClick={() =>
                    void updateSessionAttendance(
                      filteredRoster.map((r) => r.registration_id),
                      true,
                      "all visible participants",
                      "session-all"
                    )
                  }
                >
                  <CheckCircle size={15} weight="bold" aria-hidden="true" />
                  <span>Mark all present</span>
                </Button>
              ) : null}
            </div>
          </div>

          <div className="relative">
            <MagnifyingGlass
              size={18}
              className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
              aria-hidden="true"
            />
            <Input
              type="search"
              aria-label="Search session attendance"
              placeholder={
                isTeamEvent
                  ? "Search by team name, participant name, or reg no"
                  : "Search by participant name or reg no"
              }
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-11 rounded-full bg-[var(--bg-surface)]"
            />
          </div>

          {isTeamEvent ? (
            <div className="space-y-4">
              {groupedByTeam.map(([teamName, members]) => {
                const presentCount = members.filter(
                  (m) => sessionAttendanceMap.get(m.registration_id) === true
                ).length;
                const ids = members.map((m) => m.registration_id);
                const isTeamBusy = busyKey === `team-${teamName}`;
                return (
                  <div
                    key={teamName}
                    className="rounded-xl border border-[var(--border-subtle)] overflow-hidden"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[var(--bg-surface-2)] border-b border-[var(--border-subtle)]">
                      <div className="flex items-center gap-2">
                        <span className="title-4 text-[var(--text-primary)]">
                          {teamName}
                        </span>
                        <Badge tone={presentCount === members.length ? "success" : "neutral"}>
                          {presentCount} / {members.length} present
                        </Badge>
                      </div>
                      {canMarkAttendance && teamName !== "Unassigned" ? (
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            disabled={isTeamBusy}
                            onClick={() =>
                              void updateSessionAttendance(
                                ids,
                                true,
                                `team "${teamName}"`,
                                `team-${teamName}`
                              )
                            }
                          >
                            <CheckCircle size={14} weight="bold" aria-hidden="true" />
                            <span>Mark team present</span>
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={isTeamBusy}
                            onClick={() =>
                              void updateSessionAttendance(
                                ids,
                                false,
                                `team "${teamName}"`,
                                `team-${teamName}`
                              )
                            }
                          >
                            <XCircle size={14} weight="bold" aria-hidden="true" />
                            <span>Clear</span>
                          </Button>
                        </div>
                      ) : null}
                    </div>

                    <div className="divide-y divide-[var(--border-subtle)]">
                      {members.map((m) => {
                        const isPresent =
                          sessionAttendanceMap.get(m.registration_id) === true;
                        const rowBusy = busyKey === `row-${m.registration_id}`;
                        return (
                          <div
                            key={m.registration_id}
                            className="flex items-center justify-between gap-3 px-4 py-2.5"
                          >
                            <div className="min-w-0">
                              <p className="body-5 text-[var(--text-primary)] truncate">
                                {m.full_name}
                              </p>
                              <p className="caption-5 font-mono text-[var(--text-muted)]">
                                {m.reg_no} · {m.department}
                              </p>
                            </div>
                            {canMarkAttendance ? (
                              <Button
                                type="button"
                                variant={isPresent ? "success" : "secondary"}
                                size="sm"
                                disabled={rowBusy}
                                onClick={() =>
                                  void updateSessionAttendance(
                                    [m.registration_id],
                                    !isPresent,
                                    m.full_name,
                                    `row-${m.registration_id}`
                                  )
                                }
                              >
                                {isPresent ? "Present" : "Mark present"}
                              </Button>
                            ) : (
                              <Badge tone={isPresent ? "success" : "neutral"}>
                                {isPresent ? "Present" : "Absent"}
                              </Badge>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] overflow-hidden">
              {filteredRoster.map((m) => {
                const isPresent =
                  sessionAttendanceMap.get(m.registration_id) === true;
                const rowBusy = busyKey === `row-${m.registration_id}`;
                return (
                  <div
                    key={m.registration_id}
                    className="flex items-center justify-between gap-3 px-4 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="body-5 text-[var(--text-primary)] truncate">
                        {m.full_name}
                      </p>
                      <p className="caption-5 font-mono text-[var(--text-muted)]">
                        {m.reg_no} · {m.department}
                      </p>
                    </div>
                    {canMarkAttendance ? (
                      <Button
                        type="button"
                        variant={isPresent ? "success" : "secondary"}
                        size="sm"
                        disabled={rowBusy}
                        onClick={() =>
                          void updateSessionAttendance(
                            [m.registration_id],
                            !isPresent,
                            m.full_name,
                            `row-${m.registration_id}`
                          )
                        }
                      >
                        {isPresent ? "Present" : "Mark present"}
                      </Button>
                    ) : (
                      <Badge tone={isPresent ? "success" : "neutral"}>
                        {isPresent ? "Present" : "Absent"}
                      </Badge>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      ) : null}

      {scannerOpen && activeSession ? (
        <BarcodeScannerModal
          open={scannerOpen}
          contextLabel={activeSession.name}
          roster={roster}
          isPresent={(r) => sessionAttendanceMap.get(r.registration_id) === true}
          isTeamEvent={isTeamEvent}
          onClose={() => setScannerOpen(false)}
          onConfirmPresent={(row) =>
            confirmSessionScan([row.registration_id], row.full_name)
          }
          onConfirmTeamPresent={(teamName, absentMembers) =>
            confirmSessionScan(
              absentMembers.map((m) => m.registration_id),
              `team "${teamName}"`
            )
          }
        />
      ) : null}
    </div>
  );
}
