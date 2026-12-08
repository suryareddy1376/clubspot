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
        name: /One home for every club event, participant, and record/i,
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

  it("adapts CTA destination when a user is already signed in", () => {
    render(
      <MainLandingClient
        signedInRole="superior"
        signedInName="Dr. Karthik Raghavan"
      />
    );

    const dashboardLink = screen.getByRole("link", {
      name: /Open Superior Dashboard/i,
    });
    expect(dashboardLink).toHaveAttribute("href", "/dashboard");
    expect(screen.getByRole("link", { name: "Switch account" })).toHaveAttribute(
      "href",
      "/login"
    );
  });

  it("routes a super admin to the dashboard and labels the elevated CTA", () => {
    render(
      <MainLandingClient
        signedInRole="super_admin"
        signedInName="Surya Reddy"
      />
    );

    const dashboardLink = screen.getByRole("link", {
      name: /Open Superior Dashboard/i,
    });
    expect(dashboardLink).toHaveAttribute("href", "/dashboard");
  });
});
