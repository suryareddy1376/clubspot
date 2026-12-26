"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  Barcode,
  CheckCircle,
  ClockCounterClockwise,
  MagnifyingGlass,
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
  MemberRecord,
} from "@/lib/types/database";
import { canUserUnmarkAttendance } from "@/lib/utils/timezone";
import { formatDateTime, formatPercent } from "@/lib/utils/format";
import { formatYearOfStudy } from "@/lib/domain/departments";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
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
  onRefresh,
  onAttendancePatch,
}: AttendancePanelProps) {
  const searchRef = React.useRef<HTMLInputElement>(null);
  const [query, setQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<
    "all" | "present" | "pending"
  >("all");
  const [busyRegId, setBusyRegId] = React.useState<string | null>(null);
  const [bulkOpen, setBulkOpen] = React.useState(false);
  const [scannerOpen, setScannerOpen] = React.useState(false);
  const [bulkLoading, setBulkLoading] = React.useState(false);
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
    tone: "success" | "danger";
    message: string;
  } | null>(null);

  React.useEffect(() => {
    searchRef.current?.focus({ preventScroll: true });
  }, []);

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

  return (
    <div className="space-y-6">
      {/* Live Counter Bar */}
      <div className="stagger-grid grid grid-cols-3 gap-3">
        <Card padding="sm">
          <p className="caption-4 text-[var(--text-muted)]">Registered</p>
          <p className="heading-5 font-mono tabular-nums text-[var(--text-primary)] mt-1">
            <RollingNumber value={roster.length} />
          </p>
        </Card>
        <Card
          padding="sm"
          data-counter-target="attendance-present"
          className={
            roster.length > 0 && presentCount === roster.length
              ? "motion-celebrate border-[var(--success-border)]"
              : ""
          }
        >
          <p className="caption-4 text-[var(--text-muted)]">Present</p>
          <p className="heading-5 font-mono tabular-nums text-[var(--success-text)] mt-1">
            <RollingNumber value={presentCount} />
          </p>
        </Card>
        <Card padding="sm">
          <p className="caption-4 text-[var(--text-muted)]">Turnout</p>
          <p className="heading-5 font-mono tabular-nums text-[var(--accent-text)] mt-1">
            {formatPercent(presentCount, roster.length)}
          </p>
        </Card>
      </div>

      {/* Mobile-first Search Pill & Bulk Controls */}
      <Card padding="sm" className="space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <MagnifyingGlass
              size={20}
              className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
              aria-hidden="true"
            />
            <Input
              ref={searchRef}
              type="search"
              aria-label="Search participant by registration number or name"
              placeholder="Scan or type registration number (e.g. 99220041...)"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-11 pr-10 min-h-[48px] text-base font-mono rounded-full"
            />
            {query ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setQuery("");
                  searchRef.current?.focus();
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-9 h-9 inline-flex items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
              >
                <X size={16} weight="bold" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-2">
            {(["all", "pending", "present"] as const).map((filterKey) => (
              <Button
                key={filterKey}
                variant={statusFilter === filterKey ? "primary" : "secondary"}
                size="touch"
                onClick={() => setStatusFilter(filterKey)}
                className="flex-1 sm:flex-none"
              >
                {filterKey === "all"
                  ? "All"
                  : filterKey === "pending"
                  ? "Pending"
                  : "Present"}
              </Button>
            ))}

            <Button
              type="button"
              variant="primary"
              size="touch"
              onClick={() => setScannerOpen(true)}
              className="w-full sm:w-auto"
            >
              <Barcode size={19} weight="bold" aria-hidden="true" />
              <span>Scan ID</span>
            </Button>

            {unmarkedVisible.length > 0 ? (
              <Button
                variant="success"
                size="touch"
                onClick={() => setBulkOpen(true)}
                className="w-full sm:w-auto"
              >
                <CheckCircle size={18} weight="bold" aria-hidden="true" />
                <span>Mark all ({unmarkedVisible.length})</span>
              </Button>
            ) : null}
          </div>
        </div>
        {isSuperiorOrAbove(currentMember.role) ? (
          <div className="flex flex-wrap gap-2 border-t border-[var(--border-subtle)] pt-3">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                setParticipantError(null);
                setParticipantModal("add");
              }}
            >
              + Add participant
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                setParticipantError(null);
                setParticipantModal("enroll");
              }}
            >
              + Enroll existing participant
            </Button>
          </div>
        ) : null}
      </Card>

      {feedback ? (
        <InlineAlert tone={feedback.tone} message={feedback.message} />
      ) : null}

      {/* Roster rows with 48px tactile buttons */}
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
        <div className="space-y-2.5">
          {filteredRoster.map((row) => {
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
              <Card
                key={row.registration_id}
                padding="sm"
                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:border-[var(--border-strong)] club-transition"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono body-4 px-2 py-0.5 rounded-md bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-[var(--text-primary)]">
                      {row.reg_no}
                    </span>
                    <Link
                      href={`/participants/${row.participant_id}`}
                      className="title-3 text-[var(--text-primary)] hover:text-[var(--accent-text)] hover:underline truncate"
                    >
                      {row.full_name}
                    </Link>
                    <Badge tone="neutral">{row.department}</Badge>
                  </div>

                  {row.attended ? (
                    <p className="caption-5 text-[var(--success-text)]">
                      Present · Marked by {row.marked_by_name ?? "Member"} on{" "}
                      {formatDateTime(row.marked_at)}
                      {!unmarkCheck.allowed && currentMember.role === "member"
                        ? " · Locked for member undo"
                        : ""}
                    </p>
                  ) : (
                    <p className="caption-5 text-[var(--text-muted)]">
                      Not marked present yet
                      {row.year_of_study ? ` · ${formatYearOfStudy(row.year_of_study)}` : ""}
                    </p>
                  )}
                </div>

                <Button
                  size="touch"
                  variant={row.attended ? "success" : "secondary"}
                  loading={isBusy}
                  disabled={buttonDisabled}
                  title={
                    row.attended && !unmarkCheck.allowed
                      ? unmarkCheck.reason
                      : undefined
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
                  className="w-full sm:w-44 shrink-0"
                >
                  <CheckCircle
                    size={20}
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
              </Card>
            );
          })}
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

      {typeof document !== "undefined" && participantModal
        ? createPortal(
            <div
              className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4 bg-[var(--backdrop-scrim)] backdrop-blur-sm"
              role="dialog"
              aria-modal="true"
              aria-labelledby="participant-dialog-title"
            >
              <Card surface={3} className="av-enter w-full max-w-xl space-y-5">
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
