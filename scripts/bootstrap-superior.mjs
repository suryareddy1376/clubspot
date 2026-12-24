#!/usr/bin/env node
/**
 * Bootstrap a Superior (office bearer / faculty coordinator) account on Amplify Gen 3.
 * Usage:
 *   AMPLIFY_BACKEND_URL=https://... AWS_REGION=ap-southeast-2 node scripts/bootstrap-superior.mjs <email> <password> "<Full Name>"
 */

import { createClient } from "@aws-amplifygen3/backend-client-js";
import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";
import { fromNodeProviderChain } from "@aws-sdk/credential-providers";

const [, , emailArg, passwordArg, fullNameArg] = process.argv;

if (!emailArg || !passwordArg || !fullNameArg) {
  console.error(
    'Usage: node scripts/bootstrap-superior.mjs <email> <password> "<Full Name>"'
  );
  process.exit(1);
}

const backendUrl = process.env.AMPLIFY_BACKEND_URL?.trim().replace(/\/+$/, "");
const region = process.env.AWS_REGION?.trim() || "ap-southeast-2";

if (!backendUrl) {
  console.error("Missing AMPLIFY_BACKEND_URL environment variable.");
  process.exit(1);
}

const authAdmin = createServerAdmin({ baseUrl: `${backendUrl}/auth`, region });
const adminDb = createClient(backendUrl, {
  awsCredentialsProvider: fromNodeProviderChain(),
});

async function main() {
  const email = emailArg.trim().toLowerCase();
  const fullName = fullNameArg.trim();

  if (passwordArg.length < 8) {
    throw new Error("Password must be at least 8 characters long.");
  }

  const { data: created, error: createError } = await authAdmin.createUser({
    email,
    password: passwordArg,
    name: fullName,
    data: { emailVerified: true },
  });

  let userId = created?.user?.id;

  if (createError) {
    const { data: listData, error: listError } = await authAdmin.listUsers({
      search: { field: "email", value: email },
      limit: 50,
    });
    if (listError) throw createError;
    const existing = listData?.users?.find(
      (u) => u.email?.toLowerCase() === email
    );
    if (!existing) throw createError;
    userId = existing.id;
  }

  if (!userId) {
    throw new Error("Could not resolve Amplify Auth user ID.");
  }

  const { error: upsertError } = await adminDb.from("members").upsert(
    {
      id: userId,
      email,
      full_name: fullName,
      role: "superior",
      is_active: true,
    },
    { onConflict: "id" }
  );

  if (upsertError) throw upsertError;

  console.log(`Bootstrap complete. Superior account ready for ${email} (${userId}).`);
}

main().catch((err) => {
  console.error("Bootstrap failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
