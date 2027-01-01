"use client";

import * as React from "react";
import {
  Check,
  DownloadSimple,
  FileXls,
  FloppyDisk,
  MagnifyingGlass,
  Plus,
  Trash,
} from "@phosphor-icons/react";
import type { ExcelRowError } from "@/lib/excel/column-mapping";
import type {
  EventMarkRow,
  EventMode,
  EventRoundRecord,
  RoundMarkRecord,
  SessionAttendanceRecord,
} from "@/lib/types/database";
import { Badge } from "@/components/ui/Badge";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input, Select } from "@/components/ui/FormControls";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { TeamMarksPanel } from "./TeamMarksPanel";
import {
  collectTeamFilterOptions,
  getTeamFilterKey,
  UNASSIGNED_TEAM_FILTER,
} from "./team-marks-utils";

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

type ViewMode = "all_rounds" | "base" | string; // string = round.id

function cellKey(regId: string, roundId: string): string {
  return `${regId}::${roundId}`;
}

export function EventMarksPanel({
  eventId,
  eventMode = "individual",
  defaultMaxMarks,
  roster,
  initialRounds = [],
  initialRoundMarks = [],
  initialSessionAttendance = [],
  onSaved,
}: {
  eventId: string;
  eventMode?: EventMode;
  defaultMaxMarks: number;
  roster: EventMarkRow[];
  initialRounds?: EventRoundRecord[];
  initialRoundMarks?: RoundMarkRecord[];
  initialSessionAttendance?: SessionAttendanceRecord[];
  onSaved: () => Promise<void>;
}) {
  const [rounds, setRounds] = React.useState<EventRoundRecord[]>(initialRounds);
  const [roundMarks, setRoundMarks] =
    React.useState<RoundMarkRecord[]>(initialRoundMarks);
  const [sessionPresentIds, setSessionPresentIds] = React.useState<Set<string>>(
    () => {
      const set = new Set<string>();
      for (const r of initialSessionAttendance) {
        if (r.attended) set.add(r.registration_id);
      }
      return set;
    }
  );

  // Always derive/sync sessionPresentIds from parent live sessionAttendance state
  // (populated via SSR and kept current across SessionAttendancePanel mutations & refreshEvent).
  React.useEffect(() => {
    const initialSet = new Set<string>();
    for (const r of initialSessionAttendance) {
      if (r.attended) initialSet.add(r.registration_id);
    }
    setSessionPresentIds(initialSet);
  }, [initialSessionAttendance]);

  // Sync if parent server props update
  React.useEffect(() => {
    setRounds(initialRounds);
  }, [initialRounds]);

  React.useEffect(() => {
    setRoundMarks(initialRoundMarks);
  }, [initialRoundMarks]);

  const [viewMode, setViewMode] = React.useState<ViewMode>("all_rounds");
  const [scoringScope, setScoringScope] = React.useState<"team" | "member">(
    eventMode === "team" ? "team" : "member"
  );
  const [presenceFilter, setPresenceFilter] = React.useState<"present" | "all">(
    "present"
  );

  const [newRoundName, setNewRoundName] = React.useState("");
  const [newRoundMax, setNewRoundMax] = React.useState(String(defaultMaxMarks));
  const [creatingRound, setCreatingRound] = React.useState(false);
  const [newRoundOpen, setNewRoundOpen] = React.useState(false);

  const [query, setQuery] = React.useState("");
  const [teamFilter, setTeamFilter] = React.useState("all");
  const [deptFilter, setDeptFilter] = React.useState("all");
  const [sortMode, setSortMode] = React.useState<SortMode>(
    initialRounds.length > 0 ? "marks_desc" : "reg_asc"
  );

  // Base marks drafts (keyed by registration_id)
  const [drafts, setDrafts] = React.useState<Record<string, MarksDraft>>({});
  // Matrix drafts (keyed by `${regId}::${roundId}` -> string marks value)
  const [matrixDrafts, setMatrixDrafts] = React.useState<Record<string, string>>(
    {}
  );
  const [dirtyCells, setDirtyCells] = React.useState<Set<string>>(
    () => new Set()
  );

  const [savingId, setSavingId] = React.useState<string | null>(null);
  const [savingAll, setSavingAll] = React.useState(false);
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

  const isMatrixView = viewMode === "all_rounds" && rounds.length > 0;
  const activeRound = React.useMemo(
    () =>
      viewMode === "base" || viewMode === "all_rounds"
        ? null
        : rounds.find((r) => r.id === viewMode) ?? null,
    [viewMode, rounds]
  );

  // Eligible for marks if present overall OR in any session OR (team event) any teammate is present
  const eligibleInfo = React.useMemo(() => {
    const directlyPresent = new Set<string>();
    const eligibleTeams = new Set<string>();

    for (const row of roster) {
      const presentAnywhere =
        row.attended ||
        row.eligibleForMarks ||
        sessionPresentIds.has(row.registration_id);
      if (presentAnywhere) {
        directlyPresent.add(row.registration_id);
        const t = (row.team_name ?? "").trim();
        if (eventMode === "team" && t) {
          eligibleTeams.add(t);
        }
      }
    }

    const eligibleIds = new Set<string>(directlyPresent);
    const teamEligibleOnlyIds = new Set<string>();

    for (const row of roster) {
      if (row.eligibilitySource === "team" && !row.attended) {
        teamEligibleOnlyIds.add(row.registration_id);
      }
    }

    if (eventMode === "team" && eligibleTeams.size > 0) {
      for (const row of roster) {
        const t = (row.team_name ?? "").trim();
        if (t && eligibleTeams.has(t) && !directlyPresent.has(row.registration_id)) {
          eligibleIds.add(row.registration_id);
          teamEligibleOnlyIds.add(row.registration_id);
        }
      }
    }

    return { directlyPresent, eligibleIds, teamEligibleOnlyIds };
  }, [roster, sessionPresentIds, eventMode]);

  const visibleBaseRoster = React.useMemo(() => {
    if (viewMode === "base") {
      return roster.filter(
        (r) => r.attended || r.eligibleForMarks || eligibleInfo.eligibleIds.has(r.registration_id)
      );
    }
    return presenceFilter === "present"
      ? roster.filter(
          (r) => r.attended || r.eligibleForMarks || eligibleInfo.eligibleIds.has(r.registration_id)
        )
      : roster;
  }, [roster, viewMode, presenceFilter, eligibleInfo.eligibleIds]);

  const roundMarksLookup = React.useMemo(() => {
    const map = new Map<string, RoundMarkRecord>();
    for (const rm of roundMarks) {
      map.set(cellKey(rm.registration_id, rm.round_id), rm);
    }
    return map;
  }, [roundMarks]);

  const totalRoundMarksByReg = React.useMemo(() => {
    const map = new Map<
      string,
      { marks: number; maxMarks: number; pctSum: number; count: number }
    >();
    for (const rm of roundMarks) {
      const current = map.get(rm.registration_id) ?? {
        marks: 0,
        maxMarks: 0,
        pctSum: 0,
        count: 0,
      };
      const val = Number(rm.marks);
      const maxVal = Number(rm.max_marks);
      current.marks += val;
      current.maxMarks += maxVal;
      if (maxVal > 0) {
        current.pctSum += (val / maxVal) * 100;
      }
      current.count += 1;
      map.set(rm.registration_id, current);
    }
    return map;
  }, [roundMarks]);

  // Keep matrixDrafts initialized from saved roundMarks (preserving unsaved dirty edits)
  React.useEffect(() => {
    setMatrixDrafts((prev) => {
      const next: Record<string, string> = {};
      for (const row of roster) {
        for (const r of rounds) {
          const key = cellKey(row.registration_id, r.id);
          if (dirtyCells.has(key) && prev[key] !== undefined) {
            next[key] = prev[key];
          } else {
            const saved = roundMarksLookup.get(key);
            next[key] = saved ? String(saved.marks) : "";
          }
        }
      }
      return next;
    });
  }, [roster, rounds, roundMarksLookup, dirtyCells]);

  // Keep single-round / base drafts synced
  React.useEffect(() => {
    const initial: Record<string, MarksDraft> = {};
    for (const row of visibleBaseRoster) {
      if (activeRound) {
        const existing = roundMarksLookup.get(
          cellKey(row.registration_id, activeRound.id)
        );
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
  }, [visibleBaseRoster, defaultMaxMarks, activeRound, roundMarksLookup]);

  const teamFilterMeta = React.useMemo(
    () =>
      eventMode === "team"
        ? collectTeamFilterOptions(visibleBaseRoster)
        : { options: [], unassignedCount: 0 },
    [eventMode, visibleBaseRoster]
  );

  const departments = React.useMemo(() => {
    const set = new Set<string>();
    for (const r of visibleBaseRoster) {
      if (r.department.trim()) set.add(r.department.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [visibleBaseRoster]);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = visibleBaseRoster.filter((r) => {
      if (
        eventMode === "team" &&
        teamFilter !== "all" &&
        getTeamFilterKey(r.team_name) !== teamFilter
      ) {
        return false;
      }
      if (deptFilter !== "all" && r.department.trim() !== deptFilter) {
        return false;
      }
      if (!q) return true;
      return (
        r.reg_no.toLowerCase().includes(q) ||
        r.full_name.toLowerCase().includes(q) ||
        r.department.toLowerCase().includes(q) ||
        (r.team_name ?? "").toLowerCase().includes(q)
      );
    });

    const getScore = (row: EventMarkRow): number => {
      if (activeRound) {
        const rm = roundMarksLookup.get(
          cellKey(row.registration_id, activeRound.id)
        );
        return rm ? Number(rm.marks) : -1;
      }
      if (rounds.length > 0) {
        const total = totalRoundMarksByReg.get(row.registration_id);
        if (total && total.count > 0) return total.pctSum / total.count;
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
    visibleBaseRoster,
    eventMode,
    teamFilter,
    query,
    deptFilter,
    sortMode,
    activeRound,
    roundMarksLookup,
    rounds.length,
    totalRoundMarksByReg,
  ]);

  function updateMatrixCell(regId: string, roundId: string, value: string) {
    const key = cellKey(regId, roundId);
    setMatrixDrafts((prev) => ({ ...prev, [key]: value }));
    setDirtyCells((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  }

  function mergeSavedRoundMarks(saved: RoundMarkRecord[], savedKeys: string[]) {
    setRoundMarks((prev) => {
      const savedKeySet = new Set(
        saved.map((rm) => cellKey(rm.registration_id, rm.round_id))
      );
      return [
        ...prev.filter(
          (rm) => !savedKeySet.has(cellKey(rm.registration_id, rm.round_id))
        ),
        ...saved,
      ];
    });
    setDirtyCells((prev) => {
      const next = new Set(prev);
      for (const k of savedKeys) next.delete(k);
      return next;
    });
  }

  async function handleSaveMatrixRow(row: EventMarkRow) {
    setFeedback(null);
    const entries: {
      round_id: string;
      registration_id: string;
      marks: number;
      max_marks: number;
      remarks: string;
    }[] = [];
    const savedKeys: string[] = [];

    for (const r of rounds) {
      const key = cellKey(row.registration_id, r.id);
      const raw = (matrixDrafts[key] ?? "").trim();
      if (raw === "") continue;
      const num = Number(raw);
      const maxVal = Number(r.max_marks);
      if (!Number.isFinite(num) || num < 0) {
        setFeedback({
          tone: "danger",
          message: `Enter a valid non-negative score for ${r.name} (${row.full_name}).`,
        });
        return;
      }
      if (num > maxVal) {
        setFeedback({
          tone: "danger",
          message: `${r.name} marks (${num}) exceed max marks (${maxVal}) for ${row.full_name}.`,
        });
        return;
      }
      const existing = roundMarksLookup.get(key);
      entries.push({
        round_id: r.id,
        registration_id: row.registration_id,
        marks: num,
        max_marks: maxVal,
        remarks: existing?.remarks ?? "",
      });
      savedKeys.push(key);
    }

    if (entries.length === 0) {
      setFeedback({
        tone: "danger",
        message: `Enter at least one round score for ${row.full_name} before saving.`,
      });
      return;
    }

    setSavingId(row.registration_id);
    try {
      const response = await fetch(`/api/events/${eventId}/rounds/marks`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entries }),
      });
      const payload = (await response.json()) as {
        error?: string;
        marks?: RoundMarkRecord[];
      };
      if (!response.ok || !payload.marks) {
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Could not save round marks.",
        });
        return;
      }
      mergeSavedRoundMarks(payload.marks, savedKeys);
      setFeedback({
        tone: "success",
        message: `Saved ${entries.length} round score(s) for ${row.full_name}.`,
      });
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error while saving round marks.",
      });
    } finally {
      setSavingId(null);
    }
  }

  async function handleSaveAllMatrix() {
    setFeedback(null);
    const roundMap = new Map(rounds.map((r) => [r.id, r]));
    const regMap = new Map(roster.map((r) => [r.registration_id, r]));
    const entries: {
      round_id: string;
      registration_id: string;
      marks: number;
      max_marks: number;
      remarks: string;
    }[] = [];
    const savedKeys: string[] = [];

    for (const key of dirtyCells) {
      const [regId, roundId] = key.split("::");
      if (!regId || !roundId) continue;
      const r = roundMap.get(roundId);
      const row = regMap.get(regId);
      if (!r || !row) continue;

      const raw = (matrixDrafts[key] ?? "").trim();
      if (raw === "") continue;
      const num = Number(raw);
      const maxVal = Number(r.max_marks);
      if (!Number.isFinite(num) || num < 0) {
        setFeedback({
          tone: "danger",
          message: `Invalid score for ${r.name} (${row.full_name}).`,
        });
        return;
      }
      if (num > maxVal) {
        setFeedback({
          tone: "danger",
          message: `${r.name} marks (${num}) exceed max marks (${maxVal}) for ${row.full_name}.`,
        });
        return;
      }
      const existing = roundMarksLookup.get(key);
      entries.push({
        round_id: roundId,
        registration_id: regId,
        marks: num,
        max_marks: maxVal,
        remarks: existing?.remarks ?? "",
      });
      savedKeys.push(key);
    }

    if (entries.length === 0) {
      setFeedback({
        tone: "danger",
        message: "No new round mark changes to save.",
      });
      return;
    }

    setSavingAll(true);
    try {
      const response = await fetch(`/api/events/${eventId}/rounds/marks`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entries }),
      });
      const payload = (await response.json()) as {
        error?: string;
        marks?: RoundMarkRecord[];
      };
      if (!response.ok || !payload.marks) {
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Could not save all round marks.",
        });
        return;
      }
      mergeSavedRoundMarks(payload.marks, savedKeys);
      setFeedback({
        tone: "success",
        message: `Saved ${entries.length} round mark(s) successfully.`,
      });
    } catch {
      setFeedback({
        tone: "danger",
        message: "Network error while saving round marks.",
      });
    } finally {
      setSavingAll(false);
    }
  }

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
      setViewMode("all_rounds");
      setNewRoundName("");
      setNewRoundMax(String(defaultMaxMarks));
      setNewRoundOpen(false);
      setFeedback({
        tone: "success",
        message: `Round "${payload.round.name}" added. Enter marks in the table below.`,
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
      const nextRounds = rounds.filter((r) => r.id !== round.id);
      setRounds(nextRounds);
      setRoundMarks((prev) => prev.filter((rm) => rm.round_id !== round.id));
      if (viewMode === round.id || nextRounds.length === 0) {
        setViewMode("all_rounds");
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
        const num = Number(draft.marks);
        const maxVal = Number(draft.maxMarks) || activeRound.max_marks;
        const response = await fetch(`/api/events/${eventId}/rounds/marks`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            round_id: activeRound.id,
            entries: [
              {
                registration_id: row.registration_id,
                marks: num,
                max_marks: maxVal,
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
        mergeSavedRoundMarks(
          [savedMark],
          [cellKey(savedMark.registration_id, savedMark.round_id)]
        );
        setFeedback({
          tone: "success",
          message: `Saved ${activeRound.name} marks (${savedMark.marks} / ${savedMark.max_marks}) for ${row.full_name}.`,
        });
        return;
      }

      const response = await fetch(`/api/events/${eventId}/marks`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          registration_id: row.registration_id,
          marks: Number(draft.marks),
          max_marks: Number(draft.maxMarks) || defaultMaxMarks,
          remarks: draft.remarks,
        }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Could not save marks.",
        });
        return;
      }
      setFeedback({
        tone: "success",
        message: `Saved base marks for ${row.full_name}.`,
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
    setMarksFile(file);

    try {
      const formData = new FormData();
      formData.append("file", file);
      const response = await fetch(
        `/api/events/${eventId}/marks/import?preview=true`,
        {
          method: "POST",
          body: formData,
        }
      );
      const payload = (await response.json()) as {
        error?: string;
        eligibleCount?: number;
        errorRows?: ExcelRowError[];
        maxMarksWarnings?: string[];
        preview?: {
          eligibleCount?: number;
          errorRows?: ExcelRowError[];
          maxMarksWarnings?: string[];
        };
      };

      if (!response.ok) {
        setFeedback({
          tone: "danger",
          message: payload.error ?? "Could not preview marks Excel.",
        });
        setImportErrors(payload.errorRows ?? []);
        return;
      }

      const preview = payload.preview ?? payload;
      setMarksPreview({
        eligibleCount: preview.eligibleCount ?? 0,
        errorRows: preview.errorRows ?? [],
        maxMarksWarnings: preview.maxMarksWarnings ?? [],
      });
      setImportErrors(preview.errorRows ?? []);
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
      const response = await fetch(`/api/events/${eventId}/marks/template`, {
        cache: "no-store",
      });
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

  const totalPossibleMax = React.useMemo(
    () => rounds.reduce((sum, r) => sum + Number(r.max_marks), 0),
    [rounds]
  );

  return (
    <div className="space-y-6">
      {/* Rounds Manager */}
      <Card padding="sm" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h2 className="title-3 text-[var(--text-primary)]">
              Rounds & marks
            </h2>
            <p className="caption-2 text-[var(--text-secondary)]">
              Add rounds (such as Session 1 and Session 2). <strong>All Rounds</strong> automatically calculates each participant&apos;s average across scored rounds.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Badge tone="neutral">{rounds.length} round(s)</Badge>
            <a
              href={`/api/reports/event/${eventId}/marks`}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[44px] sm:min-h-[40px] button-sm rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-[var(--shadow-soft)] hover:bg-[var(--bg-subtle)] motion-squash whitespace-nowrap"
            >
              <DownloadSimple size={15} weight="bold" aria-hidden="true" />
              <span>Export marks (.xlsx)</span>
            </a>
          </div>
        </div>

        {eventMode === "team" ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] p-2">
            <span className="caption-3 text-[var(--text-secondary)] px-1">
              Scoring mode
            </span>
            <div
              role="tablist"
              aria-label="Team scoring mode"
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-canvas)] p-1 border border-[var(--border-subtle)]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={scoringScope === "team"}
                onClick={() => setScoringScope("team")}
                className={[
                  "px-3.5 py-2 min-h-[44px] rounded-md caption-3 font-medium motion-squash",
                  scoringScope === "team"
                    ? "bg-[var(--accent-cta)] text-[var(--accent-cta-ink)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                ].join(" ")}
              >
                By team
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={scoringScope === "member"}
                onClick={() => setScoringScope("member")}
                className={[
                  "px-3.5 py-2 min-h-[44px] rounded-md caption-3 font-medium motion-squash",
                  scoringScope === "member"
                    ? "bg-[var(--accent-cta)] text-[var(--accent-cta-ink)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                ].join(" ")}
              >
                By member
              </button>
            </div>
          </div>
        ) : null}

        <div className="scroll-snap-row scrollbar-none scroll-fade-x flex items-center gap-2 overflow-x-auto pb-0.5">
          {rounds.length > 0 ? (
            <button
              type="button"
              onClick={() => setViewMode("all_rounds")}
              className={[
                "scroll-snap-item shrink-0 px-3.5 min-h-[44px] rounded-full caption-3 border whitespace-nowrap motion-squash",
                viewMode === "all_rounds"
                  ? "border-[var(--accent-border)] bg-[var(--accent-primary)]/15 text-[var(--accent-text)] font-semibold"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
              ].join(" ")}
            >
              All Rounds
            </button>
          ) : null}

          {rounds.map((r) => {
            const selected = viewMode === r.id;
            return (
              <div
                key={r.id}
                className={[
                  "scroll-snap-item shrink-0 inline-flex items-center rounded-full border pl-3.5 pr-1 min-h-[44px] club-transition",
                  selected
                    ? "border-[var(--accent-border)] bg-[var(--accent-primary)]/15 text-[var(--accent-text)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-secondary)]",
                ].join(" ")}
              >
                <button
                  type="button"
                  onClick={() => setViewMode(r.id)}
                  className="caption-3 whitespace-nowrap pr-1 min-h-[44px]"
                >
                  {r.name} <span className="opacity-70">(/ {r.max_marks})</span>
                </button>
                <button
                  type="button"
                  aria-label={`Delete round ${r.name}`}
                  onClick={() => void handleDeleteRound(r)}
                  className="w-9 h-9 inline-flex items-center justify-center rounded-full hover:bg-[var(--danger-bg)] hover:text-[var(--danger-text)] club-transition"
                >
                  <Trash size={14} weight="bold" aria-hidden="true" />
                </button>
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => setNewRoundOpen(true)}
            className="scroll-snap-item shrink-0 inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-full border border-dashed border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-border)] caption-3 font-medium whitespace-nowrap motion-squash"
          >
            <Plus size={15} weight="bold" aria-hidden="true" />
            <span>New round</span>
          </button>
        </div>

        <BottomSheet
          open={newRoundOpen}
          title="Add scoring round"
          description="Create unlimited rounds with custom max marks."
          onClose={() => setNewRoundOpen(false)}
        >
          <form onSubmit={handleAddRound} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="new-round-name"
                className="title-4 text-[var(--text-primary)]"
              >
                Round name
              </label>
              <Input
                id="new-round-name"
                placeholder={`e.g. Round ${rounds.length + 1}…`}
                value={newRoundName}
                onChange={(e) => setNewRoundName(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="new-round-max"
                className="title-4 text-[var(--text-primary)]"
              >
                Max marks
              </label>
              <Input
                id="new-round-max"
                type="number"
                min={1}
                max={10000}
                step="any"
                value={newRoundMax}
                onChange={(e) => setNewRoundMax(e.target.value)}
                required
              />
            </div>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                size="touch"
                onClick={() => setNewRoundOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="touch"
                loading={creatingRound}
                disabled={!newRoundName.trim()}
              >
                <Plus size={16} weight="bold" aria-hidden="true" />
                <span>Add round</span>
              </Button>
            </div>
          </form>
        </BottomSheet>
      </Card>

      {/* Excel import card for legacy base marks */}
      {viewMode === "base" ? (
        <Card
          padding="sm"
          className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
        >
          <div className="space-y-1">
            <h2 className="title-3 text-[var(--text-primary)]">
              Import base marks from Excel
            </h2>
            <p className="caption-2 text-[var(--text-secondary)]">
              Columns:{" "}
              <code className="font-mono text-[var(--accent-text)]">reg_no</code>{" "}
              and{" "}
              <code className="font-mono text-[var(--accent-text)]">marks</code>{" "}
              (optional <code className="font-mono">max_marks</code>,{" "}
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
            <label className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[44px] button-md rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-[var(--shadow-soft)] hover:bg-[var(--bg-subtle)] cursor-pointer club-transition shrink-0">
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
      ) : null}

      {feedback ? (
        <InlineAlert tone={feedback.tone} message={feedback.message} />
      ) : null}

      {marksPreview && viewMode === "base" ? (
        <Card padding="sm" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="title-4 text-[var(--text-primary)]">Import preview</p>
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
        </Card>
      ) : null}

      {importErrors.length > 0 && viewMode === "base" ? (
        <Card
          padding="sm"
          className="space-y-2 border-[var(--danger-border)] bg-[var(--danger-bg)]"
        >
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

      {rounds.length === 0 ? (
        <EmptyState
          title="No scoring rounds yet"
          description="Add Session 1, Session 2, or any custom round to start entering marks. All Rounds automatically calculates each participant's average score."
          action={
            <Button
              type="button"
              variant="primary"
              size="md"
              onClick={() => setNewRoundOpen(true)}
            >
              <Plus size={16} weight="bold" aria-hidden="true" />
              <span>Add first round</span>
            </Button>
          }
        />
      ) : eventMode === "team" && scoringScope === "team" ? (
        <TeamMarksPanel
          eventId={eventId}
          defaultMaxMarks={defaultMaxMarks}
          roster={roster}
          eligibleIds={eligibleInfo.eligibleIds}
          directlyPresentIds={eligibleInfo.directlyPresent}
          rounds={rounds}
          roundMarks={roundMarks}
          activeRound={activeRound}
          useBaseMarks={false}
          onRoundMarksSaved={(saved) =>
            mergeSavedRoundMarks(
              saved,
              saved.map((rm) => cellKey(rm.registration_id, rm.round_id))
            )
          }
          onAnySaved={onSaved}
          onSwitchToMemberMode={() => setScoringScope("member")}
        />
      ) : (
        <>
          {/* Search, Team, Presence, Department & Sort Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
        <div
          className={
            eventMode === "team"
              ? "relative sm:col-span-4"
              : viewMode === "base"
                ? "relative sm:col-span-6"
                : "relative sm:col-span-4"
          }
        >
          <MagnifyingGlass
            size={18}
            className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label="Filter participants for marks"
            placeholder={
              eventMode === "team"
                ? "Search reg no, name, or team"
                : "Search by reg no or name"
            }
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-11 rounded-full bg-[var(--bg-surface)]"
          />
        </div>

        {eventMode === "team" ? (
          <div className={viewMode === "base" ? "sm:col-span-3" : "sm:col-span-2"}>
            <Select
              aria-label="Filter by team"
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value)}
            >
              <option value="all">All teams</option>
              {teamFilterMeta.options.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label} ({t.count})
                </option>
              ))}
              {teamFilterMeta.unassignedCount > 0 ? (
                <option value={UNASSIGNED_TEAM_FILTER}>
                  Unassigned ({teamFilterMeta.unassignedCount})
                </option>
              ) : null}
            </Select>
          </div>
        ) : null}

        {viewMode !== "base" ? (
          <div className="sm:col-span-2">
            <Select
              aria-label="Filter by attendance status"
              value={presenceFilter}
              onChange={(e) =>
                setPresenceFilter(e.target.value as "present" | "all")
              }
            >
              <option value="present">Eligible (any session / team)</option>
              <option value="all">All registered</option>
            </Select>
          </div>
        ) : null}

        <div
          className={
            eventMode === "team"
              ? viewMode === "base"
                ? "sm:col-span-3"
                : "sm:col-span-2"
              : "sm:col-span-3"
          }
        >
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

        <div className={eventMode === "team" ? "sm:col-span-2" : "sm:col-span-3"}>
          <Select
            aria-label="Sort participants"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
          >
            <option value="marks_desc">Marks: High → Low</option>
            <option value="marks_asc">Marks: Low → High</option>
            <option value="reg_asc">Reg No: Ascending</option>
            <option value="reg_desc">Reg No: Descending</option>
            <option value="name_asc">Name: A → Z</option>
            <option value="name_desc">Name: Z → A</option>
          </Select>
        </div>
      </div>

      {visibleBaseRoster.length === 0 ? (
        <EmptyState
          title="No participants available"
          description={
            viewMode === "base"
              ? "Base marks can be entered only for participants marked present in the Attendance tab."
              : "No participants are marked present yet. Switch the filter above to \"All registered\" to enter round marks anyway."
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No matching participants"
          description="Adjust your search or department filter."
        />
      ) : isMatrixView ? (
        <Card padding="none" className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-2)]">
            <p className="caption-3 text-[var(--text-secondary)]">
              Enter scores for each round side-by-side ({filtered.length} participant(s), max total{" "}
              <span className="font-mono text-[var(--text-primary)]">
                {totalPossibleMax}
              </span>
              )
            </p>
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={savingAll}
              disabled={dirtyCells.size === 0 || savingAll}
              onClick={() => void handleSaveAllMatrix()}
            >
              <FloppyDisk size={15} weight="bold" aria-hidden="true" />
              <span>
                {dirtyCells.size > 0
                  ? `Save all changes (${dirtyCells.size})`
                  : "All saved"}
              </span>
            </Button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                  <th className="py-3 px-4 caption-3 text-[var(--text-secondary)] whitespace-nowrap">
                    Participant
                  </th>
                  {rounds.map((r) => (
                    <th
                      key={r.id}
                      className="py-3 px-3 caption-3 text-[var(--text-secondary)] whitespace-nowrap min-w-[116px]"
                    >
                      {r.name}
                      <span className="block caption-5 text-[var(--text-muted)] font-mono">
                        / {r.max_marks}
                      </span>
                    </th>
                  ))}
                  <th className="py-3 px-3 caption-3 text-[var(--text-secondary)] whitespace-nowrap">
                    Average
                  </th>
                  <th className="py-3 px-4 text-right caption-3 text-[var(--text-secondary)] whitespace-nowrap">
                    Save
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filtered.map((row) => {
                  const rowDirty = rounds.some((r) =>
                    dirtyCells.has(cellKey(row.registration_id, r.id))
                  );
                  let liveTotal = 0;
                  let liveMax = 0;
                  let livePctSum = 0;
                  let scoredRoundsCount = 0;
                  for (const r of rounds) {
                    const raw = (
                      matrixDrafts[cellKey(row.registration_id, r.id)] ?? ""
                    ).trim();
                    if (raw === "") continue;
                    const n = Number(raw);
                    const maxVal = Number(r.max_marks);
                    if (!Number.isFinite(n)) continue;
                    liveTotal += n;
                    liveMax += maxVal;
                    if (maxVal > 0) {
                      livePctSum += (n / maxVal) * 100;
                    }
                    scoredRoundsCount += 1;
                  }
                  const hasAnyScore = scoredRoundsCount > 0;
                  const liveAverage = hasAnyScore
                    ? Math.round((livePctSum / scoredRoundsCount) * 100) / 100
                    : 0;
                  const isSaving = savingId === row.registration_id;

                  return (
                    <tr
                      key={row.registration_id}
                      className="hover:bg-[var(--bg-surface-2)]/60 club-transition"
                    >
                      <td className="py-3 px-4 min-w-[200px]">
                        <div className="flex flex-col gap-0.5">
                          <span className="title-4 text-[var(--text-primary)] truncate">
                            {row.full_name}
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono caption-5 text-[var(--text-muted)]">
                              {row.reg_no}
                            </span>
                            {eventMode === "team" ? (
                              <Badge tone={row.team_name?.trim() ? "neutral" : "warning"}>
                                {row.team_name?.trim() || "Unassigned"}
                              </Badge>
                            ) : null}
                            <span className="caption-5 text-[var(--text-muted)]">
                              · {row.department}
                            </span>
                            {!row.attended &&
                            eligibleInfo.teamEligibleOnlyIds.has(
                              row.registration_id
                            ) ? (
                              <Badge tone="accent">Team eligible</Badge>
                            ) : !row.attended &&
                              sessionPresentIds.has(row.registration_id) ? (
                              <Badge tone="success">Session present</Badge>
                            ) : !row.attended ? (
                              <Badge tone="neutral">Absent</Badge>
                            ) : null}
                          </div>
                        </div>
                      </td>

                      {rounds.map((r) => {
                        const key = cellKey(row.registration_id, r.id);
                        const value = matrixDrafts[key] ?? "";
                        const isDirty = dirtyCells.has(key);
                        return (
                          <td key={r.id} className="py-2.5 px-3">
                            <Input
                              type="number"
                              min={0}
                              max={Number(r.max_marks)}
                              step="any"
                              aria-label={`${r.name} marks for ${row.full_name}`}
                              value={value}
                              onChange={(e) =>
                                updateMatrixCell(
                                  row.registration_id,
                                  r.id,
                                  e.target.value
                                )
                              }
                              placeholder="-"
                              className={[
                                "font-mono tabular-nums min-w-[92px]",
                                isDirty ? "border-[var(--accent-border)]" : "",
                              ].join(" ")}
                            />
                          </td>
                        );
                      })}

                      <td className="py-3 px-3 whitespace-nowrap">
                        {hasAnyScore ? (
                          <div className="font-mono tabular-nums space-y-0.5">
                            <span className="body-4 text-[var(--text-primary)] block">
                              {liveAverage}%
                            </span>
                            <span className="caption-5 text-[var(--text-muted)] block">
                              {Math.round(liveTotal * 100) / 100}/{Math.round(liveMax * 100) / 100} ({scoredRoundsCount}/{rounds.length})
                            </span>
                          </div>
                        ) : (
                          <span className="caption-5 text-[var(--text-muted)]">
                            -
                          </span>
                        )}
                      </td>

                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <Button
                          type="button"
                          variant={rowDirty ? "primary" : "secondary"}
                          size="sm"
                          loading={isSaving}
                          onClick={() => void handleSaveMatrixRow(row)}
                        >
                          <Check size={14} weight="bold" aria-hidden="true" />
                          <span>Save</span>
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((row) => {
            const draft = drafts[row.registration_id] ?? {
              marks: "",
              maxMarks: String(activeRound?.max_marks ?? defaultMaxMarks),
              remarks: "",
            };
            const isSaving = savingId === row.registration_id;
            const activeRoundMark = activeRound
              ? roundMarksLookup.get(
                  cellKey(row.registration_id, activeRound.id)
                )
              : undefined;

            return (
              <Card key={row.registration_id} padding="sm" className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="font-mono body-4 px-2 py-0.5 rounded-md bg-[var(--bg-surface-2)] border border-[var(--border-subtle)]">
                      {row.reg_no}
                    </span>
                    <span className="title-4 text-[var(--text-primary)] truncate">
                      {row.full_name}
                    </span>
                    {eventMode === "team" ? (
                      <Badge tone={row.team_name?.trim() ? "neutral" : "warning"}>
                        {row.team_name?.trim() || "Unassigned"}
                      </Badge>
                    ) : null}
                    <span className="caption-5 text-[var(--text-muted)]">
                      {row.department}
                    </span>
                    {!row.attended &&
                    eligibleInfo.teamEligibleOnlyIds.has(row.registration_id) ? (
                      <Badge tone="accent">Team eligible</Badge>
                    ) : !row.attended &&
                      sessionPresentIds.has(row.registration_id) ? (
                      <Badge tone="success">Session present</Badge>
                    ) : !row.attended ? (
                      <Badge tone="neutral">Absent</Badge>
                    ) : null}
                  </div>
                  {activeRound ? (
                    activeRoundMark ? (
                      <span className="caption-3 text-[var(--success-text)] font-mono tabular-nums">
                        {activeRound.name}: {activeRoundMark.marks} /{" "}
                        {activeRoundMark.max_marks}
                      </span>
                    ) : null
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      {rounds.length > 0 &&
                      totalRoundMarksByReg.has(row.registration_id) ? (
                        <Badge tone="accent">
                          Rounds total:{" "}
                          {totalRoundMarksByReg.get(row.registration_id)?.marks}{" "}
                          /{" "}
                          {
                            totalRoundMarksByReg.get(row.registration_id)
                              ?.maxMarks
                          }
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
                      step="any"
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
                      step="any"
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
                      onClick={() => void saveRow(row)}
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
        </>
      )}
    </div>
  );
}
