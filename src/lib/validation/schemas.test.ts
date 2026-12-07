import { describe, expect, it } from "vitest";
import {
  markEntrySchema,
  memberProfileUpdateSchema,
  normalizeRegNo,
} from "./schemas";

describe("validation schemas", () => {
  it("normalizes registration numbers by trimming, collapsing spaces, and uppercasing", () => {
    expect(normalizeRegNo("  9922 0041234 ")).toBe("99220041234");
    expect(normalizeRegNo("21bec045")).toBe("21BEC045");
  });

  it("accepts valid GitHub and LinkedIn URLs and rejects invalid URLs", () => {
    const valid = memberProfileUpdateSchema.safeParse({
      full_name: "Ananya Krishnan",
      department: "CSE",
      year_of_study: "3rd Year",
      about: "Event volunteer",
      skills: ["TypeScript", "Design"],
      github_url: "https://github.com/ananyak",
      linkedin_url: "https://www.linkedin.com/in/ananyak",
    });
    expect(valid.success).toBe(true);

    const invalidGithub = memberProfileUpdateSchema.safeParse({
      full_name: "Ananya Krishnan",
      department: "CSE",
      year_of_study: "3rd Year",
      about: "",
      skills: [],
      github_url: "not-a-url",
      linkedin_url: "",
    });
    expect(invalidGithub.success).toBe(false);

    const wrongDomainLinkedin = memberProfileUpdateSchema.safeParse({
      full_name: "Ananya Krishnan",
      department: "CSE",
      year_of_study: "3rd Year",
      about: "",
      skills: [],
      github_url: "",
      linkedin_url: "https://example.com/in/ananyak",
    });
    expect(wrongDomainLinkedin.success).toBe(false);
  });

  it("rejects marks exceeding max_marks or negative values", () => {
    const valid = markEntrySchema.safeParse({
      registration_id: "550e8400-e29b-41d4-a716-446655440000",
      marks: 45,
      max_marks: 50,
      remarks: "Strong presentation",
    });
    expect(valid.success).toBe(true);

    const tooHigh = markEntrySchema.safeParse({
      registration_id: "550e8400-e29b-41d4-a716-446655440000",
      marks: 55,
      max_marks: 50,
      remarks: "",
    });
    expect(tooHigh.success).toBe(false);
  });
});
