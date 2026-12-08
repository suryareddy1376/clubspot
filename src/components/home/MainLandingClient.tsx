"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarCheck,
  ChartBar,
  CheckCircle,
  Command,
  FileXls,
  Files,
  LockKey,
  ShieldCheck,
  UserCircle,
  Users,
} from "@phosphor-icons/react";
import type { MemberRole } from "@/lib/types/database";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { ThemeSwitcher } from "@/components/theme/ThemeSwitcher";
import { getRoleHome, isSuperiorOrAbove } from "@/lib/auth/roles";

interface MainLandingClientProps {
  signedInRole: MemberRole | null;
  signedInName: string | null;
}

const PREVIEW_DATA = {
  superior: {
    badge: "Superior Workspace",
    headline: "Full control over events, marks, Drive vault, and reports",
    metrics: [
      { label: "Target capacity", value: "1k to 2k" },
      { label: "Duplicate rows", value: "0" },
      { label: "Marks visibility", value: "Superior only" },
    ],
    items: [
      {
        title: "Atomic Excel import preview",
        meta: "Validates columns, deduplicates reg_no, exports error sheet",
        tag: "Transaction safe",
      },
      {
        title: "Event and overall club dashboards",
        meta: "Turnout, department split, marks bands, and .xlsx export",
        tag: "One click export",
      },
      {
        title: "Private Google Drive file vault",
        meta: "Rename display names in portal while Drive links stay fixed",
        tag: "drive.file private",
      },
    ],
  },
  member: {
    badge: "Member Volunteer Desk",
    headline: "Fast phone check-in and participant history with locked confidentiality",
    metrics: [
      { label: "Search focus", value: "reg_no" },
      { label: "Tap target", value: "48px" },
      { label: "Undo window", value: "Same day" },
    ],
    items: [
      {
        title: "Mobile attendance marking",
        meta: "Auto-focused registration search, present toggles, and bulk mark",
        tag: "Audit logged",
      },
      {
        title: "Participant event history",
        meta: "Verify student identity and past attendance across all club events",
        tag: "Zero duplicates",
      },
      {
        title: "Database-enforced restrictions",
        meta: "Marks, Drive letters, and dashboards remain blocked in Postgres RLS",
        tag: "RLS verified",
      },
    ],
  },
} as const;

export function MainLandingClient({
  signedInRole,
  signedInName,
}: MainLandingClientProps) {
  const [previewRole, setPreviewRole] = React.useState<"superior" | "member">(
    "superior"
  );
  const activePreview = PREVIEW_DATA[previewRole];

  const portalHref = signedInRole ? getRoleHome(signedInRole) : "/login";

  const primaryCtaLabel = signedInRole
    ? isSuperiorOrAbove(signedInRole)
      ? "Open Superior Dashboard"
      : "Open Club Events"
    : "Sign in to ClubSpot";

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5 shrink-0">
            <span className="w-8 h-8 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-strong)] flex items-center justify-center caption-3 font-mono text-[var(--text-primary)]">
              CS
            </span>
            <span className="title-3 font-semibold tracking-tight text-[var(--text-primary)]">
              ClubSpot
            </span>
          </Link>

          <nav
            aria-label="Main page navigation"
            className="hidden md:flex items-center gap-6"
          >
            <a
              href="#preview"
              className="title-4 text-[var(--text-secondary)] hover:text-[var(--text-primary)] club-transition"
            >
              Workspace
            </a>
            <a
              href="#roles"
              className="title-4 text-[var(--text-secondary)] hover:text-[var(--text-primary)] club-transition"
            >
              Permissions
            </a>
            <a
              href="#workflow"
              className="title-4 text-[var(--text-secondary)] hover:text-[var(--text-primary)] club-transition"
            >
              Workflow
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <ThemeSwitcher compact />

            {signedInRole ? (
              <Link
                href="/login"
                className="hidden sm:inline-flex items-center justify-center px-3 py-1.5 min-h-[36px] button-sm rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] club-transition"
              >
                Switch account
              </Link>
            ) : null}

            <Link
              href={portalHref}
              className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-1.5 sm:py-2 min-h-[36px] sm:min-h-[40px] button-sm sm:button-md rounded-lg bg-[var(--accent-cta)] text-white border border-[var(--accent-border)] hover:bg-[var(--accent-primary-hover)] club-transition active:scale-[0.975]"
            >
              <span>{signedInRole ? "Open portal" : "Sign in"}</span>
              <ArrowRight size={15} weight="bold" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      <main id="main-content" className="flex-1">
        {/* Hero Section */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-7 pb-12 sm:pt-16 sm:pb-20 space-y-8 sm:space-y-12">
          <div className="av-enter max-w-3xl space-y-4 sm:space-y-6">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="accent">KARE Club Management System</Badge>
            </div>

            <h1 className="heading-1 text-[var(--text-primary)]">
              One home for every club event, participant, and record.
            </h1>

            <p className="body-6 sm:body-3 md:text-lg text-[var(--text-secondary)] max-w-2xl leading-relaxed">
              Replace scattered Excel spreadsheets and chat attendance lists with registration-keyed student histories, mobile event check-ins, and role-locked marks and confidential files.
            </p>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3 pt-1">
              <Link
                href={portalHref}
                className="inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 sm:py-3 min-h-[44px] sm:min-h-[48px] button-md sm:button-lg rounded-xl bg-[var(--accent-cta)] text-white border border-[var(--accent-border)] hover:bg-[var(--accent-primary-hover)] club-transition active:scale-[0.975]"
              >
                <LockKey size={17} weight="bold" aria-hidden="true" />
                <span>{primaryCtaLabel}</span>
                <ArrowRight size={17} weight="bold" aria-hidden="true" />
              </Link>

              <a
                href="#workflow"
                className="inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 sm:py-3 min-h-[44px] sm:min-h-[48px] button-md sm:button-lg rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] club-transition active:scale-[0.975]"
              >
                <span>See how it runs</span>
              </a>
            </div>

            {signedInName ? (
              <p className="caption-2 text-[var(--text-muted)]">
                Currently signed in as{" "}
                <span className="text-[var(--text-primary)] font-medium">
                  {signedInName}
                </span>
                .
              </p>
            ) : null}
          </div>

          {/* Interactive Role Preview Theater (Stripe / Linear style) */}
          <div id="preview" className="av-enter">
            <Card padding="none" className="overflow-hidden">
              <div className="px-4 sm:px-6 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-2)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Command size={16} weight="bold" className="text-[var(--accent-text)]" aria-hidden="true" />
                  <span className="caption-3 font-mono text-[var(--text-secondary)]">
                    Interactive role preview
                  </span>
                </div>

                <div
                  role="tablist"
                  aria-label="Preview role permissions"
                  className="inline-flex items-center p-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] self-start"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={previewRole === "superior"}
                    onClick={() => setPreviewRole("superior")}
                    className={[
                      "px-3 py-1.5 rounded-lg caption-3 club-transition",
                      previewRole === "superior"
                        ? "bg-[var(--accent-surface)] text-[var(--text-primary)] border border-[var(--accent-border)]"
                        : "text-[var(--text-muted)] border border-transparent hover:text-[var(--text-primary)]",
                    ].join(" ")}
                  >
                    Superior view
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={previewRole === "member"}
                    onClick={() => setPreviewRole("member")}
                    className={[
                      "px-3 py-1.5 rounded-lg caption-3 club-transition",
                      previewRole === "member"
                        ? "bg-[var(--accent-surface)] text-[var(--text-primary)] border border-[var(--accent-border)]"
                        : "text-[var(--text-muted)] border border-transparent hover:text-[var(--text-primary)]",
                    ].join(" ")}
                  >
                    Member view
                  </button>
                </div>
              </div>

              <div className="p-6 sm:p-8 space-y-6">
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                  <div className="space-y-1">
                    <Badge tone="accent">{activePreview.badge}</Badge>
                    <h2 className="heading-5 text-[var(--text-primary)] pt-1">
                      {activePreview.headline}
                    </h2>
                  </div>

                  <Link
                    href="/login"
                    className="inline-flex items-center gap-1.5 caption-3 text-[var(--accent-text)] hover:underline shrink-0"
                  >
                    <span>Try in login portal</span>
                    <ArrowRight size={14} weight="bold" aria-hidden="true" />
                  </Link>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {activePreview.metrics.map((m) => (
                    <div
                      key={m.label}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] p-4"
                    >
                      <p className="caption-4 text-[var(--text-muted)]">{m.label}</p>
                      <p className="heading-5 font-mono tabular-nums text-[var(--text-primary)] mt-1">
                        {m.value}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {activePreview.items.map((item) => (
                    <div
                      key={item.title}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="title-4 text-[var(--text-primary)]">
                          {item.title}
                        </span>
                      </div>
                      <p className="caption-2 text-[var(--text-secondary)]">
                        {item.meta}
                      </p>
                      <p className="caption-4 font-mono text-[var(--accent-text)]">
                        {item.tag}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          </div>
        </section>

        {/* Roles Comparison */}
        <section
          id="roles"
          className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/40"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 space-y-8">
            <div className="space-y-1.5">
              <p className="kicker-index">/ 01 Access Model</p>
              <h2 className="heading-4 text-[var(--text-primary)]">
                Two club roles, enforced in Postgres
              </h2>
              <p className="body-6 text-[var(--text-secondary)] max-w-2xl">
                Every permission boundary is backed by Supabase row-level security, never just interface hiding.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <Card className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <ShieldCheck size={20} weight="bold" className="text-[var(--accent-text)]" aria-hidden="true" />
                    <h3 className="heading-6 text-[var(--text-primary)]">
                      Superior
                    </h3>
                  </div>
                  <Badge tone="accent">Office Bearer / Faculty</Badge>
                </div>
                <ul className="space-y-2.5 body-6 text-[var(--text-secondary)]">
                  <li className="flex items-start gap-2">
                    <CheckCircle size={17} weight="bold" className="text-[var(--success-text)] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>Create and edit events, upload participant Excel sheets atomically</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle size={17} weight="bold" className="text-[var(--success-text)] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>Enter or import marks for present participants and export reports</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle size={17} weight="bold" className="text-[var(--success-text)] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>Manage private Google Drive letters, member accounts, and dashboards</span>
                  </li>
                </ul>
              </Card>

              <Card className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <UserCircle size={20} weight="bold" className="text-[var(--text-secondary)]" aria-hidden="true" />
                    <h3 className="heading-6 text-[var(--text-primary)]">
                      Member
                    </h3>
                  </div>
                  <Badge tone="neutral">Club Volunteer</Badge>
                </div>
                <ul className="space-y-2.5 body-6 text-[var(--text-secondary)]">
                  <li className="flex items-start gap-2">
                    <CheckCircle size={17} weight="bold" className="text-[var(--success-text)] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>Search participants by registration number and view event histories</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle size={17} weight="bold" className="text-[var(--success-text)] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>Mark attendance on mobile with bulk mark and same-day own undo</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle size={17} weight="bold" className="text-[var(--text-muted)] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>Marks, Drive letters, dashboards, and member admin stay locked</span>
                  </li>
                </ul>
              </Card>
            </div>
          </div>
        </section>

        {/* Three-Step Workflow */}
        <section id="workflow" className="border-t border-[var(--border-subtle)]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 space-y-8">
            <div className="space-y-1.5">
              <p className="kicker-index">/ 02 Workflow</p>
              <h2 className="heading-4 text-[var(--text-primary)]">
                Built for event day speed
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <Card surface={2} className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="kicker-index">01</span>
                  <FileXls size={20} weight="bold" className="text-[var(--accent-text)]" aria-hidden="true" />
                </div>
                <h3 className="title-2 text-[var(--text-primary)]">
                  Import participants once
                </h3>
                <p className="body-6 text-[var(--text-secondary)]">
                  Strict column checks, duplicate registration protection, and one-transaction upserts keep every student stored once by reg_no.
                </p>
              </Card>

              <Card surface={2} className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="kicker-index">02</span>
                  <CalendarCheck size={20} weight="bold" className="text-[var(--accent-text)]" aria-hidden="true" />
                </div>
                <h3 className="title-2 text-[var(--text-primary)]">
                  Mark presence on any phone
                </h3>
                <p className="body-6 text-[var(--text-secondary)]">
                  Auto-focused reg_no search, large 48px touch controls, and an immutable audit log replace paper sheets in crowded venues.
                </p>
              </Card>

              <Card surface={2} className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="kicker-index">03</span>
                  <ChartBar size={20} weight="bold" className="text-[var(--accent-text)]" aria-hidden="true" />
                </div>
                <h3 className="title-2 text-[var(--text-primary)]">
                  Archive letters and export
                </h3>
                <p className="body-6 text-[var(--text-secondary)]">
                  Keep confidential PDFs inside private Google Drive while exporting clean attendance and marks workbooks in one click.
                </p>
              </Card>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3">
            <Users size={18} weight="bold" className="text-[var(--text-muted)]" aria-hidden="true" />
            <p className="caption-2 text-[var(--text-secondary)]">
              ClubSpot · Private portal for registered KARE club members.
            </p>
          </div>
          <div className="flex items-center gap-4">
            <Files size={16} weight="bold" className="text-[var(--text-muted)]" aria-hidden="true" />
            <Link
              href="/login"
              className="caption-1 text-[var(--accent-text)] hover:underline"
            >
              Go to Login (/login)
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
