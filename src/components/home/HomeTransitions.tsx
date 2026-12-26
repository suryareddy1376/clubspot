"use client";

import * as React from "react";

export interface SlidingTabOption<T extends string> {
  id: T;
  label: string;
}

/**
 * Zero-dependency segmented control powered by transitions.dev "Tabs sliding"
 * (16-tabs-sliding.md). Styled in ClubSpot white + orange.
 */
export function SlidingTabs<T extends string>({
  label,
  options,
  value,
  onChange,
  variant = "white",
  className = "",
}: {
  label: string;
  options: readonly SlidingTabOption<T>[];
  value: T;
  onChange: (next: T) => void;
  variant?: "white" | "soft";
  className?: string;
}) {
  const barRef = React.useRef<HTMLDivElement | null>(null);
  const pillRef = React.useRef<HTMLSpanElement | null>(null);
  const tabRefs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const mountedRef = React.useRef(false);

  const syncPill = React.useCallback((animate: boolean) => {
    const pill = pillRef.current;
    const idx = options.findIndex((o) => o.id === value);
    const activeTab = tabRefs.current[idx >= 0 ? idx : 0];
    if (!pill || !activeTab) return;

    const apply = () => {
      pill.style.transform = `translateX(${activeTab.offsetLeft}px)`;
      pill.style.width = `${activeTab.offsetWidth}px`;
    };

    if (!animate) {
      const prev = pill.style.transition;
      pill.style.transition = "none";
      apply();
      void pill.offsetWidth;
      pill.style.transition = prev;
    } else {
      apply();
    }
  }, [options, value]);

  React.useEffect(() => {
    const animate = mountedRef.current;
    mountedRef.current = true;
    const raf = requestAnimationFrame(() => syncPill(animate));
    return () => cancelAnimationFrame(raf);
  }, [syncPill]);

  React.useEffect(() => {
    const onResize = () => syncPill(false);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [syncPill]);

  return (
    <div
      ref={barRef}
      role="tablist"
      aria-label={label}
      className={[
        "t-tabs",
        variant === "soft" ? "t-tabs--soft" : "t-tabs--white",
        className,
      ].join(" ")}
    >
      <span ref={pillRef} className="t-tabs-pill" aria-hidden="true" />
      {options.map((opt, idx) => {
        const selected = opt.id === value;
        return (
          <button
            key={opt.id}
            ref={(el) => {
              tabRefs.current[idx] = el;
            }}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(opt.id)}
            className="t-tab home-focus"
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Zero-dependency FAQ disclosure powered by transitions.dev "Accordion expand"
 * (21-accordion.md): grid-template-rows 0fr -> 1fr + blur fade + cross-browser
 * symmetric chevron scaleY flip.
 */
export function HomeAccordionItem({
  question,
  answer,
  open,
  onToggle,
}: {
  question: string;
  answer: string;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <div
      className="t-acc home-faq-item overflow-hidden"
      data-open={open ? "true" : "false"}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="t-acc-head t-press home-focus w-full min-h-[60px] flex items-center justify-between gap-4 px-5 sm:px-6 py-4 text-left text-sm sm:text-base font-semibold text-[var(--h-ink)] hover:text-[var(--h-accent-text)]"
      >
        <span>{question}</span>
        <span className="t-acc-chevron shrink-0 text-[var(--h-accent)]" aria-hidden="true">
          <svg
            viewBox="0 0 16 16"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M4 6.5L8 10.5L12 6.5" />
          </svg>
        </span>
      </button>
      <div className="t-acc-panel">
        <div className="t-acc-panel-inner">
          <div className="px-5 sm:px-6 pb-5 pt-3 text-sm sm:text-base leading-relaxed text-[var(--h-body)] border-t border-[var(--h-border)]">
            {answer}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Subtle staggered section header reveal powered by transitions.dev
 * "Texts reveal" (18-texts-reveal.md). Progressive enhancement: defaults to
 * visible if IntersectionObserver is unavailable (SSR / older browsers).
 */
export function SectionReveal({
  eyebrow,
  heading,
  className = "",
}: {
  eyebrow: string;
  heading: string;
  className?: string;
}) {
  const ref = React.useRef<HTMLDivElement | null>(null);
  const [shown, setShown] = React.useState(true);

  React.useEffect(() => {
    const el = ref.current;
    if (
      !el ||
      typeof IntersectionObserver === "undefined" ||
      (typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches)
    ) {
      setShown(true);
      return;
    }

    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.92) {
      setShown(true);
      return;
    }

    setShown(false);
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShown(true);
          observer.disconnect();
        }
      },
      { threshold: 0.15 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={["t-stagger space-y-2", shown ? "is-shown" : "", className].join(" ")}
    >
      <p className="t-stagger-line t-stagger-line--1 font-mono text-xs font-semibold uppercase tracking-[0.08em] text-[var(--h-accent-text)]">
        {eyebrow}
      </p>
      <h2 className="t-stagger-line t-stagger-line--2 home-display text-3xl sm:text-4xl font-bold tracking-[-0.025em] leading-[1.12] text-[var(--h-ink)]">
        {heading}
      </h2>
    </div>
  );
}
