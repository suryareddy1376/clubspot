import * as React from "react";
import { Card } from "./Card";

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: "left" | "right" | "center";
  className?: string;
  headerClassName?: string;
  render: (row: T) => React.ReactNode;
}

/**
 * Shared responsive DataTable: renders a calm bordered table on tablet/desktop
 * and automatic stacked rows on mobile (< md) with zero horizontal scroll.
 */
export function DataTable<T>({
  rows,
  columns,
  getRowKey,
  renderMobileCard,
  breakpoint = "md",
  ariaLabel,
  className = "",
}: {
  rows: readonly T[];
  columns: readonly DataTableColumn<T>[];
  getRowKey: (row: T, index: number) => string;
  renderMobileCard: (row: T, index: number) => React.ReactNode;
  breakpoint?: "md" | "lg";
  ariaLabel?: string;
  className?: string;
}) {
  const desktopVisibility = breakpoint === "lg" ? "hidden lg:block" : "hidden md:block";
  const mobileVisibility = breakpoint === "lg" ? "lg:hidden" : "md:hidden";

  return (
    <div className={className}>
      <Card padding="none" className={[desktopVisibility, "overflow-hidden"].join(" ")}>
        <div className="overflow-x-auto">
          <table aria-label={ariaLabel} className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-[var(--border-strong)] bg-[var(--bg-surface)]">
                {columns.map((col) => (
                  <th
                    key={col.key}
                    className={[
                      "px-4 py-3 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)] whitespace-nowrap",
                      col.align === "right"
                        ? "text-right"
                        : col.align === "center"
                          ? "text-center"
                          : "text-left",
                      col.headerClassName ?? "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {col.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] bg-[var(--bg-elevated)] text-sm">
              {rows.map((row, idx) => (
                <tr
                  key={getRowKey(row, idx)}
                  className="hover:bg-[var(--bg-subtle)] transition-colors"
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={[
                        "px-4 py-3 align-middle text-[var(--text-primary)]",
                        col.align === "right"
                          ? "text-right"
                          : col.align === "center"
                            ? "text-center"
                            : "text-left",
                        col.className ?? "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className={[mobileVisibility, "space-y-3"].join(" ")}>
        {rows.map((row, idx) => (
          <Card key={getRowKey(row, idx)} padding="sm" surface={3}>
            {renderMobileCard(row, idx)}
          </Card>
        ))}
      </div>
    </div>
  );
}
