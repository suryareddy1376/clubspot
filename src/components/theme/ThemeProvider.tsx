"use client";

import * as React from "react";

export type ThemePreference = "dark" | "light" | "system";
export type ResolvedTheme = "dark" | "light";

const STORAGE_KEY = "clubspot-theme";

interface ThemeContextValue {
  theme: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setTheme: (next: ThemePreference) => void;
  cycleTheme: () => void;
}

const ThemeContext = React.createContext<ThemeContextValue | null>(null);

export function resolveSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined") return "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

export function resolveThemePreference(pref: ThemePreference): ResolvedTheme {
  if (pref === "light") return "light";
  if (pref === "dark") return "dark";
  return resolveSystemTheme();
}

export function readStoredTheme(): ThemePreference {
  if (typeof window === "undefined") return "dark";
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === "light" || raw === "dark" || raw === "system") {
      return raw;
    }
  } catch {
    // Ignore storage access errors
  }
  return "dark";
}

export function applyThemeToDocument(pref: ThemePreference): ResolvedTheme {
  const resolved = resolveThemePreference(pref);
  if (typeof document !== "undefined") {
    const root = document.documentElement;
    root.dataset.theme = resolved;
    root.dataset.themePreference = pref;
    root.classList.toggle("dark", resolved === "dark");
    root.classList.toggle("light", resolved === "light");
    root.style.colorScheme = resolved;

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute(
        "content",
        resolved === "light" ? "#ffffff" : "#010102"
      );
    }
  }
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, pref);
    } catch {
      // Ignore storage access errors
    }
  }
  return resolved;
}

const CYCLE_ORDER: ThemePreference[] = ["dark", "light", "system"];

export function getNextThemePreference(
  current: ThemePreference
): ThemePreference {
  const idx = CYCLE_ORDER.indexOf(current);
  return CYCLE_ORDER[(idx + 1) % CYCLE_ORDER.length]!;
}

/** Provides synchronized Light ("white"), Dark, and System theme state across the app. */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = React.useState<ThemePreference>("dark");
  const [resolvedTheme, setResolvedTheme] =
    React.useState<ResolvedTheme>("dark");

  React.useEffect(() => {
    const stored = readStoredTheme();
    setThemeState(stored);
    setResolvedTheme(applyThemeToDocument(stored));

    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        window.location.reload();
      }
    };
    window.addEventListener("pageshow", handlePageShow);
    return () => window.removeEventListener("pageshow", handlePageShow);
  }, []);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = () => {
      if (theme === "system") {
        setResolvedTheme(applyThemeToDocument("system"));
      }
    };
    media.addEventListener("change", handleChange);
    return () => media.removeEventListener("change", handleChange);
  }, [theme]);

  const setTheme = React.useCallback((next: ThemePreference) => {
    setThemeState(next);
    setResolvedTheme(applyThemeToDocument(next));
  }, []);

  const cycleTheme = React.useCallback(() => {
    setThemeState((prev) => {
      const next = getNextThemePreference(prev);
      setResolvedTheme(applyThemeToDocument(next));
      return next;
    });
  }, []);

  const value = React.useMemo(
    () => ({ theme, resolvedTheme, setTheme, cycleTheme }),
    [theme, resolvedTheme, setTheme, cycleTheme]
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

/** Reads the shared theme context, with standalone fallback for isolated component renders/tests. */
export function useTheme(): ThemeContextValue {
  const ctx = React.useContext(ThemeContext);
  const [fallbackTheme, setFallbackTheme] = React.useState<ThemePreference>(() =>
    readStoredTheme()
  );
  const [fallbackResolved, setFallbackResolved] =
    React.useState<ResolvedTheme>(() =>
      resolveThemePreference(readStoredTheme())
    );

  const fallbackSetTheme = React.useCallback((next: ThemePreference) => {
    setFallbackTheme(next);
    setFallbackResolved(applyThemeToDocument(next));
  }, []);

  const fallbackCycleTheme = React.useCallback(() => {
    setFallbackTheme((prev) => {
      const next = getNextThemePreference(prev);
      setFallbackResolved(applyThemeToDocument(next));
      return next;
    });
  }, []);

  if (ctx) return ctx;
  return {
    theme: fallbackTheme,
    resolvedTheme: fallbackResolved,
    setTheme: fallbackSetTheme,
    cycleTheme: fallbackCycleTheme,
  };
}
