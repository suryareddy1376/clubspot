import { readSpreadsheetMatrix } from "./workbook";

// Keep beneath Vercel's 4.5 MB serverless request payload limit
const MAX_SPREADSHEET_BYTES = 4 * 1024 * 1024; // 4 MB

export type SpreadsheetReadResult =
  | {
      ok: true;
      fileName: string;
      matrix: unknown[][];
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

/** Extracts and parses an uploaded .xlsx or .csv FormData file safely. */
export async function extractSpreadsheetFromFormData(
  formData: FormData
): Promise<SpreadsheetReadResult> {
  const fileEntry = formData.get("file");
  if (!(fileEntry instanceof File)) {
    return {
      ok: false,
      status: 400,
      error: "Attach an Excel (.xlsx) or CSV (.csv) file.",
    };
  }

  const lower = fileEntry.name.toLowerCase();
  if (!lower.endsWith(".xlsx") && !lower.endsWith(".csv")) {
    return {
      ok: false,
      status: 400,
      error: "Unsupported file format. Upload a .xlsx or .csv spreadsheet.",
    };
  }

  if (fileEntry.size === 0) {
    return {
      ok: false,
      status: 400,
      error: "The uploaded spreadsheet is empty.",
    };
  }

  if (fileEntry.size > MAX_SPREADSHEET_BYTES) {
    return {
      ok: false,
      status: 400,
      error: "Spreadsheet exceeds the 4 MB upload limit.",
    };
  }

  const arrayBuffer = await fileEntry.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  try {
    const matrix = await readSpreadsheetMatrix(buffer, fileEntry.name);
    if (matrix.length === 0) {
      return {
        ok: false,
        status: 400,
        error: "The spreadsheet has no readable header row.",
      };
    }
    return { ok: true, fileName: fileEntry.name, matrix };
  } catch {
    return {
      ok: false,
      status: 400,
      error:
        "Could not read the spreadsheet. Ensure it is a valid .xlsx or .csv file.",
    };
  }
}
