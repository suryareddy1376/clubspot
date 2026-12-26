import * as React from "react";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MainLandingClient } from "@/components/home/MainLandingClient";

describe("Main page (/) and /login route linkage", () => {
  it("renders main landing page with /login links and interactive role preview", () => {
    render(
      <MainLandingClient signedInRole={null} signedInName={null} />
    );

    expect(
      screen.getByRole("heading", {
        name: /Build events, track builders, run the club in one place/i,
      })
    ).toBeInTheDocument();

    const signInLinks = screen
      .getAllByRole("link")
      .filter((el) => el.getAttribute("href") === "/login");
    expect(signInLinks.length).toBeGreaterThanOrEqual(3);

    expect(screen.getByText("Superior Workspace")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Member view" }));
    expect(screen.getByText("Member Volunteer Desk")).toBeInTheDocument();
  });

  it("supports all 6 walkthrough steps with Next/Previous navigation and keyboard controls", () => {
    render(
      <MainLandingClient signedInRole={null} signedInName={null} />
    );

    // Step 1 shown by default
    expect(
      screen.getByRole("heading", { name: "Create Event & Choose Format" })
    ).toBeInTheDocument();

    // Advance via Next step button
    fireEvent.click(screen.getByRole("button", { name: /Next step/i }));
    expect(
      screen.getByRole("heading", {
        name: "Import Participants Once (Zero Duplicates)",
      })
    ).toBeInTheDocument();

    // Go back via Previous step button
    fireEvent.click(screen.getByRole("button", { name: /Previous step/i }));
    expect(
      screen.getByRole("heading", { name: "Create Event & Choose Format" })
    ).toBeInTheDocument();

    // Verify step pills switch cleanly
    fireEvent.click(screen.getByRole("tab", { name: /03\s*Volunteers & Teams/i }));
    expect(
      screen.getByRole("heading", {
        name: "Assign Event Volunteers & Form Teams",
      })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /05\s*Multi-Round Marks/i }));
    expect(
      screen.getByRole("heading", {
        name: "Enter Multi-Round Marks & Sort Rankings",
      })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /06\s*Files & Exports/i }));
    expect(
      screen.getByRole("heading", {
        name: "Archive Confidential Files & Export Reports",
      })
    ).toBeInTheDocument();

    // Keyboard ArrowRight wraps from step 6 back to step 1
    const stepTablist = screen.getByRole("tablist", {
      name: "Walkthrough steps",
    });
    fireEvent.keyDown(stepTablist, { key: "ArrowRight" });
    expect(
      screen.getByRole("heading", { name: "Create Event & Choose Format" })
    ).toBeInTheDocument();
  });

  it("filters walkthrough by role and never leaves an empty step panel", () => {
    render(
      <MainLandingClient signedInRole={null} signedInName={null} />
    );

    // Switching to Member while on Step 1 jumps to Step 4
    fireEvent.click(screen.getByRole("tab", { name: /Member \(1\)/i }));
    expect(
      screen.getByRole("heading", {
        name: "Take Session-Based Attendance (Phone-First)",
      })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/As a/i, { selector: "div" })
    ).toBeInTheDocument();

    // Switching back to All Steps keeps Step 4 accessible
    fireEvent.click(screen.getByRole("tab", { name: /All Steps \(6\)/i }));
    expect(
      screen.getByRole("heading", {
        name: "Take Session-Based Attendance (Phone-First)",
      })
    ).toBeInTheDocument();
  });

  it("adapts CTA destination when a user is already signed in", () => {
    render(
      <MainLandingClient
        signedInRole="superior"
        signedInName="Dr. Karthik Raghavan"
      />
    );

    const dashboardLinks = screen.getAllByRole("link", {
      name: /Open Dashboard/i,
    });
    expect(dashboardLinks.length).toBeGreaterThanOrEqual(1);
    for (const link of dashboardLinks) {
      expect(link).toHaveAttribute("href", "/dashboard");
    }
    expect(screen.getByRole("link", { name: "Switch account" })).toHaveAttribute(
      "href",
      "/login"
    );
  });

  it("routes a super admin to the dashboard and NEVER renders super_admin or Super Admin", () => {
    const { container } = render(
      <MainLandingClient
        signedInRole="super_admin"
        signedInName="Surya Reddy"
      />
    );

    const dashboardLinks = screen.getAllByRole("link", {
      name: /Open Dashboard/i,
    });
    expect(dashboardLinks.length).toBeGreaterThanOrEqual(1);
    for (const link of dashboardLinks) {
      expect(link).toHaveAttribute("href", "/dashboard");
    }

    // Strict negative assertion: no third role leaked anywhere in the DOM
    expect(container.textContent).not.toMatch(/super_admin/i);
    expect(container.textContent).not.toMatch(/super admin/i);
    expect(container.innerHTML).not.toMatch(/super_admin/i);
    expect(container.innerHTML).not.toMatch(/super admin/i);
  });

  it("renders ThemeSwitcher in the home navbar and toggles between dark and light themes", () => {
    window.localStorage.setItem("clubspot-theme", "dark");
    render(
      <MainLandingClient signedInRole={null} signedInName={null} />
    );

    const switcher = screen.getByRole("button", { name: /Change theme/i });
    expect(switcher).toBeInTheDocument();
    expect(switcher).toHaveAttribute(
      "aria-label",
      "Change theme (current: Dark, next: Light)"
    );

    fireEvent.click(switcher);
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(window.localStorage.getItem("clubspot-theme")).toBe("light");
    expect(switcher).toHaveAttribute(
      "aria-label",
      "Change theme (current: Light, next: System)"
    );
  });
});
