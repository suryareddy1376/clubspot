"use client";

import * as React from "react";
import Link from "next/link";
import {
  CheckCircle,
  ClockCounterClockwise,
  MagnifyingGlass,
  Users,
  X,
} from "@phosphor-icons/react";
import type { AttendanceLogViewItem } from "@/lib/data/club-queries";
import type { EventMarkRow, MemberRecord } from "@/lib/types/database";
import { canUserUnmarkAttendance } from "@/lib/utils/timezone";
import { formatDateTime, formatPercent } from "@/lib/utils/format";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/FormControls";
import { InlineAlert } from "@/components/ui/InlineAlert";

interface AttendancePanelProps {
  eventId: string;
  currentMember: MemberRecord;
  roster: EventMarkRow[];
  logs: AttendanceLogViewItem[];
  onRefresh: () => Promise<void>;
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
}: AttendancePanelProps) {
  const searchRef = React.useRef<HTMLInputElement>(null);
  const [query, setQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<
    "all" | "present" | "pending"
  >("all");
  const [busyRegId, setBusyRegId] = React.useState<string | null>(null);
  const [bulkOpen, setBulkOpen] = React.useState(false);
  const [bulkLoading, setBulkLoading] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{
    tone: "success" | "danger";
    message: string;
  } | null>(null);

  React.useEffect(() => {
    searchRef.current?.focus({ preventScroll: true });
  }, []);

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

      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Failed to update attendance.",
        });
        return;
      }

      setFeedback({
        tone: "success",
        message: `${row.full_name} (${row.reg_no}) marked ${
          targetAttended ? "present" : "not present"
        }.`,
      });
      await onRefresh();
    } catch {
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

  return (
    <div className="space-y-6">
      {/* Live Counter Bar */}
      <div className="grid grid-cols-3 gap-3">
        <Card padding="sm">
          <p className="caption-4 text-[var(--text-muted)]">Registered</p>
          <p className="heading-5 font-mono tabular-nums text-[var(--text-primary)] mt-1">
            {roster.length}
          </p>
        </Card>
        <Card padding="sm">
          <p className="caption-4 text-[var(--text-muted)]">Present</p>
          <p className="heading-5 font-mono tabular-nums text-[var(--success-text)] mt-1">
            {presentCount}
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
            currentMember.role === "superior"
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
                      {row.year_of_study ? ` · ${row.year_of_study}` : ""}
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
                  onClick={() => handleToggle(row)}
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
                    <span className="font-mono caption-3 mr-2 text-[var(--text-secondary)]">
                      {entry.participantRegNo}
                    </span>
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
    </div>
  );
}
