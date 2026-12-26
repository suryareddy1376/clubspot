import { describe, expect, it, vi, beforeEach } from "vitest";
import type { BackendDataClient } from "@/lib/aws/server";
import type { MemberRecord } from "@/lib/types/database";

const mockMemberUser: MemberRecord = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "volunteer@klu.ac.in",
  role: "member",
  is_active: true,
  full_name: "Club Volunteer",
  department: "CSE",
  year_of_study: "2nd Year",
  about: "",
  skills: [],
  github_url: null,
  linkedin_url: null,
  photo_path: null,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
};

const mockSupabase = {} as BackendDataClient;

vi.mock("@/lib/auth/session", async () => {
  const { apiError } = await import("@/lib/utils/api-response");
  return {
    requireApiAuth: vi.fn(async (requiredRole: "member" | "superior" = "member") => {
      if (requiredRole === "superior") {
        return {
          ok: false as const,
          response: apiError("Forbidden. Superior role is required for this action.", 403),
        };
      }
      return {
        ok: true as const,
        member: mockMemberUser,
        supabase: mockSupabase,
      };
    }),
  };
});

import { POST as createEventPost } from "@/app/api/events/route";
import { DELETE as removeEventParticipant } from "@/app/api/events/[id]/participants/route";
import { GET as getMarks, PUT as putMarks } from "@/app/api/events/[id]/marks/route";
import { GET as getFiles, POST as postFiles } from "@/app/api/files/route";
import { GET as getDashboard } from "@/app/api/dashboard/route";
import { GET as getOverallReport } from "@/app/api/reports/overall/route";
import { POST as createMember } from "@/app/api/members/route";
import { PATCH as patchMember } from "@/app/api/members/[id]/route";
import { POST as resetMemberPassword } from "@/app/api/members/[id]/password/route";
import { GET as getAdminActivity } from "@/app/api/admin/activity/route";
import { DELETE as bulkDeleteParticipants } from "@/app/api/participants/route";
import { DELETE as deleteParticipant } from "@/app/api/participants/[id]/route";

describe("API role-based access control for members", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("blocks members from creating events, reading/writing marks, accessing files, viewing dashboards, or exporting reports", async () => {
    const evRes = await createEventPost(
      new Request("http://localhost/api/events", { method: "POST", body: "{}" })
    );
    expect(evRes.status).toBe(403);

    const marksGetRes = await getMarks(
      new Request("http://localhost/api/events/550e8400-e29b-41d4-a716-446655440000/marks"),
      { params: Promise.resolve({ id: "550e8400-e29b-41d4-a716-446655440000" }) }
    );
    expect(marksGetRes.status).toBe(403);

    const marksPutRes = await putMarks(
      new Request("http://localhost/api/events/550e8400-e29b-41d4-a716-446655440000/marks", {
        method: "PUT",
        body: "{}",
      }),
      { params: Promise.resolve({ id: "550e8400-e29b-41d4-a716-446655440000" }) }
    );
    expect(marksPutRes.status).toBe(403);

    const filesGetRes = await getFiles(new Request("http://localhost/api/files"));
    expect(filesGetRes.status).toBe(403);

    const filesPostRes = await postFiles(
      new Request("http://localhost/api/files", { method: "POST" })
    );
    expect(filesPostRes.status).toBe(403);

    const dashRes = await getDashboard();
    expect(dashRes.status).toBe(403);

    const reportRes = await getOverallReport();
    expect(reportRes.status).toBe(403);

    const createMemberRes = await createMember(
      new Request("http://localhost/api/members", { method: "POST", body: "{}" })
    );
    expect(createMemberRes.status).toBe(403);

    const removeParticipantRes = await removeEventParticipant(
      new Request(
        "http://localhost/api/events/550e8400-e29b-41d4-a716-446655440000/participants?registrationId=660e8400-e29b-41d4-a716-446655440000",
        { method: "DELETE" }
      ),
      { params: Promise.resolve({ id: "550e8400-e29b-41d4-a716-446655440000" }) }
    );
    expect(removeParticipantRes.status).toBe(403);
  });

  it("blocks members from escalating their own role or editing another member profile", async () => {
    const escalateRes = await patchMember(
      new Request(`http://localhost/api/members/${mockMemberUser.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: "superior" }),
      }),
      { params: Promise.resolve({ id: mockMemberUser.id }) }
    );
    expect(escalateRes.status).toBe(403);

    const otherId = "22222222-2222-4222-8222-222222222222";
    const editOtherRes = await patchMember(
      new Request(`http://localhost/api/members/${otherId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ full_name: "Tampered" }),
      }),
      { params: Promise.resolve({ id: otherId }) }
    );
    expect(editOtherRes.status).toBe(403);
  });

  it("blocks members from reading the private activity log", async () => {
    const response = await getAdminActivity(
      new Request("http://localhost/api/admin/activity")
    );
    expect(response.status).toBe(403);
  });

  it("blocks members from deleting single or multiple participants", async () => {
    const singleRes = await deleteParticipant(
      new Request("http://localhost/api/participants/33333333-3333-4333-8333-333333333333", {
        method: "DELETE",
      }),
      {
        params: Promise.resolve({
          id: "33333333-3333-4333-8333-333333333333",
        }),
      }
    );
    expect(singleRes.status).toBe(403);

    const bulkRes = await bulkDeleteParticipants(
      new Request("http://localhost/api/participants", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ids: ["33333333-3333-4333-8333-333333333333"],
        }),
      })
    );
    expect(bulkRes.status).toBe(403);
  });

  it("blocks members from resetting another member's password", async () => {
    const res = await resetMemberPassword(
      new Request("http://localhost/api/members/other-user/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          newPassword: "new-secure-password-123",
          revokeSessions: true,
        }),
      }),
      {
        params: Promise.resolve({ id: "other-user" }),
      }
    );
    expect(res.status).toBe(403);
  });
});
