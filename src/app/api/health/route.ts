import { NextResponse } from "next/server";
import {
  isBackendConfigured,
  isPhotosBucketConfigured,
  isVaultBucketConfigured,
} from "@/lib/env";

/** Lightweight health endpoint; reveals no club data or secrets. */
export async function GET() {
  const backendConfigured = isBackendConfigured();
  const photosBucketConfigured = isPhotosBucketConfigured();
  const vaultBucketConfigured = isVaultBucketConfigured();
  let dbReachable = false;

  if (backendConfigured) {
    try {
      const url = (process.env.AMPLIFY_BACKEND_URL ?? "").trim().replace(/\/+$/, "");
      const key = (process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? "").trim();
      const res = await fetch(`${url}/rest/`, {
        method: "HEAD",
        headers: { apikey: key },
        cache: "no-store",
      });
      dbReachable = res.ok || res.status === 401 || res.status === 404;
    } catch {
      dbReachable = false;
    }
  }

  return NextResponse.json(
    {
      ok: true,
      timestamp: new Date().toISOString(),
      backendConfigured,
      photosBucketConfigured,
      vaultBucketConfigured,
      dbReachable,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
