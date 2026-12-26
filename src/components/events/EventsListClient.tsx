"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarCheck,
  List,
  MagnifyingGlass,
  MapPin,
  Plus,
  SquaresFour,
  Users,
  X,
} from "@phosphor-icons/react";
import type { EventWithCounts } from "@/lib/data/club-queries";
import type { EventStatus, MemberRole } from "@/lib/types/database";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import {
  FieldWrapper,
  Input,
  Select,
  Textarea,
} from "@/components/ui/FormControls";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { formatDisplayDate } from "@/lib/utils/format";
import {
  getDefaultEventStatus,
  localDateInputValue,
} from "@/lib/utils/event-status";
import { isSuperiorOrAbove } from "@/lib/auth/roles";

const STATUS_BADGE: Record<
  EventStatus,
  { label: string; tone: "accent" | "warning" | "success" }
> = {
  upcoming: { label: "Upcoming", tone: "accent" },
  ongoing: { label: "Ongoing", tone: "warning" },
  completed: { label: "Completed", tone: "success" },
};

const STATUS_TABS: { key: "all" | EventStatus; label: string }[] = [
  { key: "all", label: "All events" },
  { key: "ongoing", label: "Ongoing" },
  { key: "upcoming", label: "Upcoming" },
  { key: "completed", label: "Completed" },
];

export function EventsListClient({
  initialEvents,
  role,
  forbiddenNotice,
}: {
  initialEvents: EventWithCounts[];
  role: MemberRole;
  forbiddenNotice: boolean;
}) {
  const router = useRouter();
  const [events, setEvents] = React.useState(initialEvents);
  React.useEffect(() => {
    setEvents(initialEvents);
  }, [initialEvents]);
  const [query, setQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<"all" | EventStatus>("all");
  const [viewMode, setViewMode] = React.useState<"cards" | "table">("cards");

  const [createOpen, setCreateOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [eventDate, setEventDate] = React.useState(() => localDateInputValue());
  const [venue, setVenue] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [status, setStatus] = React.useState<EventStatus>(() =>
    getDefaultEventStatus(localDateInputValue())
  );
  const [statusOverridden, setStatusOverridden] = React.useState(false);
  const [defaultMaxMarks, setDefaultMaxMarks] = React.useState("100");
  const [eventMode, setEventMode] = React.useState<"individual" | "team">("individual");
  const [teamSizeMin, setTeamSizeMin] = React.useState("2");
  const [teamSizeMax, setTeamSizeMax] = React.useState("4");
  const [participantSheet, setParticipantSheet] = React.useState<File | null>(null);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [creating, setCreating] = React.useState(false);

  const statusCounts = React.useMemo(() => {
    const counts = { all: events.length, upcoming: 0, ongoing: 0, completed: 0 };
    for (const ev of events) {
      counts[ev.status] += 1;
    }
    return counts;
  }, [events]);

  const filteredEvents = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return events.filter((ev) => {
      if (statusFilter !== "all" && ev.status !== statusFilter) return false;
      if (!q) return true;
      return (
        ev.name.toLowerCase().includes(q) ||
        ev.venue.toLowerCase().includes(q)
      );
    });
  }, [events, query, statusFilter]);

  async function handleCreateEvent(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    setCreating(true);

    try {
      const response = await fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          event_date: eventDate,
          venue,
          description,
          status,
          default_max_marks: Number(defaultMaxMarks),
          event_mode: eventMode,
          team_size_min: eventMode === "team" ? Number(teamSizeMin) : 1,
          team_size_max: eventMode === "team" ? Number(teamSizeMax) : 1,
        }),
      });

      const payload = (await response.json()) as {
        error?: string;
        event?: EventWithCounts;
      };

      if (!response.ok || !payload.event) {
        setFormError(payload.error ?? "Failed to create event.");
        return;
      }

      let registeredCount = 0;
      if (participantSheet) {
        const importForm = new FormData();
        importForm.append("file", participantSheet);
        importForm.append("skipErrors", "true");
        const importRes = await fetch(
          `/api/events/${payload.event.id}/import/commit`,
          {
            method: "POST",
            body: importForm,
          }
        );
        if (importRes.ok) {
          const importPayload = (await importRes.json()) as {
            summary?: { newRegistrations?: number };
          };
          registeredCount = importPayload.summary?.newRegistrations ?? 0;
        }
      }

      const created: EventWithCounts = {
        ...payload.event,
        registeredCount,
        attendedCount: 0,
      };
      setEvents((prev) => [created, ...prev]);
      setCreateOpen(false);
      setName("");
      setVenue("");
      setDescription("");
      setParticipantSheet(null);
      router.push(`/events/${created.id}`);
    } catch {
      setFormError("Network error while creating event. Please try again.");
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="av-enter space-y-8">
      {forbiddenNotice ? (
        <InlineAlert
          tone="warning"
          message="That section is restricted to club superiors. You have full access to Events, Attendance, Participants, and Member Profiles."
        />
      ) : null}

      {/* Pentagram Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 pb-6 border-b border-[var(--border-subtle)]">
        <div className="space-y-1.5">
          <p className="kicker-index">Events Workspace</p>
          <h1 className="heading-3 text-[var(--text-primary)]">Club Events</h1>
          <p className="body-6 text-[var(--text-secondary)]">
            {isSuperiorOrAbove(role)
              ? "Manage event schedules, participant imports, attendance, marks, and analytics."
              : "Open an event to view participant rosters and mark attendance."}
          </p>
        </div>

        {isSuperiorOrAbove(role) ? (
          <Button
            variant="primary"
            size="touch"
            onClick={() => {
              const today = localDateInputValue();
              setEventDate(today);
              setStatus(getDefaultEventStatus(today));
              setStatusOverridden(false);
              setCreateOpen(true);
            }}
            className="shrink-0"
          >
            <Plus size={18} weight="bold" aria-hidden="true" />
            <span>Create event</span>
          </Button>
        ) : null}
      </div>

      {/* Airbnb-inspired Search Pill + Quiet Category Strip + Notion View Switcher */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-xl">
            <MagnifyingGlass
              size={18}
              className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
              aria-hidden="true"
            />
            <Input
              type="search"
              aria-label="Search events"
              placeholder="Search events by title or venue"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-11 rounded-full bg-[var(--bg-surface)]"
            />
          </div>

          <div
            role="group"
            aria-label="Event layout view"
            className="inline-flex items-center p-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] self-start"
          >
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              className={[
                "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg caption-3 club-transition",
                viewMode === "cards"
                  ? "bg-[var(--bg-subtle)] text-[var(--text-primary)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
              ].join(" ")}
            >
              <SquaresFour size={15} weight="bold" aria-hidden="true" />
              <span>Cards</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={[
                "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg caption-3 club-transition",
                viewMode === "table"
                  ? "bg-[var(--bg-subtle)] text-[var(--text-primary)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
              ].join(" ")}
            >
              <List size={15} weight="bold" aria-hidden="true" />
              <span>Table</span>
            </button>
          </div>
        </div>

        {/* Quiet underline filter strip */}
        <div
          role="tablist"
          aria-label="Filter events by status"
          className="scroll-snap-row scrollbar-none scroll-fade-x flex items-center gap-5 sm:gap-6 overflow-x-auto border-b border-[var(--border-subtle)] -mx-3.5 px-3.5 sm:mx-0 sm:px-0"
        >
          {STATUS_TABS.map((tab) => {
            const active = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStatusFilter(tab.key)}
                className={[
                  "scroll-snap-item shrink-0 py-2.5 min-h-[44px] border-b-2 whitespace-nowrap title-4 motion-squash flex items-center gap-2",
                  active
                    ? "border-[var(--accent-primary)] text-[var(--text-primary)]"
                    : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-secondary)]",
                ].join(" ")}
              >
                <span>{tab.label}</span>
                <span className="font-mono caption-5 text-[var(--text-muted)] tabular-nums">
                  {statusCounts[tab.key]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {filteredEvents.length === 0 ? (
        <EmptyState
          icon={<CalendarCheck size={24} weight="bold" aria-hidden="true" />}
          title="No matching events"
          description={
            events.length === 0
              ? "No club events have been scheduled yet."
              : "No events matched your search or status filter."
          }
          action={
            isSuperiorOrAbove(role) && events.length === 0 ? (
              <Button variant="primary" onClick={() => setCreateOpen(true)}>
                <Plus size={16} weight="bold" aria-hidden="true" />
                <span>Create first event</span>
              </Button>
            ) : undefined
          }
        />
      ) : viewMode === "table" ? (
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-2)]">
                  <th className="py-3 px-4 caption-3 text-[var(--text-secondary)]">
                    Event
                  </th>
                  <th className="py-3 px-4 caption-3 text-[var(--text-secondary)]">
                    Date
                  </th>
                  <th className="py-3 px-4 caption-3 text-[var(--text-secondary)]">
                    Venue
                  </th>
                  <th className="py-3 px-4 caption-3 text-[var(--text-secondary)]">
                    Status
                  </th>
                  <th className="py-3 px-4 caption-3 text-[var(--text-secondary)]">
                    Attendance
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filteredEvents.map((ev) => {
                  const badge = STATUS_BADGE[ev.status];
                  const rate =
                    ev.registeredCount > 0
                      ? Math.round((ev.attendedCount / ev.registeredCount) * 100)
                      : 0;

                  return (
                    <tr
                      key={ev.id}
                      className="hover:bg-[var(--bg-surface-2)] club-transition"
                    >
                      <td className="py-3.5 px-4 body-4 text-[var(--text-primary)]">
                        <Link
                          href={`/events/${ev.id}`}
                          prefetch={false}
                          className="hover:text-[var(--accent-text)] hover:underline underline-offset-4"
                        >
                          {ev.name}
                        </Link>
                      </td>
                      <td className="py-3.5 px-4 body-6 text-[var(--text-secondary)] whitespace-nowrap">
                        {formatDisplayDate(ev.event_date)}
                      </td>
                      <td className="py-3.5 px-4 body-6 text-[var(--text-secondary)]">
                        {ev.venue}
                      </td>
                      <td className="py-3.5 px-4">
                        <Badge tone={badge.tone}>{badge.label}</Badge>
                      </td>
                      <td className="py-3.5 px-4 font-mono caption-3 tabular-nums text-[var(--text-primary)]">
                        {ev.attendedCount} / {ev.registeredCount} ({rate}%)
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <div className="stagger-grid grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredEvents.map((ev) => {
            const badge = STATUS_BADGE[ev.status];
            const rate =
              ev.registeredCount > 0
                ? Math.round((ev.attendedCount / ev.registeredCount) * 100)
                : 0;

            return (
              <Link
                key={ev.id}
                href={`/events/${ev.id}`}
                prefetch={false}
                className="group block"
              >
                <Card className="h-full flex flex-col justify-between gap-4 group-hover:border-[var(--accent-border)] group-hover:bg-[var(--bg-surface-2)] club-transition active:scale-[0.99]">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <Badge tone={badge.tone}>{badge.label}</Badge>
                      <span className="caption-4 font-mono text-[var(--text-muted)]">
                        {formatDisplayDate(ev.event_date)}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <h2
                        style={{ viewTransitionName: `event-title-${ev.id}` }}
                        className="title-2 text-[var(--text-primary)] group-hover:text-[var(--accent-text)] club-transition"
                      >
                        {ev.name}
                      </h2>
                      <p className="caption-2 text-[var(--text-secondary)] flex items-center gap-1.5">
                        <MapPin size={15} weight="bold" aria-hidden="true" />
                        <span>{ev.venue}</span>
                      </p>
                    </div>

                    {ev.description ? (
                      <p className="body-6 text-[var(--text-muted)] line-clamp-2">
                        {ev.description}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-2 pt-3 border-t border-[var(--border-subtle)]">
                    <div className="flex items-center justify-between caption-4 text-[var(--text-secondary)]">
                      <span className="inline-flex items-center gap-1.5 tabular-nums">
                        <Users size={15} weight="bold" aria-hidden="true" />
                        <span>
                          {ev.attendedCount} / {ev.registeredCount} attended
                        </span>
                      </span>
                      <span className="font-mono tabular-nums">{rate}%</span>
                    </div>
                    <ProgressBar
                      value={rate}
                      label={`${ev.name} attendance progress`}
                      tone="success"
                    />
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      )}

      {/* Create Event Modal (Superior only) */}
      {createOpen && isSuperiorOrAbove(role) ? (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-[var(--backdrop-scrim)] p-4 sm:p-6 overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-event-title"
        >
          <div className="flex min-h-full items-start justify-center sm:items-center">
            <Card
              surface={3}
              style={{ boxShadow: "var(--shadow-menu)" }}
              className="av-enter my-auto w-full max-w-lg max-h-[calc(100dvh-2rem)] sm:max-h-[calc(100dvh-3rem)] overflow-y-auto space-y-5"
            >
            <div className="sticky top-0 z-10 -mx-4 -mt-4 flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-inherit px-4 pb-3 pt-4 sm:-mx-6 sm:-mt-6 sm:px-6 sm:pt-6">
              <h2 id="create-event-title" className="heading-6 text-[var(--text-primary)]">
                Create new event
              </h2>
              <button
                type="button"
                aria-label="Close create event dialog"
                onClick={() => setCreateOpen(false)}
                className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
              >
                <X size={18} weight="bold" aria-hidden="true" />
              </button>
            </div>

            {formError ? <InlineAlert tone="danger" message={formError} /> : null}

            <form onSubmit={handleCreateEvent} className="space-y-4">
              <FieldWrapper id="ev-name" label="Event name" required>
                <Input
                  id="ev-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Hackathon Orientation 2026"
                  required
                />
              </FieldWrapper>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FieldWrapper id="ev-date" label="Event date" required>
                  <Input
                    id="ev-date"
                    type="date"
                    value={eventDate}
                    onChange={(e) => {
                      const nextDate = e.target.value;
                      setEventDate(nextDate);
                      if (!statusOverridden) {
                        setStatus(getDefaultEventStatus(nextDate));
                      }
                    }}
                    required
                  />
                </FieldWrapper>

                <FieldWrapper id="ev-status" label="Status" required>
                  <Select
                    id="ev-status"
                    value={status}
                    onChange={(e) => {
                      setStatus(e.target.value as EventStatus);
                      setStatusOverridden(true);
                    }}
                  >
                    <option value="upcoming">Upcoming</option>
                    <option value="ongoing">Ongoing</option>
                    <option value="completed">Completed</option>
                  </Select>
                </FieldWrapper>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FieldWrapper id="ev-venue" label="Venue" required>
                  <Input
                    id="ev-venue"
                    value={venue}
                    onChange={(e) => setVenue(e.target.value)}
                    placeholder="Main Auditorium"
                    required
                  />
                </FieldWrapper>

                <FieldWrapper id="ev-max-marks" label="Default max marks" required>
                  <Input
                    id="ev-max-marks"
                    type="number"
                    min={1}
                    max={10000}
                    step="0.5"
                    value={defaultMaxMarks}
                    onChange={(e) => setDefaultMaxMarks(e.target.value)}
                    required
                  />
                </FieldWrapper>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <FieldWrapper id="ev-mode" label="Event format" required>
                  <Select
                    id="ev-mode"
                    value={eventMode}
                    onChange={(e) =>
                      setEventMode(e.target.value as "individual" | "team")
                    }
                  >
                    <option value="individual">Individual</option>
                    <option value="team">Team based</option>
                  </Select>
                </FieldWrapper>

                {eventMode === "team" ? (
                  <>
                    <FieldWrapper id="ev-team-min" label="Min size (2–6)" required>
                      <Input
                        id="ev-team-min"
                        type="number"
                        min={2}
                        max={6}
                        value={teamSizeMin}
                        onChange={(e) => setTeamSizeMin(e.target.value)}
                        required
                      />
                    </FieldWrapper>
                    <FieldWrapper id="ev-team-max" label="Max size (2–6)" required>
                      <Input
                        id="ev-team-max"
                        type="number"
                        min={2}
                        max={6}
                        value={teamSizeMax}
                        onChange={(e) => setTeamSizeMax(e.target.value)}
                        required
                      />
                    </FieldWrapper>
                  </>
                ) : null}
              </div>

              <FieldWrapper id="ev-desc" label="Description">
                <Textarea
                  id="ev-desc"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Session goals, speakers, or guidelines"
                />
              </FieldWrapper>

              <FieldWrapper
                id="ev-sheet"
                label="Participant Excel / CSV (optional)"
                hint="Extracts participants directly into this event and /participants (max 4 MB)."
              >
                <Input
                  id="ev-sheet"
                  type="file"
                  accept=".xlsx,.csv"
                  onChange={(e) =>
                    setParticipantSheet(e.target.files?.[0] ?? null)
                  }
                />
              </FieldWrapper>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
                <Button
                  variant="secondary"
                  onClick={() => setCreateOpen(false)}
                  disabled={creating}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" loading={creating}>
                  {creating ? "Creating..." : "Create event"}
                </Button>
              </div>
            </form>
            </Card>
          </div>
        </div>
      ) : null}
    </div>
  );
}
