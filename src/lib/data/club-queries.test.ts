import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import {
  extractRegNoFromEmail,
  getMemberAttendanceStatsMap,
} from "./club-queries";

describe("member attendance lookup", () => {
  it("derives registration numbers only from KLU institutional email addresses", () => {
    expect(extractRegNoFromEmail(" 99240040053@klu.ac.in ")).toBe(
      "99240040053"
    );
    expect(extractRegNoFromEmail("student@personal.example")).toBeNull();
    expect(extractRegNoFromEmail("12345@klu.ac.in")).toBeNull();
  });

  it("matches participants by registration number and returns zero counts when absent", async () => {
    const participants = [
      { id: "p1", reg_no: "99240040053", email: "" },
    ];
    const registrations = [
      {
        participant_id: "p1",
        attended: true,
        events: {
          id: "e1",
          name: "Club Workshop",
          event_date: "2026-10-12",
        },
      },
    ];
    const supabase = {
      from: vi.fn((table: string) => {
        if (table === "participants") {
          return {
            select: vi.fn().mockResolvedValue({
              data: participants,
              error: null,
            }),
          };
        }
        return {
          select: vi.fn(() => ({
            in: vi.fn().mockResolvedValue({ data: registrations, error: null }),
          })),
        };
      }),
    } as unknown as SupabaseClient;

    const stats = await getMemberAttendanceStatsMap(supabase, [
      " 99240040053@KLU.AC.IN ",
      "no-events@klu.ac.in",
    ]);

    expect(stats.get("99240040053@klu.ac.in")).toMatchObject({
      participantId: "p1",
      regNo: "99240040053",
      registeredCount: 1,
      attendedCount: 1,
      history: [
        {
          eventId: "e1",
          eventName: "Club Workshop",
          attended: true,
        },
      ],
    });
    expect(stats.get("no-events@klu.ac.in")).toMatchObject({
      participantId: null,
      registeredCount: 0,
      attendedCount: 0,
      history: [],
    });
  });
});
