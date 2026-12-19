import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/session";
import { exchangeGoogleDriveCode } from "@/lib/drive/google-drive-provider";
import { apiError } from "@/lib/utils/api-response";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export async function GET(request: Request) {
  if (process.env.ENABLE_DRIVE_OAUTH_SETUP !== "true") {
    return apiError(
      "Google Drive OAuth setup is disabled. Set ENABLE_DRIVE_OAUTH_SETUP=true only during initial configuration.",
      403
    );
  }

  const auth = await requireApiAuth("superior");
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");

  const cookieStore = await cookies();
  const expectedState = cookieStore.get("drive_oauth_state")?.value;
  cookieStore.delete("drive_oauth_state");

  if (oauthError) {
    return new NextResponse(
      `<html><body style="font-family:sans-serif;padding:32px"><h1>Google Drive authorization cancelled</h1><p>${escapeHtml(oauthError)}</p><p><a href="/files">Return to Files</a></p></body></html>`,
      { status: 400, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }

  if (!code || !state || !expectedState || state !== expectedState) {
    return new NextResponse(
      `<html><body style="font-family:sans-serif;padding:32px"><h1>Invalid OAuth state</h1><p>Please restart Google Drive authorization from the Files page.</p><p><a href="/files">Return to Files</a></p></body></html>`,
      { status: 400, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }

  try {
    const tokens = await exchangeGoogleDriveCode(code);
    if (!tokens.refreshToken) {
      return new NextResponse(
        `<html><body style="font-family:sans-serif;padding:32px"><h1>No refresh token returned</h1><p>Revoke existing app consent in your Google Account security settings or retry with consent prompt.</p><p><a href="/files">Return to Files</a></p></body></html>`,
        { status: 400, headers: { "Content-Type": "text/html; charset=utf-8" } }
      );
    }

    return new NextResponse(
      `<!doctype html>
      <html>
        <head><meta charset="utf-8"><title>Google Drive Connected</title></head>
        <body style="font-family:system-ui,sans-serif;max-width:640px;margin:48px auto;padding:24px;background:#f7f7f8;color:#111113">
          <div style="background:#fff;border:1px solid #e4e4e7;border-radius:16px;padding:24px">
            <h1 style="margin-top:0;font-size:20px">Google Drive Authorization Complete</h1>
            <p style="color:#4a4d55;font-size:14px">Add the refresh token below to <code>.env.local</code> as <code>GOOGLE_REFRESH_TOKEN</code> and restart the server.</p>
            <pre style="background:#f1f2f4;border:1px solid #e4e4e7;border-radius:8px;padding:12px;overflow-x:auto;font-size:13px">GOOGLE_REFRESH_TOKEN=${escapeHtml(tokens.refreshToken)}</pre>
            <p><a href="/files" style="color:#1d4ed8;font-weight:600;text-decoration:none">Return to Confidential Files</a></p>
          </div>
        </body>
      </html>`,
      {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (err) {
    console.error("[drive/callback] Token exchange failed:", err);
    return new NextResponse(
      `<html><body style="font-family:sans-serif;padding:32px"><h1>Drive connection failed</h1><p>Token exchange failed. Check server logs for details.</p><p><a href="/files">Return to Files</a></p></body></html>`,
      { status: 500, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }
}
