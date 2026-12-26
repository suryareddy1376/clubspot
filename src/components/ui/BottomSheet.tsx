"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { X } from "@phosphor-icons/react";

/**
 * Responsive BottomSheet (mobile < 640px) / centered Dialog (tablet & laptop).
 * Keeps secondary forms off the first screen on mobile while respecting
 * safe areas, overscroll-behavior: contain, Escape key, and 44px close target.
 */
export function BottomSheet({
  open,
  title,
  description,
  onClose,
  children,
  maxWidthClass = "sm:max-w-lg",
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidthClass?: string;
}) {
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!open || !mounted) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[var(--backdrop-scrim)] overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{ boxShadow: "var(--shadow-menu)" }}
        className={[
          "av-enter w-full rounded-t-2xl sm:rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] max-h-[90dvh] flex flex-col overscroll-contain pb-safe",
          maxWidthClass,
        ].join(" ")}
      >
        {/* Mobile grab handle */}
        <div className="flex justify-center pt-2.5 pb-1 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-[var(--border-highlight)]" />
        </div>

        <div className="flex items-start justify-between gap-3 px-5 pt-3 sm:pt-5 pb-3 border-b border-[var(--border-subtle)] shrink-0">
          <div className="min-w-0 space-y-0.5">
            <h2 className="heading-6 text-[var(--text-primary)] truncate">
              {title}
            </h2>
            {description ? (
              <p className="caption-4 text-[var(--text-secondary)]">
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="w-11 h-11 -mr-2 -mt-1 shrink-0 inline-flex items-center justify-center rounded-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] motion-squash"
          >
            <X size={18} weight="bold" aria-hidden="true" />
          </button>
        </div>

        <div className="overflow-y-auto overscroll-contain px-5 py-4 space-y-4">
          {children}
        </div>
      </div>
    </div>,
    document.body
  );
}
