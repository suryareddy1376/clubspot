"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  CalendarCheck,
  ChartBar,
  Command,
  Files,
  List,
  MagnifyingGlass,
  ShieldCheck,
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
import { ThemeSwitcher } from "@/components/theme/ThemeSwitcher";
import { CommandPalette } from "./CommandPalette";
import { getRoleHome, isSuperAdmin, isSuperiorOrAbove } from "@/lib/auth/roles";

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
  const router = useRouter();
  // Drawer starts closed across both mobile and laptop viewports for focused content space
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [drawerDragX, setDrawerDragX] = React.useState<number | null>(null);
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
      if (event.key === "Escape" && drawerOpen) {
        setDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", handleGlobalKey);
    return () => window.removeEventListener("keydown", handleGlobalKey);
  }, [drawerOpen]);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.replace("/login");
    }
  }

  const displayName = member.full_name.trim() || member.email;

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-canvas)]">
      {/* Unified Sticky Top Bar across Mobile, Tablet, and Laptop */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] sm:bg-[var(--bg-surface)]/95 sm:backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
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
              className="inline-flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-2)] text-[var(--text-primary)] hover:border-[var(--border-highlight)] club-transition active:scale-[0.975] shrink-0"
            >
              {drawerOpen ? (
                <X size={18} weight="bold" aria-hidden="true" />
              ) : (
                <List size={18} weight="bold" aria-hidden="true" />
              )}
            </button>

            <BrandLockup href={getRoleHome(member.role)} />

            <Badge
              tone={member.role !== "member" ? "accent" : "neutral"}
              className="hidden sm:inline-flex"
            >
              {member.role === "super_admin"
                ? "Super Admin"
                : member.role === "superior"
                  ? "Superior"
                  : "Member"}
            </Badge>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <ThemeSwitcher compact />

            <button
              type="button"
              aria-label="Open quick jump command palette"
              onClick={() => setPaletteOpen(true)}
              className="inline-flex items-center justify-center gap-2 px-2.5 sm:px-3 min-h-[36px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-highlight)] caption-4 club-transition"
            >
              <MagnifyingGlass size={15} weight="bold" aria-hidden="true" />
              <span className="hidden sm:inline">Quick jump</span>
              <span className="hidden md:inline-flex items-center gap-0.5 font-mono text-[11px] px-1.5 py-0.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-muted)]">
                <Command size={11} weight="bold" aria-hidden="true" />
                <span>K</span>
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Backdrop scrim when navigation drawer is open */}
      {drawerOpen ? (
        <div
          aria-hidden="true"
          onClick={() => setDrawerOpen(false)}
          className="fixed inset-0 z-40 bg-[var(--backdrop-scrim)] backdrop-blur-xs"
        />
      ) : null}

      {/* Slide-over Navigation Drawer (supports Fling close, Rubber banding & Interruptible motion) */}
      <aside
        id="clubspot-nav-drawer"
        aria-label="Navigation drawer"
        aria-hidden={!drawerOpen}
        onPointerDown={handleDrawerPointerDown}
        onPointerMove={handleDrawerPointerMove}
        onPointerUp={handleDrawerPointerEnd}
        onPointerCancel={handleDrawerPointerEnd}
        style={
          drawerDragX !== null && drawerOpen
            ? { transform: `translateX(${Math.round(drawerDragX)}px)` }
            : undefined
        }
        className={[
          "fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] flex flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] touch-pan-y",
          drawerDragX !== null
            ? "transition-none"
            : "transition-[transform,visibility] duration-260 ease-[cubic-bezier(0.22,1,0.36,1)]",
          drawerOpen
            ? "translate-x-0 visible"
            : "-translate-x-full invisible pointer-events-none",
        ].join(" ")}
      >
        <div className="p-4 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)]">
          <BrandLockup compact href={getRoleHome(member.role)} />

          <div className="flex items-center gap-2 shrink-0">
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
                tabIndex={drawerOpen ? undefined : -1}
                aria-current={active ? "page" : undefined}
                onClick={() => setDrawerOpen(false)}
                className={[
                  "flex items-center gap-2.5 px-3 py-2.5 rounded-lg title-4 whitespace-nowrap club-transition border",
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
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[var(--border-subtle)] space-y-3">
          <div className="space-y-1.5">
            <p className="caption-5 text-[var(--text-muted)] px-1">
              Appearance
            </p>
            <ThemeSwitcher variant="segmented" />
          </div>

          <Link
            href="/profile"
            tabIndex={drawerOpen ? undefined : -1}
            onClick={() => setDrawerOpen(false)}
            className="flex items-center gap-2.5 p-2 rounded-xl hover:bg-[var(--bg-subtle)] club-transition min-w-0"
          >
            <MemberAvatar
              memberId={member.id}
              fullName={member.full_name}
              email={member.email}
              hasPhoto={Boolean(member.photo_path)}
              photoPath={member.photo_path}
              size="sm"
            />
            <div className="min-w-0 flex-1">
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
            tabIndex={drawerOpen ? undefined : -1}
            loading={signingOut}
            onClick={handleSignOut}
            className="w-full"
          >
            <SignOut size={15} weight="bold" aria-hidden="true" />
            <span>Sign out</span>
          </Button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main
        id="main-content"
        className="flex-1 min-w-0 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-8 pb-24 lg:pb-12"
      >
        {children}
      </main>

      {/* Mobile bottom quick bar for one-thumb event day access */}
      <nav
        aria-label="Quick navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-20 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]"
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
                  "flex flex-col items-center justify-center gap-1 caption-4 club-transition",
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
