"use client";

import * as React from "react";
import {
  DownloadSimple,
  FileXls,
  UploadSimple,
  WarningCircle,
} from "@phosphor-icons/react";
import type {
  ExcelRowError,
  ParsedParticipantRow,
  TeamImportSummary,
} from "@/lib/excel/column-mapping";
import type { ConfidentialFileRecord, EventMode } from "@/lib/types/database";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Select } from "@/components/ui/FormControls";
import { InlineAlert } from "@/components/ui/InlineAlert";

interface PreviewResponse {
  fileName: string;
  totalValidRows: number;
  newParticipants: number;
  existingParticipants: number;
  newRegistrations: number;
  alreadyRegisteredSkipped: number;
  duplicateInSheetSkipped: number;
  skippedCount: number;
  errorCount: number;
  errorRows: ExcelRowError[];
  sampleRows: ParsedParticipantRow[];
  teamSummary?: TeamImportSummary | null;
}

interface CommitResultSummary {
  newParticipants: number;
  existingParticipants: number;
  newRegistrations: number;
  alreadyRegisteredSkipped: number;
  duplicateInSheetSkipped: number;
  skippedCount: number;
  errorCount: number;
}

export function ImportParticipantsPanel({
  eventId,
  eventMode = "individual",
  teamSizeMin = 2,
  teamSizeMax = 4,
  vaultParticipantSheets = [],
  onImported,
}: {
  eventId: string;
  eventMode?: EventMode;
  teamSizeMin?: number;
  teamSizeMax?: number;
  vaultParticipantSheets?: ConfidentialFileRecord[];
  onImported: () => Promise<void>;
}) {
  const isTeamEvent = eventMode === "team";
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [selectedVaultFileId, setSelectedVaultFileId] = React.useState(
    vaultParticipantSheets[0]?.id ?? ""
  );
  const [importingVault, setImportingVault] = React.useState(false);
  const [preview, setPreview] = React.useState<PreviewResponse | null>(null);
  const [commitResult, setCommitResult] = React.useState<{
    summary: CommitResultSummary;
    errorRows: ExcelRowError[];
  } | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [missingColumns, setMissingColumns] = React.useState<string[]>([]);
  const [loadingPreview, setLoadingPreview] = React.useState(false);
  const [committing, setCommitting] = React.useState(false);

  async function handleFileSelect(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    setSelectedFile(file);
    setPreview(null);
    setCommitResult(null);
    setErrorMessage(null);
    setMissingColumns([]);

    if (!file) return;

    setLoadingPreview(true);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch(`/api/events/${eventId}/import/preview`, {
        method: "POST",
        body: formData,
      });

      const payload = (await response.json()) as PreviewResponse & {
        error?: string;
        details?: { missingColumns?: string[] };
      };

      if (!response.ok) {
        setErrorMessage(payload.error ?? "Failed to validate Excel file.");
        setMissingColumns(payload.details?.missingColumns ?? []);
        return;
      }

      setPreview(payload);
    } catch {
      setErrorMessage("Network error while reading spreadsheet.");
    } finally {
      setLoadingPreview(false);
    }
  }

  async function handleVaultImport() {
    if (!selectedVaultFileId) return;
    setImportingVault(true);
    setErrorMessage(null);
    setCommitResult(null);
    try {
      const response = await fetch(`/api/files/${selectedVaultFileId}/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event_id: eventId }),
      });
      const payload = (await response.json()) as {
        error?: string;
        summary?: CommitResultSummary;
      };
      if (!response.ok) {
        setErrorMessage(payload.error ?? "Failed to import file from Files Vault.");
        return;
      }
      if (payload.summary) {
        setCommitResult({ summary: payload.summary, errorRows: [] });
      }
      await onImported();
    } catch {
      setErrorMessage("Network error while importing from Files Vault.");
    } finally {
      setImportingVault(false);
    }
  }

  async function handleCommit(skipErrors: boolean) {
    if (!selectedFile) return;
    setCommitting(true);
    setErrorMessage(null);

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append("skipErrors", String(skipErrors));

      const response = await fetch(`/api/events/${eventId}/import/commit`, {
        method: "POST",
        body: formData,
      });

      const payload = (await response.json()) as {
        error?: string;
        summary?: CommitResultSummary;
        errorRows?: ExcelRowError[];
      };

      if (!response.ok || !payload.summary) {
        setErrorMessage(payload.error ?? "Import failed. No records were changed.");
        return;
      }

      setCommitResult({
        summary: payload.summary,
        errorRows: payload.errorRows ?? [],
      });
      setPreview(null);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      await onImported();
    } catch {
      setErrorMessage("Network error during commit. No records were changed.");
    } finally {
      setCommitting(false);
    }
  }

  async function handleDownloadErrors(errors: ExcelRowError[]) {
    const response = await fetch(`/api/events/${eventId}/import/errors`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ errors }),
    });
    if (!response.ok) return;
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "clubspot-import-errors.xlsx";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      {vaultParticipantSheets.length > 0 ? (
        <Card className="space-y-3 p-6">
          <div>
            <h3 className="title-1 text-[var(--text-primary)]">
              Import from Files Vault
            </h3>
            <p className="body-6 text-[var(--text-secondary)]">
              Select a participant Excel sheet already stored in the Files Vault to import directly into this event.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-[240px] flex-1">
              <Select
                aria-label="Select participant sheet from Files Vault"
                value={selectedVaultFileId}
                onChange={(e) => setSelectedVaultFileId(e.target.value)}
              >
                {vaultParticipantSheets.map((sheet) => (
                  <option key={sheet.id} value={sheet.id}>
                    {sheet.display_name}
                  </option>
                ))}
              </Select>
            </div>
            <Button
              type="button"
              variant="secondary"
              disabled={!selectedVaultFileId || importingVault}
              onClick={() => void handleVaultImport()}
            >
              {importingVault ? "Importing…" : "Import from Vault"}
            </Button>
          </div>
        </Card>
      ) : null}
      <Card className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-1">
            <h2 className="heading-6 text-[var(--text-primary)]">
              {isTeamEvent
                ? "Import team participant Excel sheet"
                : "Import participant Excel sheet"}
            </h2>
            <p className="body-6 text-[var(--text-secondary)]">
              Required columns:{" "}
              <code className="font-mono text-[var(--accent-text)]">reg_no</code>,{" "}
              <code className="font-mono text-[var(--accent-text)]">full_name</code> (or{" "}
              <code className="font-mono text-[var(--accent-text)]">name</code>), and{" "}
              <code className="font-mono text-[var(--accent-text)]">department</code>.{" "}
              {isTeamEvent ? (
                <>
                  Recommended:{" "}
                  <code className="font-mono text-[var(--accent-text)]">team_name</code>{" "}
                  ({teamSizeMin}–{teamSizeMax} members/team, one row per student).{" "}
                </>
              ) : null}
              Optional:{" "}
              <code className="font-mono">year_of_study</code>,{" "}
              <code className="font-mono">email</code>,{" "}
              <code className="font-mono">phone</code>.
            </p>
          </div>

          <a
            href={`/api/events/${eventId}/import/template`}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[44px] button-md rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-[var(--shadow-soft)] hover:bg-[var(--bg-subtle)] motion-squash shrink-0"
          >
            <DownloadSimple size={16} weight="bold" aria-hidden="true" />
            <span>
              {isTeamEvent ? "Download team template" : "Download template"}
            </span>
          </a>
        </div>

        <label
          htmlFor="participant-excel-upload"
          className="flex flex-col items-center justify-center gap-2.5 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface-2)] px-4 py-10 text-center cursor-pointer hover:border-[var(--accent-primary)] hover:bg-[var(--bg-subtle)] club-transition"
        >
          <FileXls size={30} weight="bold" className="text-[var(--accent-text)]" aria-hidden="true" />
          <span className="title-4 text-[var(--text-primary)]">
            {loadingPreview
              ? "Validating spreadsheet..."
              : selectedFile
              ? selectedFile.name
              : "Choose a .xlsx or .csv participant sheet"}
          </span>
          <span className="caption-5 text-[var(--text-muted)]">
            Upserts participants in one atomic transaction with preview before commit.
          </span>
          <input
            ref={fileInputRef}
            id="participant-excel-upload"
            type="file"
            accept=".xlsx,.csv"
            onChange={handleFileSelect}
            className="sr-only"
          />
        </label>
      </Card>

      {errorMessage ? (
        <InlineAlert
          tone="danger"
          title={
            missingColumns.length > 0
              ? "Required columns missing"
              : "Import validation issue"
          }
          message={errorMessage}
        />
      ) : null}

      {preview ? (
        <Card className="space-y-5">
          <div className="space-y-1">
            <h3 className="title-2 text-[var(--text-primary)]">
              Preview summary for {preview.fileName}
            </h3>
            <p className="body-6 text-[var(--text-secondary)]">
              Review the counts below before committing to the database.
            </p>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] p-3.5">
              <p className="caption-4 text-[var(--text-muted)]">New participants</p>
              <p className="heading-5 font-mono tabular-nums text-[var(--success-text)] mt-1">
                {preview.newParticipants}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] p-3.5">
              <p className="caption-4 text-[var(--text-muted)]">Existing updated</p>
              <p className="heading-5 font-mono tabular-nums text-[var(--accent-text)] mt-1">
                {preview.existingParticipants}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] p-3.5">
              <p className="caption-4 text-[var(--text-muted)]">Skipped duplicates</p>
              <p className="heading-5 font-mono tabular-nums text-[var(--text-primary)] mt-1">
                {preview.skippedCount}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] p-3.5">
              <p className="caption-4 text-[var(--text-muted)]">Error rows</p>
              <p className="heading-5 font-mono tabular-nums text-[var(--danger-text)] mt-1">
                {preview.errorCount}
              </p>
            </div>
          </div>

          {isTeamEvent && preview.teamSummary ? (
            <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="title-4 text-[var(--text-primary)]">
                  Team breakdown ({preview.teamSummary.totalTeams} team
                  {preview.teamSummary.totalTeams === 1 ? "" : "s"} ·{" "}
                  {preview.teamSummary.minSize}–{preview.teamSummary.maxSize} members)
                </p>
                {preview.teamSummary.unassignedCount > 0 ? (
                  <Badge tone="neutral">
                    {preview.teamSummary.unassignedCount} unassigned
                  </Badge>
                ) : null}
              </div>

              {preview.teamSummary.oversizedTeams.length > 0 ? (
                <InlineAlert
                  tone="danger"
                  title="Team size limit exceeded"
                  message={`Reduce these teams to at most ${preview.teamSummary.maxSize} members before committing: ${preview.teamSummary.oversizedTeams.map((t) => `${t.teamName} (${t.totalCount})`).join(", ")}.`}
                />
              ) : null}

              {preview.teamSummary.undersizedTeams.length > 0 ? (
                <InlineAlert
                  tone="warning"
                  title="Teams below minimum size"
                  message={`These teams currently have fewer than ${preview.teamSummary.minSize} members (you can still import and add teammates in the Teams tab): ${preview.teamSummary.undersizedTeams.map((t) => `${t.teamName} (${t.totalCount})`).join(", ")}.`}
                />
              ) : null}

              {preview.teamSummary.teams.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {preview.teamSummary.teams.map((team) => (
                    <Badge
                      key={team.teamName}
                      tone={
                        team.status === "oversized"
                          ? "danger"
                          : team.status === "undersized"
                            ? "warning"
                            : "success"
                      }
                    >
                      {team.teamName} · {team.totalCount}/{preview.teamSummary?.maxSize}
                      {team.existingCount > 0
                        ? ` (+${team.existingCount} existing)`
                        : ""}
                    </Badge>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          {preview.sampleRows.length > 0 ? (
            <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-2)]">
                    {isTeamEvent ? (
                      <th className="py-2.5 px-3 caption-3 text-[var(--text-secondary)]">
                        Team
                      </th>
                    ) : null}
                    <th className="py-2.5 px-3 caption-3 text-[var(--text-secondary)]">
                      Reg No
                    </th>
                    <th className="py-2.5 px-3 caption-3 text-[var(--text-secondary)]">
                      Name
                    </th>
                    <th className="py-2.5 px-3 caption-3 text-[var(--text-secondary)]">
                      Department
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {preview.sampleRows.map((row) => (
                    <tr key={`${row.rowNumber}-${row.reg_no}`}>
                      {isTeamEvent ? (
                        <td className="py-2 px-3 caption-2 text-[var(--text-primary)]">
                          {row.team_name || (
                            <span className="text-[var(--text-muted)]">
                              Unassigned
                            </span>
                          )}
                        </td>
                      ) : null}
                      <td className="py-2 px-3 font-mono caption-3 text-[var(--text-primary)]">
                        {row.reg_no}
                      </td>
                      <td className="py-2 px-3 caption-2 text-[var(--text-primary)]">
                        {row.full_name}
                      </td>
                      <td className="py-2 px-3 caption-2 text-[var(--text-secondary)]">
                        {row.department}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {preview.errorRows.length > 0 ? (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <p className="body-4 text-[var(--danger-text)] flex items-center gap-1.5">
                  <WarningCircle size={18} weight="bold" aria-hidden="true" />
                  <span>{preview.errorRows.length} row(s) failed validation</span>
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => handleDownloadErrors(preview.errorRows)}
                >
                  <DownloadSimple size={16} weight="bold" aria-hidden="true" />
                  <span>Download error rows (.xlsx)</span>
                </Button>
              </div>
              <div className="max-h-56 overflow-y-auto rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] divide-y divide-[var(--danger-border)]">
                {preview.errorRows.map((err) => (
                  <div key={`${err.rowNumber}-${err.regNo}`} className="px-3 py-2 caption-2 text-[var(--danger-text)]">
                    <span className="font-mono font-semibold mr-2">
                      Row {err.rowNumber}
                    </span>
                    {err.regNo ? (
                      <span className="font-mono mr-2">({err.regNo})</span>
                    ) : null}
                    <span>{err.reason}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap justify-end gap-3 pt-2 border-t border-[var(--border-subtle)]">
            {preview.errorRows.length > 0 && preview.totalValidRows > 0 ? (
              <Button
                variant="primary"
                loading={committing}
                disabled={
                  Boolean(preview.teamSummary?.oversizedTeams.length)
                }
                onClick={() => handleCommit(true)}
              >
                <UploadSimple size={16} weight="bold" aria-hidden="true" />
                <span>
                  Import {preview.totalValidRows} valid rows and skip errors
                </span>
              </Button>
            ) : preview.totalValidRows > 0 ? (
              <Button
                variant="primary"
                loading={committing}
                disabled={
                  Boolean(preview.teamSummary?.oversizedTeams.length)
                }
                onClick={() => handleCommit(false)}
              >
                <UploadSimple size={16} weight="bold" aria-hidden="true" />
                <span>Commit {preview.totalValidRows} rows</span>
              </Button>
            ) : null}
          </div>
        </Card>
      ) : null}

      {commitResult ? (
        <Card className="space-y-4 border-[var(--success-border)]">
          <InlineAlert
            tone="success"
            title="Import committed"
            message={`Added ${commitResult.summary.newParticipants} new participants, updated ${commitResult.summary.existingParticipants} existing records, created ${commitResult.summary.newRegistrations} event registrations, skipped ${commitResult.summary.skippedCount} duplicate rows, and logged ${commitResult.summary.errorCount} error rows.`}
          />
          {commitResult.errorRows.length > 0 ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => handleDownloadErrors(commitResult.errorRows)}
            >
              <DownloadSimple size={16} weight="bold" aria-hidden="true" />
              <span>Download error rows (.xlsx)</span>
            </Button>
          ) : null}
        </Card>
      ) : null}
    </div>
  );
}
