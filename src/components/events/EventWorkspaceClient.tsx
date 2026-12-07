"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CalendarBlank,
  MapPin,
} from "@phosphor-icons/react";
import type { AttendanceLogViewItem } from "@/lib/data/club-queries";
import {
  computeEventAnalytics,
  type EventAnalyticsSummary,
} from "@/lib/domain/analytics";
import type {
  EventMarkRow,
  EventRecord,
  EventStatus,
  MemberRecord,
} from "@/lib/types/database";
import { formatDisplayDate } from "@/lib/utils/format";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import {
  FieldWrapper,
  Input,
  Select,
  Textarea,
} from "@/components/ui/FormControls";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { AttendancePanel } from "./AttendancePanel";
import { ImportParticipantsPanel } from "./ImportParticipantsPanel";
import { EventMarksPanel } from "./EventMarksPanel";
import { EventDashboardPanel } from "./EventDashboardPanel";

type TabId = "attendance" | "details" | "import" | "marks" | "dashboard";

const STATUS_BADGE: Record<
  EventStatus,
  { label: string; tone: "accent" | "warning" | "success" }
> = {
  upcoming: { label: "Upcoming", tone: "accent" },
  ongoing: { label: "Ongoing", tone: "warning" },
  completed: { label: "Completed", tone: "success" },
};

export function EventWorkspaceClient({
  initialEvent,
  initialRoster,
  initialLogs,
  initialAnalytics,
  currentMember,
}: {
  initialEvent: EventRecord;
  initialRoster: EventMarkRow[];
  initialLogs: AttendanceLogViewItem[];
  initialAnalytics: EventAnalyticsSummary | null;
  currentMember: MemberRecord;
}) {
  const [activeTab, setActiveTab] = React.useState<TabId>("attendance");
  const [event, setEvent] = React.useState(initialEvent);
  const [roster, setRoster] = React.useState(initialRoster);
  const [logs, setLogs] = React.useState(initialLogs);
  const [analytics, setAnalytics] = React.useState(initialAnalytics);

  const [editName, setEditName] = React.useState(initialEvent.name);
  const [editDate, setEditDate] = React.useState(initialEvent.event_date);
  const [editVenue, setEditVenue] = React.useState(initialEvent.venue);
  const [editStatus, setEditStatus] = React.useState<EventStatus>(
    initialEvent.status
  );
  const [editMaxMarks, setEditMaxMarks] = React.useState(
    String(initialEvent.default_max_marks)
  );
  const [editDesc, setEditDesc] = React.useState(initialEvent.description);
  const [savingDetails, setSavingDetails] = React.useState(false);
  const [detailsMsg, setDetailsMsg] = React.useState<{
    tone: "success" | "danger";
    message: string;
  } | null>(null);

  const isSuperior = currentMember.role === "superior";

  const refreshEvent = React.useCallback(async () => {
    const response = await fetch(`/api/events/${event.id}`, {
      cache: "no-store",
    });
    if (!response.ok) return;
    const payload = (await response.json()) as {
      event: EventRecord;
      roster: EventMarkRow[];
      logs: AttendanceLogViewItem[];
      analytics: EventAnalyticsSummary | null;
    };
    setEvent(payload.event);
    setRoster(payload.roster);
    setLogs(payload.logs);
    setAnalytics(
      payload.analytics ??
        (isSuperior
          ? computeEventAnalytics(
              payload.roster.map((r) => ({
                department: r.department,
                attended: r.attended,
                marks: r.marks,
                maxMarks: r.max_marks,
              }))
            )
          : null)
    );
  }, [event.id, isSuperior]);

  async function handleSaveDetails(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setDetailsMsg(null);
    setSavingDetails(true);

    try {
      const response = await fetch(`/api/events/${event.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName,
          event_date: editDate,
          venue: editVenue,
          status: editStatus,
          default_max_marks: Number(editMaxMarks),
          description: editDesc,
        }),
      });
      const payload = (await response.json()) as {
        error?: string;
        event?: EventRecord;
      };
      if (!response.ok || !payload.event) {
        setDetailsMsg({
          tone: "danger",
          message: payload.error ?? "Failed to save event changes.",
        });
        return;
      }
      setEvent(payload.event);
      setDetailsMsg({
        tone: "success",
        message: "Event details saved.",
      });
    } catch {
      setDetailsMsg({
        tone: "danger",
        message: "Network error while saving event details.",
      });
    } finally {
      setSavingDetails(false);
    }
  }

  const tabs: { id: TabId; label: string }[] = isSuperior
    ? [
        { id: "attendance", label: "Attendance" },
        { id: "import", label: "Import Excel" },
        { id: "marks", label: "Marks" },
        { id: "dashboard", label: "Dashboard" },
        { id: "details", label: "Details" },
      ]
    : [
        { id: "attendance", label: "Attendance" },
        { id: "details", label: "Details" },
      ];

  const statusBadge = STATUS_BADGE[event.status];

  return (
    <div className="av-enter space-y-6">
      {/* Header */}
      <div className="space-y-3">
        <Link
          href="/events"
          className="inline-flex items-center gap-1.5 caption-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] club-transition"
        >
          <ArrowLeft size={16} weight="bold" aria-hidden="true" />
          <span>Back to events</span>
        </Link>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="heading-3 text-[var(--text-primary)]">
              {event.name}
            </h1>
            <Badge tone={statusBadge.tone}>{statusBadge.label}</Badge>
          </div>
          <div className="flex flex-wrap items-center gap-4 body-6 text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-1.5">
              <CalendarBlank size={16} weight="bold" aria-hidden="true" />
              <span>{formatDisplayDate(event.event_date)}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MapPin size={16} weight="bold" aria-hidden="true" />
              <span>{event.venue}</span>
            </span>
          </div>
        </div>
      </div>

      {/* Quiet Underline Tab Strip (Airbnb / Linear discipline) */}
      <div
        role="tablist"
        aria-label="Event workspace sections"
        className="flex items-center gap-6 overflow-x-auto border-b border-[var(--border-subtle)]"
      >
        {tabs.map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveTab(tab.id)}
              className={[
                "pb-3 border-b-2 whitespace-nowrap title-4 club-transition",
                selected
                  ? "border-[var(--accent-primary)] text-[var(--text-primary)]"
                  : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-secondary)]",
              ].join(" ")}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Active Panel */}
      {activeTab === "attendance" ? (
        <AttendancePanel
          eventId={event.id}
          currentMember={currentMember}
          roster={roster}
          logs={logs}
          onRefresh={refreshEvent}
        />
      ) : null}

      {activeTab === "import" && isSuperior ? (
        <ImportParticipantsPanel
          eventId={event.id}
          onImported={refreshEvent}
        />
      ) : null}

      {activeTab === "marks" && isSuperior ? (
        <EventMarksPanel
          eventId={event.id}
          defaultMaxMarks={Number(event.default_max_marks)}
          roster={roster}
          onSaved={refreshEvent}
        />
      ) : null}

      {activeTab === "dashboard" && isSuperior && analytics ? (
        <EventDashboardPanel eventId={event.id} analytics={analytics} />
      ) : null}

      {activeTab === "details" ? (
        <Card className="space-y-4">
          {isSuperior ? (
            <form onSubmit={handleSaveDetails} className="space-y-4">
              <h2 className="heading-6 text-[var(--text-primary)]">
                Edit event details
              </h2>
              {detailsMsg ? (
                <InlineAlert
                  tone={detailsMsg.tone}
                  message={detailsMsg.message}
                />
              ) : null}

              <FieldWrapper id="edit-ev-name" label="Event name" required>
                <Input
                  id="edit-ev-name"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                />
              </FieldWrapper>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FieldWrapper id="edit-ev-date" label="Date" required>
                  <Input
                    id="edit-ev-date"
                    type="date"
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    required
                  />
                </FieldWrapper>

                <FieldWrapper id="edit-ev-status" label="Status" required>
                  <Select
                    id="edit-ev-status"
                    value={editStatus}
                    onChange={(e) =>
                      setEditStatus(e.target.value as EventStatus)
                    }
                  >
                    <option value="upcoming">Upcoming</option>
                    <option value="ongoing">Ongoing</option>
                    <option value="completed">Completed</option>
                  </Select>
                </FieldWrapper>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FieldWrapper id="edit-ev-venue" label="Venue" required>
                  <Input
                    id="edit-ev-venue"
                    value={editVenue}
                    onChange={(e) => setEditVenue(e.target.value)}
                    required
                  />
                </FieldWrapper>

                <FieldWrapper id="edit-ev-max" label="Default max marks" required>
                  <Input
                    id="edit-ev-max"
                    type="number"
                    min={1}
                    max={10000}
                    step="0.5"
                    value={editMaxMarks}
                    onChange={(e) => setEditMaxMarks(e.target.value)}
                    required
                  />
                </FieldWrapper>
              </div>

              <FieldWrapper id="edit-ev-desc" label="Description">
                <Textarea
                  id="edit-ev-desc"
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                />
              </FieldWrapper>

              <div className="flex justify-end">
                <Button
                  type="submit"
                  variant="primary"
                  loading={savingDetails}
                >
                  Save event changes
                </Button>
              </div>
            </form>
          ) : (
            <div className="space-y-3">
              <h2 className="heading-6 text-[var(--text-primary)]">
                Event information
              </h2>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <dt className="caption-4 text-[var(--text-muted)]">Venue</dt>
                  <dd className="body-4 text-[var(--text-primary)]">
                    {event.venue}
                  </dd>
                </div>
                <div>
                  <dt className="caption-4 text-[var(--text-muted)]">Date</dt>
                  <dd className="body-4 text-[var(--text-primary)]">
                    {formatDisplayDate(event.event_date)}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="caption-4 text-[var(--text-muted)]">
                    Description
                  </dt>
                  <dd className="body-6 text-[var(--text-secondary)]">
                    {event.description || "No description provided."}
                  </dd>
                </div>
              </dl>
            </div>
          )}
        </Card>
      ) : null}
    </div>
  );
}
