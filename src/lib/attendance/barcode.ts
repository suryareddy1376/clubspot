import type { EventMarkRow } from "@/lib/types/database";
import { normalizeRegNo } from "@/lib/validation/schemas";

/**
 * Cleans raw values scanned from 1D/2D college ID barcodes:
 * - trims whitespace & removes Code 39 start/stop '*' wrappers
 * - strips non-printable control characters from USB HID scanners
 * - normalizes via normalizeRegNo()
 */
export function cleanScannedRegNo(raw: string): string {
  const withoutControls = raw.replace(/[\x00-\x1F\x7F]/g, "");
  const withoutCode39 = withoutControls.trim().replace(/^\*+|\*+$/g, "");
  return normalizeRegNo(withoutCode39);
}

export type BarcodeLookupResult =
  | {
      status: "empty";
      regNo: "";
    }
  | {
      status: "not_found";
      regNo: string;
    }
  | {
      status: "already_present";
      regNo: string;
      row: EventMarkRow;
      teamMembers: EventMarkRow[];
      teamPresentCount: number;
    }
  | {
      status: "ready";
      regNo: string;
      row: EventMarkRow;
      teamMembers: EventMarkRow[];
      teamPresentCount: number;
    };

/**
 * Matches a scanned barcode string against the active event roster and returns
 * the verification state for either Overall attendance or a specific Session.
 */
export function lookupScannedParticipant(params: {
  rawValue: string;
  roster: readonly EventMarkRow[];
  isPresent: (row: EventMarkRow) => boolean;
}): BarcodeLookupResult {
  const regNo = cleanScannedRegNo(params.rawValue);
  if (!regNo) {
    return { status: "empty", regNo: "" };
  }

  const matched =
    params.roster.find((row) => normalizeRegNo(row.reg_no) === regNo) ?? null;

  if (!matched) {
    return { status: "not_found", regNo };
  }

  const cleanTeam = (matched.team_name ?? "").trim().toLowerCase();
  const teamMembers = cleanTeam
    ? params.roster.filter(
        (r) => (r.team_name ?? "").trim().toLowerCase() === cleanTeam
      )
    : [];
  const teamPresentCount = teamMembers.filter((m) => params.isPresent(m)).length;

  return {
    status: params.isPresent(matched) ? "already_present" : "ready",
    regNo,
    row: matched,
    teamMembers,
    teamPresentCount,
  };
}

/**
 * Rejects obvious partial/garbage 1D barcode reads (e.g. "123", "0419") before
 * they can enter consensus or flash a false "Not registered" card.
 */
export function isPlausibleRegNo(raw: string): boolean {
  const cleaned = cleanScannedRegNo(raw);
  return /^[A-Z0-9][A-Z0-9/_-]{5,39}$/.test(cleaned);
}

/**
 * Multi-frame consensus tracker:
 * - Known roster IDs lock after `rosterThreshold` consecutive matches (default 2).
 * - Unknown strings require `unknownThreshold` consecutive matches (default 3)
 *   so blurry or partial barcode frames never pop up false "Not registered" errors.
 */
export function createScanConsensusTracker(options?: {
  windowMs?: number;
  rosterThreshold?: number;
  unknownThreshold?: number;
}) {
  const windowMs = options?.windowMs ?? 1500;
  const rosterThreshold = options?.rosterThreshold ?? 2;
  const unknownThreshold = options?.unknownThreshold ?? 3;

  let candidate = "";
  let count = 0;
  let lastSeenAt = 0;

  return {
    reset() {
      candidate = "";
      count = 0;
      lastSeenAt = 0;
    },
    push(
      rawValue: string,
      rosterRegNos: ReadonlySet<string>,
      now = Date.now()
    ): {
      accepted: boolean;
      regNo: string;
      hits: number;
      required: number;
      isKnown: boolean;
    } {
      const cleaned = cleanScannedRegNo(rawValue);
      if (!isPlausibleRegNo(cleaned)) {
        return { accepted: false, regNo: "", hits: 0, required: unknownThreshold, isKnown: false };
      }

      const isKnown = rosterRegNos.has(cleaned);
      const required = isKnown ? rosterThreshold : unknownThreshold;

      if (cleaned !== candidate || now - lastSeenAt > windowMs) {
        candidate = cleaned;
        count = 1;
      } else {
        count += 1;
      }
      lastSeenAt = now;

      if (count >= required) {
        const result = {
          accepted: true,
          regNo: candidate,
          hits: count,
          required,
          isKnown,
        };
        candidate = "";
        count = 0;
        lastSeenAt = 0;
        return result;
      }

      return {
        accepted: false,
        regNo: candidate,
        hits: count,
        required,
        isKnown,
      };
    },
  };
}
