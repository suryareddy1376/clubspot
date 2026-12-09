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
  LockKey,
  ShieldCheck,
  UserCircle,
} from "@phosphor-icons/react";
import type { MemberRole } from "@/lib/types/database";
import { BrandLockup } from "@/components/shared/BrandLockup";
import { ThemeSwitcher } from "@/components/theme/ThemeSwitcher";
import { getRoleHome, isSuperiorOrAbove } from "@/lib/auth/roles";

interface MainLandingClientProps {
  signedInRole: MemberRole | null;
  signedInName: string | null;
}

const PREVIEW_DATA = {
  superior: {
    badge: "Superior Workspace",
    headline: "Full control over AWS Club events, marks, files, and reports",
    metrics: [
      { label: "Student key", value: "reg_no" },
      { label: "Duplicate rows", value: "0" },
      { label: "Marks visibility", value: "Superior only" },
    ],
    items: [
      {
        title: "Cloud Practitioner Jam",
        meta: "Import registrations, validate reg_no values, and preview exceptions",
        tag: "Transaction safe",
      },
      {
        title: "Serverless Workshop",
        meta: "Review turnout, marks bands, attendance, and export reports",
        tag: "One click export",
      },
      {
        title: "AWS Builder Lab",
        meta: "Manage private letters and role-locked club records",
        tag: "RLS verified",
      },
    ],
  },
  member: {
    badge: "Member Volunteer Desk",
    headline: "Fast phone check-in with AWS Student Builder records",
    metrics: [
      { label: "Search key", value: "reg_no" },
      { label: "Tap target", value: "48px" },
      { label: "Audit trail", value: "Immutable" },
    ],
    items: [
      {
        title: "Cloud Practitioner Jam",
        meta: "Search registrations and mark presence on mobile",
        tag: "Audit logged",
      },
      {
        title: "Serverless Workshop",
        meta: "Verify student identity and past event history",
        tag: "Zero duplicates",
      },
      {
        title: "AWS Builder Lab",
        meta: "Marks and private files stay locked by Postgres RLS",
        tag: "RLS verified",
      },
    ],
  },
} as const;

const TAGLINE =
  "Built for AWS Student Builder Group leads and volunteers who want event day clarity without spreadsheet chaos.";

function BrandEyebrow() {
  return (
    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[var(--accent-border)] bg-[var(--accent-surface)] font-mono text-[12px] tracking-[0.04em] text-[var(--accent-text)]">
      <span className="w-[6px] h-[6px] rounded-full bg-[#FF9900]" />
      AWS Club Portal
    </div>
  );
}

export function MainLandingClient({
  signedInRole,
  signedInName,
}: MainLandingClientProps) {
  const [previewRole, setPreviewRole] = React.useState<"superior" | "member">(
    "superior"
  );
  const [taglineProgress, setTaglineProgress] = React.useState(0);
  const [showHeroVideo, setShowHeroVideo] = React.useState(false);
  const taglineRef = React.useRef<HTMLElement>(null);
  const activePreview = PREVIEW_DATA[previewRole];
  const portalHref = signedInRole ? getRoleHome(signedInRole) : "/login";
  const primaryCtaLabel = signedInRole
    ? isSuperiorOrAbove(signedInRole)
      ? "Open Dashboard"
      : "Open Club Events"
    : "Sign in";

  React.useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mediaQuery = window.matchMedia("(min-width: 768px)");
    const updateVideoVisibility = () => {
      const saveData = (
        navigator as { connection?: { saveData?: boolean } }
      ).connection?.saveData;
      setShowHeroVideo(mediaQuery.matches && !saveData);
    };

    updateVideoVisibility();
    mediaQuery.addEventListener("change", updateVideoVisibility);
    return () => {
      mediaQuery.removeEventListener("change", updateVideoVisibility);
    };
  }, []);

  React.useEffect(() => {
    const section = taglineRef.current;
    if (!section) return;

    const reducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      setTaglineProgress(1);
      return;
    }

    let frame = 0;
    const update = () => {
      frame = 0;
      const rect = section.getBoundingClientRect();
      const start = window.innerHeight * 0.82;
      const distance = rect.height + window.innerHeight * 0.2;
      setTaglineProgress(Math.min(1, Math.max(0, (start - rect.top) / distance)));
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };

    const observer =
      typeof IntersectionObserver === "function"
        ? new IntersectionObserver(
            ([entry]) => {
              if (entry?.isIntersecting) schedule();
            },
            { rootMargin: "10% 0px 10% 0px", threshold: 0 }
          )
        : null;
    observer?.observe(section);
    window.addEventListener("scroll", schedule, { passive: true });
    update();

    return () => {
      observer?.disconnect();
      window.removeEventListener("scroll", schedule);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  const words = TAGLINE.split(" ");

  return (
    <div className="min-h-screen flex flex-col overflow-x-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="sticky top-0 z-30 h-16 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/75 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-full grid grid-cols-[1fr_auto] md:grid-cols-[1fr_auto_1fr] items-center gap-4">
          <BrandLockup />
          <nav aria-label="Main page navigation" className="hidden md:flex items-center gap-7">
            <a href="#preview" className="text-[14px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] club-transition">
              Preview
            </a>
            <a href="#roles" className="text-[14px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] club-transition">
              Permissions
            </a>
            <a href="#workflow" className="text-[14px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] club-transition">
              Workflow
            </a>
          </nav>
          <div className="flex items-center justify-end gap-2">
            <ThemeSwitcher compact />
            {signedInRole ? (
              <Link href="/login" className="hidden sm:inline-flex items-center justify-center px-3 min-h-[44px] text-sm font-medium rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] club-transition">
                Switch account
              </Link>
            ) : null}
            <Link href={portalHref} className="inline-flex items-center justify-center gap-1.5 px-4 sm:px-5 min-h-[44px] rounded-full bg-[var(--accent-cta)] text-[var(--accent-cta-ink)] border border-[var(--accent-border)] hover:bg-[var(--accent-primary-hover)] text-[14px] font-medium club-transition active:scale-[0.975]">
              <span>{signedInRole ? "Open portal" : "Sign in"}</span>
              <ArrowRight size={16} weight="bold" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      <main id="main-content" className="flex-1">
        <section className="relative min-h-[86svh] overflow-hidden flex items-start justify-center border-b border-[var(--border-subtle)]">
          {showHeroVideo ? (
            <video
              autoPlay
              muted
              loop
              playsInline
              preload="metadata"
              aria-hidden="true"
              className="hero-video absolute inset-0 w-full h-full object-cover object-bottom opacity-75 pointer-events-none"
              src="https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261021_005636_b3cfb8b5-d8a7-4627-b543-4194e24ab5b7.mp4"
            />
          ) : null}
          <div className="hero-scrim absolute inset-0 pointer-events-none" />
          <div className="hero-grain absolute inset-0 pointer-events-none" />

          <div className="relative z-10 max-w-3xl mx-auto text-center pt-20 sm:pt-28 pb-14 px-4">
            <div className="hero-enter" style={{ animationDelay: "0ms" }}>
              <BrandEyebrow />
            </div>
            <h1 className="hero-enter mt-5 text-[36px] sm:text-[52px] lg:text-[64px] font-semibold tracking-[-0.035em] leading-[1.05] text-[var(--text-primary)]" style={{ animationDelay: "90ms" }}>
              Build events, track builders, run the club in one place.
            </h1>
            <p className="hero-enter text-[15px] sm:text-[17px] max-w-[54ch] mx-auto mt-5 leading-[1.6] text-[var(--text-secondary)]" style={{ animationDelay: "180ms" }}>
              The internal workspace for AWS Student Builder Group. Registration keyed student histories, phone ready check ins, and role locked marks and files.
            </p>
            <div className="hero-enter flex flex-col sm:flex-row items-center justify-center gap-3 pt-6" style={{ animationDelay: "260ms" }}>
              <Link href={portalHref} className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full px-6 min-h-[46px] text-[14px] font-medium bg-[var(--accent-cta)] text-[var(--accent-cta-ink)] border border-[var(--accent-border)] hover:bg-[var(--accent-primary-hover)] club-transition active:scale-[0.975]">
                <LockKey size={16} weight="bold" aria-hidden="true" />
                {primaryCtaLabel}
                <ArrowRight size={16} weight="bold" aria-hidden="true" />
              </Link>
              <a href="#preview" className="w-full sm:w-auto inline-flex items-center justify-center rounded-full px-6 min-h-[46px] border border-[var(--border-strong)] bg-[var(--bg-surface)]/80 backdrop-blur-sm text-[14px] font-medium text-[var(--text-primary)] club-transition">
                Explore workspace
              </a>
            </div>
            {signedInName ? (
              <p className="hero-enter mt-5 caption-2 text-[var(--text-muted)]" style={{ animationDelay: "300ms" }}>
                Currently signed in as {signedInName}.
              </p>
            ) : null}
            <div className="hero-enter mt-10 sm:mt-12 pt-6 border-t border-[var(--border-subtle)] grid grid-cols-3 gap-3 sm:gap-4 max-w-xl mx-auto" style={{ animationDelay: "340ms" }}>
              {[
                ["Reg No Keyed", "Single student record"],
                ["Postgres RLS", "Role enforced access"],
                ["Mobile Check In", "48px touch controls"],
              ].map(([title, detail]) => (
                <div key={title} className="min-w-0">
                  <p className="text-[11px] sm:text-[12px] font-medium text-[var(--text-primary)]">{title}</p>
                  <p className="mt-1 text-[10px] sm:text-[11px] text-[var(--text-muted)]">{detail}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section ref={taglineRef} className="max-w-4xl mx-auto px-4 sm:px-6 py-20 sm:py-28">
          <p className="text-[24px] sm:text-[34px] lg:text-[40px] font-medium tracking-[-0.025em] leading-[1.2]">
            {words.map((word, index) => {
              const wordProgress = Math.min(
                1,
                Math.max(0, taglineProgress * words.length - index)
              );
              return (
                <React.Fragment key={`${word}-${index}`}>
                  <span
                    style={{
                      color:
                        wordProgress > 0.2
                          ? "var(--text-primary)"
                          : "var(--text-muted)",
                      opacity: 0.2 + wordProgress * 0.8,
                    }}
                  >
                    {word}
                  </span>{" "}
                </React.Fragment>
              );
            })}
          </p>
        </section>

        <section id="preview" className="scroll-mt-20 max-w-6xl mx-auto px-4 sm:px-6 pb-20 sm:pb-28">
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[0_24px_80px_rgba(0,0,0,0.45)] overflow-hidden">
            <div className="px-4 sm:px-6 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-2)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-2">
                <Command size={16} weight="bold" className="text-[var(--accent-text)]" aria-hidden="true" />
                <span className="font-mono text-[12px] text-[var(--text-secondary)]">
                  AWS Club Portal · Interactive role preview
                </span>
              </div>
              <div role="tablist" aria-label="Preview role permissions" className="inline-flex items-center p-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] self-start">
                {(["superior", "member"] as const).map((role) => (
                  <button
                    key={role}
                    type="button"
                    role="tab"
                    aria-selected={previewRole === role}
                    onClick={() => setPreviewRole(role)}
                    className={[
                      "min-h-[44px] px-3 rounded-lg text-[12px] font-medium club-transition",
                      previewRole === role
                        ? "bg-[var(--accent-surface)] text-[var(--accent-text)] border border-[var(--accent-border)]"
                        : "text-[var(--text-muted)] border border-transparent hover:text-[var(--text-primary)]",
                    ].join(" ")}
                  >
                    {role === "superior" ? "Superior view" : "Member view"}
                  </button>
                ))}
              </div>
            </div>
            <div className="p-5 sm:p-8 space-y-6">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div>
                  <span className="inline-flex px-2.5 py-1 rounded-full bg-[var(--accent-surface)] border border-[var(--accent-border)] text-[11px] font-medium text-[var(--accent-text)]">
                    {activePreview.badge}
                  </span>
                  <h2 className="heading-5 text-[var(--text-primary)] mt-2">
                    {activePreview.headline}
                  </h2>
                </div>
                <Link href="/login" className="inline-flex items-center gap-1.5 min-h-[44px] text-[12px] font-medium text-[var(--accent-text)] hover:underline shrink-0">
                  Try in login portal
                  <ArrowRight size={14} weight="bold" aria-hidden="true" />
                </Link>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {activePreview.metrics.map((metric) => (
                  <div key={metric.label} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] p-4">
                    <p className="text-[12px] text-[var(--text-muted)]">{metric.label}</p>
                    <p className="heading-5 font-mono tabular-nums text-[var(--text-primary)] mt-1">{metric.value}</p>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {activePreview.items.map((item) => (
                  <div key={item.title} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-2">
                    <p className="text-[14px] font-medium text-[var(--text-primary)]">{item.title}</p>
                    <p className="text-[13px] leading-[1.6] text-[var(--text-secondary)]">{item.meta}</p>
                    <p className="font-mono text-[11px] text-[var(--accent-text)]">{item.tag}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section id="roles" className="scroll-mt-20 border-t border-[var(--border-subtle)]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-20 space-y-8">
            <div>
              <p className="font-mono text-[11px] tracking-[0.08em] text-[var(--accent-text)]">/ 01 ACCESS MODEL</p>
              <h2 className="heading-4 mt-2 text-[var(--text-primary)]">Two club roles, enforced in Postgres</h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {[
                {
                  title: "Superior",
                  role: "Office Bearer / Faculty",
                  icon: <ShieldCheck size={20} weight="bold" className="text-[var(--accent-text)]" aria-hidden="true" />,
                  items: [
                    "Create and edit events and upload participant Excel sheets",
                    "Enter or import marks for present participants",
                    "Manage private files, member accounts, and dashboards",
                  ],
                },
                {
                  title: "Member",
                  role: "Club Volunteer",
                  icon: <UserCircle size={20} weight="bold" className="text-[var(--text-secondary)]" aria-hidden="true" />,
                  items: [
                    "Search participants by registration number",
                    "Mark attendance on mobile with 48px controls",
                    "Marks, private files, dashboards, and accounts stay locked",
                  ],
                },
              ].map((card) => (
                <div key={card.title} className="min-h-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      {card.icon}
                      <h3 className="heading-6 text-[var(--text-primary)]">{card.title}</h3>
                    </div>
                    <span className="rounded-full border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)]">{card.role}</span>
                  </div>
                  <ul className="space-y-3 text-[13px] text-[var(--text-secondary)]">
                    {card.items.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <CheckCircle size={17} weight="bold" className="text-[var(--success-text)] shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="workflow" className="scroll-mt-20 border-t border-[var(--border-subtle)]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-20 space-y-8">
            <div>
              <p className="font-mono text-[11px] tracking-[0.08em] text-[var(--accent-text)]">/ 02 WORKFLOW</p>
              <h2 className="heading-4 mt-2 text-[var(--text-primary)]">Built for event day speed</h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[
                {
                  index: "01",
                  title: "Import participants once",
                  copy: "Strict column checks, duplicate registration protection, and one-transaction upserts keep every student stored once by reg_no.",
                  icon: <FileXls size={20} weight="bold" className="text-[var(--accent-text)]" aria-hidden="true" />,
                },
                {
                  index: "02",
                  title: "Mark presence on any phone",
                  copy: "Instant reg_no search, large 48px touch controls, and an immutable audit log replace paper sheets in crowded venues.",
                  icon: <CalendarCheck size={20} weight="bold" className="text-[var(--accent-text)]" aria-hidden="true" />,
                },
                {
                  index: "03",
                  title: "Archive letters and export",
                  copy: "Keep confidential PDFs private while exporting clean attendance and marks workbooks in one click.",
                  icon: <ChartBar size={20} weight="bold" className="text-[var(--accent-text)]" aria-hidden="true" />,
                },
              ].map((step) => (
                <div key={step.index} className="min-h-[180px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] p-5 sm:p-6 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="tabular-nums font-mono text-[11px] text-[var(--accent-text)]">{step.index}</span>
                    {step.icon}
                  </div>
                  <h3 className="title-2 text-[var(--text-primary)]">{step.title}</h3>
                  <p className="body-6 text-[var(--text-secondary)]">{step.copy}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] py-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6">
          <div className="space-y-2">
            <BrandLockup compact />
            <p className="caption-2 text-[var(--text-secondary)]">Private portal for AWS Student Builder Group members.</p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-[12px]">
            <a href="#preview" className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]">Preview</a>
            <a href="#roles" className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]">Permissions</a>
            <a href="#workflow" className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]">Workflow</a>
            <Link href="/login" className="inline-flex items-center min-h-[44px] text-[var(--accent-text)] hover:underline">Go to AWS Club Portal</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
