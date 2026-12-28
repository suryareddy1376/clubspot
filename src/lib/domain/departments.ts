/** Canonical department list and case-insensitive alias normalizer. */
export const CANONICAL_DEPARTMENTS = [
  "Computer Science and Engineering",
  "Information Technology",
  "Artificial Intelligence and Data Science",
  "Electronics and Communication Engineering",
  "Electrical and Electronics Engineering",
  "Mechanical Engineering",
  "Civil Engineering",
  "Biotechnology",
  "Chemical Engineering",
  "Automobile Engineering",
  "Computer Applications",
  "Management Studies",
  "Other",
] as const;

export type CanonicalDepartment = (typeof CANONICAL_DEPARTMENTS)[number];

const DEPARTMENT_ALIAS_MAP: Record<string, CanonicalDepartment> = {
  // CSE
  cse: "Computer Science and Engineering",
  cs: "Computer Science and Engineering",
  "computer science": "Computer Science and Engineering",
  "computer science engineering": "Computer Science and Engineering",
  "computer science and engineering": "Computer Science and Engineering",
  "computer science & engineering": "Computer Science and Engineering",
  "btech cse": "Computer Science and Engineering",
  "be cse": "Computer Science and Engineering",
  // IT
  it: "Information Technology",
  "info tech": "Information Technology",
  "information technology": "Information Technology",
  "information tech": "Information Technology",
  // AI & DS
  aids: "Artificial Intelligence and Data Science",
  "ai&ds": "Artificial Intelligence and Data Science",
  "ai & ds": "Artificial Intelligence and Data Science",
  "ai and ds": "Artificial Intelligence and Data Science",
  "ai-ds": "Artificial Intelligence and Data Science",
  aiml: "Artificial Intelligence and Data Science",
  "ai&ml": "Artificial Intelligence and Data Science",
  "ai & ml": "Artificial Intelligence and Data Science",
  "artificial intelligence": "Artificial Intelligence and Data Science",
  "artificial intelligence and data science":
    "Artificial Intelligence and Data Science",
  "artificial intelligence & data science":
    "Artificial Intelligence and Data Science",
  "data science": "Artificial Intelligence and Data Science",
  // ECE
  ece: "Electronics and Communication Engineering",
  "electronics and communication": "Electronics and Communication Engineering",
  "electronics and communication engineering":
    "Electronics and Communication Engineering",
  "electronics & communication": "Electronics and Communication Engineering",
  "electronics & communication engineering":
    "Electronics and Communication Engineering",
  // EEE
  eee: "Electrical and Electronics Engineering",
  "electrical and electronics": "Electrical and Electronics Engineering",
  "electrical and electronics engineering":
    "Electrical and Electronics Engineering",
  "electrical & electronics": "Electrical and Electronics Engineering",
  "electrical & electronics engineering":
    "Electrical and Electronics Engineering",
  // MECH
  mech: "Mechanical Engineering",
  me: "Mechanical Engineering",
  mechanical: "Mechanical Engineering",
  "mechanical engineering": "Mechanical Engineering",
  // CIVIL
  civil: "Civil Engineering",
  ce: "Civil Engineering",
  "civil engineering": "Civil Engineering",
  // BIOTECH
  biotech: "Biotechnology",
  bt: "Biotechnology",
  "bio tech": "Biotechnology",
  "bio-tech": "Biotechnology",
  biotechnology: "Biotechnology",
  // CHEMICAL
  chem: "Chemical Engineering",
  chemical: "Chemical Engineering",
  "chemical engineering": "Chemical Engineering",
  // AUTOMOBILE
  auto: "Automobile Engineering",
  automobile: "Automobile Engineering",
  "automobile engineering": "Automobile Engineering",
  // CA
  bca: "Computer Applications",
  mca: "Computer Applications",
  "computer applications": "Computer Applications",
  // Management
  mba: "Management Studies",
  bba: "Management Studies",
  "management studies": "Management Studies",
  management: "Management Studies",
  // Other
  other: "Other",
};

const CANONICAL_DEPARTMENT_SET = new Set<string>(CANONICAL_DEPARTMENTS);
const NORMALIZE_CACHE_MAX = 512;
const normalizeCache = new Map<string, string>();

/**
 * Normalizes a free-text department string into a canonical department name.
 * Empty strings remain empty. Unknown values are trimmed cleanly.
 */
export function normalizeDepartment(raw: string | null | undefined): string {
  if (!raw) return "";
  if (CANONICAL_DEPARTMENT_SET.has(raw)) return raw;
  const cached = normalizeCache.get(raw);
  if (cached !== undefined) return cached;

  const trimmed = raw.trim();
  if (!trimmed) {
    if (normalizeCache.size < NORMALIZE_CACHE_MAX) normalizeCache.set(raw, "");
    return "";
  }
  let result = trimmed;
  if (CANONICAL_DEPARTMENT_SET.has(trimmed)) {
    result = trimmed;
  } else {
    const compact = trimmed
      .toLowerCase()
      .replace(/\./g, "")
      .replace(/\s+/g, " ")
      .trim();
    const alias = DEPARTMENT_ALIAS_MAP[compact];
    if (alias) {
      result = alias;
    } else {
      const noSpaces = compact.replace(/[\s\-_]/g, "");
      if (DEPARTMENT_ALIAS_MAP[noSpaces]) result = DEPARTMENT_ALIAS_MAP[noSpaces];
    }
  }
  if (normalizeCache.size < NORMALIZE_CACHE_MAX) {
    normalizeCache.set(raw, result);
  }
  return result;
}

/** Formats bare numeric year values (e.g., "2") into readable labels ("Year 2"). */
export function formatYearOfStudy(raw: string | null | undefined): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "";
  if (/^[1-6]$/.test(trimmed)) {
    return `Year ${trimmed}`;
  }
  return trimmed;
}
