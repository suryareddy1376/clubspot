import { describe, expect, it } from "vitest";
import { canUserUnmarkAttendance, getLocalDateKey } from "./timezone";

describe("same-day attendance undo rules", () => {
  it("computes local IST date accurately across UTC midnight boundaries", () => {
    // 2026-12-07T19:00:00Z is 2026-12-08 00:30:00 IST
    expect(getLocalDateKey("2026-12-07T19:00:00Z", "Asia/Kolkata")).toBe(
      "2026-12-08"
    );
    // 2026-12-07T18:00:00Z is 2026-12-07 23:30:00 IST
    expect(getLocalDateKey("2026-12-07T18:00:00Z", "Asia/Kolkata")).toBe(
      "2026-12-07"
    );
  });

  it("allows a member to undo their own marking on the same day", () => {
    const res = canUserUnmarkAttendance({
      role: "member",
      currentMemberId: "member-1",
      attended: true,
      markedBy: "member-1",
      markedAt: "2026-12-07T06:00:00Z",
      now: new Date("2026-12-07T12:00:00Z"),
      timeZone: "Asia/Kolkata",
    });
    expect(res.allowed).toBe(true);
  });

  it("blocks a member from undoing someone else's marking", () => {
    const res = canUserUnmarkAttendance({
      role: "member",
      currentMemberId: "member-1",
      attended: true,
      markedBy: "member-2",
      markedAt: "2026-12-07T06:00:00Z",
      now: new Date("2026-12-07T12:00:00Z"),
      timeZone: "Asia/Kolkata",
    });
    expect(res.allowed).toBe(false);
  });

  it("blocks a member from undoing their own marking on a subsequent day", () => {
    const res = canUserUnmarkAttendance({
      role: "member",
      currentMemberId: "member-1",
      attended: true,
      markedBy: "member-1",
      markedAt: "2026-12-06T12:00:00Z",
      now: new Date("2026-12-07T12:00:00Z"),
      timeZone: "Asia/Kolkata",
    });
    expect(res.allowed).toBe(false);
  });

  it("allows a superior to undo any marking at any time", () => {
    const res = canUserUnmarkAttendance({
      role: "superior",
      currentMemberId: "superior-1",
      attended: true,
      markedBy: "member-2",
      markedAt: "2026-11-01T10:00:00Z",
      now: new Date("2026-12-07T12:00:00Z"),
      timeZone: "Asia/Kolkata",
    });
    expect(res.allowed).toBe(true);
  });
});
