"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
  ConfidentialFileRecord,
  EventMarkRow,
  EventMode,
  EventRecord,
  EventRoundRecord,
  EventSessionRecord,
  EventStatus,
  EventVolunteerViewItem,
  MemberRecord,
  RoundMarkRecord,
  SessionAttendanceRecord,
} from "@/lib/types/database";
import { formatDisplayDate } from "@/lib/utils/format";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import {
  FieldWrapper,
  Input,
  Select,
  Textarea,
} from "@/components/ui/FormControls";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { TabSkeleton } from "@/components/ui/TabSkeleton";
import { useOriginStyle } from "@/lib/motion/origin";
import { getDefaultEventStatus } from "@/lib/utils/event-status";
import { isSuperiorOrAbove } from "@/lib/auth/roles";
import dynamic from "next/dynamic";
import { AttendancePanel } from "./AttendancePanel";

const TabFallback = () => (
  <TabSkeleton
    stages={[
      "Preparing panel…",
      "Loading live event data…",
      "Ready in a moment…",
    ]}
  />
);

const loadImportParticipantsPanel = () => import("./ImportParticipantsPanel");
const loadEventMarksPanel = () => import("./EventMarksPanel");
const loadEventDashboardPanel = () => import("./EventDashboardPanel");
const loadEventVolunteersPanel = () => import("./EventVolunteersPanel");
const loadEventTeamsPanel = () => import("./EventTeamsPanel");
const loadSessionAttendancePanel = () => import("./SessionAttendancePanel");

const ImportParticipantsPanel = dynamic(
  () => loadImportParticipantsPanel().then((m) => m.ImportParticipantsPanel),
  { loading: TabFallback }
);
const EventMarksPanel = dynamic(
  () => loadEventMarksPanel().then((m) => m.EventMarksPanel),
  { loading: TabFallback }
);
const EventDashboardPanel = dynamic(
  () => loadEventDashboardPanel().then((m) => m.EventDashboardPanel),
  { loading: TabFallback }
);
const EventVolunteersPanel = dynamic(
  () => loadEventVolunteersPanel().then((m) => m.EventVolunteersPanel),
  { loading: TabFallback }
);
const EventTeamsPanel = dynamic(
  () => loadEventTeamsPanel().then((m) => m.EventTeamsPanel),
  { loading: TabFallback }
);
const SessionAttendancePanel = dynamic(
  () => loadSessionAttendancePanel().then((m) => m.SessionAttendancePanel),
  { loading: TabFallback }
);

function prefetchTabChunk(tabId: TabId): void {
  switch (tabId) {
    case "attendance":
      void loadSessionAttendancePanel();
      break;
    case "teams":
      void loadEventTeamsPanel();
      break;
    case "volunteers":
      void loadEventVolunteersPanel();
      break;
    case "import":
      void loadImportParticipantsPanel();
      break;
    case "marks":
      void loadEventMarksPanel();
      break;
    case "dashboard":
      void loadEventDashboardPanel();
      break;
    default:
      break;
  }
}

type TabId =
  | "attendance"
  | "teams"
  | "volunteers"
  | "details"
  | "import"
  | "marks"
  | "dashboard"
  | "files";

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
  linkedFiles = [],
  vaultParticipantSheets = [],
  initialVolunteers = [],
  availableMembers = [],
  initialRounds = [],
  initialRoundMarks = [],
  initialSessions = [],
  initialSessionAttendance = [],
  initialCanMarkAttendance = false,
}: {
  initialEvent: EventRecord;
  initialRoster: EventMarkRow[];
  initialLogs: AttendanceLogViewItem[];
  initialAnalytics: EventAnalyticsSummary | null;
  currentMember: MemberRecord;
  linkedFiles?: ConfidentialFileRecord[];
  vaultParticipantSheets?: ConfidentialFileRecord[];
  initialVolunteers?: EventVolunteerViewItem[];
  availableMembers?: Pick<
    MemberRecord,
    "id" | "full_name" | "email" | "role" | "department"
  >[];
  initialRounds?: EventRoundRecord[];
  initialRoundMarks?: RoundMarkRecord[];
  initialSessions?: EventSessionRecord[];
  initialSessionAttendance?: SessionAttendanceRecord[];
  initialCanMarkAttendance?: boolean;
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = React.useState<TabId>("attendance");
  const isSuperiorInit = isSuperiorOrAbove(currentMember.role);
  const [activeSessionId, setActiveSessionId] = React.useState<string>(
    isSuperiorInit ? "overall" : initialSessions[0]?.id ?? ""
  );
  const [event, setEvent] = React.useState(initialEvent);
  const [roster, setRoster] = React.useState(initialRoster);
  const [logs, setLogs] = React.useState(initialLogs);
  const [analytics, setAnalytics] = React.useState(initialAnalytics);
  const [volunteers, setVolunteers] = React.useState(initialVolunteers);
  const [sessions, setSessions] =
    React.useState<EventSessionRecord[]>(initialSessions);
  const [sessionAttendance, setSessionAttendance] = React.useState<
    SessionAttendanceRecord[]
  >(initialSessionAttendance);
  const [rounds, setRounds] =
    React.useState<EventRoundRecord[]>(initialRounds);
  const [roundMarks, setRoundMarks] =
    React.useState<RoundMarkRecord[]>(initialRoundMarks);
  const isTeamEvent = event.event_mode === "team";

  React.useEffect(() => {
    setEvent(initialEvent);
  }, [initialEvent]);
  React.useEffect(() => {
    setRoster(initialRoster);
  }, [initialRoster]);
  React.useEffect(() => {
    setLogs(initialLogs);
  }, [initialLogs]);
  React.useEffect(() => {
    setAnalytics(initialAnalytics);
  }, [initialAnalytics]);
  React.useEffect(() => {
    setVolunteers(initialVolunteers);
  }, [initialVolunteers]);
  React.useEffect(() => {
    setSessions(initialSessions);
  }, [initialSessions]);
  React.useEffect(() => {
    setSessionAttendance(initialSessionAttendance);
  }, [initialSessionAttendance]);
  React.useEffect(() => {
    setRounds(initialRounds);
  }, [initialRounds]);
  React.useEffect(() => {
    setRoundMarks(initialRoundMarks);
  }, [initialRoundMarks]);

  const handleTeamsUpdated = React.useCallback(
    (registrationIds: string[], teamName: string) => {
      const idSet = new Set(registrationIds);
      setRoster((prev) =>
        prev.map((row) =>
          idSet.has(row.registration_id)
            ? { ...row, team_name: teamName }
            : row
        )
      );
    },
    []
  );

  const [editName, setEditName] = React.useState(initialEvent.name);
  const [editDate, setEditDate] = React.useState(initialEvent.event_date);
  const [editVenue, setEditVenue] = React.useState(initialEvent.venue);
  const [editStatus, setEditStatus] = React.useState<EventStatus>(
    initialEvent.status
  );
  const [statusOverridden, setStatusOverridden] = React.useState(false);
  const [editMaxMarks, setEditMaxMarks] = React.useState(
    String(initialEvent.default_max_marks)
  );
  const [editMode, setEditMode] = React.useState<EventMode>(
    initialEvent.event_mode ?? "individual"
  );
  const [editTeamMin, setEditTeamMin] = React.useState(
    String(initialEvent.team_size_min >= 2 ? initialEvent.team_size_min : 2)
  );
  const [editTeamMax, setEditTeamMax] = React.useState(
    String(initialEvent.team_size_max >= 2 ? initialEvent.team_size_max : 4)
  );
  const [editDesc, setEditDesc] = React.useState(initialEvent.description);

  React.useEffect(() => {
    setEditName(event.name);
    setEditDate(event.event_date);
    setEditVenue(event.venue);
    setEditStatus(event.status);
    setEditMaxMarks(String(event.default_max_marks));
    setEditMode(event.event_mode ?? "individual");
    setEditTeamMin(String(event.team_size_min >= 2 ? event.team_size_min : 2));
    setEditTeamMax(String(event.team_size_max >= 2 ? event.team_size_max : 4));
    setEditDesc(event.description);
  }, [event]);
  const [savingDetails, setSavingDetails] = React.useState(false);
  const [detailsMsg, setDetailsMsg] = React.useState<{
    tone: "success" | "danger";
    message: string;
  } | null>(null);
  const [archiveDialogOpen, setArchiveDialogOpen] = React.useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = React.useState(false);
  const deleteOriginStyle = useOriginStyle(deleteDialogOpen);
  const [deleteName, setDeleteName] = React.useState("");
  const [eventActionBusy, setEventActionBusy] = React.useState(false);
  const [fileImportBusyId, setFileImportBusyId] = React.useState<string | null>(
    null
  );
  const [fileImportMessage, setFileImportMessage] = React.useState<{
    tone: "success" | "danger";
    message: string;
  } | null>(null);

  const isSuperior = isSuperiorOrAbove(currentMember.role);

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
      sessions?: EventSessionRecord[];
      sessionAttendance?: SessionAttendanceRecord[];
      rounds?: EventRoundRecord[];
      roundMarks?: RoundMarkRecord[];
    };
    setEvent(payload.event);
    setRoster(payload.roster);
    setLogs(payload.logs);
    if (payload.sessions) setSessions(payload.sessions);
    if (payload.sessionAttendance) {
      setSessionAttendance(payload.sessionAttendance);
    }
    if (payload.rounds) setRounds(payload.rounds);
    if (payload.roundMarks) setRoundMarks(payload.roundMarks);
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

  const patchAttendance = React.useCallback(
    (
      registrationId: string,
      attendance: Pick<
        EventMarkRow,
        "attended" | "marked_at" | "marked_by" | "marked_by_name"
      >,
      log?: AttendanceLogViewItem
    ) => {
      setRoster((current) =>
        current.map((row) =>
          row.registration_id === registrationId
            ? { ...row, ...attendance }
            : row
        )
      );
      if (log) {
        setLogs((current) =>
          [log, ...current.filter((entry) => entry.id !== log.id)].slice(0, 100)
        );
      }
    },
    []
  );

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
          event_mode: editMode,
          team_size_min: editMode === "team" ? Number(editTeamMin) : 1,
          team_size_max: editMode === "team" ? Number(editTeamMax) : 1,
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

  async function handleArchiveEvent(archived: boolean) {
    setEventActionBusy(true);
    setDetailsMsg(null);
    try {
      const response = await fetch(`/api/events/${event.id}/archive`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ archived }),
      });
      const payload = (await response.json()) as {
        error?: string;
        event?: EventRecord;
      };
      if (!response.ok || !payload.event) {
        setDetailsMsg({
          tone: "danger",
          message: payload.error ?? "Could not update event archive status.",
        });
        return;
      }
      setEvent(payload.event);
      setArchiveDialogOpen(false);
      setDetailsMsg({
        tone: "success",
        message: archived ? "Event archived." : "Event restored to the active list.",
      });
    } catch {
      setDetailsMsg({
        tone: "danger",
        message: "Network error while updating event archive status.",
      });
    } finally {
      setEventActionBusy(false);
    }
  }

  async function handleDeleteEvent() {
    if (deleteName.trim() !== event.name) return;
    setEventActionBusy(true);
    setDetailsMsg(null);
    try {
      // Automatic Excel snapshot download before permanent deletion
      try {
        const snapRes = await fetch(`/api/reports/event/${event.id}`, {
          cache: "no-store",
        });
        if (snapRes.ok) {
          const blob = await snapRes.blob();
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `clubspot-backup-${event.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${new Date().toISOString().slice(0, 10)}.xlsx`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          window.setTimeout(() => URL.revokeObjectURL(url), 10000);
        }
      } catch {
        // Proceed with deletion even if backup download fails
      }

      const response = await fetch(`/api/events/${event.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event_name: deleteName.trim() }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        setDeleteDialogOpen(false);
        setDetailsMsg({
          tone: "danger",
          message: payload.error ?? "Could not delete event.",
        });
        return;
      }
      router.push("/events");
      router.refresh();
    } catch {
      setDetailsMsg({
        tone: "danger",
        message: "Network error while deleting event.",
      });
    } finally {
      setEventActionBusy(false);
    }
  }

  async function handleLinkedFileImport(fileId: string) {
    setFileImportBusyId(fileId);
    setFileImportMessage(null);
    try {
      const response = await fetch(`/api/files/${fileId}/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event_id: event.id }),
      });
      const payload = (await response.json()) as {
        error?: string;
        summary?: { newRegistrations: number };
      };
      if (!response.ok || !payload.summary) {
        setFileImportMessage({
          tone: "danger",
          message: payload.error ?? "Could not import participant sheet.",
        });
        return;
      }
      setFileImportMessage({
        tone: "success",
        message: `Imported participant sheet: ${payload.summary.newRegistrations} new registration(s).`,
      });
      await refreshEvent();
    } catch {
      setFileImportMessage({
        tone: "danger",
        message: "Network error while importing participant sheet.",
      });
    } finally {
      setFileImportBusyId(null);
    }
  }

  const canMarkAttendance =
    isSuperior ||
    volunteers.some(
      (v) => v.member_id === currentMember.id && v.can_mark_attendance
    ) ||
    (volunteers.length === 0 && initialCanMarkAttendance);

  const tabs: { id: TabId; label: string }[] = isSuperior
    ? [
        { id: "attendance", label: "Attendance" },
        ...(isTeamEvent ? [{ id: "teams" as const, label: "Teams" }] : []),
        { id: "volunteers", label: "Volunteers" },
        { id: "import", label: "Import Excel" },
        { id: "marks", label: "Marks" },
        { id: "dashboard", label: "Dashboard" },
        { id: "files", label: "Files" },
        { id: "details", label: "Details" },
      ]
    : [
        { id: "attendance", label: "Attendance" },
        ...(isTeamEvent ? [{ id: "teams" as const, label: "Teams" }] : []),
        { id: "volunteers", label: "Volunteers" },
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
            <h1
              style={{ viewTransitionName: `event-title-${event.id}` }}
              className="heading-3 text-[var(--text-primary)]"
            >
              {event.name}
            </h1>
            {event.archived_at ? (
              <Badge tone="neutral">Archived</Badge>
            ) : (
              <Badge tone={statusBadge.tone}>{statusBadge.label}</Badge>
            )}
            <Badge tone="neutral">
              {event.event_mode === "team"
                ? `Team (${event.team_size_min}–${event.team_size_max})`
                : "Individual"}
            </Badge>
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

      {/* Quiet Underline Tab Strip — scrollbar-free with edge fade & 44px targets */}
      <div
        role="tablist"
        aria-label="Event workspace sections"
        className="scroll-snap-row scrollbar-none scroll-fade-x flex items-center gap-5 sm:gap-6 overflow-x-auto border-b border-[var(--border-subtle)] -mx-3.5 px-3.5 sm:mx-0 sm:px-0"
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
              onMouseEnter={() => prefetchTabChunk(tab.id)}
              onFocus={() => prefetchTabChunk(tab.id)}
              className={[
                "scroll-snap-item shrink-0 py-2.5 min-h-[44px] border-b-2 whitespace-nowrap title-4 motion-squash",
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
        <div className="space-y-4">
          <SessionAttendancePanel
            eventId={event.id}
            currentMember={currentMember}
            isTeamEvent={isTeamEvent}
            isSuperior={isSuperior}
            canMarkAttendance={canMarkAttendance}
            roster={roster}
            initialSessions={sessions}
            initialSessionAttendance={sessionAttendance}
            activeSessionId={activeSessionId}
            onActiveSessionChange={setActiveSessionId}
            onSessionsChanged={setSessions}
            onSessionAttendanceChanged={setSessionAttendance}
          />
          {isSuperior && activeSessionId === "overall" ? (
            <AttendancePanel
              eventId={event.id}
              currentMember={currentMember}
              roster={roster}
              logs={logs}
              sessions={sessions}
              sessionAttendance={sessionAttendance}
              onRefresh={refreshEvent}
              onAttendancePatch={patchAttendance}
            />
          ) : null}
        </div>
      ) : null}

      {activeTab === "volunteers" ? (
        <EventVolunteersPanel
          eventId={event.id}
          isSuperior={isSuperior}
          initialVolunteers={volunteers}
          availableMembers={availableMembers}
          onVolunteersChanged={setVolunteers}
        />
      ) : null}

      {activeTab === "teams" && isTeamEvent ? (
        <EventTeamsPanel
          eventId={event.id}
          teamSizeMin={event.team_size_min}
          teamSizeMax={event.team_size_max}
          isSuperior={isSuperior}
          roster={roster}
          rounds={rounds}
          roundMarks={roundMarks}
          onTeamsUpdated={handleTeamsUpdated}
        />
      ) : null}

      {activeTab === "import" && isSuperior ? (
        <ImportParticipantsPanel
          eventId={event.id}
          eventMode={event.event_mode}
          teamSizeMin={event.team_size_min}
          teamSizeMax={event.team_size_max}
          vaultParticipantSheets={vaultParticipantSheets}
          onImported={refreshEvent}
        />
      ) : null}

      {activeTab === "marks" && isSuperior ? (
        <EventMarksPanel
          eventId={event.id}
          eventMode={event.event_mode}
          defaultMaxMarks={Number(event.default_max_marks)}
          roster={roster}
          initialRounds={rounds}
          initialRoundMarks={roundMarks}
          initialSessionAttendance={sessionAttendance}
          onSaved={refreshEvent}
        />
      ) : null}

      {activeTab === "dashboard" && isSuperior && analytics ? (
        <EventDashboardPanel eventId={event.id} analytics={analytics} />
      ) : null}

      {activeTab === "files" && isSuperior ? (
        <Card className="space-y-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="title-1 text-[var(--text-primary)]">
                Linked Event Files
              </h2>
              <p className="body-6 text-[var(--text-secondary)]">
                Confidential files linked to this event in the Files Vault.
              </p>
            </div>
            <Link
              href="/files"
              className="caption-1 font-medium text-[var(--accent-primary)] hover:underline"
            >
              Open Files Vault
            </Link>
          </div>

          {fileImportMessage ? (
            <InlineAlert
              tone={fileImportMessage.tone}
              message={fileImportMessage.message}
            />
          ) : null}

          {linkedFiles.length === 0 ? (
            <p className="body-6 text-[var(--text-muted)]">
              No files are currently linked to this event. Upload or link a file in the Files Vault to see it here.
            </p>
          ) : (
            <div className="space-y-3">
              {linkedFiles.map((file) => (
                <div
                  key={file.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="title-4 truncate text-[var(--text-primary)]">
                      {file.display_name}
                    </p>
                    <p className="caption-2 text-[var(--text-muted)]">
                      {file.file_category.replace(/_/g, " ")} ·{" "}
                      {(file.file_size_bytes / 1024).toFixed(1)} KB
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={`/api/files/${file.id}/download`}
                      className="inline-flex h-9 items-center rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 caption-1 font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] club-transition"
                    >
                      Download
                    </a>
                    {file.file_category === "participant_excel" ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        loading={fileImportBusyId === file.id}
                        onClick={() => void handleLinkedFileImport(file.id)}
                      >
                        Import into event
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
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
                    onChange={(e) => {
                      const nextDate = e.target.value;
                      setEditDate(nextDate);
                      if (!statusOverridden) {
                        setEditStatus(getDefaultEventStatus(nextDate));
                      }
                    }}
                    required
                  />
                </FieldWrapper>

                <FieldWrapper id="edit-ev-status" label="Status" required>
                  <Select
                    id="edit-ev-status"
                    value={editStatus}
                    onChange={(e) => {
                      setEditStatus(e.target.value as EventStatus);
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

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <FieldWrapper id="edit-ev-mode" label="Event format" required>
                  <Select
                    id="edit-ev-mode"
                    value={editMode}
                    onChange={(e) => setEditMode(e.target.value as EventMode)}
                  >
                    <option value="individual">Individual</option>
                    <option value="team">Team based</option>
                  </Select>
                </FieldWrapper>

                {editMode === "team" ? (
                  <>
                    <FieldWrapper id="edit-ev-team-min" label="Min team size (2–6)" required>
                      <Input
                        id="edit-ev-team-min"
                        type="number"
                        min={2}
                        max={6}
                        value={editTeamMin}
                        onChange={(e) => setEditTeamMin(e.target.value)}
                        required
                      />
                    </FieldWrapper>
                    <FieldWrapper id="edit-ev-team-max" label="Max team size (2–6)" required>
                      <Input
                        id="edit-ev-team-max"
                        type="number"
                        min={2}
                        max={6}
                        value={editTeamMax}
                        onChange={(e) => setEditTeamMax(e.target.value)}
                        required
                      />
                    </FieldWrapper>
                  </>
                ) : null}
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

          {isSuperior ? (
            <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
              <h3 className="title-4 text-[var(--text-primary)]">
                Marks lock &amp; coordinator share link
              </h3>
              <p className="body-6 text-[var(--text-secondary)]">
                Lock finalized marks to prevent accidental edits. Enable a read-only
                share link for faculty coordinators (aggregate turnout only, no personal data).
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant={event.marks_locked ? "primary" : "secondary"}
                  disabled={eventActionBusy}
                  onClick={async () => {
                    setEventActionBusy(true);
                    setDetailsMsg(null);
                    try {
                      const res = await fetch(`/api/events/${event.id}/settings`, {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ marks_locked: !event.marks_locked }),
                      });
                      const payload = (await res.json()) as {
                        error?: string;
                        event?: EventRecord;
                      };
                      if (!res.ok || !payload.event) {
                        setDetailsMsg({
                          tone: "danger",
                          message: payload.error ?? "Could not update marks lock.",
                        });
                        return;
                      }
                      setEvent(payload.event);
                      setDetailsMsg({
                        tone: "success",
                        message: payload.event.marks_locked
                          ? "Marks locked for this event."
                          : "Marks unlocked for editing.",
                      });
                    } catch {
                      setDetailsMsg({
                        tone: "danger",
                        message: "Network error while updating marks lock.",
                      });
                    } finally {
                      setEventActionBusy(false);
                    }
                  }}
                >
                  {event.marks_locked ? "Unlock marks" : "Lock marks"}
                </Button>

                <Button
                  type="button"
                  variant={event.share_enabled ? "secondary" : "primary"}
                  disabled={eventActionBusy}
                  onClick={async () => {
                    setEventActionBusy(true);
                    setDetailsMsg(null);
                    try {
                      const res = await fetch(`/api/events/${event.id}/settings`, {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ share_enabled: !event.share_enabled }),
                      });
                      const payload = (await res.json()) as {
                        error?: string;
                        event?: EventRecord;
                      };
                      if (!res.ok || !payload.event) {
                        setDetailsMsg({
                          tone: "danger",
                          message: payload.error ?? "Could not update share link.",
                        });
                        return;
                      }
                      setEvent(payload.event);
                      setDetailsMsg({
                        tone: "success",
                        message: payload.event.share_enabled
                          ? "Read-only share link enabled."
                          : "Read-only share link disabled.",
                      });
                    } catch {
                      setDetailsMsg({
                        tone: "danger",
                        message: "Network error while updating share link.",
                      });
                    } finally {
                      setEventActionBusy(false);
                    }
                  }}
                >
                  {event.share_enabled ? "Disable share link" : "Enable share link"}
                </Button>

                {event.share_enabled && event.share_token ? (
                  <>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={async () => {
                        const shareUrl = `${window.location.origin}/share/${event.share_token}`;
                        try {
                          if (!navigator.clipboard?.writeText) {
                            throw new Error("Clipboard unavailable");
                          }
                          await navigator.clipboard.writeText(shareUrl);
                          setDetailsMsg({
                            tone: "success",
                            message: `Share link copied: ${shareUrl}`,
                          });
                        } catch {
                          setDetailsMsg({
                            tone: "danger",
                            message: `Copy manually: ${shareUrl}`,
                          });
                        }
                      }}
                    >
                      Copy share link
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={eventActionBusy}
                      onClick={async () => {
                        setEventActionBusy(true);
                        setDetailsMsg(null);
                        try {
                          const res = await fetch(`/api/events/${event.id}/settings`, {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ regenerate_share_token: true }),
                          });
                          const payload = (await res.json()) as {
                            error?: string;
                            event?: EventRecord;
                          };
                          if (!res.ok || !payload.event) {
                            setDetailsMsg({
                              tone: "danger",
                              message: payload.error ?? "Could not regenerate link.",
                            });
                            return;
                          }
                          setEvent(payload.event);
                          setDetailsMsg({
                            tone: "success",
                            message: "New share link generated. Previous link is now revoked.",
                          });
                        } catch {
                          setDetailsMsg({
                            tone: "danger",
                            message: "Network error while regenerating share link.",
                          });
                        } finally {
                          setEventActionBusy(false);
                        }
                      }}
                    >
                      Regenerate link
                    </Button>
                  </>
                ) : null}
              </div>
            </div>
          ) : null}

          {isSuperior ? (
            <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
              <h3 className="title-4 text-[var(--text-primary)]">
                Event actions
              </h3>
              <p className="body-6 text-[var(--text-secondary)]">
                Archived events are removed from the active Events list. Deleting
                permanently removes this event and its attendance records (an Excel backup downloads automatically).
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={eventActionBusy}
                  onClick={() =>
                    event.archived_at
                      ? void handleArchiveEvent(false)
                      : setArchiveDialogOpen(true)
                  }
                >
                  {event.archived_at ? "Restore event" : "Archive event"}
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  disabled={eventActionBusy}
                  onClick={() => {
                    setDeleteName("");
                    setDeleteDialogOpen(true);
                  }}
                >
                  Delete event
                </Button>
              </div>
            </div>
          ) : null}
        </Card>
      ) : null}

      <ConfirmDialog
        open={archiveDialogOpen}
        title="Archive this event?"
        description="The event and its records will be preserved, but it will no longer appear in the active Events list. You can restore it later from this page."
        confirmLabel="Archive event"
        confirmVariant="danger"
        loading={eventActionBusy}
        onConfirm={() => void handleArchiveEvent(true)}
        onCancel={() => setArchiveDialogOpen(false)}
      />

      {deleteDialogOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--backdrop-scrim)] overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-event-title"
        >
          <Card
            surface={3}
            style={{ ...deleteOriginStyle, boxShadow: "var(--shadow-menu)" }}
            className="motion-origin w-full max-w-md space-y-4"
          >
            <div>
              <h2
                id="delete-event-title"
                className="heading-6 text-[var(--text-primary)]"
              >
                Permanently delete event?
              </h2>
              <p className="body-6 mt-2 text-[var(--text-secondary)]">
                This also deletes its registrations and attendance history. Type{" "}
                <strong className="text-[var(--text-primary)]">{event.name}</strong>{" "}
                to confirm.
              </p>
            </div>
            <Input
              aria-label="Type event name to confirm deletion"
              value={deleteName}
              onChange={(e) => setDeleteName(e.target.value)}
              autoComplete="off"
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={eventActionBusy}
                onClick={() => setDeleteDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                loading={eventActionBusy}
                disabled={deleteName.trim() !== event.name}
                onClick={() => void handleDeleteEvent()}
              >
                Delete permanently
              </Button>
            </div>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
