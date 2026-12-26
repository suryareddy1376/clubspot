import { DownloadSimple } from "@phosphor-icons/react";
import type { EventAnalyticsSummary } from "@/lib/domain/analytics";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { RollingNumber } from "@/components/ui/RollingNumber";

export function EventDashboardPanel({
  eventId,
  analytics,
}: {
  eventId: string;
  analytics: EventAnalyticsSummary;
}) {
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="heading-6 text-[var(--text-primary)]">
            Event analytics and export
          </h2>
          <p className="body-6 text-[var(--text-secondary)]">
            Turnout rate, department split, and score distribution.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href={`/api/reports/event/${eventId}/marks`}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 min-h-[44px] button-md rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-[var(--shadow-soft)] hover:bg-[var(--bg-subtle)] motion-squash shrink-0"
          >
            <DownloadSimple size={16} weight="bold" aria-hidden="true" />
            <span>Marks (.xlsx)</span>
          </a>
          <a
            href={`/api/reports/event/${eventId}/followup?scope=absent&format=xlsx`}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 min-h-[44px] button-md rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-[var(--shadow-soft)] hover:bg-[var(--bg-subtle)] motion-squash shrink-0"
          >
            <DownloadSimple size={16} weight="bold" aria-hidden="true" />
            <span>Absent (.xlsx)</span>
          </a>
          <a
            href={`/api/reports/event/${eventId}/followup?scope=absent&format=csv`}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 min-h-[44px] button-md rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-[var(--shadow-soft)] hover:bg-[var(--bg-subtle)] motion-squash shrink-0"
          >
            <DownloadSimple size={16} weight="bold" aria-hidden="true" />
            <span>Absent (.csv)</span>
          </a>
          <a
            href={`/api/reports/event/${eventId}`}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[44px] button-md rounded-xl bg-[var(--accent-cta)] text-[var(--accent-cta-ink)] shadow-[var(--shadow-cta)] hover:bg-[var(--accent-primary-hover)] motion-squash shrink-0"
          >
            <DownloadSimple size={16} weight="bold" aria-hidden="true" />
            <span>Export event report (.xlsx)</span>
          </a>
        </div>
      </div>

      {/* KPI cards */}
      <div className="stagger-grid grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card padding="sm">
          <p className="caption-4 text-[var(--text-muted)]">Registered</p>
          <p className="heading-4 font-mono tabular-nums text-[var(--text-primary)] mt-1">
            <RollingNumber value={analytics.registeredCount} />
          </p>
        </Card>
        <Card padding="sm">
          <p className="caption-4 text-[var(--text-muted)]">Attended</p>
          <p className="heading-4 font-mono tabular-nums text-[var(--success-text)] mt-1">
            <RollingNumber value={analytics.attendedCount} />
          </p>
        </Card>
        <Card padding="sm">
          <p className="caption-4 text-[var(--text-muted)]">Attendance rate</p>
          <p className="heading-4 font-mono tabular-nums text-[var(--accent-text)] mt-1">
            <RollingNumber value={analytics.attendanceRate} suffix="%" />
          </p>
        </Card>
        <Card padding="sm">
          <p className="caption-4 text-[var(--text-muted)]">Average marks</p>
          <p className="heading-4 font-mono tabular-nums text-[var(--text-primary)] mt-1">
            {analytics.marksSummary.averageMarks !== null ? (
              <RollingNumber value={analytics.marksSummary.averageMarks} decimals={1} />
            ) : (
              "N/A"
            )}
          </p>
        </Card>
      </div>

      {/* Department split */}
      <Card className="space-y-4">
        <h3 className="title-2 text-[var(--text-primary)]">Department split</h3>
        {analytics.departmentSplit.length === 0 ? (
          <p className="body-6 text-[var(--text-secondary)]">
            No registered participants yet.
          </p>
        ) : (
          <div className="space-y-3">
            {analytics.departmentSplit.map((dept) => (
              <div key={dept.department} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="body-4 text-[var(--text-primary)]">
                    {dept.department}
                  </span>
                  <span className="caption-3 font-mono tabular-nums text-[var(--text-secondary)]">
                    {dept.attended} / {dept.registered} ({dept.attendanceRate}%)
                  </span>
                </div>
                <ProgressBar
                  value={dept.attendanceRate}
                  label={`${dept.department} turnout`}
                />
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Marks summary */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="title-2 text-[var(--text-primary)]">Marks summary</h3>
          <Badge tone="neutral" className="tabular-nums">
            {analytics.marksSummary.gradedCount} graded ·{" "}
            {analytics.marksSummary.pendingGradeCount} ungraded present
          </Badge>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] p-3.5">
            <p className="caption-4 text-[var(--text-muted)]">Average percentage</p>
            <p className="title-2 font-mono tabular-nums text-[var(--text-primary)] mt-1">
              {analytics.marksSummary.averagePercent !== null
                ? `${analytics.marksSummary.averagePercent}%`
                : "N/A"}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] p-3.5">
            <p className="caption-4 text-[var(--text-muted)]">Highest score</p>
            <p className="title-2 font-mono tabular-nums text-[var(--success-text)] mt-1">
              {analytics.marksSummary.highestMarks ?? "N/A"}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] p-3.5">
            <p className="caption-4 text-[var(--text-muted)]">Lowest score</p>
            <p className="title-2 font-mono tabular-nums text-[var(--text-primary)] mt-1">
              {analytics.marksSummary.lowestMarks ?? "N/A"}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {analytics.marksSummary.bands.map((band) => (
            <div
              key={band.label}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] p-3 space-y-1"
            >
              <p className="caption-4 text-[var(--text-secondary)]">{band.label}</p>
              <p className="title-2 font-mono tabular-nums text-[var(--text-primary)]">
                {band.count}
              </p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
