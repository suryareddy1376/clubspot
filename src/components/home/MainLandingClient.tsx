"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarCheck,
  ChartBar,
  CheckCircle,
} from "@phosphor-icons/react";
import { BrandLockup } from "@/components/shared/BrandLockup";
import { HolographicMemberPass } from "@/components/home/HolographicMemberPass";
import { ThemeSwitcher } from "@/components/theme/ThemeSwitcher";
import { getRoleHome } from "@/lib/auth/roles";
import { createAmplifyBrowserClient } from "@/lib/aws/client";
import type { MemberRole } from "@/lib/types/database";

export interface MainLandingClientProps {
  signedInRole: MemberRole | null;
  signedInName: string | null;
}

const FEATURES = [
  {
    title: "Events & Rosters",
    description:
      "Organize workshops, sessions, and participant registrations.",
    icon: CalendarCheck,
  },
  {
    title: "Quick Attendance",
    description: "Check in participants smoothly during club events.",
    icon: CheckCircle,
  },
  {
    title: "Scores & Club Files",
    description: "Track event results and access shared club resources.",
    icon: ChartBar,
  },
] as const;

export function MainLandingClient({
  signedInRole,
  signedInName,
}: MainLandingClientProps) {
  const [switchingAccount, setSwitchingAccount] = React.useState(false);

  const portalHref = signedInRole ? getRoleHome(signedInRole) : "/login";
  const headerCtaLabel = signedInRole ? "Open Portal" : "Sign in";
  const heroCtaLabel = signedInRole ? "Open Portal" : "Sign in to Portal";
  const firstName = signedInName?.trim().split(/\s+/)[0] || null;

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

  return (
    <div className="min-h-screen flex flex-col bg-[var(--h-bg)] text-[var(--h-body)]">
      {/* Header */}
      <header
        style={{ backgroundColor: "var(--h-header-bg)" }}
        className="sticky top-0 z-40 border-b border-[var(--h-border)] backdrop-blur-md"
      >
        <div className="mx-auto max-w-5xl px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <BrandLockup compact href="/" />

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <ThemeSwitcher
              compact
              className="home-focus !rounded-full !min-h-[44px] !min-w-[44px] sm:!min-h-[40px] sm:!min-w-0 sm:!px-3.5 !bg-[var(--h-bg-soft)] !border-[var(--h-border-strong)]"
            />
            <Link
              href={portalHref}
              className="home-btn-primary home-focus inline-flex min-h-[44px] sm:min-h-[40px] items-center justify-center gap-1.5 rounded-full px-4 sm:px-5 text-sm sm:text-base font-medium whitespace-nowrap"
            >
              <span>{headerCtaLabel}</span>
              <ArrowRight size={15} weight="bold" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      {/* Main */}
      <main id="main-content" className="flex-1 home-hero-backdrop">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 py-14 sm:py-20 lg:py-24">
          {/* Hero */}
          <section className="grid grid-cols-1 lg:grid-cols-12 items-center gap-10 lg:gap-12">
            <div className="lg:col-span-7 text-center lg:text-left space-y-6">
              <p className="inline-flex items-center gap-2 rounded-full border border-[var(--h-border-strong)] bg-[var(--h-surface)] px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-[var(--h-accent-text)]">
                <span
                  className="h-1.5 w-1.5 rounded-full bg-[var(--h-accent)]"
                  aria-hidden="true"
                />
                <span>AWS Student Builder Group at KARE</span>
              </p>

              <h1 className="font-display font-bold leading-none tracking-normal text-4xl sm:text-5xl lg:text-6xl text-[var(--h-ink)]">
                Manage club events, attendance, and members.
              </h1>

              <p className="font-display font-medium text-lg sm:text-xl text-[var(--h-body)] max-w-2xl mx-auto lg:mx-0">
                The official workspace for AWS Student Builder Group at KARE.
              </p>

              <div className="pt-2 flex flex-col items-center lg:items-start justify-center gap-3">
                <Link
                  href={portalHref}
                  className="home-btn-primary home-focus inline-flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-full px-7 text-sm sm:text-base font-medium whitespace-nowrap"
                >
                  <span>
                    {signedInRole && firstName
                      ? `${heroCtaLabel} (${firstName})`
                      : heroCtaLabel}
                  </span>
                  <ArrowRight size={17} weight="bold" aria-hidden="true" />
                </Link>

                {signedInRole ? (
                  <button
                    type="button"
                    disabled={switchingAccount}
                    onClick={() => void handleSwitchAccount()}
                    className="home-focus inline-flex min-h-[44px] items-center justify-center px-3 text-sm sm:text-base font-medium text-[var(--h-body)] hover:text-[var(--h-ink)] underline underline-offset-4 rounded-md disabled:opacity-60"
                  >
                    {switchingAccount ? "Signing out..." : "Switch account"}
                  </button>
                ) : null}
              </div>
            </div>

            <div className="lg:col-span-5">
              <HolographicMemberPass />
            </div>
          </section>

          {/* 3-Column Feature Row */}
          <section
            aria-label="Key features"
            className="mt-16 sm:mt-20 grid grid-cols-1 md:grid-cols-3 gap-5 sm:gap-6"
          >
            {FEATURES.map(({ title, description, icon: Icon }) => (
              <div
                key={title}
                className="rounded-2xl border border-[var(--h-border)] bg-[var(--h-surface)] p-6 sm:p-7 space-y-3 shadow-[var(--home-shadow-soft)]"
              >
                <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--h-border-strong)] bg-[var(--h-surface-tint)] text-[var(--h-accent-text)]">
                  <Icon size={22} weight="bold" aria-hidden="true" />
                </div>
                <h3 className="font-display text-lg sm:text-xl font-semibold leading-7 text-[var(--h-ink)]">
                  {title}
                </h3>
                <p className="text-sm leading-relaxed font-normal text-[var(--h-body)]">
                  {description}
                </p>
              </div>
            ))}
          </section>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-[var(--h-border)] bg-[var(--h-bg)]">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-sm font-medium text-[var(--h-muted)] text-center sm:text-left">
            ClubSpot · AWS Student Builder Group at KARE
          </p>
          <Link
            href={portalHref}
            className="home-focus inline-flex min-h-[44px] sm:min-h-[36px] items-center justify-center px-2 text-sm sm:text-base font-medium text-[var(--h-accent-text)] hover:underline underline-offset-4 rounded-md whitespace-nowrap"
          >
            {headerCtaLabel}
          </Link>
        </div>
      </footer>
    </div>
  );
}
