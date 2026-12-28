"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  CalendarPlus,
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
import { createAmplifyBrowserClient } from "@/lib/aws/client";
import dynamic from "next/dynamic";

const HolographicMemberPass = dynamic(
  () =>
    import("@/components/home/HolographicMemberPass").then(
      (m) => m.HolographicMemberPass
    ),
  {
    ssr: false,
    loading: () => (
      <div
        aria-hidden="true"
        className="mx-auto w-full max-w-[360px] aspect-[1.586/1] rounded-[20px] border border-[var(--h-border-strong)] bg-[var(--h-bg-soft)] shadow-sm"
      />
    ),
  }
);
import {
  HomeAccordionItem,
  SectionReveal,
  SlidingTabs,
} from "@/components/home/HomeTransitions";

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
      "Upload a .xlsx or .csv registration sheet once, or pull a saved sheet directly from the confidential Files Vault.",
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
      "(Superior or Permitted Member) Search a student's reg_no and tap the 48px Mark present button, or on team events, use Bulk mark team present to check in an entire team at once.",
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
      "Click + Add round to add rounds with custom max marks (e.g., Session 1 / 100, Session 2 / 100).",
      "Switch to All Rounds (Matrix) to enter scores side-by-side and batch-save. ClubSpot automatically computes each student's average across scored rounds.",
      "On team events, open Teams to inspect each team's combined average, member scores, and individual round scores side by side.",
    ],
    guardrail:
      "Any-Session & Team Eligibility Rule: anyone present in any session (or any teammate in a team where at least one member attended a session) is automatically eligible for marks, while absent teammates remain accurately marked absent in attendance analytics.",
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
    a: "Any participant marked present in any session is eligible for marks. In team-based events, if at least one teammate attends any session, the entire team is eligible for marks without falsely marking absent teammates as present in attendance stats.",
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
  { href: "#permissions", label: "Permissions" },
  { href: "#preview", label: "Preview" },
  { href: "#faq", label: "Rules & FAQ" },
] as const;

function StepMockup({ stepId }: { stepId: number }) {
  switch (stepId) {
    case 1:
      return (
        <div className="rounded-xl bg-[var(--h-surface-soft)] p-4 flex flex-wrap items-center justify-between gap-3 text-xs border border-[var(--h-border)]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--h-muted)] mr-1">
              Create Event Preview
            </span>
            <span className="px-2.5 py-1 rounded-full bg-[var(--h-surface)] text-[var(--h-body)] border border-[var(--h-border)]">
              Individual
            </span>
            <span className="px-2.5 py-1 rounded-full bg-[var(--h-cta-bg)] text-white font-medium">
              Team (2–6)
            </span>
          </div>
          <span className="font-mono text-[var(--h-ink)] font-medium">
            Venue: TIFAC Core · Ongoing
          </span>
        </div>
      );
    case 2:
      return (
        <div className="rounded-xl bg-[var(--h-surface-soft)] p-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-mono border border-[var(--h-border)]">
          <span className="inline-flex items-center gap-1.5 text-[var(--h-emerald)] font-medium">
            <Check size={13} weight="bold" aria-hidden="true" />
            Required columns: PASS
          </span>
          <span className="text-[var(--h-accent-text)] font-medium">
            Departments: Normalized
          </span>
          <span className="text-[var(--h-body)]">Duplicates merged: 0 dupes</span>
        </div>
      );
    case 3:
      return (
        <div className="rounded-xl bg-[var(--h-surface-soft)] p-4 space-y-2.5 text-xs border border-[var(--h-border)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[var(--h-ink)] font-medium">
              Volunteer Access ·{" "}
              <span className="text-[var(--h-body)] font-normal">
                Can mark attendance
              </span>
            </span>
            <span className="px-2.5 py-1 rounded-full bg-[var(--h-surface)] border border-[var(--h-border-strong)] text-[var(--h-ink)] font-medium">
              Revoke
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[var(--h-border)]">
            <span className="font-mono text-[var(--h-ink)] font-medium">TeamK</span>
            <span className="font-mono text-[var(--h-emerald)] font-medium">
              4 / 2–5 members · Valid
            </span>
          </div>
        </div>
      );
    case 4:
      return (
        <div className="rounded-xl bg-[var(--h-surface-soft)] p-4 space-y-3 text-xs border border-[var(--h-border)]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="px-2.5 py-1 rounded-full bg-[var(--h-surface)] border border-[var(--h-border)] text-[var(--h-body)]">
              Overall
            </span>
            <span className="px-2.5 py-1 rounded-full bg-[var(--h-cta-bg)] text-white font-medium">
              Session 1
            </span>
            <span className="px-2.5 py-1 rounded-full bg-[var(--h-surface)] border border-[var(--h-border)] text-[var(--h-body)]">
              Session 2
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[var(--h-border)]">
            <div className="font-mono text-[var(--h-ink)]">
              KARE2026001 <span className="text-[var(--h-muted)]">·</span>{" "}
              <span className="font-sans font-semibold">Aarav Kumar</span>
            </div>
            <span className="inline-flex items-center gap-1.5 min-h-[34px] px-3.5 rounded-full bg-[var(--h-emerald-bg)] text-white font-semibold">
              <CheckCircle size={14} weight="bold" aria-hidden="true" />
              Present
            </span>
          </div>
        </div>
      );
    case 5:
      return (
        <div className="rounded-xl bg-[var(--h-surface-soft)] p-4 flex flex-wrap items-center justify-between gap-3 text-xs border border-[var(--h-border)]">
          <div className="space-y-0.5">
            <p className="font-semibold text-[var(--h-ink)]">Aarav Kumar</p>
            <p className="font-mono text-[var(--h-body)] tabular-nums">
              R1: 98 · R2: 92 · Total: 190 / 200
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 font-medium text-[var(--h-emerald)]">
            <CheckCircle size={14} weight="bold" aria-hidden="true" />
            Session present
          </span>
        </div>
      );
    default:
      return (
        <div className="rounded-xl bg-[var(--h-surface-soft)] p-4 flex flex-wrap items-center justify-between gap-3 text-xs border border-[var(--h-border)]">
          <div className="space-y-0.5">
            <p className="font-mono font-medium text-[var(--h-ink)] tabular-nums">
              Average marks: 190 / 200
            </p>
            <p className="text-[var(--h-body)]">Team + Round columns included</p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--h-cta-bg)] text-white font-semibold">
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
  const [mobileMenuClosing, setMobileMenuClosing] = React.useState(false);
  const menuCloseTimerRef = React.useRef<number | null>(null);
  const menuButtonRef = React.useRef<HTMLButtonElement | null>(null);

  // Passive touchstart listener so iOS Safari fires :active press states (39-button-press-and-hover.md)
  React.useEffect(() => {
    const noop = () => {};
    document.addEventListener("touchstart", noop, { passive: true });
    return () => {
      document.removeEventListener("touchstart", noop);
      if (menuCloseTimerRef.current) window.clearTimeout(menuCloseTimerRef.current);
    };
  }, []);

  const setMenuState = React.useCallback((open: boolean) => {
    if (menuCloseTimerRef.current) {
      window.clearTimeout(menuCloseTimerRef.current);
      menuCloseTimerRef.current = null;
    }
    if (open) {
      setMobileMenuClosing(false);
      setMobileMenuOpen(true);
    } else {
      setMobileMenuOpen(false);
      setMobileMenuClosing(true);
      const closeMs =
        parseFloat(
          getComputedStyle(document.documentElement).getPropertyValue(
            "--dropdown-close-dur"
          )
        ) || 150;
      menuCloseTimerRef.current = window.setTimeout(() => {
        setMobileMenuClosing(false);
        menuCloseTimerRef.current = null;
      }, closeMs);
    }
  }, []);

  // Lock page scroll and close on Escape while mobile menu is open
  React.useEffect(() => {
    if (!mobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuState(false);
        menuButtonRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileMenuOpen, setMenuState]);

  // Section 7: scroll-driven flatten for tilted dashboard frame (pure CSS transform)
  const previewWrapRef = React.useRef<HTMLDivElement | null>(null);
  const [previewProgress, setPreviewProgress] = React.useState(0.2);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    if (
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setPreviewProgress(1);
      return;
    }

    let raf = 0;
    const update = () => {
      raf = 0;
      const el = previewWrapRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      const raw = (vh * 0.94 - rect.top) / (vh * 0.58);
      setPreviewProgress(Math.max(0, Math.min(1, raw)));
    };

    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, []);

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
  const [switchingAccount, setSwitchingAccount] = React.useState(false);

  async function handleSwitchAccount() {
    setSwitchingAccount(true);
    try {
      await createAmplifyBrowserClient()
        .auth.signOut()
        .catch(() => undefined);
      await fetch("/api/auth/logout", {
        method: "POST",
        cache: "no-store",
      }).catch(() => undefined);
    } finally {
      window.location.replace("/login");
    }
  }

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
    document.getElementById("walkthrough")?.scrollIntoView({ behavior: "smooth" });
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
  const frameRotateX = (1 - previewProgress) * 13;
  const frameScale = 0.95 + previewProgress * 0.05;

  return (
    <div className="min-h-screen overflow-x-clip bg-[var(--h-bg)] text-[var(--h-body)]">
      {/* Dark dimmed overlay covering the entire page behind the open mobile menu */}
      <div
        aria-hidden="true"
        onClick={() => setMenuState(false)}
        style={{ backgroundColor: "var(--h-overlay)" }}
        className={[
          "md:hidden fixed inset-0 z-40 transition-opacity duration-200 motion-reduce:transition-none",
          mobileMenuOpen
            ? "opacity-100 pointer-events-auto"
            : "opacity-0 pointer-events-none",
        ].join(" ")}
      />

      {/* 1. NAVBAR: Frosted surface with ThemeSwitcher and clean slide-down mobile menu */}
      <header
        style={{ backgroundColor: "var(--h-header-bg)" }}
        className="sticky top-0 z-50 border-b border-[var(--h-border)] backdrop-blur-md"
      >
        <div className="mx-auto flex h-[72px] max-w-6xl items-center justify-between gap-3 sm:gap-4 px-4 sm:px-6 lg:px-8">
          <BrandLockup />

          <nav
            aria-label="Primary sections"
            className="hidden md:flex items-center gap-6"
          >
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="home-focus text-sm font-medium text-[var(--h-body)] hover:text-[var(--h-ink)] transition-colors rounded-md px-1 py-1 whitespace-nowrap"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            <ThemeSwitcher
              compact
              className="home-focus t-press !rounded-full !min-h-[44px] !min-w-[44px] sm:!min-h-[40px] sm:!min-w-0 sm:!px-3.5 !bg-[var(--h-bg-soft)] !border-[var(--h-border-strong)]"
            />

            <Link
              href={portalHref}
              className="home-btn-primary t-press home-focus hidden sm:inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold whitespace-nowrap"
            >
              <span>{primaryCtaLabel}</span>
              <ArrowRight size={15} weight="bold" aria-hidden="true" />
            </Link>

            <button
              ref={menuButtonRef}
              type="button"
              aria-label={
                mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"
              }
              aria-expanded={mobileMenuOpen}
              onClick={() => setMenuState(!mobileMenuOpen)}
              className="t-press t-press--icon home-focus inline-flex md:hidden min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[var(--h-border-strong)] bg-[var(--h-bg-soft)] text-[var(--h-ink)]"
            >
              {mobileMenuOpen ? (
                <X size={20} weight="bold" aria-hidden="true" />
              ) : (
                <List size={20} weight="bold" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Origin-aware dropdown mobile menu (solid opaque surface, soft shadow, above all content) */}
        <div
          className="md:hidden absolute left-0 right-0 top-[72px] z-50 px-4 pt-2 pointer-events-none"
          aria-hidden={!mobileMenuOpen}
        >
          <nav
            aria-label="Mobile sections"
            data-origin="top-right"
            style={{
              backgroundColor: "var(--h-surface)",
              boxShadow: "var(--home-shadow-menu)",
            }}
            className={[
              "t-dropdown rounded-2xl border border-[var(--h-border)] bg-[var(--h-surface)] p-3 space-y-1",
              mobileMenuOpen ? "is-open" : "",
              mobileMenuClosing ? "is-closing" : "",
            ].join(" ")}
          >
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                tabIndex={mobileMenuOpen ? 0 : -1}
                onClick={() => setMenuState(false)}
                className="home-focus flex min-h-[44px] items-center rounded-xl px-3 text-sm font-medium text-[var(--h-ink)] hover:bg-[var(--h-surface-hover)]"
              >
                {link.label}
              </a>
            ))}
            <div className="pt-2.5 mt-1 border-t border-[var(--h-border)] flex flex-col gap-2">
              <Link
                href={portalHref}
                tabIndex={mobileMenuOpen ? 0 : -1}
                onClick={() => setMenuState(false)}
                className="home-btn-primary t-press home-focus inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold"
              >
                <span>{primaryCtaLabel}</span>
                <ArrowRight size={15} weight="bold" aria-hidden="true" />
              </Link>
              {signedInRole ? (
                <button
                  type="button"
                  disabled={switchingAccount}
                  tabIndex={mobileMenuOpen ? 0 : -1}
                  onClick={() => {
                    setMenuState(false);
                    void handleSwitchAccount();
                  }}
                  className="t-press home-focus inline-flex min-h-[44px] w-full items-center justify-center rounded-full border border-[var(--h-border-strong)] px-4 text-sm font-medium text-[var(--h-ink)] hover:bg-[var(--h-surface-hover)] disabled:opacity-60"
                >
                  {switchingAccount ? "Signing out..." : "Switch account"}
                </button>
              ) : null}
            </div>
          </nav>
        </div>
      </header>

      <main id="main-content">
        {/* 2. HERO (warm wash in light, obsidian-orange wash in dark) */}
        <section
          id="hero"
          className="home-hero-backdrop border-b border-[var(--h-border)]"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-10 pb-14 sm:pt-16 sm:pb-20 lg:pt-20 lg:pb-24">
            <div className="grid grid-cols-1 lg:grid-cols-12 items-center gap-8 sm:gap-10 lg:gap-10">
              <div className="lg:col-span-7 space-y-5 sm:space-y-6">
                <p className="inline-flex items-center gap-2 font-mono text-[12px] font-semibold uppercase tracking-[0.08em] text-[var(--h-accent-text)]">
                  <span
                    className="h-[7px] w-[7px] rounded-full bg-[var(--h-accent)]"
                    aria-hidden="true"
                  />
                  AWS Club Portal
                </p>

                <h1 className="home-display text-[2.25rem] sm:text-5xl lg:text-[3.5rem] font-bold tracking-[-0.03em] leading-[1.06] text-[var(--h-ink)]">
                  Build events, track builders, run the club in one place.
                </h1>

                <p className="text-base sm:text-lg leading-relaxed text-[var(--h-body)] max-w-xl">
                  The private AWS Student Builder Group portal for{" "}
                  <strong className="font-semibold text-[var(--h-ink)]">
                    Superiors
                  </strong>{" "}
                  and{" "}
                  <strong className="font-semibold text-[var(--h-ink)]">
                    Members
                  </strong>
                  , keyed by{" "}
                  <code className="font-mono text-[0.9em] px-1.5 py-0.5 rounded-md bg-[var(--h-code-bg-hero)] border border-[var(--h-border-strong)] text-[var(--h-accent-text)]">
                    reg_no
                  </code>
                  , structured around sessions and teams, and enforced by Postgres
                  Row-Level Security.
                </p>

                {/* Full-width stacked buttons on mobile, inline on sm+ */}
                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-1">
                  <a
                    href="#walkthrough"
                    className="home-btn-primary t-press home-focus inline-flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-full px-6 text-sm font-semibold"
                  >
                    <span>Start Step-by-Step Guide</span>
                    <ArrowRight size={16} weight="bold" aria-hidden="true" />
                  </a>

                  <Link
                    href={portalHref}
                    style={{ boxShadow: "var(--home-shadow-secondary)" }}
                    className="t-press home-focus inline-flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-full border border-[var(--h-border-strong)] bg-[var(--h-surface)] px-6 text-sm font-semibold text-[var(--h-ink)] hover:bg-[var(--h-surface-hover)] hover:border-[var(--h-border-highlight)]"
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
                    <button
                      type="button"
                      disabled={switchingAccount}
                      onClick={() => void handleSwitchAccount()}
                      className="home-focus inline-flex min-h-[44px] items-center justify-center sm:justify-start px-3 text-sm font-medium text-[var(--h-body)] hover:text-[var(--h-ink)] underline underline-offset-4 rounded-md disabled:opacity-60"
                    >
                      {switchingAccount ? "Signing out..." : "Switch account"}
                    </button>
                  ) : null}
                </div>

                {/* Single segmented control for guide options */}
                <div className="pt-2 space-y-2">
                  <span className="block font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--h-muted)]">
                    Choose your guide
                  </span>
                  <div
                    role="group"
                    aria-label="Choose your guide"
                    style={{ boxShadow: "var(--home-shadow-tabs)" }}
                    className="inline-flex w-full sm:w-auto rounded-full border border-[var(--h-border-strong)] bg-[var(--h-surface)] p-1"
                  >
                    <button
                      type="button"
                      onClick={() => handleJumpToGuide("superior")}
                      className={[
                        "home-focus flex-1 sm:flex-initial inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-full px-4 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap",
                        roleFilter === "superior"
                          ? "bg-[var(--h-cta-bg)] text-white"
                          : "text-[var(--h-accent-text)] hover:bg-[var(--h-surface-hover)]",
                      ].join(" ")}
                    >
                      <ShieldCheck size={15} weight="bold" aria-hidden="true" />
                      <span>Superior (6)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleJumpToGuide("member")}
                      className={[
                        "home-focus flex-1 sm:flex-initial inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-full px-4 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap",
                        roleFilter === "member"
                          ? "bg-[var(--h-cta-bg)] text-white"
                          : "text-[var(--h-ink)] hover:bg-[var(--h-surface-hover)]",
                      ].join(" ")}
                    >
                      <UserCircle size={15} weight="bold" aria-hidden="true" />
                      <span>Member</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* 3D Holographic Member Pass (tight gap on mobile) */}
              <div className="lg:col-span-5">
                <HolographicMemberPass />
              </div>
            </div>
          </div>
        </section>

        {/* 3. STATS: Raised 3D tiles with icons */}
        <section
          id="stats"
          aria-label="Key portal guarantees"
          className="bg-[var(--h-bg)] py-16 sm:py-24"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="home-stat-tile p-7 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--h-surface-tint)] border border-[var(--h-border-strong)] text-[var(--h-accent)]">
                    <UsersThree size={24} weight="bold" aria-hidden="true" />
                  </span>
                  <span className="font-mono text-3xl font-bold tracking-[-0.02em] text-[var(--h-ink)] tabular-nums">
                    0
                  </span>
                </div>
                <div className="space-y-1">
                  <h2 className="home-display text-lg font-bold text-[var(--h-ink)]">
                    Reg No Keyed
                  </h2>
                  <p className="text-sm leading-relaxed text-[var(--h-body)]">
                    0 duplicate student rows across imports
                  </p>
                </div>
              </div>

              <div className="home-stat-tile p-7 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--h-surface-tint)] border border-[var(--h-border-strong)] text-[var(--h-accent)]">
                    <CalendarPlus size={24} weight="bold" aria-hidden="true" />
                  </span>
                  <span className="font-mono text-3xl font-bold tracking-[-0.02em] text-[var(--h-ink)] tabular-nums">
                    48px
                  </span>
                </div>
                <div className="space-y-1">
                  <h2 className="home-display text-lg font-bold text-[var(--h-ink)]">
                    Session &amp; Team Ready
                  </h2>
                  <p className="text-sm leading-relaxed text-[var(--h-body)]">
                    Individual or 2–6 teams · 48px mobile check-in
                  </p>
                </div>
              </div>

              <div className="home-stat-tile p-7 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--h-surface-tint)] border border-[var(--h-border-strong)] text-[var(--h-accent)]">
                    <LockKey size={24} weight="bold" aria-hidden="true" />
                  </span>
                  <span className="font-mono text-3xl font-bold tracking-[-0.02em] text-[var(--h-ink)]">
                    RLS
                  </span>
                </div>
                <div className="space-y-1">
                  <h2 className="home-display text-lg font-bold text-[var(--h-ink)]">
                    Postgres RLS Enforced
                  </h2>
                  <p className="text-sm leading-relaxed text-[var(--h-body)]">
                    Marks &amp; Files Vault locked to Superiors
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 4. WALKTHROUGH: Sticky stacked cards (desktop), numbered timeline (mobile) */}
        <section
          id="walkthrough"
          className="scroll-mt-20 bg-[var(--h-bg-soft)] border-y border-[var(--h-border)] py-16 sm:py-24"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
              <SectionReveal
                eyebrow="Step-by-step walkthrough"
                heading="How to run an event from setup to export"
                className="max-w-2xl"
              />

              <SlidingTabs
                label="Filter walkthrough by role"
                value={roleFilter}
                onChange={handleRoleFilterChange}
                options={[
                  { id: "all", label: "All Steps (6)" },
                  { id: "superior", label: "Superior (6)" },
                  { id: "member", label: "Member (1)" },
                ]}
                className="self-start"
              />
            </div>

            {roleFilter === "member" ? (
              <div
                style={{ boxShadow: "var(--home-shadow-secondary)" }}
                className="rounded-2xl border border-[var(--h-border-highlight)] bg-[var(--h-surface)] px-5 py-4 text-sm text-[var(--h-ink)] leading-relaxed"
              >
                As a <strong className="font-semibold">Member</strong> volunteer,
                you have access to: (1) Events where a Superior grants you{" "}
                <code className="font-mono text-[0.9em] px-1.5 py-0.5 rounded bg-[var(--h-code-bg)] border border-[var(--h-border-strong)] text-[var(--h-accent-text)]">
                  Allow attendance
                </code>
                , (2) the Club Members directory showing Volunteered Events, and
                (3) Participant History lookup by{" "}
                <code className="font-mono text-[0.9em] px-1.5 py-0.5 rounded bg-[var(--h-code-bg)] border border-[var(--h-border-strong)] text-[var(--h-accent-text)]">
                  reg_no
                </code>
                .
              </div>
            ) : null}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Desktop sticky tab rail + mobile quick selector */}
              <div className="lg:col-span-4 lg:sticky lg:top-[104px] space-y-4">
                <div
                  role="tablist"
                  aria-label="Walkthrough steps"
                  onKeyDown={handleTablistKeyDown}
                  className="hidden lg:flex flex-col gap-2"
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
                        style={
                          selected
                            ? { boxShadow: "var(--home-shadow-step-active)" }
                            : undefined
                        }
                        className={[
                          "home-focus w-full min-h-[48px] flex items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-left transition-colors",
                          selected
                            ? "bg-[var(--h-surface)] border border-[var(--h-border-highlight)] text-[var(--h-ink)]"
                            : "border border-transparent text-[var(--h-body)] hover:bg-[var(--h-surface-translucent)] hover:text-[var(--h-ink)]",
                        ].join(" ")}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={[
                              "font-mono text-xs font-semibold tabular-nums px-2 py-0.5 rounded-md",
                              selected
                                ? "bg-[var(--h-cta-bg)] text-white"
                                : "bg-[var(--h-step-inactive-bg)] text-[var(--h-step-inactive-text)]",
                            ].join(" ")}
                          >
                            {step.code}
                          </span>
                          <span className="text-sm font-medium truncate">
                            {step.shortTitle}
                          </span>
                        </div>
                        <span className="hidden xl:inline text-[11px] font-mono text-[var(--h-muted)] shrink-0">
                          {step.access === "both" ? "Shared" : "Superior"}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Desktop stepper controls */}
                <div className="hidden lg:block pt-4 border-t border-[var(--h-border-strong)] space-y-3">
                  <div className="flex items-center justify-between font-mono text-xs text-[var(--h-muted)] tabular-nums">
                    <span>
                      Step {activeIndex + 1} of {visibleSteps.length}
                    </span>
                    <span>{progressPercent}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[var(--h-progress-track)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--h-accent)] transition-[width] duration-300"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      disabled={isFirstVisible}
                      onClick={() => {
                        const prev = visibleSteps[activeIndex - 1];
                        if (prev) setActiveStepId(prev.id);
                      }}
                      className="home-focus inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[var(--h-border-strong)] bg-[var(--h-surface)] px-3.5 text-xs font-semibold text-[var(--h-ink)] hover:bg-[var(--h-surface-hover)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      <ArrowLeft size={14} weight="bold" aria-hidden="true" />
                      <span>Previous step</span>
                    </button>

                    {isLastVisible ? (
                      <Link
                        href={portalHref}
                        className="home-btn-primary home-focus inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-4 text-xs font-semibold"
                      >
                        <span>
                          {signedInRole ? "Open workspace" : "Sign in to start"}
                        </span>
                        <ArrowRight size={14} weight="bold" aria-hidden="true" />
                      </Link>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          const next = visibleSteps[activeIndex + 1];
                          if (next) setActiveStepId(next.id);
                        }}
                        className="home-btn-primary home-focus inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-4 text-xs font-semibold"
                      >
                        <span>Next step</span>
                        <ArrowRight size={14} weight="bold" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Mobile vertical numbered timeline (< lg) */}
              <ol className="lg:hidden relative space-y-5 pl-11 before:absolute before:left-[17px] before:top-3 before:bottom-3 before:w-[2px] before:bg-[var(--h-timeline-line)]">
                {visibleSteps.map((step) => {
                  const isActive = step.id === activeStep.id;
                  return (
                    <li key={step.id} className="relative">
                      <button
                        type="button"
                        onClick={() => setActiveStepId(step.id)}
                        aria-expanded={isActive}
                        className={[
                          "home-focus absolute -left-11 top-2 flex h-9 w-9 items-center justify-center rounded-full font-mono text-xs font-bold tabular-nums border-2 transition-colors",
                          isActive
                            ? "bg-[var(--h-cta-bg)] border-[var(--h-cta-bg)] text-white shadow-[0_6px_14px_-6px_rgba(194,65,12,0.55)]"
                            : "bg-[var(--h-surface)] border-[var(--h-border-highlight)] text-[var(--h-accent-text)]",
                        ].join(" ")}
                      >
                        {step.code}
                      </button>

                      <div className="home-stack-card p-5 space-y-4">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={[
                                "text-[11px] font-semibold",
                                step.access === "both"
                                  ? "text-[var(--h-badge-shared)]"
                                  : "text-[var(--h-badge-superior)]",
                              ].join(" ")}
                            >
                              {step.badge}
                            </span>
                            <span className="font-mono text-[11px] text-[var(--h-muted)]">
                              {step.portalPath}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setActiveStepId(step.id)}
                            className="home-focus text-left w-full"
                          >
                            <p className="home-display text-lg font-bold text-[var(--h-ink)] leading-snug">
                              {step.title}
                            </p>
                          </button>
                          <p className="text-sm text-[var(--h-body)] leading-relaxed">
                            {step.summary}
                          </p>
                        </div>

                        {isActive ? (
                          <div className="space-y-4 pt-3 border-t border-[var(--h-border)]">
                            <ol className="space-y-2.5">
                              {step.subSteps.map((line, idx) => (
                                <li
                                  key={line}
                                  className="flex items-start gap-2.5 text-sm leading-relaxed text-[var(--h-ink)]"
                                >
                                  <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--h-surface-tint)] border border-[var(--h-border-strong)] font-mono text-[11px] font-semibold text-[var(--h-accent-text)] tabular-nums">
                                    {idx + 1}
                                  </span>
                                  <span>{line}</span>
                                </li>
                              ))}
                            </ol>
                            <div className="flex items-start gap-2.5 text-xs leading-relaxed text-[var(--h-body)]">
                              <ShieldCheck
                                size={16}
                                weight="bold"
                                className="mt-0.5 shrink-0 text-[var(--h-accent)]"
                                aria-hidden="true"
                              />
                              <p>
                                <strong className="font-semibold text-[var(--h-ink)]">
                                  Built-in guardrail:{" "}
                                </strong>
                                {step.guardrail}
                              </p>
                            </div>
                            <StepMockup stepId={step.id} />
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setActiveStepId(step.id)}
                            className="home-focus inline-flex min-h-[44px] items-center gap-1 font-mono text-xs font-semibold text-[var(--h-accent-text)]"
                          >
                            Open step details
                            <ArrowRight size={13} weight="bold" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>

              {/* Desktop sticky stacked cards deck (lg+) */}
              <div className="hidden lg:block lg:col-span-8 space-y-6">
                <div
                  className="home-stack-card home-stack-card-sticky p-8 space-y-6"
                  style={{ ["--stack-index" as string]: 0 }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-xs font-bold text-[var(--h-accent-text)] tabular-nums">
                        STEP {activeStep.code}
                      </span>
                      <span className="text-[var(--h-divider)]" aria-hidden="true">
                        /
                      </span>
                      <span
                        className={[
                          "text-xs font-semibold",
                          activeStep.access === "both"
                            ? "text-[var(--h-badge-shared)]"
                            : "text-[var(--h-badge-superior)]",
                        ].join(" ")}
                      >
                        {activeStep.badge}
                      </span>
                    </div>
                    <span className="font-mono text-xs text-[var(--h-muted)]">
                      {activeStep.portalPath}
                    </span>
                  </div>

                  <div className="space-y-2">
                    <h3 className="home-display text-[1.75rem] font-bold tracking-[-0.02em] leading-[1.2] text-[var(--h-ink)]">
                      {activeStep.title}
                    </h3>
                    <p className="text-base leading-relaxed text-[var(--h-body)]">
                      {activeStep.summary}
                    </p>
                  </div>

                  <ol className="space-y-3">
                    {activeStep.subSteps.map((line, idx) => (
                      <li
                        key={line}
                        className="flex items-start gap-3 text-sm leading-relaxed text-[var(--h-ink)]"
                      >
                        <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--h-surface-tint)] border border-[var(--h-border-strong)] font-mono text-xs font-semibold text-[var(--h-accent-text)] tabular-nums">
                          {idx + 1}
                        </span>
                        <span>{line}</span>
                      </li>
                    ))}
                  </ol>

                  <div className="flex items-start gap-3 pt-4 border-t border-[var(--h-border)]">
                    <ShieldCheck
                      size={18}
                      weight="bold"
                      className="mt-0.5 shrink-0 text-[var(--h-accent)]"
                      aria-hidden="true"
                    />
                    <p className="text-sm leading-relaxed text-[var(--h-body)]">
                      <strong className="font-semibold text-[var(--h-ink)]">
                        Built-in guardrail:{" "}
                      </strong>
                      {activeStep.guardrail}
                    </p>
                  </div>

                  <StepMockup stepId={activeStep.id} />
                </div>

                {visibleSteps.length > 1 ? (
                  <div className="space-y-4">
                    {visibleSteps
                      .filter((s) => s.id !== activeStep.id)
                      .map((step, i) => (
                        <button
                          key={step.id}
                          type="button"
                          onClick={() => setActiveStepId(step.id)}
                          style={{ ["--stack-index" as string]: i + 1 }}
                          className="home-stack-card home-stack-card-sticky home-focus w-full p-6 text-left hover:border-[var(--h-border-highlight)] flex items-center justify-between gap-4"
                        >
                          <div className="flex items-start gap-4 min-w-0">
                            <span className="font-mono text-sm font-bold text-[var(--h-accent-text)] tabular-nums pt-0.5 shrink-0">
                              {step.code}
                            </span>
                            <div className="space-y-1 min-w-0">
                              <p className="home-display text-lg font-semibold text-[var(--h-ink)] truncate">
                                {step.title}
                              </p>
                              <p className="text-sm text-[var(--h-body)] line-clamp-1">
                                {step.summary}
                              </p>
                            </div>
                          </div>
                          <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-[var(--h-accent-text)] shrink-0">
                            View
                            <ArrowRight size={13} weight="bold" aria-hidden="true" />
                          </span>
                        </button>
                      ))}
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </section>

        {/* 5. ROLES: Two layered 3D cards (Superior solid orange, Member surface) */}
        <section
          id="roles"
          className="scroll-mt-20 bg-[var(--h-bg)] py-16 sm:py-24"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-10">
            <SectionReveal
              eyebrow="Roles & access"
              heading="Two club roles, enforced in Postgres"
              className="max-w-2xl"
            />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8">
              {/* Superior: solid orange 3D card */}
              <div className="home-role-card-orange p-7 sm:p-8 space-y-5 text-white">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="home-display text-2xl font-bold !text-white">
                    Superior
                  </h3>
                  <span className="rounded-full bg-white/18 border border-white/30 px-3 py-1 font-mono text-xs font-medium text-white">
                    Office Bearer / Faculty
                  </span>
                </div>
                <p className="text-sm leading-relaxed text-white/90">
                  Full operational ownership across events, volunteers, scoring
                  rounds, confidential letters, and club-wide reports.
                </p>
                <ul className="space-y-2.5 text-sm text-white">
                  <li className="flex items-start gap-2.5">
                    <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-[#FFEDD5]" aria-hidden="true" />
                    <span>Create Individual &amp; Team (2–6) events</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-[#FFEDD5]" aria-hidden="true" />
                    <span>Import rosters directly or from the Files Vault</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-[#FFEDD5]" aria-hidden="true" />
                    <span>Assign event volunteers &amp; toggle Allow attendance</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-[#FFEDD5]" aria-hidden="true" />
                    <span>Grade multi-round marks &amp; manage teams</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-[#FFEDD5]" aria-hidden="true" />
                    <span>Export .xlsx event &amp; overall analytics reports</span>
                  </li>
                </ul>
              </div>

              {/* Member: crisp surface 3D card */}
              <div className="home-role-card-white p-7 sm:p-8 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="home-display text-2xl font-bold text-[var(--h-ink)]">
                    Member
                  </h3>
                  <span className="rounded-full bg-[var(--h-surface-tint)] border border-[var(--h-border-strong)] px-3 py-1 font-mono text-xs font-medium text-[var(--h-accent-text-strong)]">
                    Club Volunteer
                  </span>
                </div>
                <p className="text-sm leading-relaxed text-[var(--h-body)]">
                  Focused event-day desk for fast phone check-in and student
                  lookup, without exposing marks or private club letters.
                </p>
                <ul className="space-y-2.5 text-sm text-[var(--h-ink)]">
                  <li className="flex items-start gap-2.5">
                    <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-[var(--h-emerald)]" aria-hidden="true" />
                    <span>Volunteered Events shown automatically on profile</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-[var(--h-emerald)]" aria-hidden="true" />
                    <span>Attendance enabled only on Superior-assigned events</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-[var(--h-emerald)]" aria-hidden="true" />
                    <span>Undo own attendance marks on the same day</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-[var(--h-emerald)]" aria-hidden="true" />
                    <span>Look up Club Members &amp; Participant History by reg_no</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <LockKey size={16} weight="bold" className="mt-0.5 shrink-0 text-[var(--h-muted)]" aria-hidden="true" />
                    <span>Marks &amp; Files Vault strictly locked by RLS</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* 6. PERMISSIONS TABLE: Desktop table, stacked rows on mobile */}
        <section
          id="permissions"
          className="scroll-mt-20 bg-[var(--h-bg-soft)] border-y border-[var(--h-border)] py-16 sm:py-24"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-8">
            <SectionReveal
              eyebrow="Permissions matrix"
              heading="Exact access by role"
              className="max-w-2xl"
            />

            {/* Desktop table (md+) */}
            <div className="hidden md:block home-table-shell overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--h-border-strong)] bg-[var(--h-surface-soft)]">
                    <th className="py-4 px-6 font-mono text-xs font-semibold uppercase tracking-[0.06em] text-[var(--h-body)]">
                      Capability
                    </th>
                    <th className="py-4 px-6 font-mono text-xs font-semibold uppercase tracking-[0.06em] text-[var(--h-accent-text)]">
                      Superior
                    </th>
                    <th className="py-4 px-6 font-mono text-xs font-semibold uppercase tracking-[0.06em] text-[var(--h-body)]">
                      Member
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--h-border)] text-sm">
                  {PERMISSION_ROWS.map((row) => (
                    <tr
                      key={row.capability}
                      className="hover:bg-[var(--h-surface-hover)] transition-colors"
                    >
                      <td className="py-3.5 px-6 text-[var(--h-ink)]">
                        {row.capability}
                      </td>
                      <td className="py-3.5 px-6 font-semibold text-[var(--h-ink)]">
                        {row.superior}
                      </td>
                      <td
                        className={[
                          "py-3.5 px-6",
                          row.member.startsWith("Locked")
                            ? "text-[var(--h-muted)]"
                            : "text-[var(--h-body)]",
                        ].join(" ")}
                      >
                        {row.member}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile stacked rows (< md) - zero horizontal scroll */}
            <div className="md:hidden space-y-3">
              {PERMISSION_ROWS.map((row) => (
                <div
                  key={row.capability}
                  className="home-table-shell p-4 space-y-3"
                >
                  <p className="text-sm font-semibold text-[var(--h-ink)] leading-snug">
                    {row.capability}
                  </p>
                  <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[var(--h-border)] text-xs">
                    <div className="space-y-0.5">
                      <span className="block font-mono uppercase tracking-[0.06em] text-[var(--h-accent-text)] text-[10px]">
                        Superior
                      </span>
                      <span className="font-semibold text-[var(--h-ink)]">
                        {row.superior}
                      </span>
                    </div>
                    <div className="space-y-0.5">
                      <span className="block font-mono uppercase tracking-[0.06em] text-[var(--h-muted)] text-[10px]">
                        Member
                      </span>
                      <span
                        className={
                          row.member.startsWith("Locked")
                            ? "text-[var(--h-muted)]"
                            : "text-[var(--h-body)] font-medium"
                        }
                      >
                        {row.member}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 7. PREVIEW: Tilted dashboard frame that flattens on scroll */}
        <section
          id="preview"
          className="scroll-mt-20 bg-[var(--h-bg)] py-16 sm:py-24"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-5">
              <SectionReveal
                eyebrow="Workspace preview"
                heading="See what each role sees"
              />

              <SlidingTabs
                label="Preview workspace role"
                value={previewRole}
                onChange={setPreviewRole}
                variant="soft"
                options={[
                  { id: "superior", label: "Superior view" },
                  { id: "member", label: "Member view" },
                ]}
                className="self-start"
              />
            </div>

            <div ref={previewWrapRef} className="home-browser-perspective">
              <div
                className="home-browser-frame overflow-hidden"
                style={{
                  transform: `rotateX(${frameRotateX.toFixed(2)}deg) scale(${frameScale.toFixed(3)})`,
                }}
              >
                <div className="flex items-center gap-3 border-b border-[var(--h-border)] bg-[var(--h-surface-soft)] px-4 sm:px-5 py-3">
                  <div className="flex items-center gap-1.5" aria-hidden="true">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#EA580C]" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#FDBA74]" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#FED7AA]" />
                  </div>
                  <div className="mx-auto max-w-xs flex-1 rounded-md bg-[var(--h-surface)] border border-[var(--h-border)] px-3 py-1 text-center font-mono text-[11px] text-[var(--h-muted)] truncate">
                    {previewRole === "superior"
                      ? "clubspot.amplify.app/dashboard"
                      : "clubspot.amplify.app/events"}
                  </div>
                  <span className="w-10 shrink-0 hidden sm:block" aria-hidden="true" />
                </div>

                <div className="p-6 sm:p-8 lg:p-10 space-y-8 bg-[var(--h-surface)]">
                  <div className="space-y-2.5 max-w-2xl">
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[var(--h-accent-text)]">
                      {previewRole === "superior" ? (
                        <Trophy size={14} weight="bold" aria-hidden="true" />
                      ) : (
                        <ChartBar size={14} weight="bold" aria-hidden="true" />
                      )}
                      {activePreview.badge}
                    </span>
                    <h3 className="home-display text-2xl font-bold tracking-[-0.02em] text-[var(--h-ink)]">
                      {activePreview.headline}
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 border-y border-[var(--h-border)] py-5">
                    {activePreview.metrics.map((metric) => (
                      <div key={metric.label} className="space-y-1">
                        <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--h-muted)]">
                          {metric.label}
                        </p>
                        <p className="font-mono text-xl font-bold tabular-nums text-[var(--h-ink)]">
                          {metric.value}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="divide-y divide-[var(--h-border)]">
                    {activePreview.items.map((item) => (
                      <div
                        key={item.title}
                        className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <h4 className="home-display text-base font-semibold text-[var(--h-ink)]">
                            {item.title}
                          </h4>
                          <p className="text-sm text-[var(--h-body)]">{item.meta}</p>
                        </div>
                        <span className="self-start sm:self-center shrink-0 rounded-full bg-[var(--h-surface-tint)] border border-[var(--h-border-strong)] px-3 py-1 font-mono text-[11px] font-medium text-[var(--h-accent-text)]">
                          {item.tag}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="pt-2 flex justify-end">
                    <Link
                      href={portalHref}
                      className="home-focus inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[var(--h-border-strong)] bg-[var(--h-surface-tint)] px-5 text-sm font-semibold text-[var(--h-accent-text)] hover:bg-[var(--h-pill-hover-bg)] transition-colors"
                    >
                      <span>
                        {signedInRole ? primaryCtaLabel : "Sign in to explore"}
                      </span>
                      <ArrowRight size={15} weight="bold" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 8. FAQ: Rounded accordion */}
        <section
          id="faq"
          className="scroll-mt-20 bg-[var(--h-bg-soft)] border-y border-[var(--h-border)] py-16 sm:py-24"
        >
          <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 space-y-10">
            <SectionReveal
              eyebrow="Rules & FAQ"
              heading="Quick answers before event day"
            />

            <div className="space-y-3.5">
              {FAQ_ITEMS.map((item, idx) => (
                <HomeAccordionItem
                  key={item.q}
                  question={item.q}
                  answer={item.a}
                  open={openFaqIndex === idx}
                  onToggle={() =>
                    setOpenFaqIndex((prev) => (prev === idx ? null : idx))
                  }
                />
              ))}
            </div>
          </div>
        </section>

        {/* 9. CLOSING CALL TO ACTION: Deep orange band */}
        <section className="home-closing-band text-white">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-16 sm:py-20 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-8">
            <div className="space-y-3 max-w-2xl">
              <h2 className="home-display text-3xl sm:text-4xl font-bold tracking-[-0.025em] leading-[1.12] !text-white">
                Open the ClubSpot portal
              </h2>
              <p className="text-base leading-relaxed text-white/90">
                Private portal for AWS Student Builder Group members.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
              <Link
                href={portalHref}
                className="t-press home-focus-light inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-white px-7 text-sm font-semibold text-[#C2410C] hover:bg-[#FFF7ED] shadow-[0_4px_0_0_rgba(124,45,18,0.45),0_14px_28px_-14px_rgba(67,20,7,0.6)]"
              >
                <span>
                  {signedInRole ? primaryCtaLabel : "Sign in to start"}
                </span>
                <ArrowRight size={16} weight="bold" aria-hidden="true" />
              </Link>
              <a
                href="#walkthrough"
                className="t-press home-focus-light inline-flex min-h-[48px] items-center justify-center rounded-full border border-white/40 px-6 text-sm font-semibold text-white hover:bg-white/10"
              >
                Start Step-by-Step Guide
              </a>
            </div>
          </div>
        </section>
      </main>

      {/* 10. FOOTER: Clean, compact */}
      <footer className="bg-[var(--h-bg)] border-t border-[var(--h-border)]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-5">
          <div className="space-y-1.5">
            <BrandLockup />
            <p className="text-xs text-[var(--h-muted)]">
              Private portal for AWS Student Builder Group members.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-[var(--h-body)]">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="home-focus inline-flex min-h-[44px] items-center hover:text-[var(--h-ink)] transition-colors rounded-md px-2"
              >
                {link.label}
              </a>
            ))}
            <Link
              href={portalHref}
              className="home-focus inline-flex min-h-[44px] items-center font-semibold text-[var(--h-accent-text)] hover:underline underline-offset-4 rounded-md px-2"
            >
              {signedInRole ? primaryCtaLabel : "Sign in"}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
