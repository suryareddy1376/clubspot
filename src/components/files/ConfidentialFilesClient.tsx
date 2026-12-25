"use client";

import * as React from "react";
import {
  Check,
  DownloadSimple,
  FilePdf,
  FileXls,
  Files,
  MagnifyingGlass,
  PencilSimple,
  Plug,
  Trash,
  UploadSimple,
  X,
} from "@phosphor-icons/react";
import type { ConfidentialFileRecord, EventRecord, FileCategory } from "@/lib/types/database";
import { formatBytes, formatDateTime } from "@/lib/utils/format";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { FieldWrapper, Input, Select } from "@/components/ui/FormControls";
import { InlineAlert } from "@/components/ui/InlineAlert";

export interface ConfidentialFileListItem extends ConfidentialFileRecord {
  eventName: string | null;
  uploadedByName: string | null;
}

const CATEGORY_LABEL: Record<FileCategory, string> = {
  letter_pdf: "Official Letter (PDF)",
  participant_excel: "Participant Sheet",
  marks_excel: "Marks Sheet",
  other: "Other Document",
};

const CATEGORY_TABS: { key: "all" | FileCategory; label: string }[] = [
  { key: "all", label: "All files" },
  { key: "letter_pdf", label: "Letters (PDF)" },
  { key: "participant_excel", label: "Participant Sheets" },
  { key: "marks_excel", label: "Marks Sheets" },
  { key: "other", label: "Other" },
];

export function ConfidentialFilesClient({
  initialFiles,
  events,
  driveConfigured,
  oauthClientConfigured,
}: {
  initialFiles: ConfidentialFileListItem[];
  events: Pick<EventRecord, "id" | "name">[];
  driveConfigured: boolean;
  oauthClientConfigured: boolean;
}) {
  const [files, setFiles] = React.useState(initialFiles);
  React.useEffect(() => {
    setFiles(initialFiles);
  }, [initialFiles]);
  const [query, setQuery] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState<"all" | FileCategory>("all");

  const [uploadOpen, setUploadOpen] = React.useState(false);
  const [displayName, setDisplayName] = React.useState("");
  const [category, setCategory] = React.useState<FileCategory>("letter_pdf");
  const [eventId, setEventId] = React.useState("");
  const [autoImportToEvent, setAutoImportToEvent] = React.useState(true);
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [uploading, setUploading] = React.useState(false);

  const [renamingId, setRenamingId] = React.useState<string | null>(null);
  const [renameDraft, setRenameDraft] = React.useState("");
  const [savingRename, setSavingRename] = React.useState(false);

  const [deleteTarget, setDeleteTarget] =
    React.useState<ConfidentialFileListItem | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const [importingFileId, setImportingFileId] = React.useState<string | null>(
    null
  );

  const [feedback, setFeedback] = React.useState<{
    tone: "success" | "danger" | "warning";
    message: string;
  } | null>(null);

  const filteredFiles = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return files.filter((f) => {
      if (categoryFilter !== "all" && f.file_category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        f.display_name.toLowerCase().includes(q) ||
        f.original_filename.toLowerCase().includes(q) ||
        (f.eventName ?? "").toLowerCase().includes(q)
      );
    });
  }, [files, query, categoryFilter]);

  async function refreshFiles() {
    const res = await fetch("/api/files", { cache: "no-store" });
    if (!res.ok) return;
    const payload = (await res.json()) as {
      files: ConfidentialFileListItem[];
    };
    setFiles(payload.files);
  }

  async function handleImportSheetToEvent(file: ConfidentialFileListItem) {
    if (!file.event_id) return;
    setImportingFileId(file.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/files/${file.id}/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event_id: file.event_id }),
      });
      const payload = (await res.json()) as {
        error?: string;
        summary?: {
          newRegistrations: number;
          newParticipants: number;
          existingParticipants: number;
        };
      };
      if (!res.ok || !payload.summary) {
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Failed to import participant sheet.",
        });
        return;
      }
      setFeedback({
        tone: "success",
        message: `Imported "${file.display_name}" into ${file.eventName ?? "event"}: ${payload.summary.newRegistrations} registered (${payload.summary.newParticipants} new, ${payload.summary.existingParticipants} existing).`,
      });
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error while importing participant sheet.",
      });
    } finally {
      setImportingFileId(null);
    }
  }

  async function handleConnectDrive() {
    setFeedback(null);
    const res = await fetch("/api/drive/auth-url");
    const payload = (await res.json()) as {
      error?: string;
      authUrl?: string;
    };
    if (!res.ok || !payload.authUrl) {
      setFeedback({
        tone: "warning",
        message:
          payload.error ??
          "Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.local first.",
      });
      return;
    }
    window.location.href = payload.authUrl;
  }

  async function handleUpload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selectedFile) {
      setFeedback({ tone: "danger", message: "Select a file to upload." });
      return;
    }

    setUploading(true);
    setFeedback(null);
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append(
        "display_name",
        displayName.trim() || selectedFile.name.replace(/\.[^.]+$/, "")
      );
      formData.append("file_category", category);
      if (eventId) formData.append("event_id", eventId);

      const res = await fetch("/api/files", {
        method: "POST",
        body: formData,
      });
      const payload = (await res.json()) as {
        error?: string;
        file?: { id?: string };
      };
      if (!res.ok) {
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Upload failed.",
        });
        return;
      }

      setUploadOpen(false);
      setDisplayName("");
      setSelectedFile(null);
      setEventId("");

      const shouldAutoImport =
        category === "participant_excel" &&
        Boolean(eventId) &&
        autoImportToEvent;

      if (shouldAutoImport && !payload.file?.id) {
        setFeedback({
          tone: "danger",
          message:
            "File uploaded, but automatic import could not start because the server returned no file ID.",
        });
      } else if (shouldAutoImport && payload.file?.id) {
        try {
          const importRes = await fetch(
            `/api/files/${payload.file.id}/import`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ event_id: eventId }),
            }
          );
          const importPayload = (await importRes.json()) as {
            error?: string;
            summary?: { newRegistrations: number };
          };
          if (!importRes.ok || !importPayload.summary) {
            setFeedback({
              tone: "danger",
              message: `File uploaded, but participant import failed: ${importPayload.error ?? "The import returned no summary."}`,
            });
          } else {
            setFeedback({
              tone: "success",
              message: `Uploaded and imported ${importPayload.summary.newRegistrations} participant(s) into the event roster.`,
            });
          }
        } catch {
          setFeedback({
            tone: "danger",
            message:
              "File uploaded, but participant import could not be completed.",
          });
        }
      } else {
        setFeedback({
          tone: "success",
          message: "Confidential file uploaded securely to private Drive storage.",
        });
      }

      await refreshFiles();
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error while uploading file.",
      });
    } finally {
      setUploading(false);
    }
  }

  async function handleSaveRename(id: string) {
    if (!renameDraft.trim()) return;
    setSavingRename(true);
    setFeedback(null);

    try {
      const res = await fetch(`/api/files/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ display_name: renameDraft.trim() }),
      });
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Failed to rename display name.",
        });
        return;
      }
      setRenamingId(null);
      setFeedback({
        tone: "success",
        message: "Display name updated. Underlying Drive file and link stayed unchanged.",
      });
      await refreshFiles();
    } finally {
      setSavingRename(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setFeedback(null);

    try {
      const res = await fetch(`/api/files/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Could not delete file.",
        });
        return;
      }
      setDeleteTarget(null);
      setFeedback({ tone: "success", message: "File deleted." });
      await refreshFiles();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="av-enter space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 pb-6 border-b border-[var(--border-subtle)]">
        <div className="space-y-1.5">
          <p className="kicker-index">Superior Vault</p>
          <h1 className="heading-3 text-[var(--text-primary)]">
            Confidential Files
          </h1>
          <p className="body-6 text-[var(--text-secondary)]">
            Private club letters and spreadsheets stored on Google Drive and accessible to superiors only.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {!driveConfigured && oauthClientConfigured ? (
            <Button variant="secondary" size="touch" onClick={handleConnectDrive}>
              <Plug size={18} weight="bold" aria-hidden="true" />
              <span>Connect Google Drive</span>
            </Button>
          ) : null}

          <Button
            variant="primary"
            size="touch"
            disabled={!driveConfigured}
            onClick={() => setUploadOpen(true)}
          >
            <UploadSimple size={18} weight="bold" aria-hidden="true" />
            <span>Upload file</span>
          </Button>
        </div>
      </div>

      {!driveConfigured ? (
        <InlineAlert
          tone="warning"
          title="Google Drive credentials pending"
          message={
            oauthClientConfigured
              ? "OAuth client ID is configured. Click Connect Google Drive to authorize your account and obtain GOOGLE_REFRESH_TOKEN."
              : "Add GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REFRESH_TOKEN in .env.local to enable private file uploads and downloads."
          }
        />
      ) : null}

      {feedback ? (
        <InlineAlert tone={feedback.tone} message={feedback.message} />
      ) : null}

      {/* Airbnb Search Pill + Quiet Underline Category Strip */}
      <div className="space-y-4">
        <div className="relative max-w-xl">
          <MagnifyingGlass
            size={18}
            className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label="Search confidential files by display name"
            placeholder="Search files by display name"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-11 rounded-full bg-[var(--bg-surface)]"
          />
        </div>

        <div
          role="tablist"
          aria-label="Filter files by category"
          className="flex items-center gap-6 overflow-x-auto border-b border-[var(--border-subtle)]"
        >
          {CATEGORY_TABS.map((tab) => {
            const active = categoryFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategoryFilter(tab.key)}
                className={[
                  "pb-3 border-b-2 whitespace-nowrap title-4 club-transition",
                  active
                    ? "border-[var(--accent-primary)] text-[var(--text-primary)]"
                    : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-secondary)]",
                ].join(" ")}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {filteredFiles.length === 0 ? (
        <EmptyState
          icon={<Files size={24} weight="bold" aria-hidden="true" />}
          title="No confidential files found"
          description={
            files.length === 0
              ? "Upload permission letters or Excel sheets once Google Drive credentials are connected."
              : "No files matched your search query."
          }
        />
      ) : (
        <div className="space-y-3">
          {filteredFiles.map((file) => {
            const isPdf = file.mime_type.includes("pdf");
            const isRenaming = renamingId === file.id;

            return (
              <Card
                key={file.id}
                padding="sm"
                className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 hover:border-[var(--border-strong)] club-transition"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <div className="w-10 h-10 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                    {isPdf ? (
                      <FilePdf size={20} weight="bold" className="text-[var(--danger-text)]" aria-hidden="true" />
                    ) : (
                      <FileXls size={20} weight="bold" className="text-[var(--success-text)]" aria-hidden="true" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    {isRenaming ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <Input
                          aria-label="New display name"
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          className="max-w-sm"
                        />
                        <Button
                          size="sm"
                          variant="primary"
                          loading={savingRename}
                          onClick={() => handleSaveRename(file.id)}
                        >
                          <Check size={14} weight="bold" aria-hidden="true" />
                          <span>Save</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setRenamingId(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="title-3 text-[var(--text-primary)] truncate">
                          {file.display_name}
                        </p>
                        <Badge tone="neutral">
                          {CATEGORY_LABEL[file.file_category]}
                        </Badge>
                        {file.eventName ? (
                          <Badge tone="accent">{file.eventName}</Badge>
                        ) : null}
                      </div>
                    )}

                    <p className="caption-5 text-[var(--text-muted)]">
                      {file.original_filename} · {formatBytes(file.file_size_bytes)} · Uploaded{" "}
                      {formatDateTime(file.created_at)}
                      {file.uploadedByName ? ` by ${file.uploadedByName}` : ""}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {file.file_category === "participant_excel" && file.event_id ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={importingFileId === file.id}
                      onClick={() => handleImportSheetToEvent(file)}
                    >
                      <UploadSimple size={15} weight="bold" aria-hidden="true" />
                      <span>Import into event</span>
                    </Button>
                  ) : null}

                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setRenamingId(file.id);
                      setRenameDraft(file.display_name);
                    }}
                  >
                    <PencilSimple size={15} weight="bold" aria-hidden="true" />
                    <span>Rename</span>
                  </Button>

                  <a
                    href={`/api/files/${file.id}/download`}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 min-h-[36px] button-sm rounded-lg bg-[var(--accent-cta)] text-[var(--accent-cta-ink)] border border-[var(--accent-border)] hover:bg-[var(--accent-primary-hover)] club-transition active:scale-[0.975]"
                  >
                    <DownloadSimple size={15} weight="bold" aria-hidden="true" />
                    <span>Download</span>
                  </a>

                  <Button
                    size="sm"
                    variant="danger"
                    aria-label={`Delete ${file.display_name}`}
                    onClick={() => setDeleteTarget(file)}
                  >
                    <Trash size={15} weight="bold" aria-hidden="true" />
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Upload Modal */}
      {uploadOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--backdrop-scrim)] backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="upload-file-title"
        >
          <Card surface={3} className="av-enter w-full max-w-lg space-y-5">
            <div className="flex items-center justify-between">
              <h2 id="upload-file-title" className="heading-6 text-[var(--text-primary)]">
                Upload confidential file
              </h2>
              <button
                type="button"
                aria-label="Close upload dialog"
                onClick={() => setUploadOpen(false)}
                className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
              >
                <X size={18} weight="bold" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleUpload} className="space-y-4">
              <FieldWrapper
                id="file-display-name"
                label="Display name"
                hint="Shown in the portal list; can be renamed later without changing Google Drive."
                required
              >
                <Input
                  id="file-display-name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Dean Permission Letter for Hackathon"
                  required
                />
              </FieldWrapper>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FieldWrapper id="file-cat" label="Category" required>
                  <Select
                    id="file-cat"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as FileCategory)}
                  >
                    <option value="letter_pdf">Official Letter (PDF)</option>
                    <option value="participant_excel">Participant Excel</option>
                    <option value="marks_excel">Marks Excel</option>
                    <option value="other">Other Document</option>
                  </Select>
                </FieldWrapper>

                <FieldWrapper id="file-event" label="Linked event (optional)">
                  <Select
                    id="file-event"
                    value={eventId}
                    onChange={(e) => setEventId(e.target.value)}
                  >
                    <option value="">General club file</option>
                    {events.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.name}
                      </option>
                    ))}
                  </Select>
                </FieldWrapper>
              </div>

              {category === "participant_excel" && eventId ? (
                <label className="flex items-start gap-2 body-6 text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={autoImportToEvent}
                    onChange={(e) => setAutoImportToEvent(e.target.checked)}
                    className="mt-1 accent-[var(--accent-primary)]"
                  />
                  <span>
                    Immediately extract and import participants into this event roster
                  </span>
                </label>
              ) : null}

              <FieldWrapper
                id="file-binary"
                label="PDF or Excel file (max 4 MB)"
                required
              >
                <Input
                  id="file-binary"
                  type="file"
                  accept=".pdf,.xlsx,.xls,.csv"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    setSelectedFile(file);
                    if (file && !displayName.trim()) {
                      setDisplayName(file.name.replace(/\.[^.]+$/, ""));
                    }
                  }}
                  required
                />
              </FieldWrapper>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
                <Button
                  variant="secondary"
                  onClick={() => setUploadOpen(false)}
                  disabled={uploading}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" loading={uploading}>
                  {uploading ? "Uploading..." : "Upload securely"}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete confidential file?"
        description={`This permanently removes "${deleteTarget?.display_name ?? ""}" from storage and the club portal.`}
        confirmLabel="Delete file"
        confirmVariant="danger"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
