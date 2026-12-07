#!/usr/bin/env node
/**
 * Bootstrap the initial Superior (office bearer / faculty coordinator) account.
 * Usage:
 *   node scripts/bootstrap-superior.mjs <email> <password> "<Full Name>"
 */

import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const raw = fs.readFileSync(filePath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

loadEnvFile(path.resolve(process.cwd(), ".env.local"));

const [, , emailArg, passwordArg, fullNameArg] = process.argv;

if (!emailArg || !passwordArg || !fullNameArg) {
  console.error(
    'Usage: node scripts/bootstrap-superior.mjs <email> <password> "<Full Name>"'
  );
  process.exit(1);
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local"
  );
  process.exit(1);
}

const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function main() {
  const email = emailArg.trim().toLowerCase();
  const fullName = fullNameArg.trim();

  if (passwordArg.length < 8) {
    throw new Error("Password must be at least 8 characters long.");
  }

  const { data: created, error: createError } =
    await admin.auth.admin.createUser({
      email,
      password: passwordArg,
      email_confirm: true,
    });

  let userId = created?.user?.id;

  if (createError) {
    if (!createError.message.toLowerCase().includes("already")) {
      throw createError;
    }
    const { data: listData, error: listError } =
      await admin.auth.admin.listUsers({ perPage: 1000 });
    if (listError) throw listError;
    const existing = listData.users.find(
      (u) => u.email?.toLowerCase() === email
    );
    if (!existing) {
      throw createError;
    }
    userId = existing.id;
  }

  if (!userId) {
    throw new Error("Could not resolve Supabase Auth user ID.");
  }

  const { error: upsertError } = await admin.from("members").upsert(
    {
      id: userId,
      email,
      full_name: fullName,
      role: "superior",
      is_active: true,
    },
    { onConflict: "id" }
  );

  if (upsertError) {
    throw upsertError;
  }

  console.log(`Bootstrap complete. Superior account ready for ${email} (${userId}).`);
}

main().catch((err) => {
  console.error("Bootstrap failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
