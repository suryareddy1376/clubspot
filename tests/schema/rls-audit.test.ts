import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const schemaPath = path.resolve(
  process.cwd(),
  "supabase/migrations/0001_initial_schema.sql"
);

const storagePath = path.resolve(
  process.cwd(),
  "supabase/migrations/0002_storage_and_bootstrap.sql"
);

const superAdminPath = path.resolve(
  process.cwd(),
  "supabase/migrations/0004_super_admin_activity.sql"
);

describe("Supabase SQL schema and RLS security invariants", () => {
  const schemaSql = fs.readFileSync(schemaPath, "utf8");
  const storageSql = fs.readFileSync(storagePath, "utf8");
  const superAdminSql = fs.readFileSync(superAdminPath, "utf8");

  it("enables row-level security on all 7 application tables", () => {
    const tables = [
      "members",
      "participants",
      "events",
      "registrations",
      "attendance_log",
      "event_marks",
      "files",
    ];

    for (const table of tables) {
      expect(schemaSql).toContain(
        `ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`
      );
    }
  });

  it("enforces superior-only access on event_marks and files and blocks attendance_log mutation", () => {
    expect(schemaSql).toContain("CREATE POLICY event_marks_superior_all ON public.event_marks");
    expect(schemaSql).toContain("CREATE POLICY files_superior_all ON public.files");
    expect(schemaSql).toContain("REVOKE UPDATE, DELETE ON public.attendance_log FROM anon, authenticated;");
    expect(schemaSql).toContain("CREATE TRIGGER trg_guard_event_marks_present");
    expect(schemaSql).toContain("CREATE TRIGGER trg_guard_member_update");
  });

  it("configures private 2 MB image-only storage bucket for member photos", () => {
    expect(storageSql).toContain("'member-photos'");
    expect(storageSql).toContain("2097152");
    expect(storageSql).toContain("ARRAY['image/jpeg', 'image/png', 'image/webp']");
  });

  it("keeps Super Admin rows hidden and audit data private and append-only", () => {
    expect(superAdminSql).toContain("'super_admin'");
    expect(superAdminSql).toContain("CREATE POLICY members_select_visible");
    expect(superAdminSql).toContain("role <> 'super_admin'");
    expect(superAdminSql).toContain("CREATE POLICY activity_logs_select_super_admin_only");
    expect(superAdminSql).toContain("actor_role <> 'super_admin'");
    expect(superAdminSql).toContain("session_user IN ('postgres', 'supabase_admin')");
    expect(superAdminSql).toContain(
      "REVOKE UPDATE, DELETE ON public.activity_logs FROM anon, authenticated, public;"
    );
    expect(superAdminSql).toContain("public.is_superior_or_above()");
  });
});
