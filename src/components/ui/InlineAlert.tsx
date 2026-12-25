import * as React from "react";

export type AlertTone = "info" | "success" | "warning" | "danger";

const ALERT_STYLES: Record<AlertTone, string> = {
  info: "bg-[var(--accent-surface)] text-[var(--info-text)] border-[var(--accent-border)]",
  success:
    "bg-[var(--success-bg)] text-[var(--success-text)] border-[var(--success-border)]",
  warning:
    "bg-[var(--warning-bg)] text-[var(--warning-text)] border-[var(--warning-border)]",
  danger:
    "bg-[var(--danger-bg)] text-[var(--danger-text)] border-[var(--danger-border)]",
};

/** Calm, specific inline banner for errors, confirmations, and setup notices. */
export function InlineAlert({
  tone = "info",
  title,
  message,
  action,
  className = "",
}: {
  tone?: AlertTone;
  title?: string;
  message: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "danger" || tone === "warning" ? "alert" : "status"}
      className={[
        "rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 av-enter",
        tone === "success" ? "motion-celebrate" : "",
        ALERT_STYLES[tone],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div className="space-y-0.5">
        {title ? <p className="body-4">{title}</p> : null}
        <p className="body-6">{message}</p>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
