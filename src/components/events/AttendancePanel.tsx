"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  Barcode,
  CheckCircle,
  ClockCounterClockwise,
  MagnifyingGlass,
  Trash,
  UserPlus,
  Users,
  X,
} from "@phosphor-icons/react";
import dynamic from "next/dynamic";

const BarcodeScannerModal = dynamic(
  () => import("./BarcodeScannerModal").then((m) => m.BarcodeScannerModal),
  { ssr: false }
);
import type { AttendanceLogViewItem } from "@/lib/data/club-queries";
import type {
  AttendanceLogRecord,
  EventMarkRow,
  EventSessionRecord,
  MemberRecord,
  SessionAttendanceRecord,
} from "@/lib/types/database";
import { canUserUnmarkAttendance } from "@/lib/utils/timezone";
import { formatDateTime, formatPercent } from "@/lib/utils/format";
import { formatYearOfStudy } from "@/lib/domain/departments";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { CompactStatStrip } from "@/components/ui/CompactStatStrip";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { OverflowMenu, type OverflowMenuItem } from "@/components/ui/OverflowMenu";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { flyToCounter } from "@/lib/motion/fly-to-target";
import { EmptyState } from "@/components/ui/EmptyState";
import { FieldWrapper, Input } from "@/components/ui/FormControls";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { isSuperiorOrAbove } from "@/lib/auth/roles";

interface AttendancePanelProps {
  eventId: string;
  currentMember: MemberRecord;
  roster: EventMarkRow[];
  logs: AttendanceLogViewItem[];
  sessions?: EventSessionRecord[];
  sessionAttendance?: SessionAttendanceRecord[];
  onRefresh: () => Promise<void>;
  onAttendancePatch: (
    registrationId: string,
    attendance: Pick<
      EventMarkRow,
      "attended" | "marked_at" | "marked_by" | "marked_by_name"
    >,
    log?: AttendanceLogViewItem
  ) => void;
}

interface ParticipantSearchResult {
  id: string;
  reg_no: string;
  full_name: string;
  department: string;
  year_of_study: string;
  email: string;
  phone: string;
  source: "participant" | "member";
  member_id?: string;
}

const ACTION_LABEL = {
  mark: "Marked present",
  undo: "Same day undo",
  bulk_mark: "Bulk marked present",
  superior_override: "Superior update",
} as const;

export function AttendancePanel({
  eventId,
  currentMember,
  roster,
  logs,
  sessions = [],
  sessionAttendance = [],
  onRefresh,
  onAttendancePatch,
}: AttendancePanelProps) {
  const sessionsByRegId = React.useMemo(() => {
    const sessionNameMap = new Map(sessions.map((s) => [s.id, s.name]));
    const map = new Map<string, string[]>();
    for (const rec of sessionAttendance) {
      if (!rec.attended) continue;
      const name = sessionNameMap.get(rec.session_id);
      if (!name) continue;
      const list = map.get(rec.registration_id) ?? [];
      list.push(name);
      map.set(rec.registration_id, list);
    }
    return map;
  }, [sessions, sessionAttendance]);
  const searchRef = React.useRef<HTMLInputElement>(null);
  const [query, setQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<
    "all" | "present" | "pending"
  >("all");
  const [busyRegId, setBusyRegId] = React.useState<string | null>(null);
  const [bulkOpen, setBulkOpen] = React.useState(false);
  const [scannerOpen, setScannerOpen] = React.useState(false);
  const [visibleLimit, setVisibleLimit] = React.useState(25);
  const [bulkLoading, setBulkLoading] = React.useState(false);
  const [pendingRemoval, setPendingRemoval] =
    React.useState<EventMarkRow | null>(null);
  const [removing, setRemoving] = React.useState(false);
  const [participantModal, setParticipantModal] = React.useState<
    "add" | "enroll" | null
  >(null);
  const [participantBusy, setParticipantBusy] = React.useState(false);
  const [participantError, setParticipantError] = React.useState<string | null>(
    null
  );
  const [participantSearch, setParticipantSearch] = React.useState("");
  const [participantMatches, setParticipantMatches] = React.useState<
    ParticipantSearchResult[]
  >([]);
  const [searchingParticipants, setSearchingParticipants] = React.useState(false);
  const [manualParticipant, setManualParticipant] = React.useState({
    reg_no: "",
    full_name: "",
    department: "",
    year_of_study: "",
    email: "",
    phone: "",
  });
  const [feedback, setFeedback] = React.useState<{
    tone: "success" | "warning" | "danger";
    message: string;
  } | null>(null);

  React.useEffect(() => {
    if (participantModal !== "enroll" || participantSearch.trim().length < 2) {
      setParticipantMatches([]);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearchingParticipants(true);
      setParticipantError(null);
      try {
        const response = await fetch(
          `/api/events/${eventId}/participants?q=${encodeURIComponent(
            participantSearch.trim()
          )}`,
          { cache: "no-store", signal: controller.signal }
        );
        const payload = (await response.json()) as {
          error?: string;
          participants?: ParticipantSearchResult[];
        };
        if (!response.ok) {
          setParticipantError(
            payload.error ?? "Could not search existing participants."
          );
          return;
        }
        setParticipantMatches(payload.participants ?? []);
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setParticipantError("Network error while searching participants.");
      } finally {
        if (!controller.signal.aborted) setSearchingParticipants(false);
      }
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [eventId, participantModal, participantSearch]);

  const filteredRoster = React.useMemo(() => {
    const clean = query.trim().toLowerCase();
    return roster.filter((row) => {
      if (statusFilter === "present" && !row.attended) return false;
      if (statusFilter === "pending" && row.attended) return false;
      if (!clean) return true;
      return (
        row.reg_no.toLowerCase().includes(clean) ||
        row.full_name.toLowerCase().includes(clean) ||
        row.department.toLowerCase().includes(clean)
      );
    });
  }, [roster, query, statusFilter]);

  const unmarkedVisible = React.useMemo(
    () => filteredRoster.filter((row) => !row.attended),
    [filteredRoster]
  );

  const presentCount = React.useMemo(
    () => roster.filter((r) => r.attended).length,
    [roster]
  );

  async function handleRemoveParticipant() {
    if (!pendingRemoval) return;
    setRemoving(true);
    setFeedback(null);
    const target = pendingRemoval;
    try {
      const response = await fetch(
        `/api/events/${eventId}/participants?registrationId=${encodeURIComponent(
          target.registration_id
        )}`,
        { method: "DELETE" }
      );
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) {
        setFeedback({
          tone: "danger",
          message:
            payload.error ?? "Failed to remove participant from this event.",
        });
        return;
      }
      setPendingRemoval(null);
      setFeedback({
        tone: "success",
        message: `Removed ${target.full_name} (${target.reg_no}) from this event.`,
      });
      await onRefresh();
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error while removing participant.",
      });
    } finally {
      setRemoving(false);
    }
  }

  async function handleToggle(row: EventMarkRow) {
    setFeedback(null);
    const targetAttended = !row.attended;

    if (!targetAttended) {
      const check = canUserUnmarkAttendance({
        role: currentMember.role,
        currentMemberId: currentMember.id,
        attended: row.attended,
        markedBy: row.marked_by,
        markedAt: row.marked_at,
      });
      if (!check.allowed) {
        setFeedback({
          tone: "danger",
          message: check.reason ?? "You cannot undo this attendance marking.",
        });
        return;
      }
    }

    setBusyRegId(row.registration_id);
    const previousAttendance = {
      attended: row.attended,
      marked_at: row.marked_at,
      marked_by: row.marked_by,
      marked_by_name: row.marked_by_name,
    };
    const optimisticAttendance = {
      attended: targetAttended,
      marked_at: targetAttended ? new Date().toISOString() : null,
      marked_by: targetAttended ? currentMember.id : null,
      marked_by_name: targetAttended ? currentMember.full_name : null,
    };
    onAttendancePatch(row.registration_id, optimisticAttendance);

    try {
      const response = await fetch(`/api/events/${eventId}/attendance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggle",
          registrationId: row.registration_id,
          attended: targetAttended,
        }),
      });

      const payload = (await response.json()) as {
        error?: string;
        warning?: string;
        already_marked_by_name?: string | null;
        registration?: typeof optimisticAttendance & {
          registration_id: string;
        };
        log?: AttendanceLogRecord | null;
      };
      if (!response.ok) {
        onAttendancePatch(row.registration_id, previousAttendance);
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Failed to update attendance.",
        });
        return;
      }

      if (!payload.registration) {
        onAttendancePatch(row.registration_id, previousAttendance);
        setFeedback({
          tone: "danger",
          message: "Attendance was saved, but the updated registration was not returned.",
        });
        return;
      }

      const updatedAttendance = {
        attended: payload.registration.attended,
        marked_at: payload.registration.marked_at,
        marked_by: payload.registration.marked_by,
        marked_by_name:
          payload.registration.marked_by === null
            ? null
            : payload.registration.marked_by_name ?? row.marked_by_name,
      };
      const log = payload.log
        ? {
            ...payload.log,
            participantName: row.full_name,
            participantRegNo: row.reg_no,
            changedByName: currentMember.full_name,
          }
        : undefined;
      onAttendancePatch(row.registration_id, updatedAttendance, log);

      if (payload.already_marked_by_name) {
        setFeedback({
          tone: "warning",
          message: `Already marked by ${payload.already_marked_by_name}`,
        });
        return;
      }

      if (payload.warning) {
        setFeedback({ tone: "danger", message: payload.warning });
        return;
      }

      setFeedback({
        tone: "success",
        message: `${row.full_name} (${row.reg_no}) marked ${
          targetAttended ? "present" : "not present"
        }.`,
      });
    } catch {
      onAttendancePatch(row.registration_id, previousAttendance);
      setFeedback({
        tone: "danger",
        message: "Network error while saving attendance. Please retry.",
      });
    } finally {
      setBusyRegId(null);
    }
  }

  async function handleBulkMark() {
    if (unmarkedVisible.length === 0) return;
    setBulkLoading(true);
    setFeedback(null);

    try {
      const ids = unmarkedVisible.map((r) => r.registration_id);
      const response = await fetch(`/api/events/${eventId}/attendance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "bulk_mark",
          registrationIds: ids,
          note: query.trim()
            ? `Bulk marked filtered results for "${query.trim()}"`
            : "Bulk mark all present",
        }),
      });

      const payload = (await response.json()) as {
        error?: string;
        result?: { updated_count: number };
      };

      if (!response.ok) {
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Bulk attendance update failed.",
        });
        return;
      }

      const count = payload.result?.updated_count ?? ids.length;
      setFeedback({
        tone: "success",
        message: `Marked ${count} participant(s) present.`,
      });
      setBulkOpen(false);
      await onRefresh();
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error during bulk mark. Please try again.",
      });
    } finally {
      setBulkLoading(false);
    }
  }

  function closeParticipantModal() {
    if (participantBusy) return;
    setParticipantModal(null);
    setParticipantError(null);
    setParticipantSearch("");
  }

  async function handleAddParticipant(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setParticipantBusy(true);
    setParticipantError(null);
    try {
      const response = await fetch(`/api/events/${eventId}/participants`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add", ...manualParticipant }),
      });
      const payload = (await response.json()) as {
        error?: string;
        summary?: { new_registrations?: number; already_registered_skipped?: number };
      };
      if (!response.ok) {
        setParticipantError(payload.error ?? "Could not add participant.");
        return;
      }
      const added = payload.summary?.new_registrations ?? 0;
      setFeedback({
        tone: "success",
        message:
          added > 0
            ? `${manualParticipant.full_name} added to this event.`
            : `${manualParticipant.full_name} was already registered for this event.`,
      });
      setManualParticipant({
        reg_no: "",
        full_name: "",
        department: "",
        year_of_study: "",
        email: "",
        phone: "",
      });
      setParticipantModal(null);
      await onRefresh();
    } catch {
      setParticipantError("Network error while adding participant.");
    } finally {
      setParticipantBusy(false);
    }
  }

  async function handleEnrollParticipant(participant: ParticipantSearchResult) {
    setParticipantBusy(true);
    setParticipantError(null);
    try {
      const response = await fetch(`/api/events/${eventId}/participants`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "enroll",
          ...(participant.source === "member"
            ? { member_id: participant.member_id }
            : { participant_id: participant.id }),
        }),
      });
      const payload = (await response.json()) as {
        error?: string;
        enrolled?: boolean;
      };
      if (!response.ok) {
        setParticipantError(payload.error ?? "Could not enroll participant.");
        return;
      }
      setFeedback({
        tone: "success",
        message: payload.enrolled
          ? `${participant.full_name} enrolled in this event.`
          : `${participant.full_name} is already enrolled in this event.`,
      });
      setParticipantModal(null);
      setParticipantSearch("");
      await onRefresh();
    } catch {
      setParticipantError("Network error while enrolling participant.");
    } finally {
      setParticipantBusy(false);
    }
  }

  async function confirmScanPresent(
    row: EventMarkRow
  ): Promise<{ ok: boolean; error?: string }> {
    try {
      const response = await fetch(`/api/events/${eventId}/attendance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggle",
          registrationId: row.registration_id,
          attended: true,
        }),
      });
      const payload = (await response.json()) as {
        error?: string;
        registration?: {
          attended: boolean;
          marked_at: string | null;
          marked_by: string | null;
          marked_by_name?: string | null;
        };
        log?: AttendanceLogRecord | null;
      };
      if (!response.ok || !payload.registration) {
        return {
          ok: false,
          error: payload.error ?? "Failed to mark attendance.",
        };
      }
      const log = payload.log
        ? {
            ...payload.log,
            participantName: row.full_name,
            participantRegNo: row.reg_no,
            changedByName: currentMember.full_name,
          }
        : undefined;
      onAttendancePatch(
        row.registration_id,
        {
          attended: payload.registration.attended,
          marked_at: payload.registration.marked_at,
          marked_by: payload.registration.marked_by,
          marked_by_name:
            payload.registration.marked_by_name ?? currentMember.full_name,
        },
        log
      );
      return { ok: true };
    } catch {
      return { ok: false, error: "Network error while saving attendance." };
    }
  }

  async function confirmScanTeamPresent(
    teamName: string,
    absentMembers: EventMarkRow[]
  ): Promise<{ ok: boolean; error?: string }> {
    try {
      const response = await fetch(`/api/events/${eventId}/attendance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "bulk_mark",
          registrationIds: absentMembers.map((m) => m.registration_id),
          note: `Barcode scan team check-in: ${teamName}`,
        }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        return {
          ok: false,
          error: payload.error ?? "Failed to mark team present.",
        };
      }
      await onRefresh();
      return { ok: true };
    } catch {
      return { ok: false, error: "Network error while marking team present." };
    }
  }

  React.useEffect(() => {
    setVisibleLimit(25);
  }, [query, statusFilter]);

  const overflowItems: OverflowMenuItem[] = [
    ...(unmarkedVisible.length > 0
      ? [
          {
            id: "mark-all",
            label: `Mark all present (${unmarkedVisible.length})`,
            icon: <CheckCircle size={17} weight="bold" aria-hidden="true" />,
            tone: "accent" as const,
            onSelect: () => setBulkOpen(true),
          },
        ]
      : []),
    ...(isSuperiorOrAbove(currentMember.role)
      ? [
          {
            id: "add-participant",
            label: "Add participant",
            icon: <UserPlus size={17} weight="bold" aria-hidden="true" />,
            onSelect: () => {
              setParticipantError(null);
              setParticipantModal("add");
            },
          },
          {
            id: "enroll-participant",
            label: "Enroll existing student",
            icon: <Users size={17} weight="bold" aria-hidden="true" />,
            onSelect: () => {
              setParticipantError(null);
              setParticipantModal("enroll");
            },
          },
        ]
      : []),
  ];

  const paginatedRoster = filteredRoster.slice(0, visibleLimit);
  const hasMoreRows = filteredRoster.length > visibleLimit;

  return (
    <div className="space-y-3.5">
      {/* Compact single-row stat strip */}
      <CompactStatStrip
        ariaLabel="Attendance summary"
        items={[
          { label: "Registered", value: <RollingNumber value={roster.length} /> },
          {
            label: "Present",
            value: <RollingNumber value={presentCount} />,
            tone: "success",
            targetAttr: "attendance-present",
            celebrate: roster.length > 0 && presentCount === roster.length,
          },
          {
            label: "Turnout",
            value: formatPercent(presentCount, roster.length),
            tone: "accent",
          },
        ]}
      />

      {/* Sticky Search + Scan ID + Overflow (rare/bulk actions safely tucked away) */}
      <div className="sticky top-14 z-20 -mx-3.5 px-3.5 sm:mx-0 sm:px-0 py-2 bg-[var(--bg-canvas)] space-y-2 border-b border-[var(--border-subtle)] sm:border-0">
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <MagnifyingGlass
              size={18}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
              aria-hidden="true"
            />
            <Input
              ref={searchRef}
              type="search"
              autoComplete="off"
              name="attendance-search"
              aria-label="Search participant by registration number or name"
              placeholder="Search reg no or name…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-10 pr-10 min-h-[44px] text-base rounded-full bg-[var(--bg-surface)] font-mono"
            />
            {query ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setQuery("");
                  searchRef.current?.focus();
                }}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 inline-flex items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
              >
                <X size={16} weight="bold" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <Button
            type="button"
            variant="primary"
            size="md"
            onClick={() => setScannerOpen(true)}
            className="min-h-[44px] px-3.5 shrink-0"
          >
            <Barcode size={18} weight="bold" aria-hidden="true" />
            <span className="hidden xs:inline sm:inline">Scan ID</span>
          </Button>

          <OverflowMenu
            items={overflowItems}
            label="Attendance actions"
            className="shrink-0"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto scrollbar-none">
          {(["all", "pending", "present"] as const).map((filterKey) => {
            const count =
              filterKey === "all"
                ? roster.length
                : filterKey === "pending"
                  ? roster.length - presentCount
                  : presentCount;
            const active = statusFilter === filterKey;
            return (
              <button
                key={filterKey}
                type="button"
                onClick={() => setStatusFilter(filterKey)}
                className={[
                  "shrink-0 px-3 min-h-[38px] rounded-full caption-3 border whitespace-nowrap motion-squash inline-flex items-center gap-1.5",
                  active
                    ? "border-[var(--accent-border)] bg-[var(--accent-surface)] text-[var(--accent-text)] font-semibold"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                ].join(" ")}
              >
                <span>
                  {filterKey === "all"
                    ? "All"
                    : filterKey === "pending"
                      ? "Pending"
                      : "Present"}
                </span>
                <span className="font-mono opacity-75 tabular-nums">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {feedback ? (
        <InlineAlert tone={feedback.tone} message={feedback.message} />
      ) : null}

      {/* Compact ~64px rows on mobile (< lg) & crisp data table on laptop (lg+) */}
      {roster.length === 0 ? (
        <EmptyState
          icon={<Users size={24} weight="bold" aria-hidden="true" />}
          title="No participants registered yet"
          description={
            isSuperiorOrAbove(currentMember.role)
              ? "Import an Excel sheet in the Import Excel tab to populate this event roster."
              : "Ask a club superior to import the participant Excel sheet for this event."
          }
        />
      ) : filteredRoster.length === 0 ? (
        <EmptyState
          icon={<MagnifyingGlass size={24} weight="bold" aria-hidden="true" />}
          title="No matching participants"
          description="Try clearing the search box or switching the attendance filter."
        />
      ) : (
        <div className="space-y-3">
          {/* Mobile & Tablet compact rows (~64px each) */}
          <div className="lg:hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)] overflow-hidden">
            {paginatedRoster.map((row) => {
              const unmarkCheck = canUserUnmarkAttendance({
                role: currentMember.role,
                currentMemberId: currentMember.id,
                attended: row.attended,
                markedBy: row.marked_by,
                markedAt: row.marked_at,
              });
              const isBusy = busyRegId === row.registration_id;
              const buttonDisabled =
                isBusy || (row.attended && !unmarkCheck.allowed);

              return (
                <div
                  key={row.registration_id}
                  className="flex items-center justify-between gap-3 px-3 py-2.5 min-h-[64px]"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Link
                        href={`/participants/${row.participant_id}`}
                        className="body-4 text-[var(--text-primary)] hover:text-[var(--accent-text)] truncate"
                      >
                        {row.full_name}
                      </Link>
                    </div>
                    <p className="caption-5 text-[var(--text-muted)] truncate font-mono">
                      {row.reg_no}
                      {row.department?.trim() ? ` · ${row.department.trim()}` : ""}
                      {row.team_name?.trim() ? ` · ${row.team_name.trim()}` : ""}
                    </p>
                    {sessions.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1 pt-0.5">
                        <span className="caption-5 font-mono text-[var(--text-secondary)]">
                          {(sessionsByRegId.get(row.registration_id) ?? []).length} of {sessions.length}
                        </span>
                        {(sessionsByRegId.get(row.registration_id) ?? []).map((sn) => (
                          <Badge key={sn} tone="neutral">
                            {sn}
                          </Badge>
                        ))}
                      </div>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      size="md"
                      variant={row.attended ? "success" : "secondary"}
                      loading={isBusy}
                      disabled={buttonDisabled}
                      aria-label={
                        row.attended
                          ? `${row.full_name} present${unmarkCheck.allowed ? " (tap to undo)" : ""}`
                          : `Mark ${row.full_name} present`
                      }
                      onClick={(e) => {
                        if (!row.attended) {
                          flyToCounter(
                            e.currentTarget,
                            '[data-counter-target="attendance-present"]',
                            "+1"
                          );
                        }
                        void handleToggle(row);
                      }}
                      className="min-h-[44px] min-w-[82px] px-3 rounded-xl shrink-0"
                    >
                      <CheckCircle
                        size={18}
                        weight={row.attended ? "fill" : "regular"}
                        aria-hidden="true"
                      />
                      <span>{row.attended ? "Done" : "Mark"}</span>
                    </Button>
                    {isSuperiorOrAbove(currentMember.role) ? (
                      <button
                        type="button"
                        aria-label={`Remove ${row.full_name} from event`}
                        title="Remove from event"
                        disabled={removing || isBusy}
                        onClick={() => setPendingRemoval(row)}
                        className="w-11 h-11 inline-flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--danger-text)] hover:bg-[var(--danger-bg)] disabled:opacity-50 club-transition shrink-0"
                      >
                        <Trash size={17} weight="bold" aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Laptop data table (>= lg) */}
          <Card padding="none" className="hidden lg:block overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-2)]">
                    <th className="py-2.5 px-4 caption-3 text-[var(--text-secondary)]">
                      Reg No
                    </th>
                    <th className="py-2.5 px-4 caption-3 text-[var(--text-secondary)]">
                      Name
                    </th>
                    <th className="py-2.5 px-4 caption-3 text-[var(--text-secondary)]">
                      Department
                    </th>
                    <th className="py-2.5 px-4 caption-3 text-[var(--text-secondary)]">
                      Year
                    </th>
                    {sessions.length > 0 ? (
                      <th className="py-2.5 px-4 caption-3 text-[var(--text-secondary)]">
                        Sessions
                      </th>
                    ) : null}
                    <th className="py-2.5 px-4 caption-3 text-[var(--text-secondary)]">
                      Status
                    </th>
                    <th className="py-2.5 px-4 caption-3 text-[var(--text-secondary)] text-right">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {paginatedRoster.map((row) => {
                    const unmarkCheck = canUserUnmarkAttendance({
                      role: currentMember.role,
                      currentMemberId: currentMember.id,
                      attended: row.attended,
                      markedBy: row.marked_by,
                      markedAt: row.marked_at,
                    });
                    const isBusy = busyRegId === row.registration_id;
                    const buttonDisabled =
                      isBusy || (row.attended && !unmarkCheck.allowed);

                    return (
                      <tr
                        key={row.registration_id}
                        className="hover:bg-[var(--bg-surface-2)]/60 club-transition"
                      >
                        <td className="py-2.5 px-4 font-mono caption-3 text-[var(--text-primary)] whitespace-nowrap">
                          {row.reg_no}
                        </td>
                        <td className="py-2.5 px-4">
                          <Link
                            href={`/participants/${row.participant_id}`}
                            className="body-4 text-[var(--text-primary)] hover:text-[var(--accent-text)] hover:underline"
                          >
                            {row.full_name}
                          </Link>
                          {row.team_name?.trim() ? (
                            <span className="ml-2 caption-5 text-[var(--text-muted)]">
                              · {row.team_name.trim()}
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2.5 px-4 caption-2 text-[var(--text-secondary)]">
                          {row.department}
                        </td>
                        <td className="py-2.5 px-4 caption-2 text-[var(--text-secondary)] whitespace-nowrap">
                          {row.year_of_study ? formatYearOfStudy(row.year_of_study) : "-"}
                        </td>
                        {sessions.length > 0 ? (
                          <td className="py-2.5 px-4">
                            <div className="space-y-1">
                              <span className="caption-3 font-mono text-[var(--text-primary)] tabular-nums">
                                {(sessionsByRegId.get(row.registration_id) ?? []).length} of {sessions.length}
                              </span>
                              {(sessionsByRegId.get(row.registration_id) ?? []).length > 0 ? (
                                <div className="flex flex-wrap gap-1">
                                  {(sessionsByRegId.get(row.registration_id) ?? []).map((sn) => (
                                    <Badge key={sn} tone="neutral">
                                      {sn}
                                    </Badge>
                                  ))}
                                </div>
                              ) : (
                                <p className="caption-5 text-[var(--text-muted)]">None</p>
                              )}
                            </div>
                          </td>
                        ) : null}
                        <td className="py-2.5 px-4">
                          {row.attended ? (
                            <div className="space-y-0.5">
                              <Badge tone="success">Present</Badge>
                              <p className="caption-5 text-[var(--text-muted)]">
                                {row.marked_by_name ?? "Member"} · {formatDateTime(row.marked_at)}
                              </p>
                            </div>
                          ) : (
                            <Badge tone="neutral">Pending</Badge>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant={row.attended ? "success" : "secondary"}
                              loading={isBusy}
                              disabled={buttonDisabled}
                              onClick={(e) => {
                                if (!row.attended) {
                                  flyToCounter(
                                    e.currentTarget,
                                    '[data-counter-target="attendance-present"]',
                                    "+1"
                                  );
                                }
                                void handleToggle(row);
                              }}
                              className="min-w-[132px]"
                            >
                              <CheckCircle
                                size={16}
                                weight={row.attended ? "fill" : "regular"}
                                aria-hidden="true"
                              />
                              <span>
                                {row.attended
                                  ? unmarkCheck.allowed
                                    ? "Present (Undo)"
                                    : "Present"
                                  : "Mark present"}
                              </span>
                            </Button>
                            {isSuperiorOrAbove(currentMember.role) ? (
                              <button
                                type="button"
                                aria-label={`Remove ${row.full_name} from event`}
                                title="Remove from event"
                                disabled={removing || isBusy}
                                onClick={() => setPendingRemoval(row)}
                                className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--danger-text)] hover:bg-[var(--danger-bg)] disabled:opacity-50 club-transition"
                              >
                                <Trash size={16} weight="bold" aria-hidden="true" />
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Pagination footer */}
          <div className="flex items-center justify-between gap-3 pt-1">
            <p className="caption-4 text-[var(--text-muted)] tabular-nums">
              Showing {paginatedRoster.length} of {filteredRoster.length}
            </p>
            {hasMoreRows ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setVisibleLimit((n) => n + 25)}
                className="min-h-[40px]"
              >
                Show {Math.min(25, filteredRoster.length - visibleLimit)} more
              </Button>
            ) : null}
          </div>
        </div>
      )}

      {/* Attendance Audit Log */}
      <section aria-labelledby="audit-log-heading" className="space-y-3 pt-2">
        <div className="flex items-center gap-2">
          <ClockCounterClockwise
            size={18}
            weight="bold"
            className="text-[var(--text-secondary)]"
            aria-hidden="true"
          />
          <h2 id="audit-log-heading" className="title-3 text-[var(--text-primary)]">
            Attendance audit log
          </h2>
        </div>

        {logs.length === 0 ? (
          <Card padding="sm">
            <p className="body-6 text-[var(--text-muted)]">
              No attendance actions recorded for this event yet.
            </p>
          </Card>
        ) : (
          <Card padding="none" className="overflow-hidden">
            <div className="divide-y divide-[var(--border-subtle)] max-h-80 overflow-y-auto">
              {logs.map((entry) => (
                <div
                  key={entry.id}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 hover:bg-[var(--bg-surface-2)] club-transition"
                >
                  <div className="body-6 text-[var(--text-primary)]">
                    <span className="font-mono caption-3 text-[var(--text-secondary)]">
                      {entry.participantRegNo}
                    </span>
                    <span className="text-[var(--text-secondary)]"> · </span>
                    <span className="font-medium">{entry.participantName}</span>
                    <span className="text-[var(--text-secondary)]">
                      {" "}
                      · {ACTION_LABEL[entry.action_type]} by{" "}
                    </span>
                    <span className="font-medium">{entry.changedByName}</span>
                  </div>
                  <span className="caption-5 font-mono text-[var(--text-muted)] shrink-0">
                    {formatDateTime(entry.changed_at)}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        )}
      </section>

      <ConfirmDialog
        open={bulkOpen}
        title={`Mark ${unmarkedVisible.length} participant(s) present?`}
        description="This records present status and writes an audit log entry under your account for every unmarked participant currently shown."
        confirmLabel="Mark all present"
        confirmVariant="success"
        loading={bulkLoading}
        onConfirm={handleBulkMark}
        onCancel={() => setBulkOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(pendingRemoval)}
        title={
          pendingRemoval
            ? `Remove ${pendingRemoval.full_name} from this event?`
            : "Remove participant?"
        }
        description={
          pendingRemoval
            ? `This removes ${pendingRemoval.full_name} (${pendingRemoval.reg_no}) from this event only${
                pendingRemoval.attended || pendingRemoval.marks !== null
                  ? ", along with their attendance and marks for this event"
                  : ""
              }. Their club-wide participant profile and other events will remain untouched.`
            : ""
        }
        confirmLabel="Remove from event"
        confirmVariant="danger"
        loading={removing}
        onConfirm={() => void handleRemoveParticipant()}
        onCancel={() => {
          if (!removing) setPendingRemoval(null);
        }}
      />

      {typeof document !== "undefined" && participantModal
        ? createPortal(
            <div
              className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4 bg-[var(--backdrop-scrim)] overscroll-contain"
              role="dialog"
              aria-modal="true"
              aria-labelledby="participant-dialog-title"
            >
              <Card surface={3} style={{ boxShadow: "var(--shadow-menu)" }} className="av-enter w-full max-w-xl space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="participant-dialog-title"
                  className="heading-6 text-[var(--text-primary)]"
                >
                  {participantModal === "add"
                    ? "Add participant"
                    : "Enroll existing participant"}
                </h2>
                <p className="body-6 mt-1 text-[var(--text-secondary)]">
                  {participantModal === "add"
                    ? "Add a walk-in participant to the shared registry and this event."
                    : "Search the participant registry for someone not yet enrolled."}
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={participantBusy}
                onClick={closeParticipantModal}
              >
                Close
              </Button>
            </div>

            {participantError ? (
              <InlineAlert tone="danger" message={participantError} />
            ) : null}

            {participantModal === "add" ? (
              <form onSubmit={handleAddParticipant} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FieldWrapper id="manual-reg-no" label="Registration number" required>
                    <Input
                      id="manual-reg-no"
                      value={manualParticipant.reg_no}
                      onChange={(e) =>
                        setManualParticipant((current) => ({
                          ...current,
                          reg_no: e.target.value,
                        }))
                      }
                      required
                      maxLength={40}
                    />
                  </FieldWrapper>
                  <FieldWrapper id="manual-full-name" label="Full name" required>
                    <Input
                      id="manual-full-name"
                      value={manualParticipant.full_name}
                      onChange={(e) =>
                        setManualParticipant((current) => ({
                          ...current,
                          full_name: e.target.value,
                        }))
                      }
                      required
                      maxLength={120}
                    />
                  </FieldWrapper>
                  <FieldWrapper id="manual-department" label="Department" required>
                    <Input
                      id="manual-department"
                      value={manualParticipant.department}
                      onChange={(e) =>
                        setManualParticipant((current) => ({
                          ...current,
                          department: e.target.value,
                        }))
                      }
                      required
                      maxLength={100}
                    />
                  </FieldWrapper>
                  <FieldWrapper id="manual-year" label="Year of study">
                    <Input
                      id="manual-year"
                      value={manualParticipant.year_of_study}
                      onChange={(e) =>
                        setManualParticipant((current) => ({
                          ...current,
                          year_of_study: e.target.value,
                        }))
                      }
                      maxLength={40}
                    />
                  </FieldWrapper>
                  <FieldWrapper id="manual-email" label="Email">
                    <Input
                      id="manual-email"
                      type="email"
                      value={manualParticipant.email}
                      onChange={(e) =>
                        setManualParticipant((current) => ({
                          ...current,
                          email: e.target.value,
                        }))
                      }
                      maxLength={254}
                    />
                  </FieldWrapper>
                  <FieldWrapper id="manual-phone" label="Phone">
                    <Input
                      id="manual-phone"
                      type="tel"
                      value={manualParticipant.phone}
                      onChange={(e) =>
                        setManualParticipant((current) => ({
                          ...current,
                          phone: e.target.value,
                        }))
                      }
                      maxLength={30}
                    />
                  </FieldWrapper>
                </div>
                <div className="flex justify-end">
                  <Button type="submit" variant="primary" loading={participantBusy}>
                    Add to event
                  </Button>
                </div>
              </form>
            ) : (
              <div className="space-y-3">
                <Input
                  type="search"
                  aria-label="Search existing participants"
                  placeholder="Search by name, registration number, or email"
                  value={participantSearch}
                  onChange={(e) => setParticipantSearch(e.target.value)}
                />
                {searchingParticipants ? (
                  <p className="body-6 text-[var(--text-secondary)]">Searching…</p>
                ) : participantSearch.trim().length < 2 ? (
                  <p className="body-6 text-[var(--text-muted)]">
                    Enter at least two characters to search.
                  </p>
                ) : participantMatches.length === 0 ? (
                  <p className="body-6 text-[var(--text-muted)]">
                    No available participants match that search.
                  </p>
                ) : (
                  <div className="max-h-72 space-y-2 overflow-y-auto">
                    {participantMatches.map((participant) => (
                      <button
                        key={participant.id}
                        type="button"
                        disabled={participantBusy}
                        onClick={() => void handleEnrollParticipant(participant)}
                        className="w-full rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-left hover:bg-[var(--bg-subtle)] disabled:opacity-60"
                      >
                        <span className="block title-4 text-[var(--text-primary)]">
                          <span>{participant.full_name}</span>
                          {participant.source === "member" ? (
                            <Badge tone="accent" className="ml-2">
                              Club Member
                            </Badge>
                          ) : null}
                        </span>
                        <span className="block caption-2 text-[var(--text-secondary)]">
                          {participant.reg_no || "Registration number unavailable"} · {participant.department || "Department not set"}
                          {participant.email ? ` · ${participant.email}` : ""}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </Card>
          </div>,
          document.body
        )
        : null}

      {scannerOpen ? (
        <BarcodeScannerModal
          open={scannerOpen}
          contextLabel="Overall Attendance"
          roster={roster}
          isPresent={(r) => r.attended}
          isTeamEvent={roster.some((r) => Boolean((r.team_name ?? "").trim()))}
          onClose={() => setScannerOpen(false)}
          onConfirmPresent={confirmScanPresent}
          onConfirmTeamPresent={confirmScanTeamPresent}
        />
      ) : null}
    </div>
  );
}
