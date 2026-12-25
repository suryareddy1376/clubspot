"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  CalendarPlus,
  CaretDown,
  ChartBar,
  Check,
  CheckCircle,
  FileXls,
  List,
  LockKey,
  ShieldCheck,
  Trophy,
  UserCircle,
  UsersThree,
  X,
} from "@phosphor-icons/react";
import type { MemberRole } from "@/lib/types/database";
import { BrandLockup } from "@/components/shared/BrandLockup";
import { ThemeSwitcher } from "@/components/theme/ThemeSwitcher";
import { getRoleHome, isSuperiorOrAbove } from "@/lib/auth/roles";

export interface MainLandingClientProps {
  signedInRole: MemberRole | null;
  signedInName: string | null;
}

type RoleFilter = "all" | "superior" | "member";

interface WalkthroughStep {
  id: number;
  code: string;
  shortTitle: string;
  title: string;
  access: "superior" | "both";
  badge: string;
  portalPath: string;
  summary: string;
  subSteps: readonly string[];
  guardrail: string;
}

const WALKTHROUGH_STEPS: readonly [WalkthroughStep, ...WalkthroughStep[]] = [
  {
    id: 1,
    code: "01",
    shortTitle: "Create Event",
    title: "Create Event & Choose Format",
    access: "superior",
    badge: "Superior only",
    portalPath: "Events → + Create event",
    summary:
      "Configure whether the event is Individual or Team-based, along with schedule, venue, and scoring defaults.",
    subSteps: [
      "Click + Create event from the Events workspace.",
      "Enter event name, date, venue, status (Upcoming, Ongoing, or Completed), and default max marks.",
      "Choose Event format: Individual (size 1) or Team based (set min/max team size anywhere from 2 to 6 members).",
    ],
    guardrail:
      "Postgres check constraints strictly enforce 2 ≤ min ≤ max ≤ 6 for team events and 1 for individual events.",
  },
  {
    id: 2,
    code: "02",
    shortTitle: "Import Roster",
    title: "Import Participants Once (Zero Duplicates)",
    access: "superior",
    badge: "Superior only",
    portalPath: "Event → Import Excel (or Import from Vault)",
    summary:
      "Upload a .xlsx or .csv registration sheet once—or pull a saved sheet directly from the confidential Files Vault.",
    subSteps: [
      "Click Download template if you need the starter headers (reg_no, full_name, department; optional year_of_study, email, phone, team_name).",
      "Upload the file or select a sheet under Import from Vault.",
      "Review the live validation preview (catches missing columns, invalid rows, and duplicate reg_no entries) and click Commit to upsert in one atomic transaction.",
    ],
    guardrail:
      "Students are stored once globally by reg_no and departments are automatically normalized (e.g., CSE → Computer Science and Engineering) so analytics never split.",
  },
  {
    id: 3,
    code: "03",
    shortTitle: "Volunteers & Teams",
    title: "Assign Event Volunteers & Form Teams",
    access: "superior",
    badge: "Superior only",
    portalPath: "Event → Volunteers & Event → Teams",
    summary:
      "Grant attendance permissions only to the club Members actually volunteering at that event, and organize teams for team-based events.",
    subSteps: [
      "Open the Volunteers tab, select a club Member from the dropdown, keep Allow attendance checked, and click + Add volunteer. You can revoke attendance access anytime with one click.",
      "For team-based events, open the Teams tab to assign unassigned participants into named teams (TeamK, TeamL, etc.) and verify every team meets the 2–6 size limit.",
      "Assigned events automatically appear on each volunteer's Members directory card as Volunteered in N event(s).",
    ],
    guardrail:
      "Only Superiors can add or revoke event volunteers. Members who aren't granted Allow attendance for an event cannot mark attendance on it.",
  },
  {
    id: 4,
    code: "04",
    shortTitle: "Take Attendance",
    title: "Take Session-Based Attendance (Phone-First)",
    access: "both",
    badge: "Superior & Permitted Members",
    portalPath: "Event → Attendance",
    summary:
      "Track attendance across one or multiple sessions (Session 1, Session 2, …) for individuals or entire teams in one tap.",
    subSteps: [
      "(Superior) Add one or more sessions under Attendance sessions (e.g., Session 1, Session 2), or use Overall (Event).",
      "(Superior or Permitted Member) Search a student's reg_no and tap the 48px Mark present button—or on team events, use Bulk mark team present to check in an entire team at once.",
      "Every mark and undo is written to the Attendance Audit Log with actor and timestamp. Members can only undo their own same-day markings; Superiors can override anytime.",
    ],
    guardrail:
      "Marking a participant present in any session automatically syncs to overall event attendance and unlocks marks eligibility. Attendance cannot be unmarked once marks are recorded.",
  },
  {
    id: 5,
    code: "05",
    shortTitle: "Multi-Round Marks",
    title: "Enter Multi-Round Marks & Sort Rankings",
    access: "superior",
    badge: "Superior only",
    portalPath: "Event → Marks (or Event → Teams for team split)",
    summary:
      "Create unlimited scoring rounds, enter scores side-by-side in the All Rounds Matrix, and sort participants ascending or descending.",
    subSteps: [
      "Click + Add round to add rounds with custom max marks (e.g., Round 1 / 100, Round 2 / 100)—or use Base marks (Single score) for single-score events.",
      "Switch to All Rounds (Matrix) to enter scores side-by-side and batch-save, or filter by Eligible (any session / team), department, and Marks: High → Low / Low → High.",
      "On team events, open Teams to inspect each team's combined total, average per member, and individual round scores side by side.",
    ],
    guardrail:
      "Any-Session & Team Eligibility Rule — anyone present in any session (or any teammate in a team where at least one member attended a session) is automatically eligible for marks, while absent teammates remain accurately marked absent in attendance analytics.",
  },
  {
    id: 6,
    code: "06",
    shortTitle: "Files & Exports",
    title: "Archive Confidential Files & Export Reports",
    access: "superior",
    badge: "Superior only",
    portalPath: "Files, Event → Dashboard, & Dashboard",
    summary:
      "Keep permission letters private in the Superior Vault and export clean, verified Excel workbooks after wrap-up.",
    subSteps: [
      "Open Files (Superior Vault) to upload, rename, or link confidential OD permission letters (PDF) and participant/marks spreadsheets stored on Google Drive.",
      "Open Event → Dashboard or the global Dashboard to review live turnout, Repeat participants (counted strictly by actual attendance across 2+ events), average multi-round marks, and department participation splits.",
      "Click Export event report (.xlsx) (includes Team and per-round columns) or Export overall report in one click.",
    ],
    guardrail:
      "All /files routes, Google Drive downloads, marks tables, and Excel report exports are locked to Superiors at both the API and Postgres RLS layers.",
  },
] as const;

const PERMISSION_ROWS = [
  {
    capability: "Create / edit / archive events (Individual & Team 2–6)",
    superior: "Full access",
    member: "View only",
  },
  {
    capability: "Import .xlsx / .csv rosters & Vault sheets",
    superior: "Full access",
    member: "Locked",
  },
  {
    capability: "Assign event volunteers & toggle Allow attendance",
    superior: "Full access",
    member: "Locked",
  },
  {
    capability: "Create sessions & mark individual / bulk team attendance",
    superior: "All events",
    member: "Assigned events with permission",
  },
  {
    capability: "Undo attendance markings",
    superior: "Anytime (override)",
    member: "Own marks, same day only",
  },
  {
    capability: "Manage teams, add rounds & grade multi-round marks",
    superior: "Full access",
    member: "Locked (RLS)",
  },
  {
    capability: "Confidential Files Vault (PDFs & sheets)",
    superior: "Full access",
    member: "Locked (RLS)",
  },
  {
    capability: "Dashboards & .xlsx report exports",
    superior: "Full access",
    member: "View only",
  },
  {
    capability: "Club Members directory & reg_no Participant History",
    superior: "Full access",
    member: "Full access",
  },
] as const;

const PREVIEW_DATA = {
  superior: {
    badge: "Superior Workspace",
    headline:
      "Full control over AWS Club events, sessions, teams, marks, files, and reports",
    metrics: [
      { label: "Student key", value: "reg_no" },
      { label: "Duplicate rows", value: "0" },
      { label: "Marks & Vault", value: "Superior only" },
    ],
    items: [
      {
        title: "Cloud Practitioner Jam",
        meta: "Individual · Multi-Round Matrix with live total & rank sorting",
        tag: "Batch save",
      },
      {
        title: "Serverless Workshop",
        meta: "Team (2–5) · 2 Sessions with bulk team check-in & analytics",
        tag: "Session synced",
      },
      {
        title: "AWS Builder Lab",
        meta: "Confidential Files Vault & one-click .xlsx report export",
        tag: "RLS verified",
      },
    ],
  },
  member: {
    badge: "Member Volunteer Desk",
    headline:
      "Fast phone check-in and directory access on Superior-assigned events",
    metrics: [
      { label: "Search key", value: "reg_no" },
      { label: "Tap target", value: "48px" },
      { label: "Audit trail", value: "Immutable" },
    ],
    items: [
      {
        title: "Cloud Practitioner Jam",
        meta: "Search registrations and mark presence on mobile (when assigned)",
        tag: "Audit logged",
      },
      {
        title: "Serverless Workshop",
        meta: "Bulk mark assigned teams & verify student event history",
        tag: "Zero duplicates",
      },
      {
        title: "AWS Builder Lab",
        meta: "Marks and private Files Vault remain locked by Postgres RLS",
        tag: "RLS verified",
      },
    ],
  },
} as const;

const FAQ_ITEMS = [
  {
    q: "Who can mark attendance at an event?",
    a: "Superiors can mark attendance on any event. Club Members can mark attendance only after a Superior adds them in the event's Volunteers tab with Allow attendance enabled.",
  },
  {
    q: "How does marks eligibility work with multiple sessions and teams?",
    a: "Any participant marked present in any session is eligible for marks. In team-based events, if at least one teammate attends any session, the entire team is eligible for marks—without falsely marking absent teammates as present in attendance stats.",
  },
  {
    q: "What happens if the same student appears twice in an Excel import?",
    a: "ClubSpot keys every participant globally by reg_no, normalizes department names automatically, previews exceptions before commit, and upserts in a single atomic transaction so duplicate rows are never created.",
  },
  {
    q: "How do new Superiors or Members get an account?",
    a: "Public registration is disabled to keep club data private. Ask an existing Superior to create your @klu.ac.in account from Member Accounts & Permissions.",
  },
] as const;

const NAV_LINKS = [
  { href: "#walkthrough", label: "Walkthrough" },
  { href: "#roles", label: "Roles & Access" },
  { href: "#preview", label: "Preview" },
  { href: "#faq", label: "Rules & FAQ" },
] as const;

function StepMockup({ stepId }: { stepId: number }) {
  switch (stepId) {
    case 1:
      return (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
              Create Event Preview
            </span>
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-[var(--warning-bg)] text-[var(--warning-text)] border border-[var(--warning-border)]">
              Ongoing
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-full border border-[var(--border-subtle)] text-[var(--text-muted)]">
              Individual
            </span>
            <span className="px-2.5 py-1 rounded-full border border-[var(--accent-border)] bg-[var(--accent-surface)] text-[var(--accent-text)] font-medium">
              Team (2–6)
            </span>
            <span className="ml-auto font-mono text-[var(--text-secondary)]">
              Venue: TIFAC Core
            </span>
          </div>
        </div>
      );
    case 2:
      return (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] p-4 flex flex-wrap items-center gap-2.5 text-xs">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--success-bg)] text-[var(--success-text)] border border-[var(--success-border)] font-mono">
            <Check size={12} weight="bold" aria-hidden="true" />
            Required columns: PASS
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--accent-surface)] text-[var(--accent-text)] border border-[var(--accent-border)] font-mono">
            Departments: Normalized
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-[var(--border-subtle)] text-[var(--text-secondary)] font-mono">
            Duplicates merged: 0 dupes
          </span>
        </div>
      );
    case 3:
      return (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] p-4 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[var(--text-primary)] font-medium">
              Volunteer Access · <span className="text-[var(--text-secondary)] font-normal">Can mark attendance</span>
            </span>
            <span className="px-2.5 py-1 rounded-full border border-[var(--border-strong)] text-[var(--text-secondary)]">
              Revoke
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
            <span className="font-mono text-[var(--text-primary)]">TeamK</span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--success-bg)] text-[var(--success-text)] border border-[var(--success-border)] font-mono">
              4 / 2–5 members · Valid
            </span>
          </div>
        </div>
      );
    case 4:
      return (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="px-2.5 py-1 rounded-full border border-[var(--border-subtle)] text-[var(--text-muted)]">
              Overall
            </span>
            <span className="px-2.5 py-1 rounded-full border border-[var(--accent-border)] bg-[var(--accent-surface)] text-[var(--accent-text)] font-medium">
              Session 1
            </span>
            <span className="px-2.5 py-1 rounded-full border border-[var(--border-subtle)] text-[var(--text-muted)]">
              Session 2
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
            <div className="font-mono text-[var(--text-primary)]">
              KARE2026001 <span className="text-[var(--text-muted)]">·</span>{" "}
              <span className="font-sans font-medium">Aarav Kumar</span>
            </div>
            <span className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-full bg-[var(--success-cta)] text-white font-semibold">
              <CheckCircle size={15} weight="bold" aria-hidden="true" />
              Present
            </span>
          </div>
        </div>
      );
    case 5:
      return (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="space-y-0.5">
            <p className="font-medium text-[var(--text-primary)]">Aarav Kumar</p>
            <p className="font-mono text-[var(--text-secondary)] tabular-nums">
              R1: 98 · R2: 92 · Total: 190 / 200
            </p>
          </div>
          <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[var(--success-bg)] text-[var(--success-text)] border border-[var(--success-border)] font-medium">
            Session present
          </span>
        </div>
      );
    default:
      return (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="space-y-0.5">
            <p className="font-mono text-[var(--text-primary)] tabular-nums">
              Average marks: 190 / 200
            </p>
            <p className="text-[var(--text-secondary)]">
              Team + Round columns included
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--accent-cta)] text-[var(--accent-fg)] font-semibold">
            <FileXls size={15} weight="bold" aria-hidden="true" />
            Export event report (.xlsx)
          </span>
        </div>
      );
  }
}

export function MainLandingClient({
  signedInRole,
  signedInName,
}: MainLandingClientProps) {
  const [roleFilter, setRoleFilter] = React.useState<RoleFilter>("all");
  const [activeStepId, setActiveStepId] = React.useState<number>(1);
  const [previewRole, setPreviewRole] = React.useState<"superior" | "member">(
    "superior"
  );
  const [openFaqIndex, setOpenFaqIndex] = React.useState<number | null>(0);
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);

  const portalHref = signedInRole ? getRoleHome(signedInRole) : "/login";
  const isElevatedSession = signedInRole
    ? isSuperiorOrAbove(signedInRole)
    : false;
  const primaryCtaLabel = signedInRole
    ? isElevatedSession
      ? "Open Dashboard"
      : "Open Club Events"
    : "Sign in";

  const firstName = signedInName?.trim().split(/\s+/)[0] || null;

  const visibleSteps = React.useMemo(() => {
    if (roleFilter === "member") {
      return WALKTHROUGH_STEPS.filter((s) => s.access === "both");
    }
    return WALKTHROUGH_STEPS;
  }, [roleFilter]);

  const activeStep: WalkthroughStep = React.useMemo(() => {
    return (
      visibleSteps.find((s) => s.id === activeStepId) ??
      visibleSteps[0] ??
      WALKTHROUGH_STEPS[0]
    );
  }, [visibleSteps, activeStepId]);

  const activeIndex = visibleSteps.findIndex((s) => s.id === activeStep.id);
  const isFirstVisible = activeIndex <= 0;
  const isLastVisible = activeIndex >= visibleSteps.length - 1;
  const progressPercent =
    visibleSteps.length > 0
      ? Math.round(((activeIndex + 1) / visibleSteps.length) * 100)
      : 100;

  function handleRoleFilterChange(next: RoleFilter) {
    setRoleFilter(next);
    if (next === "member") {
      const stillVisible = WALKTHROUGH_STEPS.some(
        (s) => s.id === activeStepId && s.access === "both"
      );
      if (!stillVisible) {
        setActiveStepId(4);
      }
    }
  }

  function handleJumpToGuide(role: "superior" | "member") {
    setRoleFilter(role);
    setActiveStepId(role === "member" ? 4 : 1);
    const el = document.getElementById("walkthrough");
    el?.scrollIntoView({ behavior: "smooth" });
  }

  function handleTablistKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (visibleSteps.length <= 1) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      const next = visibleSteps[(activeIndex + 1) % visibleSteps.length];
      if (next) setActiveStepId(next.id);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const prev =
        visibleSteps[
          (activeIndex - 1 + visibleSteps.length) % visibleSteps.length
        ];
      if (prev) setActiveStepId(prev.id);
    }
  }

  const activePreview = PREVIEW_DATA[previewRole];

  return (
    <div className="min-h-screen overflow-x-clip bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Sticky Translucent Header */}
      <header className="sticky top-0 z-40 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/95 sm:bg-[var(--bg-canvas)]/85 sm:backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <BrandLockup />

          <nav
            aria-label="Primary sections"
            className="hidden md:flex items-center gap-6"
          >
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors motion-reduce:transition-none rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            <ThemeSwitcher />

            <Link
              href={portalHref}
              className="hidden sm:inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[var(--accent-cta)] px-5 text-sm font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-primary-hover)] transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-canvas)]"
            >
              <span>{primaryCtaLabel}</span>
              <ArrowRight size={15} weight="bold" aria-hidden="true" />
            </Link>

            <button
              type="button"
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="inline-flex md:hidden min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
            >
              {mobileMenuOpen ? (
                <X size={20} weight="bold" aria-hidden="true" />
              ) : (
                <List size={20} weight="bold" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen ? (
          <nav
            aria-label="Mobile sections"
            className="md:hidden border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-4 space-y-2"
          >
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-[44px] items-center rounded-xl px-3 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)]"
              >
                {link.label}
              </a>
            ))}
            <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-col gap-2">
              <Link
                href={portalHref}
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-[var(--accent-cta)] px-5 text-sm font-semibold text-[var(--accent-fg)]"
              >
                <span>{primaryCtaLabel}</span>
                <ArrowRight size={15} weight="bold" aria-hidden="true" />
              </Link>
              {signedInRole ? (
                <Link
                  href="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[var(--border-strong)] px-4 text-sm font-medium text-[var(--text-primary)]"
                >
                  Switch account
                </Link>
              ) : null}
            </div>
          </nav>
        ) : null}
      </header>

      <main id="main-content" className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        {/* HERO SECTION */}
        <section className="py-16 sm:py-20 lg:py-24 space-y-10">
          <div className="max-w-3xl space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[var(--accent-border)] bg-[var(--accent-surface)] font-mono text-[12px] tracking-[0.04em] text-[var(--accent-text)]">
              <span className="w-[6px] h-[6px] rounded-full bg-[#FF9900]" />
              AWS Club Portal
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-[-0.03em] leading-[1.08] text-[var(--text-primary)]">
              Build events, track builders, run the club in one place.
            </h1>

            <p className="text-base sm:text-lg leading-relaxed text-[var(--text-secondary)] max-w-2xl">
              The private AWS Student Builder Group portal for{" "}
              <strong className="font-semibold text-[var(--text-primary)]">
                Superiors
              </strong>{" "}
              and{" "}
              <strong className="font-semibold text-[var(--text-primary)]">
                Members
              </strong>
              —keyed by{" "}
              <code className="font-mono text-[0.9em] px-1.5 py-0.5 rounded bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-[var(--text-primary)]">
                reg_no
              </code>
              , structured around sessions and teams, and enforced by Postgres
              Row-Level Security.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a
                href="#walkthrough"
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-[var(--accent-cta)] px-6 text-sm font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-primary-hover)] transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-canvas)]"
              >
                <span>Start Step-by-Step Guide</span>
                <ArrowRight size={16} weight="bold" aria-hidden="true" />
              </a>

              <Link
                href={portalHref}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-6 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-canvas)]"
              >
                <span>
                  {signedInRole
                    ? firstName
                      ? `Open Workspace (${firstName})`
                      : "Open Workspace"
                    : "Sign in to Portal"}
                </span>
              </Link>

              {signedInRole ? (
                <Link
                  href="/login"
                  className="inline-flex min-h-[44px] items-center px-3 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] rounded-md"
                >
                  Switch account
                </Link>
              ) : null}
            </div>
          </div>

          {/* Quick Role Jump Strip */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 flex flex-col sm:flex-row sm:items-center gap-3">
            <span className="font-mono text-xs uppercase tracking-wider text-[var(--text-muted)] shrink-0">
              Choose your guide:
            </span>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => handleJumpToGuide("superior")}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[var(--accent-border)] bg-[var(--accent-surface)] px-4 text-sm font-medium text-[var(--accent-text)] hover:brightness-110 transition motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
              >
                <ShieldCheck size={16} weight="bold" aria-hidden="true" />
                <span>I&apos;m a Superior (Full 6-Step Guide)</span>
                <ArrowRight size={14} weight="bold" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => handleJumpToGuide("member")}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface-2)] px-4 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-3)] transition motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
              >
                <UserCircle size={16} weight="bold" aria-hidden="true" />
                <span>
                  I&apos;m a Member Volunteer (Check-In &amp; Directory Guide)
                </span>
                <ArrowRight size={14} weight="bold" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* 3 Compact Capability Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-2">
              <UsersThree
                size={20}
                weight="bold"
                className="text-[var(--accent-text)]"
                aria-hidden="true"
              />
              <h2 className="title-4 text-[var(--text-primary)]">
                Reg No Keyed
              </h2>
              <p className="body-6 text-[var(--text-secondary)]">
                0 duplicate student rows across imports
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-2">
              <CalendarPlus
                size={20}
                weight="bold"
                className="text-[var(--accent-text)]"
                aria-hidden="true"
              />
              <h2 className="title-4 text-[var(--text-primary)]">
                Session &amp; Team Ready
              </h2>
              <p className="body-6 text-[var(--text-secondary)]">
                Individual or 2–6 teams · 48px mobile check-in
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-2">
              <LockKey
                size={20}
                weight="bold"
                className="text-[var(--accent-text)]"
                aria-hidden="true"
              />
              <h2 className="title-4 text-[var(--text-primary)]">
                Postgres RLS Enforced
              </h2>
              <p className="body-6 text-[var(--text-secondary)]">
                Marks &amp; Files Vault locked to Superiors
              </p>
            </div>
          </div>
        </section>

        {/* / 01 STEP-BY-STEP WALKTHROUGH */}
        <section
          id="walkthrough"
          className="cv-auto py-16 border-t border-[var(--border-subtle)] space-y-8"
        >
          <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-5">
            <div className="space-y-2">
              <p className="kicker-index">/ 01 STEP-BY-STEP WALKTHROUGH</p>
              <h2 className="heading-3 text-[var(--text-primary)]">
                How to run an event from setup to export
              </h2>
            </div>

            <div
              role="tablist"
              aria-label="Filter walkthrough by role"
              className="inline-flex flex-wrap items-center p-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] self-start"
            >
              {(
                [
                  { id: "all", label: "All Steps (6)" },
                  { id: "superior", label: "Superior (6)" },
                  { id: "member", label: "Member (1)" },
                ] as const
              ).map((tab) => {
                const selected = roleFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => handleRoleFilterChange(tab.id)}
                    className={[
                      "min-h-[40px] px-4 rounded-full text-xs sm:text-sm font-medium transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]",
                      selected
                        ? "bg-[var(--bg-elevated)] border border-[var(--border-strong)] shadow-sm text-[var(--text-primary)]"
                        : "border border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]",
                    ].join(" ")}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {roleFilter === "member" ? (
            <div className="rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-surface)] p-4 text-sm text-[var(--text-primary)]">
              As a <strong className="font-semibold">Member</strong> volunteer,
              you have access to: (1) Events where a Superior grants you{" "}
              <code className="font-mono text-[0.9em] px-1 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                Allow attendance
              </code>
              , (2) the Club Members directory showing Volunteered Events, and
              (3) Participant History lookup by{" "}
              <code className="font-mono text-[0.9em] px-1 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                reg_no
              </code>
              .
            </div>
          ) : null}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Step Rail */}
            <div
              role="tablist"
              aria-label="Walkthrough steps"
              onKeyDown={handleTablistKeyDown}
              className="lg:col-span-4 flex lg:flex-col gap-2 overflow-x-auto pb-2 lg:pb-0"
            >
              {visibleSteps.map((step) => {
                const selected = step.id === activeStep.id;
                return (
                  <button
                    key={step.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveStepId(step.id)}
                    className={[
                      "shrink-0 lg:w-full min-h-[48px] flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]",
                      selected
                        ? "border-[var(--accent-border)] bg-[var(--accent-surface)] text-[var(--text-primary)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]",
                    ].join(" ")}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={[
                          "font-mono text-xs font-semibold px-2 py-0.5 rounded-md",
                          selected
                            ? "bg-[var(--accent-cta)] text-[var(--accent-fg)]"
                            : "bg-[var(--bg-surface-2)] text-[var(--text-muted)]",
                        ].join(" ")}
                      >
                        {step.code}
                      </span>
                      <span className="text-sm font-medium whitespace-nowrap lg:truncate">
                        {step.shortTitle}
                      </span>
                    </div>
                    <span className="hidden xl:inline-flex text-[11px] font-mono text-[var(--text-muted)] shrink-0">
                      {step.access === "both" ? "Shared" : "Superior"}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Active Step Detail Card */}
            <div className="lg:col-span-8 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div className="space-y-6">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono text-xs font-semibold px-2.5 py-1 rounded-full bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-[var(--text-primary)]">
                    Step {activeStep.code}
                  </span>
                  <span
                    className={[
                      "inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium border",
                      activeStep.access === "both"
                        ? "bg-[var(--success-bg)] text-[var(--success-text)] border-[var(--success-border)]"
                        : "bg-[var(--accent-surface)] text-[var(--accent-text)] border-[var(--accent-border)]",
                    ].join(" ")}
                  >
                    {activeStep.badge}
                  </span>
                  <span className="font-mono text-xs text-[var(--text-muted)]">
                    {activeStep.portalPath}
                  </span>
                </div>

                <div className="space-y-2">
                  <h3 className="heading-5 text-[var(--text-primary)]">
                    {activeStep.title}
                  </h3>
                  <p className="body-6 text-[var(--text-secondary)]">
                    {activeStep.summary}
                  </p>
                </div>

                <ol className="space-y-3">
                  {activeStep.subSteps.map((line, idx) => (
                    <li
                      key={line}
                      className="flex items-start gap-3 text-sm leading-relaxed text-[var(--text-primary)]"
                    >
                      <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface-2)] font-mono text-xs text-[var(--text-secondary)]">
                        {idx + 1}
                      </span>
                      <span>{line}</span>
                    </li>
                  ))}
                </ol>

                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/50 p-4 flex items-start gap-3">
                  <ShieldCheck
                    size={18}
                    weight="bold"
                    className="mt-0.5 shrink-0 text-[var(--accent-text)]"
                    aria-hidden="true"
                  />
                  <p className="text-xs sm:text-sm leading-relaxed text-[var(--text-secondary)]">
                    <strong className="font-semibold text-[var(--text-primary)]">
                      Built-in guardrail:{" "}
                    </strong>
                    {activeStep.guardrail}
                  </p>
                </div>

                <StepMockup stepId={activeStep.id} />
              </div>

              {/* Bottom Stepper Controls */}
              <div className="pt-5 border-t border-[var(--border-subtle)] space-y-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between font-mono text-xs text-[var(--text-muted)]">
                    <span>
                      Step {activeIndex + 1} of {visibleSteps.length}
                    </span>
                    <span>{progressPercent}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[var(--bg-surface-2)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#FF9900] transition-all duration-300 motion-reduce:transition-none"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    disabled={isFirstVisible}
                    onClick={() => {
                      const prev = visibleSteps[activeIndex - 1];
                      if (prev) setActiveStepId(prev.id);
                    }}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[var(--border-strong)] px-4 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                  >
                    <ArrowLeft size={15} weight="bold" aria-hidden="true" />
                    <span>Previous step</span>
                  </button>

                  {isLastVisible ? (
                    <Link
                      href={portalHref}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--accent-cta)] px-5 text-sm font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-primary-hover)] transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                    >
                      <span>
                        {signedInRole ? "Open workspace" : "Sign in to start"}
                      </span>
                      <ArrowRight size={15} weight="bold" aria-hidden="true" />
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        const next = visibleSteps[activeIndex + 1];
                        if (next) setActiveStepId(next.id);
                      }}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--accent-cta)] px-5 text-sm font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-primary-hover)] transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                    >
                      <span>Next step</span>
                      <ArrowRight size={15} weight="bold" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* / 02 ACCESS MODEL */}
        <section
          id="roles"
          className="cv-auto py-16 border-t border-[var(--border-subtle)] space-y-8"
        >
          <div className="space-y-2">
            <p className="kicker-index">/ 02 ACCESS MODEL</p>
            <h2 className="heading-3 text-[var(--text-primary)]">
              Two club roles, enforced in Postgres
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-[var(--accent-border)] bg-[var(--bg-surface)] p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="heading-6 text-[var(--text-primary)]">
                  Superior
                </h3>
                <span className="font-mono text-xs px-2.5 py-1 rounded-full bg-[var(--accent-surface)] text-[var(--accent-text)] border border-[var(--accent-border)]">
                  Office Bearer / Faculty
                </span>
              </div>
              <p className="body-6 text-[var(--text-secondary)]">
                Full operational ownership across events, volunteers, scoring
                rounds, confidential letters, and club-wide reports.
              </p>
              <ul className="space-y-2 text-sm text-[var(--text-primary)]">
                <li className="flex items-start gap-2">
                  <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Create Individual &amp; Team (2–6) events</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Import rosters directly or from the Files Vault</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Assign event volunteers &amp; toggle Allow attendance</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Grade multi-round marks &amp; manage teams</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Export .xlsx event &amp; overall analytics reports</span>
                </li>
              </ul>
            </div>

            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="heading-6 text-[var(--text-primary)]">Member</h3>
                <span className="font-mono text-xs px-2.5 py-1 rounded-full bg-[var(--bg-surface-2)] text-[var(--text-secondary)] border border-[var(--border-subtle)]">
                  Club Volunteer
                </span>
              </div>
              <p className="body-6 text-[var(--text-secondary)]">
                Focused event-day desk for fast phone check-in and student
                lookup—without exposing marks or private club letters.
              </p>
              <ul className="space-y-2 text-sm text-[var(--text-primary)]">
                <li className="flex items-start gap-2">
                  <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-[var(--success-text)]" aria-hidden="true" />
                  <span>Volunteered Events shown automatically on profile</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-[var(--success-text)]" aria-hidden="true" />
                  <span>Attendance enabled only on Superior-assigned events</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-[var(--success-text)]" aria-hidden="true" />
                  <span>Undo own attendance marks on the same day</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-[var(--success-text)]" aria-hidden="true" />
                  <span>Look up Club Members &amp; Participant History by reg_no</span>
                </li>
                <li className="flex items-start gap-2">
                  <LockKey size={16} weight="bold" className="mt-0.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                  <span>Marks &amp; Files Vault strictly locked by RLS</span>
                </li>
              </ul>
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[560px]">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-2)]">
                    <th className="py-3.5 px-5 caption-3 text-[var(--text-secondary)]">
                      Capability
                    </th>
                    <th className="py-3.5 px-5 caption-3 text-[var(--accent-text)]">
                      Superior
                    </th>
                    <th className="py-3.5 px-5 caption-3 text-[var(--text-secondary)]">
                      Member
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                  {PERMISSION_ROWS.map((row) => (
                    <tr key={row.capability}>
                      <td className="py-3 px-5 text-[var(--text-primary)]">
                        {row.capability}
                      </td>
                      <td className="py-3 px-5 font-medium text-[var(--text-primary)]">
                        {row.superior}
                      </td>
                      <td className="py-3 px-5 text-[var(--text-secondary)]">
                        {row.member}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* / 03 WORKSPACE PREVIEW */}
        <section
          id="preview"
          className="cv-auto py-16 border-t border-[var(--border-subtle)] space-y-8"
        >
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
            <div className="space-y-2">
              <p className="kicker-index">/ 03 WORKSPACE PREVIEW</p>
              <h2 className="heading-3 text-[var(--text-primary)]">
                See what each role sees
              </h2>
            </div>

            <div
              role="tablist"
              aria-label="Preview workspace role"
              className="inline-flex items-center p-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] self-start"
            >
              <button
                type="button"
                role="tab"
                aria-selected={previewRole === "superior"}
                onClick={() => setPreviewRole("superior")}
                className={[
                  "min-h-[40px] px-4 rounded-full text-xs sm:text-sm font-medium transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]",
                  previewRole === "superior"
                    ? "bg-[var(--bg-elevated)] border border-[var(--border-strong)] shadow-sm text-[var(--text-primary)]"
                    : "border border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]",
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
                  "min-h-[40px] px-4 rounded-full text-xs sm:text-sm font-medium transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]",
                  previewRole === "member"
                    ? "bg-[var(--bg-elevated)] border border-[var(--border-strong)] shadow-sm text-[var(--text-primary)]"
                    : "border border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]",
                ].join(" ")}
              >
                Member view
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 sm:p-8 space-y-6">
            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-[var(--accent-border)] bg-[var(--accent-surface)] font-mono text-xs text-[var(--accent-text)]">
                {previewRole === "superior" ? (
                  <Trophy size={13} weight="bold" aria-hidden="true" />
                ) : (
                  <ChartBar size={13} weight="bold" aria-hidden="true" />
                )}
                {activePreview.badge}
              </span>
              <h3 className="heading-5 text-[var(--text-primary)]">
                {activePreview.headline}
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {activePreview.metrics.map((metric) => (
                <div
                  key={metric.label}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] p-4 space-y-1"
                >
                  <p className="caption-5 text-[var(--text-muted)]">
                    {metric.label}
                  </p>
                  <p className="font-mono text-lg font-semibold tabular-nums text-[var(--text-primary)]">
                    {metric.value}
                  </p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {activePreview.items.map((item) => (
                <div
                  key={item.title}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/40 p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <h4 className="title-4 text-[var(--text-primary)]">
                      {item.title}
                    </h4>
                    <p className="body-6 text-[var(--text-secondary)]">
                      {item.meta}
                    </p>
                  </div>
                  <span className="self-start font-mono text-[11px] px-2.5 py-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-secondary)]">
                    {item.tag}
                  </span>
                </div>
              ))}
            </div>

            <div className="pt-2 flex justify-end">
              <Link
                href={portalHref}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[var(--border-strong)] px-5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
              >
                <span>
                  {signedInRole ? primaryCtaLabel : "Sign in to explore"}
                </span>
                <ArrowRight size={15} weight="bold" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        {/* / 04 EVENT-DAY RULES & FAQ */}
        <section
          id="faq"
          className="cv-auto py-16 border-t border-[var(--border-subtle)] space-y-8"
        >
          <div className="space-y-2">
            <p className="kicker-index">/ 04 EVENT-DAY RULES &amp; FAQ</p>
            <h2 className="heading-3 text-[var(--text-primary)]">
              Quick answers before event day
            </h2>
          </div>

          <div className="space-y-3">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div
                  key={item.q}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden"
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() =>
                      setOpenFaqIndex((prev) => (prev === idx ? null : idx))
                    }
                    className="w-full min-h-[56px] flex items-center justify-between gap-4 px-5 py-4 text-left text-sm sm:text-base font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent-primary)]"
                  >
                    <span>{item.q}</span>
                    <CaretDown
                      size={18}
                      weight="bold"
                      aria-hidden="true"
                      className={[
                        "shrink-0 text-[var(--text-muted)] transition-transform motion-reduce:transition-none",
                        isOpen ? "rotate-180" : "",
                      ].join(" ")}
                    />
                  </button>
                  {isOpen ? (
                    <div className="px-5 pb-5 pt-1 text-sm leading-relaxed text-[var(--text-secondary)] border-t border-[var(--border-subtle)]">
                      {item.a}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="cv-auto border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/60">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6">
          <div className="space-y-2">
            <BrandLockup />
            <p className="caption-2 text-[var(--text-muted)]">
              Private portal for AWS Student Builder Group members.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-[var(--text-secondary)]">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="hover:text-[var(--text-primary)] transition-colors motion-reduce:transition-none"
              >
                {link.label}
              </a>
            ))}
            <Link
              href={portalHref}
              className="font-semibold text-[var(--accent-text)] hover:underline underline-offset-4"
            >
              {signedInRole ? primaryCtaLabel : "Sign in"}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
