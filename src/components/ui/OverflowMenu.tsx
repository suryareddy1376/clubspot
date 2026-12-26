"use client";

import * as React from "react";
import { DotsThreeVertical } from "@phosphor-icons/react";

export interface OverflowMenuItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  href?: string;
  tone?: "default" | "danger" | "accent";
  disabled?: boolean;
  onSelect?: () => void;
}

/**
 * Accessible overflow menu (⋯) keeping rare, secondary, and high-risk bulk
 * actions out of accidental tap zones on mobile and clutter-free on laptop.
 */
export function OverflowMenu({
  items,
  label = "More actions",
  align = "right",
  className = "",
}: {
  items: OverflowMenuItem[];
  label?: string;
  align?: "left" | "right";
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const rootRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (items.length === 0) return null;

  return (
    <div ref={rootRef} className={["relative inline-block", className].join(" ")}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="w-11 h-11 inline-flex items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-highlight)] motion-squash"
      >
        <DotsThreeVertical size={20} weight="bold" aria-hidden="true" />
      </button>

      {open ? (
        <div
          role="menu"
          aria-label={label}
          style={{ boxShadow: "var(--shadow-menu)" }}
          className={[
            "av-enter absolute z-40 mt-2 w-56 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-1.5",
            align === "right" ? "right-0" : "left-0",
          ].join(" ")}
        >
          {items.map((item) => {
            const toneClass =
              item.tone === "danger"
                ? "text-[var(--danger-text)] hover:bg-[var(--danger-bg)]"
                : item.tone === "accent"
                  ? "text-[var(--accent-text)] hover:bg-[var(--accent-surface)]"
                  : "text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]";

            if (item.href) {
              return (
                <a
                  key={item.id}
                  href={item.href}
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className={[
                    "flex items-center gap-2.5 px-3 py-2.5 min-h-[44px] rounded-lg body-5 club-transition",
                    toneClass,
                  ].join(" ")}
                >
                  {item.icon ? <span className="shrink-0">{item.icon}</span> : null}
                  <span className="truncate">{item.label}</span>
                </a>
              );
            }

            return (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={() => {
                  setOpen(false);
                  item.onSelect?.();
                }}
                className={[
                  "w-full flex items-center gap-2.5 px-3 py-2.5 min-h-[44px] rounded-lg body-5 text-left club-transition disabled:opacity-45 disabled:pointer-events-none",
                  toneClass,
                ].join(" ")}
              >
                {item.icon ? <span className="shrink-0">{item.icon}</span> : null}
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
