"use client";

import * as React from "react";
import {
  Check,
  DownloadSimple,
  FileXls,
  MagnifyingGlass,
  Plus,
  Trash,
} from "@phosphor-icons/react";
import type { ExcelRowError } from "@/lib/excel/column-mapping";
import type {
  EventMarkRow,
  EventRoundRecord,
  RoundMarkRecord,
} from "@/lib/types/database";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input, Select } from "@/components/ui/FormControls";
import { InlineAlert } from "@/components/ui/InlineAlert";

interface MarksDraft {
  marks: string;
  maxMarks: string;
  remarks: string;
}

type SortMode =
  | "marks_desc"
  | "marks_asc"
  | "name_asc"
  | "name_desc"
  | "reg_asc"
  | "reg_desc";

export function EventMarksPanel({
  eventId,
  defaultMaxMarks,
  roster,
  initialRounds = [],
  initialRoundMarks = [],
  onSaved,
}: {
  eventId: string;
  defaultMaxMarks: number;
  roster: EventMarkRow[];
  initialRounds?: EventRoundRecord[];
  initialRoundMarks?: RoundMarkRecord[];
  onSaved: () => Promise<void>;
}) {
  const presentRoster = React.useMemo(
    () => roster.filter((r) => r.attended),
    [roster]
  );

  const [rounds, setRounds] = React.useState<EventRoundRecord[]>(initialRounds);
  const [roundMarks, setRoundMarks] =
    React.useState<RoundMarkRecord[]>(initialRoundMarks);
  const [activeRoundId, setActiveRoundId] = React.useState<string>("base");
  const [newRoundName, setNewRoundName] = React.useState("");
  const [newRoundMax, setNewRoundMax] = React.useState(String(defaultMaxMarks));
  const [creatingRound, setCreatingRound] = React.useState(false);

  const [query, setQuery] = React.useState("");
  const [deptFilter, setDeptFilter] = React.useState("all");
  const [sortMode, setSortMode] = React.useState<SortMode>("reg_asc");
  const [drafts, setDrafts] = React.useState<Record<string, MarksDraft>>({});
  const [savingId, setSavingId] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{
    tone: "success" | "danger";
    message: string;
  } | null>(null);
  const [importing, setImporting] = React.useState(false);
  const [importErrors, setImportErrors] = React.useState<ExcelRowError[]>([]);
  const [marksFile, setMarksFile] = React.useState<File | null>(null);
  const [marksPreview, setMarksPreview] = React.useState<{
    eligibleCount: number;
    errorRows: ExcelRowError[];
    maxMarksWarnings: string[];
  } | null>(null);

  const activeRound = React.useMemo(
    () =>
      activeRoundId === "base"
        ? null
        : rounds.find((r) => r.id === activeRoundId) ?? null,
    [activeRoundId, rounds]
  );

  const roundMarksByReg = React.useMemo(() => {
    const map = new Map<string, RoundMarkRecord>();
    if (!activeRound) return map;
    for (const rm of roundMarks) {
      if (rm.round_id === activeRound.id) {
        map.set(rm.registration_id, rm);
      }
    }
    return map;
  }, [activeRound, roundMarks]);

  const totalRoundMarksByReg = React.useMemo(() => {
    const map = new Map<string, { marks: number; maxMarks: number }>();
    for (const rm of roundMarks) {
      const current = map.get(rm.registration_id) ?? { marks: 0, maxMarks: 0 };
      current.marks += Number(rm.marks);
      current.maxMarks += Number(rm.max_marks);
      map.set(rm.registration_id, current);
    }
    return map;
  }, [roundMarks]);

  const departments = React.useMemo(() => {
    const set = new Set<string>();
    for (const r of presentRoster) {
      if (r.department.trim()) set.add(r.department.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [presentRoster]);

  React.useEffect(() => {
    const initial: Record<string, MarksDraft> = {};
    for (const row of presentRoster) {
      if (activeRound) {
        const existing = roundMarksByReg.get(row.registration_id);
        initial[row.registration_id] = {
          marks: existing ? String(existing.marks) : "",
          maxMarks: String(existing?.max_marks ?? activeRound.max_marks),
          remarks: existing?.remarks ?? "",
        };
      } else {
        initial[row.registration_id] = {
          marks: row.marks !== null ? String(row.marks) : "",
          maxMarks: String(row.max_marks || defaultMaxMarks),
          remarks: row.remarks ?? "",
        };
      }
    }
    setDrafts(initial);
  }, [presentRoster, defaultMaxMarks, activeRound, roundMarksByReg]);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = presentRoster.filter((r) => {
      if (deptFilter !== "all" && r.department.trim() !== deptFilter) {
        return false;
      }
      if (!q) return true;
      return (
        r.reg_no.toLowerCase().includes(q) ||
        r.full_name.toLowerCase().includes(q) ||
        r.department.toLowerCase().includes(q)
      );
    });

    const getScore = (row: EventMarkRow): number => {
      if (activeRound) {
        const rm = roundMarksByReg.get(row.registration_id);
        return rm ? Number(rm.marks) : -1;
      }
      if (rounds.length > 0) {
        const total = totalRoundMarksByReg.get(row.registration_id);
        if (total) return total.marks;
      }
      return row.marks !== null ? Number(row.marks) : -1;
    };

    return [...list].sort((a, b) => {
      switch (sortMode) {
        case "marks_desc":
          return getScore(b) - getScore(a) || a.reg_no.localeCompare(b.reg_no);
        case "marks_asc":
          return getScore(a) - getScore(b) || a.reg_no.localeCompare(b.reg_no);
        case "name_asc":
          return a.full_name.localeCompare(b.full_name);
        case "name_desc":
          return b.full_name.localeCompare(a.full_name);
        case "reg_desc":
          return b.reg_no.localeCompare(a.reg_no);
        case "reg_asc":
        default:
          return a.reg_no.localeCompare(b.reg_no);
      }
    });
  }, [
    presentRoster,
    query,
    deptFilter,
    sortMode,
    activeRound,
    roundMarksByReg,
    rounds.length,
    totalRoundMarksByReg,
  ]);

  async function handleAddRound(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!newRoundName.trim()) return;
    setCreatingRound(true);
    setFeedback(null);
    try {
      const response = await fetch(`/api/events/${eventId}/rounds`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newRoundName.trim(),
          max_marks: Number(newRoundMax) || defaultMaxMarks,
        }),
      });
      const payload = (await response.json()) as {
        error?: string;
        round?: EventRoundRecord;
      };
      if (!response.ok || !payload.round) {
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Failed to create round.",
        });
        return;
      }
      setRounds((prev) => [...prev, payload.round as EventRoundRecord]);
      setActiveRoundId(payload.round.id);
      setNewRoundName("");
      setNewRoundMax(String(defaultMaxMarks));
      setFeedback({
        tone: "success",
        message: `Round "${payload.round.name}" added.`,
      });
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error while creating round.",
      });
    } finally {
      setCreatingRound(false);
    }
  }

  async function handleDeleteRound(round: EventRoundRecord) {
    setFeedback(null);
    try {
      const response = await fetch(
        `/api/events/${eventId}/rounds?round_id=${encodeURIComponent(round.id)}`,
        { method: "DELETE" }
      );
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Failed to delete round.",
        });
        return;
      }
      setRounds((prev) => prev.filter((r) => r.id !== round.id));
      setRoundMarks((prev) => prev.filter((rm) => rm.round_id !== round.id));
      if (activeRoundId === round.id) {
        setActiveRoundId("base");
      }
      setFeedback({
        tone: "success",
        message: `Round "${round.name}" deleted.`,
      });
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error while deleting round.",
      });
    }
  }

  async function saveRow(row: EventMarkRow) {
    const draft = drafts[row.registration_id];
    if (!draft) return;
    setFeedback(null);

    if (draft.marks.trim() === "") {
      setFeedback({
        tone: "danger",
        message: `Enter marks for ${row.reg_no} before saving.`,
      });
      return;
    }

    setSavingId(row.registration_id);
    try {
      if (activeRound) {
        const response = await fetch(`/api/events/${eventId}/rounds/marks`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            round_id: activeRound.id,
            entries: [
              {
                registration_id: row.registration_id,
                marks: Number(draft.marks),
                max_marks: Number(draft.maxMarks) || activeRound.max_marks,
                remarks: draft.remarks,
              },
            ],
          }),
        });
        const payload = (await response.json()) as {
          error?: string;
          marks?: RoundMarkRecord[];
        };
        if (!response.ok || !payload.marks?.[0]) {
          setFeedback({
            tone: "danger",
            message: payload.error ?? "Could not save round marks.",
          });
          return;
        }
        const savedMark = payload.marks[0];
        setRoundMarks((prev) => [
          ...prev.filter(
            (rm) =>
              !(
                rm.round_id === savedMark.round_id &&
                rm.registration_id === savedMark.registration_id
              )
          ),
          savedMark,
        ]);
        setFeedback({
          tone: "success",
          message: `Saved ${activeRound.name} marks for ${row.full_name}.`,
        });
        return;
      }

      const response = await fetch(`/api/events/${eventId}/marks`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          registration_id: row.registration_id,
          marks: Number(draft.marks),
          max_marks: Number(draft.maxMarks),
          remarks: draft.remarks,
        }),
      });

      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Failed to save marks.",
        });
        return;
      }

      setFeedback({
        tone: "success",
        message: `Saved marks for ${row.full_name} (${row.reg_no}).`,
      });
      await onSaved();
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error while saving marks.",
      });
    } finally {
      setSavingId(null);
    }
  }

  async function handleMarksExcelUpload(
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = event.target.files?.[0];
    if (!file) return;
    setImporting(true);
    setFeedback(null);
    setImportErrors([]);
    setMarksPreview(null);
    setMarksFile(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("skipErrors", "true");
      formData.append("preview", "true");

      const response = await fetch(`/api/events/${eventId}/marks/import`, {
        method: "POST",
        body: formData,
      });

      const payload = (await response.json()) as {
        error?: string;
        preview?: {
          eligibleCount: number;
          errorRows: ExcelRowError[];
          maxMarksWarnings: string[];
        };
        errorRows?: ExcelRowError[];
      };

      if (!response.ok || !payload.preview) {
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Could not preview marks spreadsheet.",
        });
        setImportErrors(payload.errorRows ?? []);
        return;
      }

      setMarksFile(file);
      setMarksPreview(payload.preview);
      setImportErrors(payload.preview.errorRows);
      setFeedback({
        tone: "success",
        message: "Marks spreadsheet validated. Review the preview before importing.",
      });
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error while previewing marks spreadsheet.",
      });
    } finally {
      setImporting(false);
      event.target.value = "";
    }
  }

  async function handleCommitMarksImport() {
    if (!marksFile) return;
    setImporting(true);
    setFeedback(null);
    try {
      const formData = new FormData();
      formData.append("file", marksFile);
      formData.append("skipErrors", "true");
      const response = await fetch(`/api/events/${eventId}/marks/import`, {
        method: "POST",
        body: formData,
      });
      const payload = (await response.json()) as {
        error?: string;
        summary?: {
          insertedCount: number;
          updatedCount: number;
          skippedCount: number;
          errorCount: number;
          maxMarksWarnings?: string[];
        };
        errorRows?: ExcelRowError[];
      };
      if (!response.ok || !payload.summary) {
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Marks Excel import failed.",
        });
        setImportErrors(payload.errorRows ?? []);
        return;
      }

      setImportErrors(payload.errorRows ?? []);
      setFeedback({
        tone: "success",
        message: `Marks import complete: ${payload.summary.insertedCount} added, ${payload.summary.updatedCount} updated, ${payload.summary.errorCount} row errors.`,
      });
      setMarksPreview(null);
      setMarksFile(null);
      await onSaved();
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error while importing marks spreadsheet.",
      });
    } finally {
      setImporting(false);
    }
  }

  async function downloadMarksTemplate() {
    setFeedback(null);
    try {
      const response = await fetch(
        `/api/events/${eventId}/marks/template`,
        { cache: "no-store" }
      );
      if (!response.ok) {
        const payload = (await response.json()) as { error?: string };
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Could not download marks template.",
        });
        return;
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "clubspot-marks-template.xlsx";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error while downloading marks template.",
      });
    }
  }

  async function downloadErrorReport() {
    if (importErrors.length === 0) return;
    const response = await fetch(`/api/events/${eventId}/import/errors`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ errors: importErrors }),
    });
    if (!response.ok) return;
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "marks-import-errors.xlsx";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <Card padding="sm" className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <h2 className="title-3 text-[var(--text-primary)]">
            Import marks from Excel
          </h2>
          <p className="caption-2 text-[var(--text-secondary)]">
            Columns: <code className="font-mono text-[var(--accent-text)]">reg_no</code> and{" "}
            <code className="font-mono text-[var(--accent-text)]">marks</code> (optional{" "}
            <code className="font-mono">max_marks</code>,{" "}
            <code className="font-mono">remarks</code>). Present participants only.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void downloadMarksTemplate()}
          >
            <DownloadSimple size={16} weight="bold" aria-hidden="true" />
            Download marks template
          </Button>
          <label className="inline-flex items-center justify-center gap-2 px-3.5 py-2 min-h-[40px] button-md rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-2)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer club-transition shrink-0">
            <FileXls size={18} weight="bold" aria-hidden="true" />
            <span>{importing ? "Reviewing..." : "Review marks Excel"}</span>
            <input
              type="file"
              accept=".xlsx,.csv"
              disabled={importing}
              onChange={handleMarksExcelUpload}
              className="sr-only"
            />
          </label>
        </div>
      </Card>

      {feedback ? (
        <InlineAlert tone={feedback.tone} message={feedback.message} />
      ) : null}

      {marksPreview ? (
        <Card padding="sm" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="title-4 text-[var(--text-primary)]">
                Import preview
              </p>
              <p className="body-6 text-[var(--text-secondary)]">
                {marksPreview.eligibleCount} valid present participant(s) will be
                imported. {marksPreview.errorRows.length} row(s) will be skipped.
              </p>
            </div>
            <Button
              type="button"
              variant="primary"
              disabled={marksPreview.eligibleCount === 0 || importing}
              loading={importing}
              onClick={() => void handleCommitMarksImport()}
            >
              Import valid marks
            </Button>
          </div>
          {marksPreview.maxMarksWarnings.length > 0 ? (
            <InlineAlert
              tone="warning"
              message={`Some rows differ from the event default (${defaultMaxMarks}): ${marksPreview.maxMarksWarnings.join(" ")}`}
            />
          ) : null}
          {marksPreview.errorRows.length > 0 ? (
            <p className="caption-2 text-[var(--danger-text)]">
              Invalid rows are excluded from this import; see the error list below.
            </p>
          ) : null}
        </Card>
      ) : null}

      {importErrors.length > 0 ? (
        <Card padding="sm" className="space-y-2 border-[var(--danger-border)] bg-[var(--danger-bg)]">
          <div className="flex items-center justify-between gap-2">
            <p className="body-4 text-[var(--danger-text)]">
              {importErrors.length} marks row(s) skipped due to errors
            </p>
            <Button variant="secondary" size="sm" onClick={downloadErrorReport}>
              <DownloadSimple size={16} weight="bold" aria-hidden="true" />
              <span>Download error rows</span>
            </Button>
          </div>
        </Card>
      ) : null}

      <Card padding="sm" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h2 className="title-3 text-[var(--text-primary)]">
              Rounds & marks
            </h2>
            <p className="caption-2 text-[var(--text-secondary)]">
              Add as many rounds as needed for this event and switch between them to record marks.
            </p>
          </div>
          <Badge tone="neutral">{rounds.length} custom round(s)</Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveRoundId("base")}
            className={[
              "px-3 py-1.5 rounded-full caption-3 border club-transition",
              activeRoundId === "base"
                ? "border-[var(--accent-border)] bg-[var(--accent-primary)]/15 text-[var(--accent-text)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
            ].join(" ")}
          >
            {rounds.length > 0 ? "Base marks (Overall)" : "Base marks"}
          </button>

          {rounds.map((r) => {
            const selected = activeRoundId === r.id;
            return (
              <div
                key={r.id}
                className={[
                  "inline-flex items-center gap-1 rounded-full border pl-3 pr-1 py-1 club-transition",
                  selected
                    ? "border-[var(--accent-border)] bg-[var(--accent-primary)]/15 text-[var(--accent-text)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-secondary)]",
                ].join(" ")}
              >
                <button
                  type="button"
                  onClick={() => setActiveRoundId(r.id)}
                  className="caption-3 whitespace-nowrap"
                >
                  {r.name} <span className="opacity-70">(/ {r.max_marks})</span>
                </button>
                <button
                  type="button"
                  aria-label={`Delete round ${r.name}`}
                  onClick={() => void handleDeleteRound(r)}
                  className="p-1 rounded-full hover:bg-[var(--danger-bg)] hover:text-[var(--danger-text)] club-transition"
                >
                  <Trash size={12} weight="bold" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>

        <form
          onSubmit={handleAddRound}
          className="flex flex-col sm:flex-row sm:items-end gap-2.5 pt-2 border-t border-[var(--border-subtle)]"
        >
          <div className="flex-1 min-w-[180px] space-y-1">
            <label htmlFor="new-round-name" className="caption-4 text-[var(--text-secondary)]">
              New round name
            </label>
            <Input
              id="new-round-name"
              placeholder="e.g. Round 1, Quiz, Final Pitch"
              value={newRoundName}
              onChange={(e) => setNewRoundName(e.target.value)}
              required
            />
          </div>
          <div className="w-full sm:w-32 space-y-1">
            <label htmlFor="new-round-max" className="caption-4 text-[var(--text-secondary)]">
              Max marks
            </label>
            <Input
              id="new-round-max"
              type="number"
              min={1}
              max={10000}
              step="0.5"
              value={newRoundMax}
              onChange={(e) => setNewRoundMax(e.target.value)}
              required
            />
          </div>
          <Button
            type="submit"
            variant="secondary"
            loading={creatingRound}
            disabled={!newRoundName.trim()}
          >
            <Plus size={15} weight="bold" aria-hidden="true" />
            <span>Add round</span>
          </Button>
        </form>
      </Card>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
        <div className="relative sm:col-span-6">
          <MagnifyingGlass
            size={18}
            className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label="Filter present participants for marks"
            placeholder="Search present participants by reg no or name"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-11 rounded-full bg-[var(--bg-surface)]"
          />
        </div>

        <div className="sm:col-span-3">
          <Select
            aria-label="Filter by department"
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
          >
            <option value="all">All departments</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </Select>
        </div>

        <div className="sm:col-span-3">
          <Select
            aria-label="Sort participants"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
          >
            <option value="reg_asc">Reg No: Ascending</option>
            <option value="reg_desc">Reg No: Descending</option>
            <option value="marks_desc">Marks: High → Low</option>
            <option value="marks_asc">Marks: Low → High</option>
            <option value="name_asc">Name: A → Z</option>
            <option value="name_desc">Name: Z → A</option>
          </Select>
        </div>
      </div>

      {presentRoster.length === 0 ? (
        <EmptyState
          title="No participants marked present yet"
          description="Marks can be entered only for participants marked present in the Attendance tab."
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No matching present participants"
          description="Adjust your search filter to find the participant."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((row) => {
            const draft = drafts[row.registration_id] ?? {
              marks: "",
              maxMarks: String(defaultMaxMarks),
              remarks: "",
            };
            const isSaving = savingId === row.registration_id;

            return (
              <Card key={row.registration_id} padding="sm" className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono body-4 px-2 py-0.5 rounded-md bg-[var(--bg-surface-2)] border border-[var(--border-subtle)]">
                      {row.reg_no}
                    </span>
                    <span className="title-4 text-[var(--text-primary)] truncate">
                      {row.full_name}
                    </span>
                    <span className="caption-5 text-[var(--text-muted)]">
                      {row.department}
                    </span>
                  </div>
                  {activeRound ? (
                    roundMarksByReg.has(row.registration_id) ? (
                      <span className="caption-3 text-[var(--success-text)] font-mono tabular-nums">
                        {activeRound.name}:{" "}
                        {roundMarksByReg.get(row.registration_id)?.marks} /{" "}
                        {roundMarksByReg.get(row.registration_id)?.max_marks}
                      </span>
                    ) : null
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      {rounds.length > 0 &&
                      totalRoundMarksByReg.has(row.registration_id) ? (
                        <Badge tone="accent">
                          Rounds total:{" "}
                          {totalRoundMarksByReg.get(row.registration_id)?.marks} /{" "}
                          {totalRoundMarksByReg.get(row.registration_id)?.maxMarks}
                        </Badge>
                      ) : null}
                      {row.marks !== null ? (
                        <span className="caption-3 text-[var(--success-text)] font-mono tabular-nums">
                          Recorded: {row.marks} / {row.max_marks}
                        </span>
                      ) : null}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                  <div className="sm:col-span-3 space-y-1">
                    <label
                      htmlFor={`marks-${row.registration_id}`}
                      className="caption-4 text-[var(--text-secondary)]"
                    >
                      Marks
                    </label>
                    <Input
                      id={`marks-${row.registration_id}`}
                      type="number"
                      min={0}
                      step="0.5"
                      value={draft.marks}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [row.registration_id]: {
                            ...draft,
                            marks: e.target.value,
                          },
                        }))
                      }
                      placeholder="0"
                    />
                  </div>

                  <div className="sm:col-span-2 space-y-1">
                    <label
                      htmlFor={`max-${row.registration_id}`}
                      className="caption-4 text-[var(--text-secondary)]"
                    >
                      Max marks
                    </label>
                    <Input
                      id={`max-${row.registration_id}`}
                      type="number"
                      min={1}
                      step="0.5"
                      value={draft.maxMarks}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [row.registration_id]: {
                            ...draft,
                            maxMarks: e.target.value,
                          },
                        }))
                      }
                    />
                  </div>

                  <div className="sm:col-span-5 space-y-1">
                    <label
                      htmlFor={`remarks-${row.registration_id}`}
                      className="caption-4 text-[var(--text-secondary)]"
                    >
                      Remarks
                    </label>
                    <Input
                      id={`remarks-${row.registration_id}`}
                      value={draft.remarks}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [row.registration_id]: {
                            ...draft,
                            remarks: e.target.value,
                          },
                        }))
                      }
                      placeholder="Optional evaluation notes"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <Button
                      variant="primary"
                      size="md"
                      loading={isSaving}
                      onClick={() => saveRow(row)}
                      className="w-full"
                    >
                      <Check size={16} weight="bold" aria-hidden="true" />
                      <span>Save</span>
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
