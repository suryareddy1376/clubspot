import { describe, expect, it, vi } from "vitest";
import {
  chunkForInQuery,
  isDbConnectionSaturationError,
  withDbRetry,
} from "./query-chunks";

describe("query-chunks", () => {
  it("deduplicates and chunks 200 UUIDs well under WAF query string limits", () => {
    const uuids = Array.from(
      { length: 200 },
      (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`
    );
    const chunks = chunkForInQuery([...uuids, uuids[0]!, ""]);
    expect(chunks.flat()).toHaveLength(200);
    expect(chunks.length).toBeGreaterThan(1);

    for (const chunk of chunks) {
      const encoded = chunk.map((v) => encodeURIComponent(v)).join(",");
      expect(encoded.length).toBeLessThanOrEqual(1000);
    }
  });

  it("accounts for URL-encoding expansion on emails and special characters", () => {
    const emails = Array.from(
      { length: 80 },
      (_, i) => `student.name+${i}@klu.ac.in`
    );
    const chunks = chunkForInQuery(emails, 500);
    expect(chunks.flat()).toHaveLength(80);
    for (const chunk of chunks) {
      const encoded = chunk.map((v) => encodeURIComponent(v)).join(",");
      expect(encoded.length).toBeLessThanOrEqual(500);
    }
  });

  it("returns empty array for empty input", () => {
    expect(chunkForInQuery([])).toEqual([]);
    expect(chunkForInQuery(["", ""])).toEqual([]);
  });

  it("keeps a single oversized value in its own chunk rather than dropping it", () => {
    const longValue = "a".repeat(1200);
    expect(chunkForInQuery([longValue], 1000)).toEqual([[longValue]]);
  });

  it("detects and retries only database connection saturation errors", async () => {
    expect(
      isDbConnectionSaturationError(
        new Error(
          "every database connection for this branch is in use; retry after the Retry-After interval"
        )
      )
    ).toBe(true);
    expect(isDbConnectionSaturationError("permission denied")).toBe(false);

    const op = vi
      .fn<() => Promise<{ data: string | null; error: { message: string } | null }>>()
      .mockResolvedValueOnce({
        data: null,
        error: {
          message:
            "every database connection for this branch is in use; retry after the Retry-After interval",
        },
      })
      .mockResolvedValueOnce({ data: "ok", error: null });

    const res = await withDbRetry(op, 2, 1);
    expect(res).toEqual({ data: "ok", error: null });
    expect(op).toHaveBeenCalledTimes(2);

    const permOp = vi
      .fn<() => Promise<{ data: null; error: { message: string } }>>()
      .mockResolvedValue({ data: null, error: { message: "permission denied" } });
    await withDbRetry(permOp, 2, 1);
    expect(permOp).toHaveBeenCalledTimes(1);
  });
});
