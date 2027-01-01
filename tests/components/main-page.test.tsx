import * as React from "react";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MainLandingClient } from "@/components/home/MainLandingClient";

describe("Main page (/) and /login route linkage", () => {
  it("renders minimal landing page with KARE branding, 3 feature cards, and /login links", () => {
    const { container } = render(
      <MainLandingClient signedInRole={null} signedInName={null} />
    );

    expect(
      screen.getByRole("heading", {
        name: /Manage club events, attendance, and members\./i,
      })
    ).toBeInTheDocument();

    expect(
      screen.getByText(/The official workspace for AWS Student Builder Group at KARE\./i)
    ).toBeInTheDocument();

    // 3 feature cards
    expect(screen.getByRole("heading", { name: "Events & Rosters" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Quick Attendance" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Scores & Club Files" })).toBeInTheDocument();

    const signInLinks = screen
      .getAllByRole("link")
      .filter((el) => el.getAttribute("href") === "/login");
    expect(signInLinks.length).toBe(3);

    // Zero technical jargon on the public home page
    expect(container.textContent).not.toMatch(/\b(Postgres|RLS|reg_no|48px|SQL|WebGPU)\b/i);
  });

  it("adapts CTA destination when a user is already signed in", () => {
    render(
      <MainLandingClient
        signedInRole="superior"
        signedInName="Dr. Karthik Raghavan"
      />
    );

    const portalLinks = screen.getAllByRole("link", {
      name: /Open Portal/i,
    });
    expect(portalLinks.length).toBe(3);
    for (const link of portalLinks) {
      expect(link).toHaveAttribute("href", "/dashboard");
    }
    expect(
      screen.getByRole("button", { name: "Switch account" })
    ).toBeInTheDocument();
  });

  it("routes a super admin to the dashboard and NEVER renders super_admin or Super Admin", () => {
    const { container } = render(
      <MainLandingClient
        signedInRole="super_admin"
        signedInName="Surya Reddy"
      />
    );

    const portalLinks = screen.getAllByRole("link", {
      name: /Open Portal/i,
    });
    expect(portalLinks.length).toBe(3);
    for (const link of portalLinks) {
      expect(link).toHaveAttribute("href", "/dashboard");
    }

    expect(container.textContent).not.toMatch(/super_admin/i);
    expect(container.textContent).not.toMatch(/super admin/i);
    expect(container.innerHTML).not.toMatch(/super_admin/i);
    expect(container.innerHTML).not.toMatch(/super admin/i);
  });

  it("routes a member to /events when signed in", () => {
    render(
      <MainLandingClient signedInRole="member" signedInName="Aarav Kumar" />
    );

    const portalLinks = screen.getAllByRole("link", {
      name: /Open Portal/i,
    });
    expect(portalLinks.length).toBe(3);
    for (const link of portalLinks) {
      expect(link).toHaveAttribute("href", "/events");
    }
  });

  it("renders ThemeSwitcher in the home header and toggles between dark and light themes", () => {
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
