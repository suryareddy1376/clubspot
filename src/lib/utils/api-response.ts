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
