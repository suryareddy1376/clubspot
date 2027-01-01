"use client";

import * as React from "react";
import { ShieldWarning, X } from "@phosphor-icons/react";

/**
 * Client-side deterrent for common DevTools shortcuts and context menu inspect.
 * Note: browsers cannot strictly prevent Developer Tools; real access control
 * and data protection remain enforced on the server via auth, RBAC, and RLS.
 */
export function DevToolsGuard() {
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState<
    "shortcut" | "contextmenu" | null
  >(null);

  React.useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    const showNotice = (nextReason: "shortcut" | "contextmenu") => {
      setReason(nextReason);
      setOpen(true);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const mod = event.ctrlKey || event.metaKey;

      const isF12 = event.key === "F12";
      const isInspectCombo =
        mod &&
        ((event.shiftKey && (key === "i" || key === "j" || key === "c")) ||
          (event.altKey && (key === "i" || key === "j" || key === "c")));
      const isViewSource = mod && !event.shiftKey && key === "u";

      if (isF12 || isInspectCombo || isViewSource) {
        event.preventDefault();
        event.stopPropagation();
        showNotice("shortcut");
      } else if (event.key === "Escape" && open) {
        event.stopPropagation();
        setOpen(false);
      }
    };

    const handleContextMenu = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "A" ||
          Boolean(target.closest("a")) ||
          target.isContentEditable)
      ) {
        return;
      }
      if (window.getSelection()?.toString().trim()) {
        return;
      }
      event.preventDefault();
      showNotice("contextmenu");
    };

    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("contextmenu", handleContextMenu, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("contextmenu", handleContextMenu, true);
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[var(--backdrop-scrim)] backdrop-blur-[2px]"
      onClick={() => setOpen(false)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="devtools-guard-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-6 shadow-[var(--shadow-menu)] space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-text)]">
              <ShieldWarning size={22} weight="bold" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="devtools-guard-title"
                className="font-display text-lg font-semibold text-[var(--text-primary)]"
              >
                Developer Options Restricted
              </h2>
              <p className="caption-5 text-[var(--text-muted)]">
                ClubSpot Security Notice
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close notice"
            onClick={() => setOpen(false)}
            className="cursor-pointer inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] club-transition"
          >
            <X size={16} weight="bold" aria-hidden="true" />
          </button>
        </div>

        <p className="body-6 text-[var(--text-secondary)]">
          {reason === "contextmenu"
            ? "Right-click inspect is disabled on ClubSpot to protect the workspace. Normal copy and paste still work inside text fields."
            : "Developer tools and page-source shortcuts are disabled on ClubSpot to help protect the workspace."}
        </p>

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="cursor-pointer inline-flex min-h-[42px] items-center justify-center rounded-xl bg-[var(--accent-cta)] px-5 button-sm text-[var(--accent-cta-ink)] hover:bg-[var(--accent-primary-hover)] active:scale-95 club-transition"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
