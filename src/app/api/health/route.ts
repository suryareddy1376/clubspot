import { NextResponse } from "next/server";
import {
  isGoogleDriveConfigured,
  isSupabaseAdminConfigured,
  isSupabaseConfigured,
} from "@/lib/env";

/** Lightweight health and keep-alive endpoint; reveals no club data. */
export async function GET() {
  const supabaseConfigured = isSupabaseConfigured();
  const supabaseAdminConfigured = isSupabaseAdminConfigured();
  const googleDriveConfigured = isGoogleDriveConfigured();
  let dbReachable = false;

  if (supabaseConfigured) {
    try {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
      const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
      const res = await fetch(`${url}/rest/v1/`, {
        method: "HEAD",
        headers: {
          apikey: anonKey,
        },
        cache: "no-store",
      });
      dbReachable = res.ok || res.status === 401;
    } catch {
      dbReachable = false;
    }
  }

  return NextResponse.json(
    {
      ok: true,
      timestamp: new Date().toISOString(),
      supabaseConfigured,
      supabaseAdminConfigured,
      googleDriveConfigured,
      dbReachable,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
