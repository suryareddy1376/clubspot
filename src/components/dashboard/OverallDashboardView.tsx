import Link from "next/link";
import {
  CalendarCheck,
  DownloadSimple,
  Repeat,
  TrendUp,
  Users,
} from "@phosphor-icons/react/ssr";
import type { OverallDashboardSummary } from "@/lib/domain/analytics";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { DataTable } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { formatDisplayDate } from "@/lib/utils/format";

const STATUS_BADGE = {
  upcoming: { label: "Upcoming", tone: "accent" },
  ongoing: { label: "Ongoing", tone: "warning" },
  completed: { label: "Completed", tone: "success" },
} as const;

export function OverallDashboardView({
  summary,
}: {
  summary: OverallDashboardSummary;
}) {
  return (
    <div className="av-enter space-y-10">
      {/* Pentagram Tier-1 Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 pb-6 border-b border-[var(--border-subtle)]">
        <div className="space-y-1.5">
          <h1 className="heading-3 text-[var(--text-primary)]">
            Club Overview
          </h1>
          <p className="body-6 text-[var(--text-secondary)] max-w-2xl">
            Overall participant reach, event attendance trends, and repeat involvement across the club.
          </p>
        </div>
        <a
          href="/api/reports/overall"
          className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[44px] button-md rounded-xl bg-[var(--accent-cta)] text-[var(--accent-cta-ink)] shadow-[var(--shadow-cta)] hover:bg-[var(--accent-primary-hover)] motion-squash shrink-0"
        >
          <DownloadSimple size={17} weight="bold" aria-hidden="true" />
          <span>Export overall report</span>
        </a>
      </div>

      {/* KPI Cards: compact 2x2 on mobile, 4-col on laptop */}
      <section aria-label="Club summary metrics" className="stagger-grid grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Card>
          <div className="flex items-center justify-between gap-2">
            <span className="caption-1 text-[var(--text-secondary)]">
              Unique participants
            </span>
            <Users size={18} weight="bold" className="text-[var(--accent-text)]" aria-hidden="true" />
          </div>
          <p className="heading-3 text-[var(--text-primary)] mt-3 font-mono tabular-nums">
            <RollingNumber value={summary.totalParticipants} />
          </p>
          <p className="caption-5 text-[var(--text-muted)] mt-1.5">
            Stored once by registration number
          </p>
        </Card>

        <Card>
          <div className="flex items-center justify-between gap-2">
            <span className="caption-1 text-[var(--text-secondary)]">
              Events recorded
            </span>
            <CalendarCheck size={18} weight="bold" className="text-[var(--accent-text)]" aria-hidden="true" />
          </div>
          <p className="heading-3 text-[var(--text-primary)] mt-3 font-mono tabular-nums">
            <RollingNumber value={summary.totalEvents} />
          </p>
          <p className="caption-5 text-[var(--text-muted)] mt-1.5 tabular-nums">
            {summary.completedEvents} completed · {summary.ongoingEvents} ongoing · {summary.upcomingEvents} upcoming
          </p>
        </Card>

        <Card>
          <div className="flex items-center justify-between gap-2">
            <span className="caption-1 text-[var(--text-secondary)]">
              Repeat participants
            </span>
            <Repeat size={18} weight="bold" className="text-[var(--success-text)]" aria-hidden="true" />
          </div>
          <p className="heading-3 text-[var(--text-primary)] mt-3 font-mono tabular-nums">
            <RollingNumber value={summary.repeatAttendedParticipants} />
          </p>
          <p className="caption-5 text-[var(--text-muted)] mt-1.5 tabular-nums">
            {summary.repeatAttendedRate}% attended 2+ events ·{" "}
            {summary.repeatRegisteredParticipants ?? summary.repeatParticipants} enrolled in 2+
          </p>
        </Card>

        <Card>
          <div className="flex items-center justify-between gap-2">
            <span className="caption-1 text-[var(--text-secondary)]">
              Overall attendance rate
            </span>
            <TrendUp size={18} weight="bold" className="text-[var(--success-text)]" aria-hidden="true" />
          </div>
          <p className="heading-3 text-[var(--text-primary)] mt-3 font-mono tabular-nums">
            <RollingNumber value={summary.overallAttendanceRate} suffix="%" />
          </p>
          <p className="caption-5 text-[var(--text-muted)] mt-1.5 tabular-nums">
            {summary.totalAttended} of {summary.totalRegistrations} registrations present
          </p>
        </Card>
      </section>

      {/* Event Attendance Trend */}
      <section aria-labelledby="trend-heading" className="space-y-4">
        <div className="space-y-1">
          <h2 id="trend-heading" className="heading-6 text-[var(--text-primary)]">
            Attendance trend across events
          </h2>
        </div>

        {summary.eventTrend.length === 0 ? (
          <EmptyState
            icon={<CalendarCheck size={24} weight="bold" aria-hidden="true" />}
            title="No events created yet"
            description="Create your first club event and upload a participant sheet to track attendance trends."
            action={
              <Link
                href="/events"
                className="inline-flex items-center justify-center px-4 py-2 min-h-[44px] button-md rounded-xl bg-[var(--accent-cta)] text-[var(--accent-cta-ink)] shadow-[var(--shadow-cta)] hover:bg-[var(--accent-primary-hover)] club-transition"
              >
                Go to Events
              </Link>
            }
          />
        ) : (
          <DataTable
            rows={summary.eventTrend}
            getRowKey={(point) => point.eventId}
            ariaLabel="Attendance trend across events"
            columns={[
              {
                key: "event",
                header: "Event",
                render: (point) => (
                  <Link
                    href={`/events/${point.eventId}`}
                    className="body-4 text-[var(--text-primary)] hover:text-[var(--accent-text)] underline-offset-4 hover:underline"
                  >
                    {point.eventName}
                  </Link>
                ),
              },
              {
                key: "date",
                header: "Date",
                className: "body-6 text-[var(--text-secondary)] whitespace-nowrap",
                render: (point) => formatDisplayDate(point.eventDate),
              },
              {
                key: "status",
                header: "Status",
                render: (point) => {
                  const badge = STATUS_BADGE[point.status];
                  return <Badge tone={badge.tone}>{badge.label}</Badge>;
                },
              },
              {
                key: "ratio",
                header: "Attended / Registered",
                className: "body-5 font-mono tabular-nums text-[var(--text-primary)]",
                render: (point) => `${point.attendedCount} / ${point.registeredCount}`,
              },
              {
                key: "turnout",
                header: "Turnout",
                headerClassName: "w-52",
                render: (point) => (
                  <div className="flex items-center gap-3">
                    <ProgressBar
                      value={point.attendanceRate}
                      label={`${point.eventName} attendance rate`}
                      tone="success"
                    />
                    <span className="caption-3 font-mono tabular-nums text-[var(--text-secondary)] w-12 text-right">
                      {point.attendanceRate}%
                    </span>
                  </div>
                ),
              },
            ]}
            renderMobileCard={(point) => {
              const badge = STATUS_BADGE[point.status];
              return (
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <Link
                        href={`/events/${point.eventId}`}
                        className="body-4 text-[var(--text-primary)] hover:text-[var(--accent-text)] block truncate"
                      >
                        {point.eventName}
                      </Link>
                      <p className="caption-5 text-[var(--text-muted)]">
                        {formatDisplayDate(point.eventDate)}
                      </p>
                    </div>
                    <Badge tone={badge.tone}>{badge.label}</Badge>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                      <span className="text-[var(--text-secondary)]">
                        {point.attendedCount} / {point.registeredCount} attended
                      </span>
                      <span className="font-semibold text-[var(--text-primary)]">
                        {point.attendanceRate}%
                      </span>
                    </div>
                    <ProgressBar
                      value={point.attendanceRate}
                      label={`${point.eventName} attendance rate`}
                      tone="success"
                    />
                  </div>
                </div>
              );
            }}
          />
        )}
      </section>

      {/* Department Participation Breakdown */}
      <section aria-labelledby="dept-heading" className="space-y-4">
        <div className="space-y-1">
          <h2 id="dept-heading" className="heading-6 text-[var(--text-primary)]">
            Department participation split
          </h2>
        </div>

        {summary.departmentSplit.length === 0 ? (
          <Card>
            <p className="body-6 text-[var(--text-secondary)]">
              Department breakdown will appear once participants register for events.
            </p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {summary.departmentSplit.map((dept) => (
              <Card key={dept.department} padding="sm" className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="title-4 text-[var(--text-primary)]">
                    {dept.department}
                  </span>
                  <Badge tone="neutral" className="tabular-nums">
                    {dept.attended} / {dept.registered} present
                  </Badge>
                </div>
                <ProgressBar
                  value={dept.attendanceRate}
                  label={`${dept.department} attendance rate`}
                />
                <p className="caption-5 text-[var(--text-muted)] tabular-nums">
                  {dept.attendanceRate}% attendance across registrations
                </p>
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
