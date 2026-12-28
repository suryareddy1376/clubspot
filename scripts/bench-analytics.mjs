// Repeatable zero-network CPU/memory benchmark for ClubSpot analytics.
// Resolves TypeScript "@/" path aliases directly to src/ using Node 24's
// built-in registerHooks + type-stripping so real source files are profiled.
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      const base = path.join(repoRoot, "src", specifier.slice(2));
      for (const candidate of [
        base,
        `${base}.ts`,
        `${base}.tsx`,
        path.join(base, "index.ts"),
      ]) {
        if (existsSync(candidate)) {
          return {
            url: pathToFileURL(candidate).href,
            shortCircuit: true,
          };
        }
      }
    }
    return nextResolve(specifier, context);
  },
});

const { computeEventAnalytics, computeOverallClubReport } = await import(
  pathToFileURL(path.join(repoRoot, "src/lib/domain/analytics.ts")).href
);

// Deterministic synthetic dataset: 2,000 participants across 6 events.
const DEPARTMENTS = [
  "CSE",
  "IT",
  "ECE",
  "AI & DS",
  "Mechanical Engineering",
  "Civil Engineering",
];
const YEARS = ["1st Year", "2nd Year", "3rd Year", "4th Year"];
const EVENT_COUNT = 6;
const PARTICIPANT_COUNT = 2000;

const participants = Array.from({ length: PARTICIPANT_COUNT }, (_, i) => ({
  id: `p-${i}`,
  reg_no: `992300${String(10000 + i)}`,
  full_name: `Student ${i}`,
  department: DEPARTMENTS[i % DEPARTMENTS.length],
  year_of_study: YEARS[i % YEARS.length],
  email: `student${i}@klu.ac.in`,
  phone: `90000${String(10000 + i)}`,
}));

const events = Array.from({ length: EVENT_COUNT }, (_, i) => ({
  id: `e-${i}`,
  name: `Club Event ${i + 1}`,
  event_date: `2026-0${i + 1}-15`,
  venue: `Auditorium ${i + 1}`,
  status: i < 4 ? "completed" : i === 4 ? "ongoing" : "upcoming",
  event_mode: i % 2 === 0 ? "team" : "individual",
  default_max_marks: 100,
}));

const rounds = events.flatMap((ev, ei) => [
  {
    id: `rnd-${ei}-1`,
    event_id: ev.id,
    name: "Round 1",
    round_order: 1,
    max_marks: 50,
    created_at: ev.event_date,
  },
  {
    id: `rnd-${ei}-2`,
    event_id: ev.id,
    name: "Round 2",
    round_order: 2,
    max_marks: 100,
    created_at: ev.event_date,
  },
]);

const sessions = events.flatMap((ev, ei) => [
  { id: `sess-${ei}-1`, event_id: ev.id },
  { id: `sess-${ei}-2`, event_id: ev.id },
]);

const registrations = [];
const roundMarks = [];
const eventMarks = [];
const eventAnalyticsRows = [];

for (let i = 0; i < PARTICIPANT_COUNT; i++) {
  const p = participants[i];
  const regEvents = i % 3 === 0 ? 3 : i % 2 === 0 ? 2 : 1;
  for (let j = 0; j < regEvents; j++) {
    const ev = events[(i + j) % EVENT_COUNT];
    const regId = `r-${i}-${j}`;
    const attended = (i + j) % 5 !== 0;
    registrations.push({
      id: regId,
      participant_id: p.id,
      event_id: ev.id,
      attended,
      team_name: ev.event_mode === "team" ? `Team ${(i % 250) + 1}` : null,
    });
    if (attended && (i + j) % 4 !== 0) {
      roundMarks.push(
        {
          id: `rm-${i}-${j}-1`,
          round_id: `rnd-${(i + j) % EVENT_COUNT}-1`,
          event_id: ev.id,
          registration_id: regId,
          marks: (i * 7 + j * 13) % 51,
          max_marks: 50,
          remarks: "",
          updated_by: null,
          created_at: ev.event_date,
          updated_at: ev.event_date,
        },
        {
          id: `rm-${i}-${j}-2`,
          round_id: `rnd-${(i + j) % EVENT_COUNT}-2`,
          event_id: ev.id,
          registration_id: regId,
          marks: (i * 11 + j * 17) % 101,
          max_marks: 100,
          remarks: "",
          updated_by: null,
          created_at: ev.event_date,
          updated_at: ev.event_date,
        }
      );
    }
    if (j === 0) {
      eventAnalyticsRows.push({
        department: p.department,
        attended,
        marks: attended ? (i * 13) % 101 : null,
        maxMarks: 100,
      });
    }
  }
}

const ITERATIONS = 10;
const t0 = performance.now();
let lastReport;
let lastEvent;
for (let iter = 0; iter < ITERATIONS; iter++) {
  lastReport = computeOverallClubReport({
    participants,
    events,
    registrations,
    sessions,
    rounds,
    eventMarks,
    roundMarks,
  });
  lastEvent = computeEventAnalytics(eventAnalyticsRows);
}
const elapsedMs = performance.now() - t0;

console.log(
  JSON.stringify({
    iterations: ITERATIONS,
    participants: participants.length,
    registrations: registrations.length,
    roundMarks: roundMarks.length,
    totalAttended: lastReport.summary.totalAttended,
    eventGraded: lastEvent.marksSummary.gradedCount,
  })
);
void elapsedMs;
