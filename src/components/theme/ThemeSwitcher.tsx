"use client";

import * as React from "react";
import { Monitor, Moon, Sun } from "@phosphor-icons/react";
import {
  getNextThemePreference,
  type ThemePreference,
  useTheme,
} from "./ThemeProvider";

const THEME_META: Record<
  ThemePreference,
  { label: string; shortLabel: string; icon: React.ReactNode }
> = {
  dark: {
    label: "Dark",
    shortLabel: "Dark",
    icon: <Moon size={16} weight="bold" aria-hidden="true" />,
  },
  light: {
    label: "Light",
    shortLabel: "Light",
    icon: <Sun size={16} weight="bold" aria-hidden="true" />,
  },
  system: {
    label: "System",
    shortLabel: "Auto",
    icon: <Monitor size={16} weight="bold" aria-hidden="true" />,
  },
};

const OPTIONS: ThemePreference[] = ["light", "dark", "system"];

/**
 * Theme switcher control supporting both a standalone cycling button
 * (for compact top bars) and a direct 3-option segmented picker (for drawers).
 */
export function ThemeSwitcher({
  variant = "cycle",
  compact = false,
  className = "",
}: {
  variant?: "cycle" | "segmented";
  compact?: boolean;
  className?: string;
}) {
  const { theme, setTheme, cycleTheme } = useTheme();
  const current = THEME_META[theme];
  const next = THEME_META[getNextThemePreference(theme)];

  if (variant === "segmented") {
    return (
      <div
        role="group"
        aria-label="Theme mode"
        className={[
          "grid grid-cols-3 gap-1 p-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]",
          className,
        ]
          .filter(Boolean)
          .join(" ")}
      >
        {OPTIONS.map((option) => {
          const meta = THEME_META[option];
          const active = theme === option;
          return (
            <button
              key={option}
              type="button"
              aria-pressed={active}
              onClick={() => setTheme(option)}
              className={[
                "cursor-pointer inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg caption-4 club-transition active:scale-95 border",
                active
                  ? "bg-[var(--accent-surface)] text-[var(--text-primary)] border-[var(--accent-border)]"
                  : "bg-transparent text-[var(--text-secondary)] border-transparent hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]",
              ].join(" ")}
            >
              <span
                className={
                  active ? "text-[var(--accent-text)]" : "text-[var(--text-muted)]"
                }
              >
                {meta.icon}
              </span>
              <span>{meta.label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={cycleTheme}
      title={`Theme: ${current.label} (click to switch to ${next.label})`}
      aria-label={`Change theme (current: ${current.label}, next: ${next.label})`}
      className={[
        "cursor-pointer inline-flex items-center justify-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] shadow-[var(--shadow-soft)] hover:text-[var(--text-primary)] hover:border-[var(--border-highlight)] club-transition active:scale-95",
        compact
          ? "px-2.5 py-1.5 min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-0 sm:px-3.5"
          : "px-3.5 py-1.5 min-h-[44px]",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <span className="text-[var(--accent-text)] shrink-0">{current.icon}</span>
      <span
        className={
          compact
            ? "hidden sm:inline caption-3 text-[var(--text-primary)]"
            : "caption-3 text-[var(--text-primary)]"
        }
      >
        {current.label}
      </span>
    </button>
  );
}
