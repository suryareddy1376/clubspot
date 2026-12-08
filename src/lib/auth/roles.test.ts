import { describe, expect, it } from "vitest";
import {
  getRoleHome,
  isSuperAdmin,
  isSuperiorOrAbove,
} from "@/lib/auth/roles";

describe("role helpers", () => {
  it("treats Super Admin as a strict superset of Superior permissions", () => {
    expect(isSuperiorOrAbove("member")).toBe(false);
    expect(isSuperiorOrAbove("superior")).toBe(true);
    expect(isSuperiorOrAbove("super_admin")).toBe(true);
    expect(isSuperAdmin("super_admin")).toBe(true);
    expect(isSuperAdmin("superior")).toBe(false);
  });

  it("sends elevated accounts to the dashboard", () => {
    expect(getRoleHome("member")).toBe("/events");
    expect(getRoleHome("superior")).toBe("/dashboard");
    expect(getRoleHome("super_admin")).toBe("/dashboard");
  });
});
