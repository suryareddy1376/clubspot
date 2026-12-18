import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: vi.fn(),
    push: vi.fn(),
  }),
}));
import { MembersDirectoryClient } from "@/components/members/MembersDirectoryClient";
import { ParticipantsSearchClient } from "@/components/participants/ParticipantsSearchClient";
import type { MemberRecord, ParticipantRecord } from "@/lib/types/database";

const member: MemberRecord = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "member@klu.ac.in",
  role: "member",
  is_active: true,
  full_name: "Club Member",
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

const participant: ParticipantRecord = {
  id: "22222222-2222-4222-8222-222222222222",
  reg_no: "99240040053",
  full_name: "Student Participant",
  department: "CSE",
  year_of_study: "2nd Year",
  email: "",
  phone: "",
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
};

describe("directory search inputs", () => {
  it("does not focus or autofill the participant search on mount", () => {
    render(
      <ParticipantsSearchClient
        initialParticipants={[
          { ...participant, eventsRegistered: 0, eventsAttended: 0 },
        ]}
      />
    );

    const search = screen.getByRole("searchbox", {
      name: "Search participant by registration number or name",
    });
    expect(search).not.toHaveFocus();
    expect(search).toHaveAttribute("autocomplete", "off");
    expect(search).toHaveAttribute("name", "directory-search");
  });

  it("disables browser autofill on the member directory search", () => {
    render(
      <MembersDirectoryClient
        entries={[{ member, volunteering: null }]}
        currentMemberId={member.id}
      />
    );

    const search = screen.getByRole("searchbox", {
      name: "Search club members by name, email, department, or skill",
    });
    expect(search).not.toHaveFocus();
    expect(search).toHaveAttribute("autocomplete", "off");
    expect(search).toHaveAttribute("name", "directory-search");
  });
});
