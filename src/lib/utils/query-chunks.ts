// Keep PostgREST `in.(...)` query strings safely below AWS WAF's 2,048-byte
// SizeRestrictions_QUERYSTRING limit (accounting for URL-encoding overhead).
export const DEFAULT_IN_QUERY_MAX_BYTES = 1000;

/**
 * Splits a list of filter values into deduplicated batches whose encoded
 * comma-separated length stays within `maxBytes` so PostgREST `in.(...)`
 * URLs never exceed AWS WAF query-string size limits.
 */
export function chunkForInQuery(
  items: readonly string[],
  maxBytes = DEFAULT_IN_QUERY_MAX_BYTES
): string[][] {
  const unique = Array.from(new Set(items.filter(Boolean)));
  const chunks: string[][] = [];
  let current: string[] = [];
  let currentBytes = 0;

  for (const item of unique) {
    // +1 accounts for the comma separator in PostgREST's `in.(a,b,c)` syntax.
    const encodedLen = encodeURIComponent(item).length + 1;
    if (current.length > 0 && currentBytes + encodedLen > maxBytes) {
      chunks.push(current);
      current = [];
      currentBytes = 0;
    }
    current.push(item);
    currentBytes += encodedLen;
  }

  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks;
}

export function isDbConnectionSaturationError(error: unknown): boolean {
  const message =
    typeof error === "string"
      ? error
      : error && typeof error === "object" && "message" in error
        ? String((error as { message?: unknown }).message ?? "")
        : "";
  const lower = message.toLowerCase();
  return (
    lower.includes("every database connection for this branch is in use") ||
    lower.includes("too many connections")
  );
}

/**
 * Retries a transient Amplify Gen 3 Postgres connection-saturation error with
 * short jittered backoff. Never retries validation, auth, or RLS errors.
 */
export async function withDbRetry<T>(
  operation: () => Promise<T>,
  retries = 2,
  baseDelayMs = 250
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      const result = await operation();
      if (
        attempt < retries &&
        result &&
        typeof result === "object" &&
        "error" in result &&
        isDbConnectionSaturationError((result as { error?: unknown }).error)
      ) {
        attempt += 1;
        const jitter = Math.floor(Math.random() * 200);
        await new Promise((resolve) =>
          setTimeout(resolve, baseDelayMs * attempt + jitter)
        );
        continue;
      }
      return result;
    } catch (err) {
      if (attempt >= retries || !isDbConnectionSaturationError(err)) {
        throw err;
      }
      attempt += 1;
      const jitter = Math.floor(Math.random() * 200);
      await new Promise((resolve) =>
        setTimeout(resolve, baseDelayMs * attempt + jitter)
      );
    }
  }
}
