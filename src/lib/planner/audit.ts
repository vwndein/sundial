// Degree audit: which requirement does each finished course fill, and what is still open?
//
// Matching rules (checked against a real DARS audit, Dec 14, 2026):
// - Within the major, a course fills at most one requirement. Requirements are filled most specific first:
//   named courses, then lists and filters with the fewest accepted courses, so "any CSE 4xx" does not
//   take a course that only "CSE 412 | 434 | 445" could use.
// - General Studies Gold is matched separately: a course may fill a major slot AND a GS area
//   (DARS used BIO 130 for both Lab Science and SCIT). Within GS, one course fills one area.
// - A grade below the slot's minimum does not fill it (CSE 240 with D), but the credits still count
//   toward the 120-hour total.
import type { Limit, Node, Requirement } from "../requirements/schema";
import { earnsCredit, gradeRank, meetsGrade } from "./grades";
import { level, subjectOf, type Catalog, type CourseCode, type StudentRecord } from "./model";

export type Taken = { code: CourseCode; grade: string | null; units: number; inProgress: boolean };

export type SlotKind = "fixed" | "bucket" | "unknown";

export type SlotResult = {
  id: string; // "major:12", "gs:3"
  set: "major" | "gs";
  group: string;
  label: string;
  kind: SlotKind;
  credits: number;
  minGrade: string | null;
  status: "done" | "inProgress" | "open";
  used: CourseCode[];
  earned: number; // credits counted toward this slot
  missing: CourseCode[]; // fixed: courses of the cheapest branch still needed
  accepts?: (code: CourseCode) => boolean; // bucket: which courses can fill it
  rule: Node | null;
  notes: string[];
};

export type Audit = {
  slots: SlotResult[];
  taken: Taken[];
  totals: { earned: number; inProgress: number; upperDivision: number; needTotal: number; needUpper: number };
  unused: CourseCode[]; // finished courses that fill nothing (free electives)
};

// Best attempt per course: highest grade wins; an in-progress attempt only if nothing finished.
export function takenCourses(student: StudentRecord, catalog: Catalog): Taken[] {
  const best = new Map<CourseCode, Taken>();
  for (const a of student.attempts) {
    if (a.status === "failed") continue;
    const t: Taken = {
      code: a.code,
      grade: a.grade ?? null,
      units: catalog.get(a.code)?.units ?? catalog.get(a.code.replace(/-.*$/, ""))?.units ?? 3, // "ASU 101-CAI"
      inProgress: a.status === "inProgress",
    };
    const prev = best.get(a.code);
    // A finished attempt beats one in progress; between finished attempts, the higher grade wins.
    // (An in-progress retake of a D course is kept as "inProgress" so the slot shows as in progress.)
    const better =
      !prev ||
      (prev.inProgress && !t.inProgress && meetsGrade(t.grade, "C")) ||
      (!prev.inProgress && t.inProgress && !meetsGrade(prev.grade, "C")) ||
      (prev.inProgress === t.inProgress && gradeRank(t.grade) > gradeRank(prev.grade));
    if (better) best.set(a.code, t);
  }
  return [...best.values()];
}

// ---------- what a rule accepts ----------

function filterAccepts(n: Extract<Node, { type: "courseFilter" }>, code: CourseCode, catalog: Catalog): boolean {
  if (n.exclude?.includes(code)) return false;
  if (n.subjects && !n.subjects.includes(subjectOf(code))) return false;
  const lv = level(code);
  if (n.minLevel && lv < n.minLevel) return false;
  if (n.maxLevel && lv > n.maxLevel) return false;
  if (n.gs && !catalog.get(code)?.gsGold.includes(n.gs)) return false;
  return true;
}

function nodeAccepts(n: Node, code: CourseCode, catalog: Catalog): boolean {
  switch (n.type) {
    case "course":
      return `${n.course.subject} ${n.course.catalogNbr}` === code;
    case "allOf":
    case "oneOf":
      return n.args.some((a) => nodeAccepts(a, code, catalog)); // a lab pair counts course by course
    case "courseList":
      return (!n.gs || !!catalog.get(code)?.gsGold.includes(n.gs)) && n.areas.some((a) => a.options.some((o) => nodeAccepts(o, code, catalog)));
    case "courseFilter":
      return filterAccepts(n, code, catalog);
    default:
      return false;
  }
}

const isFixed = (n: Node | null): boolean =>
  !!n && (n.type === "course" || ((n.type === "allOf" || n.type === "oneOf") && n.args.every(isFixed)));

// Cheapest way to satisfy a fixed tree with the courses in `have`.
export function bestBranch(n: Node, have: (code: CourseCode) => boolean): { used: CourseCode[]; missing: CourseCode[] } {
  switch (n.type) {
    case "course": {
      const code = `${n.course.subject} ${n.course.catalogNbr}`;
      return have(code) ? { used: [code], missing: [] } : { used: [], missing: [code] };
    }
    case "allOf": {
      const parts = n.args.map((a) => bestBranch(a, have));
      return { used: parts.flatMap((p) => p.used), missing: parts.flatMap((p) => p.missing) };
    }
    case "oneOf": {
      const parts = n.args.map((a) => bestBranch(a, have));
      return parts.sort((a, b) => a.missing.length - b.missing.length || b.used.length - a.used.length)[0];
    }
    default:
      return { used: [], missing: [] };
  }
}

function areaOf(rule: Node | null, code: CourseCode, catalog: Catalog): string | null {
  if (rule?.type !== "courseList") return null;
  return rule.areas.find((a) => a.options.some((o) => nodeAccepts(o, code, catalog)))?.area ?? null;
}

// ---------- matching ----------

function matchSet(
  set: "major" | "gs",
  reqs: Requirement[],
  taken: Taken[],
  catalog: Catalog,
  limits: Limit[] = [],
): SlotResult[] {
  const usedHere = new Set<CourseCode>();
  const limitUse = limits.map(() => ({ credits: 0, courses: 0 }));
  const allowedByLimits = (t: Taken) =>
    limits.every((l, i) => {
      if (!l.courses.includes(t.code)) return true;
      if (l.maxCourses !== undefined && limitUse[i].courses + 1 > l.maxCourses) return false;
      if (l.maxCredits !== undefined && limitUse[i].credits + t.units > l.maxCredits) return false;
      return true;
    });
  const recordLimits = (t: Taken) =>
    limits.forEach((l, i) => {
      if (l.courses.includes(t.code)) {
        limitUse[i].courses++;
        limitUse[i].credits += t.units;
      }
    });

  const slots: SlotResult[] = reqs.map((r, i) => {
    const kind: SlotKind = isFixed(r.rule) ? "fixed" : r.rule && r.rule.type !== "text" ? "bucket" : "unknown";
    const rule = r.rule;
    return {
      id: `${set}:${i}`,
      set,
      group: r.group,
      // Buckets are named by their rule ("Technical Electives", "400-Level CSE Elective"), not the whole row.
      label: rule?.type === "courseList" ? rule.name : rule?.type === "courseFilter" ? rule.label : r.rawText.slice(0, 120),
      kind,
      credits: r.credits ?? 0,
      minGrade: r.minGrade,
      status: "open",
      used: [],
      earned: 0,
      missing: [],
      accepts: kind === "bucket" && rule ? (code: CourseCode) => nodeAccepts(rule, code, catalog) : undefined,
      rule,
      notes: [...r.notes],
    };
  });

  // How many catalog courses a bucket accepts: fewer = more specific = filled first.
  const breadth = (s: SlotResult) => {
    if (!s.accepts) return 0;
    let n = 0;
    for (const code of catalog.keys()) if (s.accepts(code)) n++;
    return n;
  };
  const order = [
    ...slots.filter((s) => s.kind === "fixed"),
    ...slots
      .filter((s) => s.kind === "bucket")
      .map((s) => ({ s, b: breadth(s) }))
      .sort((a, b) => a.b - b.b)
      .map((x) => x.s),
  ];

  for (const s of order) {
    const usable = (t: Taken) => !usedHere.has(t.code) && meetsGrade(t.grade, s.minGrade) && allowedByLimits(t);
    if (s.kind === "fixed" && s.rule) {
      const pool = new Map(taken.filter(usable).map((t) => [t.code, t]));
      const b = bestBranch(s.rule, (c) => pool.has(c));
      s.used = b.used;
      s.missing = b.missing;
      for (const c of b.used) {
        usedHere.add(c);
        recordLimits(pool.get(c)!);
        s.earned += pool.get(c)!.units;
      }
      const anyInProgress = b.used.some((c) => pool.get(c)!.inProgress);
      s.status = b.missing.length ? "open" : anyInProgress ? "inProgress" : "done";
      // A course taken with too low a grade: say so, the planner schedules a retake.
      for (const c of b.missing) {
        const low = taken.find((t) => t.code === c && !meetsGrade(t.grade, s.minGrade));
        if (low) s.notes.push(`${c} was taken with ${low.grade}; this slot needs ${s.minGrade} or better.`);
      }
    } else if (s.kind === "bucket" && s.accepts) {
      // Lower-level and finished courses first, so in-progress ones are kept for later slots.
      const cands = taken.filter((t) => usable(t) && s.accepts!(t.code)).sort((a, b) => Number(a.inProgress) - Number(b.inProgress));
      for (const t of cands) {
        if (s.earned >= s.credits) break;
        s.used.push(t.code);
        s.earned += t.units;
        usedHere.add(t.code);
        recordLimits(t);
      }
      const full = s.earned >= s.credits;
      const inProg = s.used.some((c) => taken.find((t) => t.code === c)?.inProgress);
      s.status = full ? (inProg ? "inProgress" : "done") : "open";
      if (full && s.rule?.type === "courseList" && s.rule.minFromOneArea) {
        const byArea = new Map<string, number>();
        for (const c of s.used) {
          const a = areaOf(s.rule, c, catalog) ?? "?";
          byArea.set(a, (byArea.get(a) ?? 0) + (taken.find((t) => t.code === c)?.units ?? 0));
        }
        const top = Math.max(...byArea.values());
        if (top < s.rule.minFromOneArea || byArea.size < 2) {
          s.status = "open";
          s.notes.push(`Needs ${s.rule.minFromOneArea} credits from one subject area and the rest from another.`);
        }
      }
    }
  }
  for (const s of slots) if (s.kind === "unknown" && s.credits > 0) s.notes.push("Rule not understood: check with your advisor.");
  return slots;
}

// The student's own GS designations ("counted as HUAD when I took it") on top of the catalog's.
// Courses not in the catalog at all (transfer credit, old numbers) get an entry so they can count.
export function withStudentDesignations(catalog: Catalog, student: StudentRecord): Catalog {
  const extra = student.attempts.filter((a) => a.gs?.length || !catalog.has(a.code));
  if (extra.length === 0) return catalog;
  const out = new Map(catalog);
  for (const a of extra) {
    const c = out.get(a.code) ?? { code: a.code, title: a.code, units: 3, gsGold: [], prereq: null, prereqStatus: "ok" as const, offering: null };
    out.set(a.code, { ...c, gsGold: [...new Set([...c.gsGold, ...(a.gs ?? [])])] });
  }
  return out;
}

export function audit(
  student: StudentRecord,
  baseCatalog: Catalog,
  major: { requirements: Requirement[]; limits?: Limit[]; totalCredits: number | null; upperDivisionCredits: number | null },
  generalStudies: Requirement[] | null,
): Audit {
  const catalog = withStudentDesignations(baseCatalog, student);
  const taken = takenCourses(student, catalog);
  const slots = [
    ...matchSet("major", major.requirements, taken, catalog, major.limits),
    ...(generalStudies ? matchSet("gs", generalStudies, taken, catalog) : []),
  ];
  const credit = taken.filter((t) => earnsCredit(t.grade));
  const used = new Set(slots.flatMap((s) => s.used));
  return {
    slots,
    taken,
    totals: {
      earned: credit.filter((t) => !t.inProgress).reduce((n, t) => n + t.units, 0),
      inProgress: credit.filter((t) => t.inProgress).reduce((n, t) => n + t.units, 0),
      upperDivision: credit.filter((t) => level(t.code) >= 300).reduce((n, t) => n + t.units, 0),
      needTotal: major.totalCredits ?? 120,
      needUpper: Math.max(major.upperDivisionCredits ?? 45, 45),
    },
    unused: credit.filter((t) => !used.has(t.code)).map((t) => t.code),
  };
}
