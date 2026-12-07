import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { ThemeSwitcher } from "@/components/theme/ThemeSwitcher";

function mockMatchMedia(prefersDark: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query === "(prefers-color-scheme: dark)" ? prefersDark : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe("ThemeProvider and ThemeSwitcher", () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
    document.documentElement.removeAttribute("data-theme-preference");
  });

  it("cycles separate button through Dark -> Light -> System -> Dark", () => {
    mockMatchMedia(false);

    render(
      <ThemeProvider>
        <ThemeSwitcher />
      </ThemeProvider>
    );

    const toggle = screen.getByRole("button", { name: /Change theme/i });
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(toggle).toHaveTextContent("Dark");

    fireEvent.click(toggle);
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(toggle).toHaveTextContent("Light");
    expect(window.localStorage.getItem("clubspot-theme")).toBe("light");

    fireEvent.click(toggle);
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.documentElement.dataset.themePreference).toBe("system");
    expect(toggle).toHaveTextContent("System");
    expect(window.localStorage.getItem("clubspot-theme")).toBe("system");

    fireEvent.click(toggle);
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(toggle).toHaveTextContent("Dark");
  });

  it("supports direct selection via segmented Light, Dark, and System buttons", () => {
    mockMatchMedia(true);

    render(
      <ThemeProvider>
        <ThemeSwitcher variant="segmented" />
      </ThemeProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: "Light" }));
    expect(document.documentElement.dataset.theme).toBe("light");

    fireEvent.click(screen.getByRole("button", { name: "System" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.dataset.themePreference).toBe("system");
  });
});
