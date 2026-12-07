import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { MemberRecord } from "@/lib/types/database";

const mockRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: mockRefresh,
    replace: vi.fn(),
    push: vi.fn(),
  }),
}));

import { MembersAdminClient } from "@/components/admin/MembersAdminClient";

const superiorUser: MemberRecord = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "lead@klu.ac.in",
  role: "superior",
  is_active: true,
  full_name: "Club Lead",
  department: "CSE",
  year_of_study: "4th Year",
  about: "",
  skills: [],
  github_url: null,
  linkedin_url: null,
  photo_path: null,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
};

const normalMember: MemberRecord = {
  ...superiorUser,
  id: "22222222-2222-4222-8222-222222222222",
  email: "volunteer@klu.ac.in",
  role: "member",
  full_name: "Club Volunteer",
};

describe("MembersAdminClient superior account & permission management", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockRefresh.mockReset();
  });

  it("allows a superior to create a new member account and toggle permissions between Member and Superior", async () => {
    const createdMember: MemberRecord = {
      ...superiorUser,
      id: "33333333-3333-4333-8333-333333333333",
      email: "priya@klu.ac.in",
      role: "member",
      full_name: "Priya Venkatesh",
      department: "ECE",
      year_of_study: "2nd Year",
    };

    const promotedMember: MemberRecord = {
      ...normalMember,
      role: "superior",
    };

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ member: createdMember }), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ member: promotedMember }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );

    vi.stubGlobal("fetch", fetchMock);

    render(
      <MembersAdminClient
        initialMembers={[superiorUser, normalMember]}
        currentMemberId={superiorUser.id}
        adminConfigured={true}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Add member account/i }));

    fireEvent.change(screen.getByLabelText(/Full name/i), {
      target: { value: "Priya Venkatesh" },
    });
    fireEvent.change(screen.getByLabelText(/Club email/i), {
      target: { value: "priya@klu.ac.in" },
    });
    fireEvent.change(screen.getByLabelText(/Initial password/i), {
      target: { value: "StrongPass123" },
    });
    fireEvent.change(screen.getByLabelText(/Department/i), {
      target: { value: "ECE" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() => {
      expect(screen.getByText("Priya Venkatesh")).toBeInTheDocument();
    });

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/members",
      expect.objectContaining({ method: "POST" })
    );

    fireEvent.change(
      screen.getByLabelText("Permission for volunteer@klu.ac.in"),
      { target: { value: "superior" } }
    );

    await waitFor(() => {
      expect(
        screen.getByText(/Updated Club Volunteer permission to Superior/i)
      ).toBeInTheDocument();
    });

    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      `/api/members/${normalMember.id}`,
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ role: "superior" }),
      })
    );
  });
});
