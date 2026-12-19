/** Magic-byte signature validation for uploaded Vault documents. */
const PDF_SIGNATURE = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-
const XLSX_SIGNATURE = Buffer.from([0x50, 0x4b, 0x03, 0x04]); // PK\x03\x04
const XLS_SIGNATURE = Buffer.from([
  0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1,
]); // OLE2 compound document

const utf8Decoder = new TextDecoder("utf-8", { fatal: true });

export function validateVaultFileSignature(
  buffer: Buffer,
  mimeType: string,
  fileName: string
): { ok: true } | { ok: false; error: string } {
  const lowerMime = mimeType.toLowerCase();
  const lowerName = fileName.toLowerCase();

  if (lowerMime === "application/pdf" || lowerName.endsWith(".pdf")) {
    if (
      buffer.length < PDF_SIGNATURE.length ||
      !buffer.subarray(0, PDF_SIGNATURE.length).equals(PDF_SIGNATURE)
    ) {
      return {
        ok: false,
        error: "The uploaded file does not have a valid PDF signature.",
      };
    }
    return { ok: true };
  }

  if (
    lowerMime ===
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
    lowerName.endsWith(".xlsx")
  ) {
    if (
      buffer.length < XLSX_SIGNATURE.length ||
      !buffer.subarray(0, XLSX_SIGNATURE.length).equals(XLSX_SIGNATURE)
    ) {
      return {
        ok: false,
        error: "The uploaded file does not have a valid XLSX signature.",
      };
    }
    return { ok: true };
  }

  if (lowerMime === "application/vnd.ms-excel" || lowerName.endsWith(".xls")) {
    if (
      buffer.length < XLS_SIGNATURE.length ||
      !buffer.subarray(0, XLS_SIGNATURE.length).equals(XLS_SIGNATURE)
    ) {
      return {
        ok: false,
        error: "The uploaded file does not have a valid XLS signature.",
      };
    }
    return { ok: true };
  }

  if (
    lowerMime === "text/csv" ||
    lowerMime === "application/csv" ||
    lowerName.endsWith(".csv")
  ) {
    if (buffer.includes(0x00)) {
      return {
        ok: false,
        error: "CSV files must be plain text without binary NUL bytes.",
      };
    }
    try {
      utf8Decoder.decode(buffer);
    } catch {
      return {
        ok: false,
        error: "CSV files must be valid UTF-8 encoded text.",
      };
    }
    return { ok: true };
  }

  return {
    ok: false,
    error: "Unrecognized file signature. Upload a valid PDF, XLSX, XLS, or CSV file.",
  };
}
