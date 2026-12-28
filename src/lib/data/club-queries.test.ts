import type { BackendDataClient } from "@/lib/aws/server";
import { describe, expect, it, vi } from "vitest";
import {
  extractRegNoFromEmail,
  getMemberAttendanceStatsMap,
  getMemberVolunteeringStatsMap,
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
            select: vi.fn(() => ({
              in: vi.fn((col: string, vals: string[]) =>
                Promise.resolve({
                  data: participants.filter((p) =>
                    col === "email"
                      ? vals.includes((p.email ?? "").toLowerCase())
                      : vals.includes(p.reg_no)
                  ),
                  error: null,
                })
              ),
            })),
          };
        }
        return {
          select: vi.fn(() => ({
            in: vi.fn().mockResolvedValue({ data: registrations, error: null }),
          })),
        };
      }),
    } as unknown as BackendDataClient;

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

  it("computes volunteered events for club members from created events and attendance logs", async () => {
    const events = [
      {
        id: "e1",
        name: "AI Bootcamp",
        event_date: "2026-11-10",
        created_by: "m1",
      },
      {
        id: "e2",
        name: "Cloud Jam",
        event_date: "2026-12-01",
        created_by: "m2",
      },
    ];
    const logs = [
      { event_id: "e1", changed_by: "m1" },
      { event_id: "e2", changed_by: "m1" },
    ];

    const supabase = {
      from: vi.fn((table: string) => {
        if (table === "events") {
          return {
            select: vi.fn(() => ({
              is: vi.fn().mockResolvedValue({ data: events, error: null }),
            })),
          };
        }
        if (table === "event_volunteers") {
          return {
            select: vi.fn(() => ({
              in: vi.fn().mockResolvedValue({
                data: [
                  {
                    event_id: "e2",
                    member_id: "m1",
                    can_mark_attendance: true,
                  },
                ],
                error: null,
              }),
            })),
          };
        }
        return {
          select: vi.fn(() => ({
            in: vi.fn().mockResolvedValue({ data: logs, error: null }),
          })),
        };
      }),
    } as unknown as BackendDataClient;

    const volunteering = await getMemberVolunteeringStatsMap(supabase, ["m1", "m3"]);
    expect(volunteering.get("m1")).toEqual({
      memberId: "m1",
      volunteeredCount: 2,
      events: [
        {
          eventId: "e2",
          eventName: "Cloud Jam",
          eventDate: "2026-12-01",
          roles: ["Marked attendance", "Attendance volunteer"],
        },
        {
          eventId: "e1",
          eventName: "AI Bootcamp",
          eventDate: "2026-11-10",
          roles: ["Created event", "Marked attendance"],
        },
      ],
    });
    expect(volunteering.get("m3")).toEqual({
      memberId: "m3",
      volunteeredCount: 0,
      events: [],
    });
  });
});
