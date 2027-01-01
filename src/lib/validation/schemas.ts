import { z } from "zod";

export const ALLOWED_PHOTO_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const MAX_PROFILE_PHOTO_BYTES = 2 * 1024 * 1024; // 2 MB

export const ALLOWED_FILE_MIME_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
  "text/csv",
  "application/csv",
] as const;

// Keep beneath Vercel's 4.5 MB serverless request payload limit
export const MAX_CONFIDENTIAL_FILE_BYTES = 4 * 1024 * 1024; // 4 MB

/** Normalizes a registration number for duplicate-free storage and search. */
export function normalizeRegNo(raw: string): string {
  return raw.trim().replace(/\s+/g, "").toUpperCase();
}

function isAllowedHostUrl(value: string, expectedDomain: string): boolean {
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    return host === expectedDomain || host.endsWith(`.${expectedDomain}`);
  } catch {
    return false;
  }
}

export const optionalGithubUrlSchema = z
  .string()
  .trim()
  .refine(
    (val) => val === "" || isAllowedHostUrl(val, "github.com"),
    "Enter a valid GitHub URL (for example https://github.com/username)"
  );

export const optionalLinkedinUrlSchema = z
  .string()
  .trim()
  .refine(
    (val) => val === "" || isAllowedHostUrl(val, "linkedin.com"),
    "Enter a valid LinkedIn URL (for example https://linkedin.com/in/username)"
  );

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").toLowerCase(),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

export const eventSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Event name must be at least 2 characters")
    .max(150, "Event name must be 150 characters or fewer"),
  event_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format for event date"),
  venue: z
    .string()
    .trim()
    .min(2, "Venue must be at least 2 characters")
    .max(150, "Venue must be 150 characters or fewer"),
  description: z
    .string()
    .trim()
    .max(2000, "Description must be 2,000 characters or fewer")
    .default(""),
  status: z.enum(["upcoming", "ongoing", "completed"]),
  default_max_marks: z.coerce
    .number()
    .positive("Default max marks must be greater than 0")
    .max(10000, "Default max marks cannot exceed 10,000"),
  event_mode: z.enum(["individual", "team"]).default("individual"),
  team_size_min: z.coerce.number().int().min(1).max(6).default(1),
  team_size_max: z.coerce.number().int().min(1).max(6).default(1),
});

export function normalizeEventTeamConfig(input: {
  event_mode?: "individual" | "team";
  team_size_min?: number;
  team_size_max?: number;
}):
  | { ok: true; event_mode: "individual" | "team"; team_size_min: number; team_size_max: number }
  | { ok: false; error: string } {
  const mode = input.event_mode ?? "individual";
  if (mode === "individual") {
    return { ok: true, event_mode: "individual", team_size_min: 1, team_size_max: 1 };
  }
  const min = input.team_size_min ?? 2;
  const max = input.team_size_max ?? min;
  if (min < 2 || max > 6 || min > max) {
    return {
      ok: false,
      error: "Team size must be between 2 and 6, with minimum ≤ maximum.",
    };
  }
  return { ok: true, event_mode: "team", team_size_min: min, team_size_max: max };
}

export const eventVolunteerAddSchema = z.object({
  member_id: z.string().trim().min(1, "Select a valid club member.").max(128),
  can_mark_attendance: z.boolean().default(true),
});

export const eventVolunteerUpdateSchema = z.object({
  member_id: z.string().trim().min(1, "Invalid club member ID.").max(128),
  can_mark_attendance: z.boolean(),
});

export const eventRoundCreateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Round name is required")
    .max(100, "Round name must be 100 characters or fewer"),
  max_marks: z.coerce
    .number()
    .positive("Max marks must be greater than 0")
    .max(10000, "Max marks cannot exceed 10,000"),
});

export const eventSessionCreateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Session name is required")
    .max(100, "Session name must be 100 characters or fewer"),
  session_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format")
    .optional()
    .or(z.literal("")),
});

export const sessionAttendanceBodySchema = z.object({
  session_id: z.string().uuid("Invalid session ID."),
  registration_ids: z
    .array(z.string().uuid("Each registration ID must be a valid UUID."))
    .min(1, "Provide at least one participant.")
    .max(500),
  attended: z.boolean(),
});

export const roundMarksSaveSchema = z.union([
  z.object({
    round_id: z.string().uuid("Invalid round ID."),
    entries: z
      .array(
        z.object({
          registration_id: z.string().uuid("Invalid registration ID."),
          marks: z.coerce.number().min(0, "Marks cannot be negative"),
          max_marks: z.coerce.number().positive("Max marks must be greater than 0"),
          remarks: z.string().trim().max(500).default(""),
        })
      )
      .min(1, "Provide at least one mark entry."),
  }),
  z.object({
    entries: z
      .array(
        z.object({
          round_id: z.string().uuid("Invalid round ID."),
          registration_id: z.string().uuid("Invalid registration ID."),
          marks: z.coerce.number().min(0, "Marks cannot be negative"),
          max_marks: z.coerce.number().positive("Max marks must be greater than 0"),
          remarks: z.string().trim().max(500).default(""),
        })
      )
      .min(1, "Provide at least one mark entry."),
  }),
]);

export const memberCreateSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").toLowerCase(),
  password: z
    .string()
    .refine(
      (v) => v === "" || (v.length >= 8 && v.length <= 128),
      "Initial password must be at least 8 characters (or leave blank to email a setup link)"
    )
    .optional()
    .default(""),
  full_name: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(120, "Full name must be 120 characters or fewer"),
  role: z.enum(["member", "superior"]),
  department: z
    .string()
    .trim()
    .max(100, "Department must be 100 characters or fewer")
    .default(""),
  year_of_study: z
    .string()
    .trim()
    .max(40, "Year of study must be 40 characters or fewer")
    .default(""),
});

export const memberAdminUpdateSchema = z
  .object({
    role: z.enum(["member", "superior"]).optional(),
    is_active: z.boolean().optional(),
  })
  .refine(
    (data) => data.role !== undefined || data.is_active !== undefined,
    "Provide either role or active status to update"
  );

export const memberProfileUpdateSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(120, "Full name must be 120 characters or fewer"),
  department: z
    .string()
    .trim()
    .max(100, "Department must be 100 characters or fewer"),
  year_of_study: z
    .string()
    .trim()
    .max(40, "Year of study must be 40 characters or fewer"),
  about: z
    .string()
    .trim()
    .max(1200, "About section must be 1,200 characters or fewer"),
  skills: z
    .array(z.string().trim().min(1).max(40))
    .max(25, "You can list up to 25 skills"),
  github_url: optionalGithubUrlSchema,
  linkedin_url: optionalLinkedinUrlSchema,
});

export const markEntrySchema = z
  .object({
    registration_id: z.string().uuid("Invalid registration ID"),
    marks: z.coerce.number().min(0, "Marks cannot be negative"),
    max_marks: z.coerce
      .number()
      .positive("Max marks must be greater than 0")
      .max(10000, "Max marks cannot exceed 10,000"),
    remarks: z
      .string()
      .trim()
      .max(500, "Remarks must be 500 characters or fewer")
      .default(""),
  })
  .refine(
    (data) => data.marks <= data.max_marks,
    "Marks cannot exceed max marks"
  );

export const fileRenameSchema = z.object({
  display_name: z
    .string()
    .trim()
    .min(1, "Display name is required")
    .max(200, "Display name must be 200 characters or fewer"),
});

export const fileCategorySchema = z.enum([
  "letter_pdf",
  "participant_excel",
  "marks_excel",
  "other",
]);

export const fileUploadMetaSchema = z.object({
  display_name: z
    .string()
    .trim()
    .min(1, "Display name is required")
    .max(200, "Display name must be 200 characters or fewer"),
  file_category: fileCategorySchema,
  event_id: z.string().uuid().nullable().optional(),
});

export const participantUpdateSchema = z.object({
  full_name: z.string().trim().min(1, "Name is required").max(120),
  department: z.string().trim().min(1, "Department is required").max(100),
  year_of_study: z.string().trim().max(40).default(""),
  email: z
    .string()
    .trim()
    .refine(
      (v) => v === "" || z.string().email().safeParse(v).success,
      "Enter a valid email address"
    )
    .default(""),
  phone: z.string().trim().max(30).default(""),
});

export const forgotPasswordSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Enter a valid club email address.")
    .toLowerCase(),
});

export const resetPasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, "Password must be at least 8 characters.")
      .max(128, "Password must be 128 characters or fewer."),
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password."),
    newPassword: z
      .string()
      .min(8, "New password must be at least 8 characters.")
      .max(128, "New password must be 128 characters or fewer."),
    confirmPassword: z.string(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: "New passwords do not match.",
    path: ["confirmPassword"],
  });

export const adminResetPasswordSchema = z.object({
  newPassword: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password must be 128 characters or fewer."),
  revokeSessions: z.boolean().default(true),
});
