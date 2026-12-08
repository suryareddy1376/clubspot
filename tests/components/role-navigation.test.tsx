import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { MemberRecord } from "@/lib/types/database";

vi.mock("next/navigation", () => ({
  usePathname: () => "/events",
  useRouter: () => ({
    replace: vi.fn(),
    refresh: vi.fn(),
    push: vi.fn(),
  }),
}));

import { AppShell } from "@/components/layout/AppShell";

const baseMember: MemberRecord = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "student@klu.ac.in",
  role: "member",
  is_active: true,
  full_name: "Arun Kumar",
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

describe("Role-aware navigation and Command Palette", () => {
  it("hides Dashboard, Files, and Accounts from members in nav and Cmd+K palette", () => {
    render(
      <AppShell member={{ ...baseMember, role: "member" }}>
        <div>Portal body</div>
      </AppShell>
    );

    expect(screen.getAllByText("Events").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Participants").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Members").length).toBeGreaterThan(0);
    expect(screen.getAllByText("My Profile").length).toBeGreaterThan(0);

    expect(screen.queryByText("Dashboard")).not.toBeInTheDocument();
    expect(screen.queryByText("Files")).not.toBeInTheDocument();
    expect(screen.queryByText("Accounts")).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Open quick jump command palette"));
    expect(screen.getByRole("dialog", { name: "Quick command palette" })).toBeInTheDocument();
    expect(screen.queryByText("Dashboard")).not.toBeInTheDocument();
    expect(screen.queryByText("Files")).not.toBeInTheDocument();
    expect(screen.queryByText("Accounts")).not.toBeInTheDocument();
  });

  it("shows Dashboard, Files, and Accounts menu items to superiors", () => {
    render(
      <AppShell member={{ ...baseMember, role: "superior" }}>
        <div>Portal body</div>
      </AppShell>
    );

    expect(screen.getAllByText("Dashboard").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Files").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Accounts").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Events").length).toBeGreaterThan(0);
    expect(screen.queryByText("Activity Log")).not.toBeInTheDocument();
  });

  it("gives Super Admin the superior navigation plus a private activity log", () => {
    render(
      <AppShell member={{ ...baseMember, role: "super_admin" }}>
        <div>Portal body</div>
      </AppShell>
    );

    expect(screen.getAllByText("Dashboard").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Files").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Accounts").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Activity Log").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Super Admin").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByLabelText("Open quick jump command palette"));
    expect(screen.getAllByText("Activity Log").length).toBeGreaterThan(0);
  });

  it("keeps the navigation drawer closed by default and opens/closes on button click", () => {
    render(
      <AppShell member={{ ...baseMember, role: "member" }}>
        <div>Portal body</div>
      </AppShell>
    );

    const drawer = screen.getByLabelText("Navigation drawer");
    expect(drawer).toHaveAttribute("aria-hidden", "true");

    fireEvent.click(screen.getByLabelText("Open navigation drawer"));
    expect(drawer).toHaveAttribute("aria-hidden", "false");

    fireEvent.click(screen.getByLabelText("Close drawer"));
    expect(drawer).toHaveAttribute("aria-hidden", "true");
  });
});
