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
