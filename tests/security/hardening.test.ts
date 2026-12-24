import { afterEach, describe, expect, it } from "vitest";
import { sanitizeSpreadsheetCell } from "@/lib/excel/workbook";
import { validateVaultFileSignature } from "@/lib/security/file-signature";
import { isPhotosStorageConfigured, isVaultStorageConfigured } from "@/lib/storage/s3-storage";

describe("spreadsheet formula injection sanitization", () => {
  it("prefixes dangerous formula starters with a single quote", () => {
    expect(sanitizeSpreadsheetCell("=SUM(A1:A5)")).toBe("'=SUM(A1:A5)");
    expect(sanitizeSpreadsheetCell("+cmd|' /C calc'!A0")).toBe(
      "'+cmd|' /C calc'!A0"
    );
    expect(sanitizeSpreadsheetCell("-10+20")).toBe("'-10+20");
    expect(sanitizeSpreadsheetCell("@import")).toBe("'@import");
    expect(sanitizeSpreadsheetCell("\tcmd")).toBe("'\tcmd");
    expect(sanitizeSpreadsheetCell("\rcmd")).toBe("'\rcmd");
  });

  it("leaves normal strings and numbers unchanged", () => {
    expect(sanitizeSpreadsheetCell("Aarav Kumar")).toBe("Aarav Kumar");
    expect(sanitizeSpreadsheetCell("KARE2026001")).toBe("KARE2026001");
    expect(sanitizeSpreadsheetCell(98)).toBe(98);
    expect(sanitizeSpreadsheetCell("")).toBe("");
  });
});

describe("vault file magic-byte validation", () => {
  it("accepts valid PDF, XLSX, XLS, and UTF-8 CSV signatures", () => {
    expect(
      validateVaultFileSignature(
        Buffer.from("%PDF-1.7\n%sample"),
        "application/pdf",
        "letter.pdf"
      ).ok
    ).toBe(true);

    expect(
      validateVaultFileSignature(
        Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]),
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "roster.xlsx"
      ).ok
    ).toBe(true);

    expect(
      validateVaultFileSignature(
        Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00]),
        "application/vnd.ms-excel",
        "legacy.xls"
      ).ok
    ).toBe(true);

    expect(
      validateVaultFileSignature(
        Buffer.from("reg_no,full_name\nKARE2026001,Aarav Kumar\n", "utf-8"),
        "text/csv",
        "roster.csv"
      ).ok
    ).toBe(true);
  });

  it("rejects spoofed PDFs, mismatched XLSX files, and binary CSVs", () => {
    const spoofedPdf = validateVaultFileSignature(
      Buffer.from("<html><script>alert(1)</script></html>"),
      "application/pdf",
      "fake.pdf"
    );
    expect(spoofedPdf.ok).toBe(false);

    const fakeXlsx = validateVaultFileSignature(
      Buffer.from("not a zip archive"),
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "fake.xlsx"
    );
    expect(fakeXlsx.ok).toBe(false);

    const binaryCsv = validateVaultFileSignature(
      Buffer.from([0x61, 0x00, 0x62]),
      "text/csv",
      "binary.csv"
    );
    expect(binaryCsv.ok).toBe(false);
  });
});

describe("Private S3 storage configuration checks", () => {
  const originalPhotos = process.env.PHOTOS_BUCKET_NAME;
  const originalVault = process.env.VAULT_BUCKET_NAME;

  afterEach(() => {
    if (originalPhotos === undefined) delete process.env.PHOTOS_BUCKET_NAME;
    else process.env.PHOTOS_BUCKET_NAME = originalPhotos;
    if (originalVault === undefined) delete process.env.VAULT_BUCKET_NAME;
    else process.env.VAULT_BUCKET_NAME = originalVault;
  });

  it("reports unconfigured when bucket env vars are unset", () => {
    delete process.env.PHOTOS_BUCKET_NAME;
    delete process.env.VAULT_BUCKET_NAME;
    expect(isPhotosStorageConfigured()).toBe(false);
    expect(isVaultStorageConfigured()).toBe(false);
  });

  it("reports configured when bucket env vars are set", () => {
    process.env.PHOTOS_BUCKET_NAME = "clubspot-member-photos-test";
    process.env.VAULT_BUCKET_NAME = "clubspot-files-vault-test";
    expect(isPhotosStorageConfigured()).toBe(true);
    expect(isVaultStorageConfigured()).toBe(true);
  });
});
