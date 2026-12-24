export default function PortalLoading() {
  return (
    <div
      className="space-y-6 animate-pulse"
      aria-busy="true"
      aria-label="Loading page"
    >
      <div className="space-y-2 pb-6 border-b border-[var(--border-subtle)]">
        <div className="h-3 w-24 rounded bg-[var(--bg-surface-2)]" />
        <div className="h-8 w-56 rounded-lg bg-[var(--bg-surface-2)]" />
        <div className="h-4 w-80 max-w-full rounded bg-[var(--bg-surface-2)]" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-24 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
          />
        ))}
      </div>

      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-20 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
          />
        ))}
      </div>
    </div>
  );
}
