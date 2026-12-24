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

describe("Amplify Gen 3 Postgres schema and RLS security invariants", () => {
  const gen3Sql = fs.readFileSync(
    path.resolve(process.cwd(), "migrations/20261224182000_clubspot_full_schema.sql"),
    "utf8"
  );

  it("enables RLS and explicit authenticated grants on all 13 tables", () => {
    const tables = [
      "members",
      "participants",
      "events",
      "registrations",
      "attendance_log",
      "event_marks",
      "files",
      "activity_logs",
      "event_volunteers",
      "event_rounds",
      "round_marks",
      "event_sessions",
      "session_attendance",
    ];

    for (const table of tables) {
      expect(gen3Sql).toContain(
        `ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`
      );
      expect(gen3Sql).toContain(`ON public.${table} TO authenticated;`);
    }
  });

  it("uses text auth user IDs, private security helpers, and preserves super_admin & eligibility rules", () => {
    expect(gen3Sql).toContain('id text PRIMARY KEY REFERENCES auth."user"(id)');
    expect(gen3Sql).toContain("CREATE SCHEMA IF NOT EXISTS private;");
    expect(gen3Sql).toContain("CREATE POLICY event_marks_superior_all ON public.event_marks");
    expect(gen3Sql).toContain("CREATE POLICY round_marks_superior_all ON public.round_marks");
    expect(gen3Sql).toContain("CREATE POLICY files_superior_all ON public.files");
    expect(gen3Sql).toContain("CREATE POLICY activity_logs_select_super_admin_only ON public.activity_logs");
    expect(gen3Sql).toContain("role <> 'super_admin'");
    expect(gen3Sql).toContain("private.is_registration_eligible_for_marks");
    expect(gen3Sql).toContain("session_user IN ('amplify_admin', 'postgres')");
    expect(gen3Sql).toContain("CREATE TRIGGER trg_guard_event_marks_present");
    expect(gen3Sql).toContain("CREATE TRIGGER trg_guard_registration_unmark_with_marks");
  });
});
