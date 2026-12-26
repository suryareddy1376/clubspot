"use client";

import * as React from "react";
import { CheckCircle, Info, Warning, X, XCircle } from "@phosphor-icons/react";

export type ToastTone = "info" | "success" | "warning" | "danger";

export interface ToastItem {
  id: string;
  tone: ToastTone;
  title?: string;
  message: string;
}

interface ToastContextValue {
  pushToast: (toast: Omit<ToastItem, "id">, durationMs?: number) => void;
  dismissToast: (id: string) => void;
}

const ToastContext = React.createContext<ToastContextValue | null>(null);

const TONE_STYLES: Record<
  ToastTone,
  { border: string; iconColor: string; icon: React.ReactNode }
> = {
  info: {
    border: "border-[var(--info-border)]",
    iconColor: "text-[var(--info-text)]",
    icon: <Info size={18} weight="bold" aria-hidden="true" />,
  },
  success: {
    border: "border-[var(--success-border)]",
    iconColor: "text-[var(--success-text)]",
    icon: <CheckCircle size={18} weight="bold" aria-hidden="true" />,
  },
  warning: {
    border: "border-[var(--warning-border)]",
    iconColor: "text-[var(--warning-text)]",
    icon: <Warning size={18} weight="bold" aria-hidden="true" />,
  },
  danger: {
    border: "border-[var(--danger-border)]",
    iconColor: "text-[var(--danger-text)]",
    icon: <XCircle size={18} weight="bold" aria-hidden="true" />,
  },
};

/**
 * Shared toast notification provider rendered once at app root.
 * Solid opaque surface with distinct semantic icons and 44px dismiss buttons.
 */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<ToastItem[]>([]);
  const timersRef = React.useRef<Map<string, number>>(new Map());

  const dismissToast = React.useCallback((id: string) => {
    const t = timersRef.current.get(id);
    if (t) {
      window.clearTimeout(t);
      timersRef.current.delete(id);
    }
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = React.useCallback(
    (toast: Omit<ToastItem, "id">, durationMs = 4200) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setItems((prev) => [...prev.slice(-3), { ...toast, id }]);
      if (durationMs > 0) {
        const timer = window.setTimeout(() => dismissToast(id), durationMs);
        timersRef.current.set(id, timer);
      }
    },
    [dismissToast]
  );

  React.useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      timers.clear();
    };
  }, []);

  return (
    <ToastContext.Provider value={{ pushToast, dismissToast }}>
      {children}
      <div
        aria-live="polite"
        aria-label="Notifications"
        className="pointer-events-none fixed bottom-20 lg:bottom-6 right-4 left-4 sm:left-auto z-[70] flex flex-col gap-2 sm:w-full sm:max-w-sm pb-safe"
      >
        {items.map((item) => {
          const meta = TONE_STYLES[item.tone];
          return (
            <div
              key={item.id}
              role={item.tone === "danger" || item.tone === "warning" ? "alert" : "status"}
              style={{ boxShadow: "var(--shadow-menu)" }}
              className={[
                "pointer-events-auto av-enter flex items-start gap-3 rounded-2xl border bg-[var(--bg-elevated)] px-4 py-3 text-[var(--text-primary)]",
                meta.border,
              ].join(" ")}
            >
              <span className={["mt-0.5 shrink-0", meta.iconColor].join(" ")}>
                {meta.icon}
              </span>
              <div className="min-w-0 flex-1 space-y-0.5">
                {item.title ? (
                  <p className="body-4 text-[var(--text-primary)]">{item.title}</p>
                ) : null}
                <p className="body-6 text-[var(--text-secondary)]">
                  {item.message}
                </p>
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismissToast(item.id)}
                className="-mr-2 -mt-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] club-transition"
              >
                <X size={16} weight="bold" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

const NOOP_TOAST: ToastContextValue = {
  pushToast: () => {},
  dismissToast: () => {},
};

/** Safe hook that works even inside isolated component tests without ToastProvider. */
export function useToast(): ToastContextValue {
  return React.useContext(ToastContext) ?? NOOP_TOAST;
}
