"use client";

import * as React from "react";

export interface TabOption<T extends string> {
  id: T;
  label: string;
  count?: number;
}

/**
 * Shared accessible tab bar with smooth sliding pill indicator, keyboard
 * ArrowLeft/ArrowRight navigation, 44px touch targets, and scrollbar-free
 * horizontal scrolling on narrow mobile screens.
 */
export function Tabs<T extends string>({
  label,
  options,
  value,
  onChange,
  variant = "pill",
  className = "",
}: {
  label: string;
  options: readonly TabOption<T>[];
  value: T;
  onChange: (next: T) => void;
  variant?: "pill" | "underline";
  className?: string;
}) {
  const activeIdx = Math.max(
    0,
    options.findIndex((o) => o.id === value)
  );

  function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (options.length <= 1) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      const next = options[(activeIdx + 1) % options.length];
      if (next) onChange(next.id);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const prev = options[(activeIdx - 1 + options.length) % options.length];
      if (prev) onChange(prev.id);
    }
  }

  if (variant === "underline") {
    return (
      <div
        role="tablist"
        aria-label={label}
        onKeyDown={handleKeyDown}
        className={[
          "flex items-center gap-1 overflow-x-auto scrollbar-none scroll-fade-x border-b border-[var(--border-subtle)]",
          className,
        ]
          .filter(Boolean)
          .join(" ")}
      >
        {options.map((opt) => {
          const selected = opt.id === value;
          return (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => onChange(opt.id)}
              className={[
                "relative shrink-0 inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-sm font-medium whitespace-nowrap club-transition border-b-2 -mb-px",
                selected
                  ? "border-[var(--accent-primary)] text-[var(--accent-text)] font-semibold"
                  : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
              ].join(" ")}
            >
              <span>{opt.label}</span>
              {typeof opt.count === "number" ? (
                <span className="font-mono text-[11px] tabular-nums opacity-80">
                  ({opt.count})
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={handleKeyDown}
      className={[
        "inline-flex max-w-full items-center gap-1 overflow-x-auto scrollbar-none rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-1 shadow-[var(--shadow-soft)]",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {options.map((opt) => {
        const selected = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(opt.id)}
            className={[
              "shrink-0 inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-full text-sm font-semibold whitespace-nowrap club-transition",
              selected
                ? "bg-[var(--accent-cta)] text-[var(--accent-cta-ink)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]",
            ].join(" ")}
          >
            <span>{opt.label}</span>
            {typeof opt.count === "number" ? (
              <span className="font-mono text-[11px] tabular-nums opacity-85">
                {opt.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
