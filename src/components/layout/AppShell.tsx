"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarCheck,
  ChartBar,
  Command,
  Files,
  List,
  MagnifyingGlass,
  ShieldCheck,
  SidebarSimple,
  SignOut,
  UserCircle,
  Users,
  UsersThree,
  X,
} from "@phosphor-icons/react";
import type { MemberRecord } from "@/lib/types/database";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { MemberAvatar } from "@/components/shared/MemberAvatar";
import { BrandLockup } from "@/components/shared/BrandLockup";
import { BrandMark } from "@/components/shared/BrandMark";
import { ThemeSwitcher } from "@/components/theme/ThemeSwitcher";
import { CommandPalette } from "./CommandPalette";
import { getRoleHome, isSuperAdmin, isSuperiorOrAbove } from "@/lib/auth/roles";
import { createAmplifyBrowserClient } from "@/lib/aws/client";

interface NavItem {
  href: string;
  label: string;
  icon: React.ReactNode;
}

function buildNavItems(role: MemberRecord["role"]): NavItem[] {
  const shared: NavItem[] = [
    {
      href: "/events",
      label: "Events",
      icon: <CalendarCheck size={17} weight="bold" aria-hidden="true" />,
    },
    {
      href: "/participants",
      label: "Participants",
      icon: <Users size={17} weight="bold" aria-hidden="true" />,
    },
    {
      href: "/members",
      label: "Members",
      icon: <UsersThree size={17} weight="bold" aria-hidden="true" />,
    },
  ];

  if (isSuperiorOrAbove(role)) {
    const elevated: NavItem[] = [
      {
        href: "/dashboard",
        label: "Dashboard",
        icon: <ChartBar size={17} weight="bold" aria-hidden="true" />,
      },
      ...shared,
      {
        href: "/files",
        label: "Files",
        icon: <Files size={17} weight="bold" aria-hidden="true" />,
      },
      {
        href: "/admin/members",
        label: "Accounts",
        icon: <ShieldCheck size={17} weight="bold" aria-hidden="true" />,
      },
      ...(isSuperAdmin(role)
        ? [
            {
              href: "/admin/activity",
              label: "Activity Log",
              icon: <ShieldCheck size={17} weight="bold" aria-hidden="true" />,
            },
          ]
        : []),
      {
        href: "/profile",
        label: "My Profile",
        icon: <UserCircle size={17} weight="bold" aria-hidden="true" />,
      },
    ];
    return elevated;
  }

  return [
    ...shared,
    {
      href: "/profile",
      label: "My Profile",
      icon: <UserCircle size={17} weight="bold" aria-hidden="true" />,
    },
  ];
}

function isRouteActive(pathname: string, href: string): boolean {
  if (pathname === href) return true;
  return pathname.startsWith(`${href}/`);
}

export function AppShell({
  member,
  children,
}: {
  member: MemberRecord;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  // Drawer starts closed on mobile/tablet; desktop sidebar collapse persists in localStorage
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [collapsed, setCollapsed] = React.useState(false);
  const [isDesktop, setIsDesktop] = React.useState(false);
  const [drawerDragX, setDrawerDragX] = React.useState<number | null>(null);

  React.useEffect(() => {
    try {
      if (window.localStorage.getItem("clubspot.sidebar.collapsed") === "1") {
        setCollapsed(true);
      }
    } catch {
      // Ignore storage access errors in restricted browsing modes
    }
  }, []);

  const toggleSidebar = React.useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(
          "clubspot.sidebar.collapsed",
          next ? "1" : "0"
        );
      } catch {
        // Ignore storage access errors
      }
      return next;
    });
  }, []);

  React.useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(min-width: 1024px)");
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  const dragStartRef = React.useRef<{ x: number; time: number } | null>(null);
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const [signingOut, setSigningOut] = React.useState(false);

  // Fling + rubber-banding gesture handlers for the slide-over navigation drawer
  const handleDrawerPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (!drawerOpen) return;
    dragStartRef.current = { x: e.clientX, time: performance.now() };
    setDrawerDragX(0);
  };

  const handleDrawerPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!dragStartRef.current || !drawerOpen) return;
    const rawDelta = e.clientX - dragStartRef.current.x;
    // Rubber-banding when pulled past the left/right edge
    const resisted =
      rawDelta > 0
        ? Math.sqrt(rawDelta) * 2.8
        : rawDelta;
    setDrawerDragX(resisted);
  };

  const handleDrawerPointerEnd = (e: React.PointerEvent<HTMLElement>) => {
    const start = dragStartRef.current;
    dragStartRef.current = null;
    if (!start || !drawerOpen) {
      setDrawerDragX(null);
      return;
    }
    const deltaX = e.clientX - start.x;
    const elapsed = Math.max(1, performance.now() - start.time);
    const velocity = deltaX / elapsed; // px/ms
    // Fling rule: quick flick left closes even if barely moved (<= -0.45 px/ms & < -24px)
    if (velocity <= -0.45 && deltaX < -24) {
      setDrawerOpen(false);
    } else if (deltaX < -96) {
      setDrawerOpen(false);
    }
    setDrawerDragX(null);
  };

  const navItems = React.useMemo(() => buildNavItems(member.role), [member.role]);

  React.useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  React.useEffect(() => {
    const handleGlobalKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((prev) => !prev);
        return;
      }
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "b" &&
        isDesktop
      ) {
        event.preventDefault();
        toggleSidebar();
        return;
      }
      if (event.key === "Escape" && drawerOpen) {
        setDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", handleGlobalKey);
    return () => window.removeEventListener("keydown", handleGlobalKey);
  }, [drawerOpen, isDesktop, toggleSidebar]);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      // Clear browser SDK session/cookies first, then revoke server sessions &
      // invalidate the in-memory member cache.
      await createAmplifyBrowserClient()
        .auth.signOut()
        .catch(() => undefined);
      await fetch("/api/auth/logout", {
        method: "POST",
        cache: "no-store",
      }).catch(() => undefined);
    } finally {
      // Full navigation wipes Next.js staleTimes router cache so the previous
      // user's pages/data can never linger on re-login.
      window.location.replace("/login");
    }
  }

  const displayName = member.full_name.trim() || member.email;

  return (
    <div
      className={[
        "min-h-screen flex flex-col bg-[var(--bg-canvas)] transition-[padding-left] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
        collapsed ? "lg:pl-[76px]" : "lg:pl-60",
      ].join(" ")}
    >
      {/* Unified Sticky Top Bar across Mobile, Tablet, and Laptop */}
      <header
        style={{ backgroundColor: "var(--bg-header)" }}
        className="sticky top-0 z-30 border-b border-[var(--border-subtle)] backdrop-blur-md"
      >
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              aria-label={
                drawerOpen
                  ? "Close navigation drawer"
                  : "Open navigation drawer"
              }
              aria-expanded={drawerOpen}
              aria-controls="clubspot-nav-drawer"
              onClick={() => setDrawerOpen((prev) => !prev)}
              className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-2)] text-[var(--text-primary)] hover:border-[var(--border-highlight)] motion-squash shrink-0"
            >
              {drawerOpen ? (
                <X size={18} weight="bold" aria-hidden="true" />
              ) : (
                <List size={18} weight="bold" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-expanded={!collapsed}
              aria-controls="clubspot-nav-drawer"
              title={
                collapsed ? "Expand sidebar (Ctrl+B)" : "Collapse sidebar (Ctrl+B)"
              }
              onClick={toggleSidebar}
              className="hidden lg:inline-flex items-center justify-center w-10 h-10 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-highlight)] motion-squash shrink-0"
            >
              <SidebarSimple
                size={18}
                weight={collapsed ? "bold" : "regular"}
                aria-hidden="true"
              />
            </button>

            <div className="lg:hidden">
              <BrandLockup compact href={getRoleHome(member.role)} />
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Badge
              tone={member.role !== "member" ? "accent" : "neutral"}
              className="hidden lg:inline-flex"
            >
              {member.role === "super_admin"
                ? "Super Admin"
                : member.role === "superior"
                  ? "Superior"
                  : "Member"}
            </Badge>

            <ThemeSwitcher compact />

            <button
              type="button"
              aria-label="Open quick jump command palette"
              onClick={() => setPaletteOpen(true)}
              className="inline-flex items-center justify-center lg:justify-between gap-2 lg:gap-4 w-11 h-11 lg:w-64 lg:px-3 lg:h-10 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-2)] text-[var(--text-secondary)] lg:text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--border-highlight)] caption-4 motion-squash"
            >
              <span className="inline-flex items-center gap-2">
                <MagnifyingGlass size={16} weight="bold" aria-hidden="true" />
                <span className="hidden lg:inline">Quick jump…</span>
              </span>
              <span className="hidden lg:inline-flex items-center gap-0.5 font-mono text-[11px] px-1.5 py-0.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-muted)]">
                <Command size={11} weight="bold" aria-hidden="true" />
                <span>K</span>
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Backdrop scrim when mobile/tablet navigation drawer is open */}
      {drawerOpen ? (
        <div
          aria-hidden="true"
          onClick={() => setDrawerOpen(false)}
          className="lg:hidden fixed inset-0 z-40 bg-[var(--backdrop-scrim)] overscroll-contain"
        />
      ) : null}

      {/* Navigation Sidebar: solid opaque slide-over drawer (< lg) & permanent 240px sidebar (lg+) */}
      <aside
        id="clubspot-nav-drawer"
        aria-label="Navigation drawer"
        aria-hidden={isDesktop ? undefined : !drawerOpen}
        onPointerDown={handleDrawerPointerDown}
        onPointerMove={handleDrawerPointerMove}
        onPointerUp={handleDrawerPointerEnd}
        onPointerCancel={handleDrawerPointerEnd}
        style={{
          backgroundColor: "var(--bg-elevated)",
          ...(drawerDragX !== null && drawerOpen
            ? { transform: `translateX(${Math.round(drawerDragX)}px)` }
            : {}),
        }}
        className={[
          "fixed inset-y-0 left-0 z-50 lg:z-30 w-72 max-w-[85vw] flex flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-elevated)] touch-pan-y overscroll-contain pb-safe",
          collapsed ? "lg:w-[76px]" : "lg:w-60",
          drawerDragX !== null
            ? "transition-none"
            : "transition-[transform,visibility,width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
          drawerOpen
            ? "translate-x-0 visible shadow-[var(--shadow-menu)]"
            : "-translate-x-full invisible pointer-events-none lg:translate-x-0 lg:visible lg:pointer-events-auto",
        ].join(" ")}
      >
        <div
          className={[
            "p-4 flex items-center gap-2 border-b border-[var(--border-subtle)]",
            collapsed ? "lg:justify-center lg:px-2" : "justify-between",
          ].join(" ")}
        >
          <div className={collapsed ? "lg:hidden" : ""}>
            <BrandLockup compact href={getRoleHome(member.role)} />
          </div>
          {collapsed ? (
            <Link
              href={getRoleHome(member.role)}
              aria-label="ClubSpot home"
              title="ClubSpot"
              className="hidden lg:inline-flex w-10 h-10 items-center justify-center rounded-xl hover:bg-[var(--bg-subtle)] club-transition shrink-0"
            >
              <BrandMark size={24} />
            </Link>
          ) : null}

          <div className="flex items-center gap-2 shrink-0 lg:hidden">
            <Badge tone={member.role !== "member" ? "accent" : "neutral"}>
              {member.role === "super_admin"
                ? "Super Admin"
                : member.role === "superior"
                  ? "Superior"
                  : "Member"}
            </Badge>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close drawer"
              className="inline-flex items-center justify-center w-11 h-11 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-highlight)] motion-squash"
            >
              <X size={16} weight="bold" aria-hidden="true" />
            </button>
          </div>
        </div>

        <nav
          aria-label="Primary navigation"
          className="flex-1 overflow-y-auto p-3 space-y-1"
        >
          {navItems.map((item) => {
            const active = isRouteActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                aria-label={collapsed ? item.label : undefined}
                title={collapsed ? item.label : undefined}
                onClick={() => setDrawerOpen(false)}
                className={[
                  "flex items-center gap-2.5 px-3 py-2.5 min-h-[44px] rounded-xl title-4 whitespace-nowrap club-transition border",
                  collapsed ? "lg:justify-center lg:px-0" : "",
                  active
                    ? "bg-[var(--accent-surface)] text-[var(--text-primary)] border-[var(--accent-border)]"
                    : "text-[var(--text-secondary)] border-transparent hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]",
                ].join(" ")}
              >
                <span
                  className={
                    active ? "text-[var(--accent-text)] shrink-0" : "shrink-0"
                  }
                >
                  {item.icon}
                </span>
                <span
                  className={[
                    "truncate",
                    collapsed ? "lg:hidden" : "",
                  ].join(" ")}
                >
                  {item.label}
                </span>
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[var(--border-subtle)] space-y-3">
          <div className={["space-y-1.5", collapsed ? "lg:hidden" : ""].join(" ")}>
            <p className="caption-5 text-[var(--text-muted)] px-1">
              Appearance
            </p>
            <ThemeSwitcher variant="segmented" />
          </div>

          <Link
            href="/profile"
            title={collapsed ? displayName : undefined}
            aria-label={collapsed ? `Profile: ${displayName}` : undefined}
            onClick={() => setDrawerOpen(false)}
            className={[
              "flex items-center gap-2.5 p-2 rounded-xl hover:bg-[var(--bg-subtle)] club-transition min-w-0",
              collapsed ? "lg:justify-center lg:px-0" : "",
            ].join(" ")}
          >
            <MemberAvatar
              memberId={member.id}
              fullName={member.full_name}
              email={member.email}
              hasPhoto={Boolean(member.photo_path)}
              photoPath={member.photo_path}
              size="sm"
            />
            <div className={["min-w-0 flex-1", collapsed ? "lg:hidden" : ""].join(" ")}>
              <p className="body-5 text-[var(--text-primary)] truncate">
                {displayName}
              </p>
              <p className="caption-5 text-[var(--text-muted)] truncate">
                {member.email}
              </p>
            </div>
          </Link>

          <Button
            variant="secondary"
            size="sm"
            loading={signingOut}
            onClick={handleSignOut}
            aria-label={collapsed ? "Sign out" : undefined}
            title={collapsed ? "Sign out" : undefined}
            className={["w-full min-h-[44px]", collapsed ? "lg:px-0" : ""].join(" ")}
          >
            <SignOut size={15} weight="bold" aria-hidden="true" />
            <span className={collapsed ? "lg:hidden" : ""}>Sign out</span>
          </Button>
        </div>
      </aside>

      {/* Main Content Area: fluid on laptop, safe-area padded on mobile */}
      <main
        id="main-content"
        className="flex-1 min-w-0 w-full max-w-[1440px] mx-auto px-3.5 sm:px-6 lg:px-8 py-4 sm:py-6 lg:py-8 main-pb-nav"
      >
        {children}
      </main>

      {/* Mobile bottom quick bar with solid opaque surface and safe-area padding (< lg only) */}
      <nav
        aria-label="Quick navigation"
        style={{ backgroundColor: "var(--bg-elevated)" }}
        className="lg:hidden fixed bottom-0 inset-x-0 z-20 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] pb-safe"
      >
        <div className="grid grid-cols-4 h-16">
          {navItems.slice(0, 4).map((item) => {
            const active = isRouteActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={[
                  "flex flex-col items-center justify-center gap-1 min-h-[44px] caption-4 club-transition",
                  active
                    ? "text-[var(--accent-text)]"
                    : "text-[var(--text-muted)]",
                ].join(" ")}
              >
                {item.icon}
                <span className="truncate max-w-[76px]">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      <CommandPalette
        open={paletteOpen}
        role={member.role}
        onClose={() => setPaletteOpen(false)}
      />
    </div>
  );
}
