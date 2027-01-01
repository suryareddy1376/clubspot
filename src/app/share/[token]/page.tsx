import { CalendarBlank, CheckCircle, UsersThree } from "@phosphor-icons/react/dist/ssr";
import { createBackendAdminDataClient } from "@/lib/aws/admin";
import { BrandLockup } from "@/components/shared/BrandLockup";
import { formatDisplayDate } from "@/lib/utils/format";
import type { PublicEventSharePayload } from "@/app/api/public/events/[token]/route";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function PublicEventSharePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const clean = token.trim();

  let summary: PublicEventSharePayload | null = null;
  if (/^[a-zA-Z0-9_-]{16,128}$/.test(clean)) {
    const adminDb = createBackendAdminDataClient();
    const { data } = await adminDb.rpc("get_public_event_share", {
      p_token: clean,
    });
    if (data) summary = data as PublicEventSharePayload;
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col">
      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-header)] backdrop-blur-md">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <BrandLockup compact href="/" />
          <span className="inline-flex items-center rounded-full border border-[var(--accent-border)] bg-[var(--accent-surface)] px-3 py-1 caption-4 text-[var(--accent-text)]">
            Live Summary
          </span>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-4xl px-4 sm:px-6 py-10 sm:py-14">
        {!summary ? (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center space-y-3">
            <h1 className="heading-4 text-[var(--text-primary)]">
              Share link unavailable
            </h1>
            <p className="body-6 text-[var(--text-secondary)]">
              This read-only event summary link has been disabled or does not exist.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="space-y-2 pb-6 border-b border-[var(--border-subtle)]">
              <p className="kicker-index">Read-only coordinator view</p>
              <h1 className="heading-2 text-[var(--text-primary)]">
                {summary.name}
              </h1>
              <div className="flex flex-wrap items-center gap-3 caption-2 text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-1.5">
                  <CalendarBlank size={15} weight="bold" aria-hidden="true" />
                  <span>{formatDisplayDate(summary.event_date)}</span>
                </span>
                <span className="capitalize">{summary.status}</span>
                <span className="capitalize">{summary.event_mode} event</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-1">
                <p className="caption-4 text-[var(--text-muted)] inline-flex items-center gap-1.5">
                  <UsersThree size={15} weight="bold" aria-hidden="true" />
                  <span>Registered</span>
                </p>
                <p className="heading-2 tabular-nums text-[var(--text-primary)]">
                  {summary.total_registered}
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-1">
                <p className="caption-4 text-[var(--text-muted)] inline-flex items-center gap-1.5">
                  <CheckCircle size={15} weight="bold" aria-hidden="true" />
                  <span>Overall Present</span>
                </p>
                <p className="heading-2 tabular-nums text-[var(--accent-text)]">
                  {summary.total_present}
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-1">
                <p className="caption-4 text-[var(--text-muted)]">Turnout</p>
                <p className="heading-2 tabular-nums text-[var(--text-primary)]">
                  {summary.total_registered > 0
                    ? `${Math.round((summary.total_present / summary.total_registered) * 100)}%`
                    : "0%"}
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--border-subtle)]">
                <h2 className="title-3 text-[var(--text-primary)]">
                  Session Breakdown
                </h2>
              </div>
              {summary.sessions.length === 0 ? (
                <p className="px-5 py-6 body-6 text-[var(--text-muted)]">
                  No sessions created yet.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)]">
                  {summary.sessions.map((s) => (
                    <div
                      key={s.name}
                      className="px-5 py-3.5 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="body-5 text-[var(--text-primary)]">
                          {s.name}
                        </p>
                        {s.session_date ? (
                          <p className="caption-5 text-[var(--text-muted)]">
                            {formatDisplayDate(s.session_date)}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-3">
                        <span
                          className={[
                            "inline-flex items-center rounded-full px-2.5 py-0.5 caption-4 border",
                            s.attendance_open
                              ? "border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-text)]"
                              : "border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-text)]",
                          ].join(" ")}
                        >
                          {s.attendance_open ? "Open" : "Closed"}
                        </span>
                        <span className="body-4 tabular-nums text-[var(--text-primary)]">
                          {s.present_count} / {summary.total_registered}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <p className="caption-5 text-[var(--text-muted)] text-center">
              Aggregate turnout only. No participant personal details are exposed on this link.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
