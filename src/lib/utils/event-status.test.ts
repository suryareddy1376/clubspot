import { describe, expect, it } from "vitest";
import { getDefaultEventStatus, localDateInputValue } from "./event-status";

describe("event status defaults", () => {
  const today = new Date(2026, 11, 7, 12);

  it("uses the local date for event form defaults", () => {
    expect(localDateInputValue(today)).toBe("2026-12-07");
  });

  it.each([
    ["2026-12-08", "upcoming"],
    ["2026-12-07", "ongoing"],
    ["2026-12-06", "completed"],
  ] as const)("maps %s to %s", (date, status) => {
    expect(getDefaultEventStatus(date, today)).toBe(status);
  });
});
