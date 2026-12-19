import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/session";
import { buildGoogleDriveAuthUrl } from "@/lib/drive/google-drive-provider";
import { isGoogleOAuthClientConfigured } from "@/lib/env";
import { apiError } from "@/lib/utils/api-response";

export async function GET() {
  if (process.env.ENABLE_DRIVE_OAUTH_SETUP !== "true") {
    return apiError(
      "Google Drive OAuth setup is disabled. Set ENABLE_DRIVE_OAUTH_SETUP=true only during initial configuration.",
      403
    );
  }

  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  if (!isGoogleOAuthClientConfigured()) {
    return apiError(
      "Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.local before authorizing Google Drive.",
      503
    );
  }

  const state = randomBytes(24).toString("hex");
  const authUrl = buildGoogleDriveAuthUrl(state);

  const response = NextResponse.json(
    { authUrl },
    { headers: { "Cache-Control": "no-store" } }
  );

  response.cookies.set("drive_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });

  return response;
}
