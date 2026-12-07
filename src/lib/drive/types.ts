export interface DriveUploadInput {
  fileName: string;
  mimeType: string;
  content: Buffer;
}

export interface DriveUploadedFile {
  driveFileId: string;
  webViewLink: string;
  sizeBytes: number;
}

export interface DriveDownloadedFile {
  stream: NodeJS.ReadableStream;
  mimeType: string;
  fileName: string;
}

/**
 * Modular storage interface for confidential club files.
 * Allows swapping personal Gmail OAuth credentials to an institutional
 * Google Workspace account without touching callers.
 */
export interface ConfidentialStorageProvider {
  isConfigured(): boolean;
  uploadPrivateFile(input: DriveUploadInput): Promise<DriveUploadedFile>;
  downloadPrivateFile(driveFileId: string): Promise<DriveDownloadedFile>;
  deletePrivateFile(driveFileId: string): Promise<void>;
}
