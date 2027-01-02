"use client";

import * as React from "react";
import {
  Barcode,
  CalendarBlank,
  CheckCircle,
  LockKey,
  MagnifyingGlass,
  Plus,
  Trash,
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
  MemberRecord,
  SessionAttendanceRecord,
} from "@/lib/types/database";
import { canUserUnmarkAttendance } from "@/lib/utils/timezone";
import { formatDateTime, formatDisplayDate } from "@/lib/utils/format";
import { Badge } from "@/components/ui/Badge";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Input } from "@/components/ui/FormControls";
import { InlineAlert } from "@/components/ui/InlineAlert";

interface AlreadyMarkedEntry {
  registration_id: string;
  reg_no: string;
  full_name: string;
  marked_by: string | null;
  marked_by_name: string;
  marked_at: string | null;
}

export function SessionAttendancePanel({
  eventId,
  currentMember,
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
}: {
  eventId: string;
  currentMember: MemberRecord;
  isTeamEvent: boolean;
  isSuperior: boolean;
  canMarkAttendance: boolean;
  roster: EventMarkRow[];
  initialSessions?: EventSessionRecord[];
  initialSessionAttendance?: SessionAttendanceRecord[];
  activeSessionId: string; // "overall" (superior only) or session.id
  onActiveSessionChange: (id: string) => void;
  onSessionsChanged?: (sessions: EventSessionRecord[]) => void;
  onSessionAttendanceChanged?: (records: SessionAttendanceRecord[]) => void;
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

  // Keep members inside a valid session (never on Overall view or a stale session)
  React.useEffect(() => {
    if (
      !isSuperior &&
      sessions.length > 0 &&
      !sessions.some((s) => s.id === activeSessionId)
    ) {
      onActiveSessionChange(sessions[0]!.id);
    }
  }, [isSuperior, activeSessionId, sessions, onActiveSessionChange]);

  const [newName, setNewName] = React.useState("");
  const [newDate, setNewDate] = React.useState("");
  const [creating, setCreating] = React.useState(false);
  const [pendingDeleteSession, setPendingDeleteSession] =
    React.useState<EventSessionRecord | null>(null);
  const [deletingSession, setDeletingSession] = React.useState(false);
  const [togglingSessionId, setTogglingSessionId] = React.useState<string | null>(
    null
  );
  const [scheduleOpen, setScheduleOpen] = React.useState(false);
  const [opensAtDraft, setOpensAtDraft] = React.useState("");
  const [closesAtDraft, setClosesAtDraft] = React.useState("");
  const [savingSchedule, setSavingSchedule] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [busyKey, setBusyKey] = React.useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = React.useState(false);
  const [newSessionOpen, setNewSessionOpen] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{
    tone: "success" | "warning" | "danger";
    message: string;
  } | null>(null);

  const onRecordsChangedRef = React.useRef(onSessionAttendanceChanged);
  React.useEffect(() => {
    onRecordsChangedRef.current = onSessionAttendanceChanged;
  }, [onSessionAttendanceChanged]);

  const pollInFlightRef = React.useRef(false);

  const fetchSessionRecords = React.useCallback(
    async (sessionId: string | "all", signal?: AbortSignal) => {
      if (pollInFlightRef.current) return;
      pollInFlightRef.current = true;
      try {
        const qs =
          sessionId === "all"
            ? ""
            : `?session_id=${encodeURIComponent(sessionId)}`;
        const res = await fetch(
          `/api/events/${eventId}/sessions/attendance${qs}`,
          { cache: "no-store", signal }
        );
        if (!res.ok) return;
        const payload = (await res.json()) as {
          records?: SessionAttendanceRecord[];
          session_attendance_open?: boolean;
          session_opens_at?: string | null;
          session_closes_at?: string | null;
        };
        if (
          sessionId !== "all" &&
          (typeof payload.session_attendance_open === "boolean" ||
            payload.session_opens_at !== undefined ||
            payload.session_closes_at !== undefined)
        ) {
          setSessions((prev) =>
            prev.map((s) => {
              if (s.id !== sessionId) return s;
              const nextOpen =
                typeof payload.session_attendance_open === "boolean"
                  ? payload.session_attendance_open
                  : s.attendance_open;
              const nextOpensAt =
                payload.session_opens_at !== undefined
                  ? payload.session_opens_at
                  : s.opens_at;
              const nextClosesAt =
                payload.session_closes_at !== undefined
                  ? payload.session_closes_at
                  : s.closes_at;
              if (
                nextOpen === s.attendance_open &&
                nextOpensAt === s.opens_at &&
                nextClosesAt === s.closes_at
              ) {
                return s;
              }
              return {
                ...s,
                attendance_open: nextOpen,
                opens_at: nextOpensAt,
                closes_at: nextClosesAt,
              };
            })
          );
        }
        if (!payload.records) return;
        const fetched = payload.records;
        setRecords((prev) => {
          const next =
            sessionId === "all"
              ? fetched
              : [
                  ...prev.filter((r) => r.session_id !== sessionId),
                  ...fetched,
                ];
          onRecordsChangedRef.current?.(next);
          return next;
        });
      } catch {
        // Silent retry on next poll (including aborts on session switch/unmount)
      } finally {
        pollInFlightRef.current = false;
      }
    },
    [eventId]
  );

  // Refresh every 15 seconds (+ small jitter) while visible to avoid saturating branch DB connections.
  React.useEffect(() => {
    if (!isSuperior && !canMarkAttendance) return;
    if (!isSuperior && sessions.length === 0) return;

    const target: string | "all" =
      activeSessionId === "overall"
        ? "all"
        : activeSessionId
          ? activeSessionId
          : "all";

    const controller = new AbortController();
    const runRefresh = () => {
      if (document.visibilityState !== "visible") return;
      void fetchSessionRecords(target, controller.signal);
    };

    const jitterMs = Math.floor(Math.random() * 2000);
    const timer = window.setInterval(runRefresh, 15000 + jitterMs);
    const onVisibility = () => {
      if (document.visibilityState === "visible") runRefresh();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [activeSessionId, fetchSessionRecords, isSuperior, canMarkAttendance, sessions.length]);

  const activeSession = React.useMemo(
    () =>
      !activeSessionId || activeSessionId === "overall"
        ? null
        : sessions.find((s) => s.id === activeSessionId) ?? null,
    [activeSessionId, sessions]
  );

  const sessionRecordMap = React.useMemo(() => {
    const map = new Map<string, SessionAttendanceRecord>();
    if (!activeSession) return map;
    for (const r of records) {
      if (r.session_id === activeSession.id) {
        map.set(r.registration_id, r);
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
      setNewSessionOpen(false);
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

  function toLocalInputValue(iso?: string | null): string {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function openScheduleEditor(session: EventSessionRecord) {
    setOpensAtDraft(toLocalInputValue(session.opens_at));
    setClosesAtDraft(toLocalInputValue(session.closes_at));
    setScheduleOpen(true);
  }

  async function handleSaveSchedule(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!activeSession) return;
    setSavingSchedule(true);
    setFeedback(null);
    const opensAtIso = opensAtDraft ? new Date(opensAtDraft).toISOString() : null;
    const closesAtIso = closesAtDraft ? new Date(closesAtDraft).toISOString() : null;
    try {
      const res = await fetch(`/api/events/${eventId}/sessions`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: activeSession.id,
          opens_at: opensAtIso,
          closes_at: closesAtIso,
        }),
      });
      const payload = (await res.json()) as {
        error?: string;
        session?: EventSessionRecord;
      };
      if (!res.ok || !payload.session) {
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Could not save session schedule.",
        });
        return;
      }
      const nextSessions = sessions.map((s) =>
        s.id === activeSession.id ? payload.session! : s
      );
      setSessions(nextSessions);
      onSessionsChanged?.(nextSessions);
      setScheduleOpen(false);
      setFeedback({
        tone: "success",
        message: `Schedule updated for "${activeSession.name}".`,
      });
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error while saving schedule.",
      });
    } finally {
      setSavingSchedule(false);
    }
  }

  async function handleToggleSessionOpen(session: EventSessionRecord) {
    const nextOpen = !(session.attendance_open ?? true);
    setTogglingSessionId(session.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/events/${eventId}/sessions`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: session.id,
          attendance_open: nextOpen,
        }),
      });
      const payload = (await res.json()) as {
        error?: string;
        session?: EventSessionRecord;
      };
      if (!res.ok || !payload.session) {
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Could not update session attendance status.",
        });
        return;
      }
      const nextSessions = sessions.map((s) =>
        s.id === session.id ? payload.session! : s
      );
      setSessions(nextSessions);
      onSessionsChanged?.(nextSessions);
      setFeedback({
        tone: "success",
        message: `Attendance turned ${nextOpen ? "ON" : "OFF"} for "${session.name}".`,
      });
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error while updating session status.",
      });
    } finally {
      setTogglingSessionId(null);
    }
  }

  async function handleDeleteSession(session: EventSessionRecord) {
    setDeletingSession(true);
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
      if (activeSessionId === session.id) {
        onActiveSessionChange(isSuperior ? "overall" : nextSessions[0]?.id ?? "");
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
    } finally {
      setDeletingSession(false);
      setPendingDeleteSession(null);
    }
  }

  function mergeSessionRecords(updated: SessionAttendanceRecord[]) {
    if (updated.length === 0) return;
    setRecords((prev) => {
      const keys = new Set(
        updated.map((u) => `${u.session_id}::${u.registration_id}`)
      );
      const next = [
        ...prev.filter((r) => !keys.has(`${r.session_id}::${r.registration_id}`)),
        ...updated,
      ];
      onSessionAttendanceChanged?.(next);
      return next;
    });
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
        updated_count?: number;
        already_marked?: AlreadyMarkedEntry[];
      };
      if (!res.ok) {
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Could not update session attendance.",
        });
        return;
      }

      mergeSessionRecords(payload.records ?? []);
      const already = payload.already_marked ?? [];
      const updatedCount = payload.updated_count ?? 0;

      if (attended && updatedCount === 0 && already.length > 0) {
        const names = Array.from(
          new Set(already.map((a) => a.marked_by_name || "Member"))
        ).join(", ");
        setFeedback({
          tone: "warning",
          message: `Already marked by ${names}`,
        });
      } else if (attended && already.length > 0) {
        const names = Array.from(
          new Set(already.map((a) => a.marked_by_name || "Member"))
        ).join(", ");
        setFeedback({
          tone: "success",
          message: `Marked ${updatedCount} present for ${activeSession.name}. ${already.length} already marked by ${names}.`,
        });
      } else {
        setFeedback({
          tone: "success",
          message: `Marked ${label} ${attended ? "present" : "absent"} for ${activeSession.name}.`,
        });
      }
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error while updating session attendance.",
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
        updated_count?: number;
        already_marked?: AlreadyMarkedEntry[];
      };
      if (!res.ok) {
        return {
          ok: false,
          error: payload.error ?? "Could not update session attendance.",
        };
      }
      mergeSessionRecords(payload.records ?? []);
      const already = payload.already_marked ?? [];
      const updatedCount = payload.updated_count ?? 0;

      if (updatedCount === 0 && already.length > 0) {
        const names = Array.from(
          new Set(already.map((a) => a.marked_by_name || "Member"))
        ).join(", ");
        const msg = `Already marked by ${names}`;
        setFeedback({ tone: "warning", message: msg });
        return { ok: false, error: msg };
      }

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
    ? roster.filter(
        (r) => sessionRecordMap.get(r.registration_id)?.attended === true
      ).length
    : 0;
  const activeSessionOpen = activeSession
    ? activeSession.attendance_open ?? true
    : true;
  const nowMs = Date.now();
  const activeBeforeOpen = Boolean(
    activeSession?.opens_at && nowMs < new Date(activeSession.opens_at).getTime()
  );
  const activeAfterClose = Boolean(
    activeSession?.closes_at && nowMs > new Date(activeSession.closes_at).getTime()
  );
  const activeWithinWindow = activeSessionOpen && !activeBeforeOpen && !activeAfterClose;
  const canMarkActiveSession =
    canMarkAttendance && (isSuperior || activeWithinWindow);

  const volunteerLeaderboard = React.useMemo(() => {
    if (!activeSession) return [];
    const counts = new Map<string, { id: string; name: string; count: number }>();
    for (const r of records) {
      if (r.session_id === activeSession.id && r.attended && r.marked_by) {
        const name = r.marked_by_name?.trim() || "Member";
        const existing = counts.get(r.marked_by);
        if (existing) {
          existing.count += 1;
        } else {
          counts.set(r.marked_by, { id: r.marked_by, name, count: 1 });
        }
      }
    }
    return Array.from(counts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }, [activeSession, records]);

  // Big clear screen for members when superior has not allocated attendance permission
  if (!isSuperior && !canMarkAttendance) {
    return (
      <Card
        padding="lg"
        className="flex min-h-[340px] flex-col items-center justify-center text-center space-y-4 border-[var(--border-strong)] bg-[var(--bg-surface)]"
      >
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-text)]">
          <LockKey size={30} weight="bold" aria-hidden="true" />
        </div>
        <div className="space-y-2 max-w-lg">
          <h2 className="heading-4 text-[var(--text-primary)]">
            Attendance session not allocated
          </h2>
          <p className="body-3 text-[var(--text-secondary)]">
            A superior has not allocated you to mark attendance for this event yet.
            Once assigned as an attendance volunteer, you can mark participants inside each session.
          </p>
        </div>
      </Card>
    );
  }

  // Big clear screen for allocated members when no sessions have been created yet
  if (!isSuperior && sessions.length === 0) {
    return (
      <Card
        padding="lg"
        className="flex min-h-[340px] flex-col items-center justify-center text-center space-y-4 border-[var(--border-strong)] bg-[var(--bg-surface)]"
      >
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-surface)] text-[var(--accent-text)]">
          <CalendarBlank size={30} weight="bold" aria-hidden="true" />
        </div>
        <div className="space-y-2 max-w-lg">
          <h2 className="heading-4 text-[var(--text-primary)]">
            Attendance session not allocated for this current session
          </h2>
          <p className="body-3 text-[var(--text-secondary)]">
            Attendance can only be marked inside a session. Ask a superior to create a session for this event.
          </p>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      {/* Compact Session Strip (Overall pill is superior only) */}
      <div className="scroll-snap-row scrollbar-none scroll-fade-x flex items-center gap-2 overflow-x-auto pb-0.5 -mx-3.5 px-3.5 sm:mx-0 sm:px-0">
        {isSuperior ? (
          <button
            type="button"
            onClick={() => onActiveSessionChange("overall")}
            className={[
              "scroll-snap-item shrink-0 px-3.5 min-h-[44px] rounded-full caption-3 border whitespace-nowrap motion-squash",
              activeSessionId === "overall"
                ? "border-[var(--accent-border)] bg-[var(--accent-surface)] text-[var(--accent-text)] font-semibold"
                : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
            ].join(" ")}
          >
            Overall
          </button>
        ) : null}

        {sessions.map((s) => {
          const selected = activeSessionId === s.id;
          return (
            <div
              key={s.id}
              className={[
                "scroll-snap-item shrink-0 inline-flex items-center rounded-full border pl-3.5 pr-1 min-h-[44px] club-transition",
                selected
                  ? "border-[var(--accent-border)] bg-[var(--accent-surface)] text-[var(--accent-text)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]",
              ].join(" ")}
            >
              <button
                type="button"
                onClick={() => onActiveSessionChange(s.id)}
                className="caption-3 font-medium whitespace-nowrap py-1 pr-1 min-h-[44px]"
              >
                {s.name}
                {s.attendance_open === false ? (
                  <span className="ml-1.5 inline-flex items-center rounded-full bg-[var(--warning-bg)] border border-[var(--warning-border)] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--warning-text)]">
                    Off
                  </span>
                ) : null}
                {s.session_date ? (
                  <span className="opacity-70 hidden sm:inline">
                    {" "}
                    · {formatDisplayDate(s.session_date)}
                  </span>
                ) : null}
              </button>
              {isSuperior ? (
                <button
                  type="button"
                  aria-label={`Delete session ${s.name}`}
                  onClick={() => setPendingDeleteSession(s)}
                  className="w-10 h-10 inline-flex items-center justify-center rounded-full hover:bg-[var(--danger-bg)] hover:text-[var(--danger-text)] club-transition"
                >
                  <Trash size={14} weight="bold" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          );
        })}

        {isSuperior ? (
          <button
            type="button"
            onClick={() => setNewSessionOpen(true)}
            className="scroll-snap-item shrink-0 inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-full border border-dashed border-[var(--border-strong)] bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-border)] caption-3 font-medium whitespace-nowrap motion-squash"
          >
            <Plus size={15} weight="bold" aria-hidden="true" />
            <span>New session</span>
          </button>
        ) : null}
      </div>

      {/* New Session BottomSheet */}
      <BottomSheet
        open={newSessionOpen}
        title="New attendance session"
        description="Track check-ins separately for morning, afternoon, or multi-day rounds."
        onClose={() => setNewSessionOpen(false)}
      >
        <form onSubmit={handleAddSession} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="new-session-name"
              className="title-4 text-[var(--text-primary)]"
            >
              Session name
            </label>
            <Input
              id="new-session-name"
              placeholder="e.g. Session 1, Morning Check-in"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="new-session-date"
              className="title-4 text-[var(--text-primary)]"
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
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              size="touch"
              onClick={() => setNewSessionOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="touch"
              loading={creating}
              disabled={!newName.trim()}
            >
              <Plus size={16} weight="bold" aria-hidden="true" />
              <span>Create session</span>
            </Button>
          </div>
        </form>
      </BottomSheet>

      {feedback ? (
        <InlineAlert tone={feedback.tone} message={feedback.message} />
      ) : null}

      {/* Active Custom Session Attendance Roster */}
      {activeSession ? (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="heading-6 text-[var(--text-primary)]">
                  {activeSession.name}
                </h3>
                <Badge tone={activeSessionOpen ? "success" : "warning"}>
                  {activeSessionOpen ? "Attendance ON" : "Attendance OFF"}
                </Badge>
              </div>
              <p className="caption-3 text-[var(--text-secondary)] tabular-nums">
                {sessionPresentCount} of {roster.length} present in this session
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isSuperior ? (
                <>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => openScheduleEditor(activeSession)}
                  >
                    <CalendarBlank size={15} weight="bold" aria-hidden="true" />
                    <span>Schedule</span>
                  </Button>
                  <Button
                    type="button"
                    variant={activeSessionOpen ? "secondary" : "primary"}
                    size="sm"
                    loading={togglingSessionId === activeSession.id}
                    aria-pressed={activeSessionOpen}
                    onClick={() => void handleToggleSessionOpen(activeSession)}
                  >
                    <LockKey size={15} weight="bold" aria-hidden="true" />
                    <span>
                      {activeSessionOpen
                        ? "Turn off attendance"
                        : "Turn on attendance"}
                    </span>
                  </Button>
                </>
              ) : null}
              {canMarkActiveSession ? (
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
              {canMarkActiveSession && !isTeamEvent && filteredRoster.length > 0 ? (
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

          {!isSuperior && !activeWithinWindow ? (
            <InlineAlert
              tone="warning"
              message={
                !activeSessionOpen
                  ? "Attendance is currently turned off for this session. Ask a superior to turn it on."
                  : activeBeforeOpen && activeSession?.opens_at
                    ? `Attendance opens at ${formatDateTime(activeSession.opens_at)}.`
                    : activeAfterClose && activeSession?.closes_at
                      ? `Scheduled attendance window closed at ${formatDateTime(activeSession.closes_at)}.`
                      : "Attendance is currently closed for this session."
              }
            />
          ) : null}

          {volunteerLeaderboard.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <span className="caption-5 text-[var(--text-muted)]">
                Check-ins:
              </span>
              {volunteerLeaderboard.map((entry) => (
                <Badge key={entry.id} tone="neutral">
                  {entry.name}: {entry.count}
                </Badge>
              ))}
            </div>
          ) : null}

          <BottomSheet
            open={scheduleOpen}
            title={`Schedule: ${activeSession.name}`}
            description="Optional auto-open and auto-close window for volunteers."
            onClose={() => setScheduleOpen(false)}
          >
            <form onSubmit={handleSaveSchedule} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="session-opens-at"
                  className="title-4 text-[var(--text-primary)]"
                >
                  Auto-open time (optional)
                </label>
                <Input
                  id="session-opens-at"
                  type="datetime-local"
                  value={opensAtDraft}
                  onChange={(e) => setOpensAtDraft(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="session-closes-at"
                  className="title-4 text-[var(--text-primary)]"
                >
                  Auto-close time (optional)
                </label>
                <Input
                  id="session-closes-at"
                  type="datetime-local"
                  value={closesAtDraft}
                  onChange={(e) => setClosesAtDraft(e.target.value)}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setOpensAtDraft("");
                    setClosesAtDraft("");
                  }}
                >
                  Clear times
                </Button>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="touch"
                    onClick={() => setScheduleOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="touch"
                    loading={savingSchedule}
                  >
                    Save schedule
                  </Button>
                </div>
              </div>
            </form>
          </BottomSheet>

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
                  (m) =>
                    sessionRecordMap.get(m.registration_id)?.attended === true
                ).length;
                const ids = members.map((m) => m.registration_id);
                const isTeamBusy = busyKey === `team-${teamName}`;
                return (
                  <div
                    key={teamName}
                    className="rounded-xl border border-[var(--border-subtle)] overflow-hidden"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)]">
                      <div className="flex items-center gap-2">
                        <span className="title-4 text-[var(--text-primary)]">
                          {teamName}
                        </span>
                        <Badge
                          tone={
                            presentCount === members.length
                              ? "success"
                              : "neutral"
                          }
                        >
                          {presentCount} / {members.length} present
                        </Badge>
                      </div>
                      {canMarkActiveSession && teamName !== "Unassigned" ? (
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
                            <CheckCircle
                              size={14}
                              weight="bold"
                              aria-hidden="true"
                            />
                            <span>Mark team present</span>
                          </Button>
                          {isSuperior ? (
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
                              <XCircle
                                size={14}
                                weight="bold"
                                aria-hidden="true"
                              />
                              <span>Clear</span>
                            </Button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>

                    <div className="divide-y divide-[var(--border-subtle)]">
                      {members.map((m) => {
                        const rec = sessionRecordMap.get(m.registration_id);
                        const isPresent = rec?.attended === true;
                        const rowBusy = busyKey === `row-${m.registration_id}`;
                        const unmarkCheck = canUserUnmarkAttendance({
                          role: currentMember.role,
                          currentMemberId: currentMember.id,
                          attended: isPresent,
                          markedBy: rec?.marked_by ?? null,
                          markedAt: rec?.marked_at ?? null,
                        });
                        const buttonDisabled =
                          rowBusy || (isPresent && !unmarkCheck.allowed);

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
                              {isPresent ? (
                                <p className="caption-5 text-[var(--text-muted)]">
                                  Marked by {rec?.marked_by_name ?? "Member"}
                                  {rec?.marked_at
                                    ? ` · ${formatDateTime(rec.marked_at)}`
                                    : ""}
                                </p>
                              ) : null}
                            </div>
                            {canMarkActiveSession ? (
                              <Button
                                type="button"
                                variant={isPresent ? "success" : "secondary"}
                                size="sm"
                                disabled={buttonDisabled}
                                title={
                                  isPresent && !unmarkCheck.allowed
                                    ? `Already marked by ${rec?.marked_by_name ?? "Member"}`
                                    : undefined
                                }
                                onClick={() =>
                                  void updateSessionAttendance(
                                    [m.registration_id],
                                    !isPresent,
                                    m.full_name,
                                    `row-${m.registration_id}`
                                  )
                                }
                              >
                                {isPresent
                                  ? unmarkCheck.allowed
                                    ? "Undo"
                                    : "Present"
                                  : "Mark present"}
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
                const rec = sessionRecordMap.get(m.registration_id);
                const isPresent = rec?.attended === true;
                const rowBusy = busyKey === `row-${m.registration_id}`;
                const unmarkCheck = canUserUnmarkAttendance({
                  role: currentMember.role,
                  currentMemberId: currentMember.id,
                  attended: isPresent,
                  markedBy: rec?.marked_by ?? null,
                  markedAt: rec?.marked_at ?? null,
                });
                const buttonDisabled =
                  rowBusy || (isPresent && !unmarkCheck.allowed);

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
                      {isPresent ? (
                        <p className="caption-5 text-[var(--text-muted)]">
                          Marked by {rec?.marked_by_name ?? "Member"}
                          {rec?.marked_at
                            ? ` · ${formatDateTime(rec.marked_at)}`
                            : ""}
                        </p>
                      ) : null}
                    </div>
                    {canMarkActiveSession ? (
                      <Button
                        type="button"
                        variant={isPresent ? "success" : "secondary"}
                        size="sm"
                        disabled={buttonDisabled}
                        title={
                          isPresent && !unmarkCheck.allowed
                            ? `Already marked by ${rec?.marked_by_name ?? "Member"}`
                            : undefined
                        }
                        onClick={() =>
                          void updateSessionAttendance(
                            [m.registration_id],
                            !isPresent,
                            m.full_name,
                            `row-${m.registration_id}`
                          )
                        }
                      >
                        {isPresent
                          ? unmarkCheck.allowed
                            ? "Undo"
                            : "Present"
                          : "Mark present"}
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
          isPresent={(r) =>
            sessionRecordMap.get(r.registration_id)?.attended === true
          }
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
      <ConfirmDialog
        open={Boolean(pendingDeleteSession)}
        title="Delete attendance session?"
        description={`Deleting "${pendingDeleteSession?.name ?? ""}" will permanently remove all attendance records inside this session.`}
        confirmLabel="Delete session"
        confirmVariant="danger"
        loading={deletingSession}
        onConfirm={() =>
          pendingDeleteSession
            ? void handleDeleteSession(pendingDeleteSession)
            : undefined
        }
        onCancel={() => setPendingDeleteSession(null)}
      />
    </div>
  );
}
