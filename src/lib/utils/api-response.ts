import { NextResponse } from "next/server";

export interface ApiErrorBody {
  error: string;
  details?: unknown;
}

/** Returns a typed JSON error response with safe cache headers. */
export function apiError(
  message: string,
  status: number,
  details?: unknown
): NextResponse<ApiErrorBody> {
  return NextResponse.json(
    details !== undefined ? { error: message, details } : { error: message },
    {
      status,
      headers: { "Cache-Control": "no-store" },
    }
  );
}

/**
 * Logs an unexpected server/database/external error server-side and returns
 * only a safe, user-facing message to the client.
 */
export function apiInternalError(
  context: string,
  err: unknown,
  fallbackMessage = "An unexpected server error occurred. Please try again.",
  status = 500
): NextResponse<ApiErrorBody> {
  console.error(`[${context}]`, err);
  return apiError(fallbackMessage, status);
}

/** Returns a typed JSON success response with safe cache headers. */
export function apiOk<T>(
  data: T,
  status = 200
): NextResponse<T> {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}
