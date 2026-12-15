// Term-by-term plan: which open requirements to fill with which courses, and in which term.
//
// 1. Needs: the missing courses of named-course slots, then courses picked for open credit buckets
//    (electives, General Studies), then any prerequisite those picks still need, then free electives
//    up to 120 credits / 45 upper division.
// 2. Schedule: term by term, take what is allowed (prerequisites done, offered that season, not delayed),
//    longest prerequisite chain first, up to the credit limit of the term.
// Every course carries plain-language reasons, shown next to it in the UI.
import { offeredInSeason } from "../offerings/inferPattern";
import type { Audit, SlotResult } from "./audit";
import { level, type Catalog, type CatalogCourse, type CourseCode, type StudentRecord } from "./model";
import { evalPrereq, type PrereqContext } from "./prereqEval";
import { nextTerm, termLabel, termSeason } from "./terms";

export type PlanOptions = {
  startTerm: string; // first term to plan, e.g. "2277" (Fall 2027)
  maxCredits?: number; // per fall/spring term, default 15
  maxCreditsByTerm?: Record<string, number>; // what-if: overload one term
  includeSummer?: boolean; // default false
  summerMaxCredits?: number; // default 6
  notBefore?: Record<CourseCode, string>; // what-if: delay a course to this term or later
  retake?: CourseCode[]; // what-if: retake a passed course for a better grade
  prefer?: Record<string, CourseCode[]>; // the student's own picks for a bucket slot (slot id -> courses)
  avoid?: CourseCode[]; // never auto-pick these
  maxTerms?: number; // safety stop, default 12
};

export type PlannedCourse = {
  code: CourseCode;
  title: string;
  units: number;
  reasons: string[];
  flags: string[]; // "check with your advisor" items
  slots: string[]; // slot ids it fills
  kind: "required" | "pick" | "prerequisite" | "elective";
  retake: boolean;
};

export type PlanTerm = { term: string; label: string; credits: number; courses: PlannedCourse[] };

export type Plan = {
  terms: PlanTerm[];
  graduation: string | null; // last planned term, null if something could not be scheduled
  unscheduled: { code: CourseCode; why: string }[];
  notes: string[];
};

type Item = PlannedCourse & { notBefore?: string; placeholder: boolean; order: number };

const AUTO_SKIP = (code: CourseCode) => level(code) % 100 >= 84; // internships, honors, topics, research

function offered(c: CatalogCourse | undefined, term: string, includeSummer: boolean): boolean {
  const season = termSeason(term);
  if (!season) return false;
  if (season === "summer" && !includeSummer) return false;
  if (!c?.offering) return season !== "summer"; // never fetched: assume fall and spring
  return offeredInSeason(c.offering, season);
}

const offerNote = (c: CatalogCourse | undefined) => {
  const p = c?.offering?.pattern;
  if (p === "fall-only") return "Offered in fall only.";
  if (p === "spring-only") return "Offered in spring only.";
  if (p === "irregular") return "Not offered every term: check the schedule.";
  if (!c?.offering) return "No section history for this subject: timing assumed.";
  return null;
};

export function buildPlan(audit: Audit, catalog: Catalog, student: StudentRecord, opts: PlanOptions): Plan {
  const o = {
    maxCredits: 15,
    includeSummer: false,
    summerMaxCredits: 6,
    maxTerms: 12,
    notBefore: {},
    retake: [],
    prefer: {},
    avoid: [],
    maxCreditsByTerm: {},
    ...opts,
  } as Required<PlanOptions>;
  const notes: string[] = [];

  // Courses finished (or finishing this term) before the plan starts, with their best grade.
  const done = new Map<CourseCode, string | null>();
  for (const t of audit.taken) done.set(t.code, t.inProgress ? null : t.grade);
  const attempts = (code: CourseCode) => student.attempts.filter((a) => a.code === code).length;

  const items = new Map<CourseCode, Item>();
  const planned = () => new Set(items.keys());
  let order = 0;
  const add = (code: CourseCode, kind: Item["kind"], reason: string, slot?: string) => {
    const c = catalog.get(code);
    const existing = items.get(code);
    if (existing) {
      if (!existing.reasons.includes(reason)) existing.reasons.push(reason);
      if (slot && !existing.slots.includes(slot)) existing.slots.push(slot);
      return existing;
    }
    const it: Item = {
      code,
      title: c?.title ?? "",
      units: c?.units ?? 3,
      reasons: [reason],
      flags: [],
      slots: slot ? [slot] : [],
      kind,
      retake: attempts(code) > 0,
      notBefore: o.notBefore[code],
      placeholder: false,
      order: order++,
    };
    if (it.retake) {
      const prev = student.attempts.filter((a) => a.code === code).map((a) => a.grade ?? a.status).join(", ");
      it.reasons.push(`Retake (earlier: ${prev}).`);
      if (attempts(code) >= 2) it.flags.push("Already taken twice: a third attempt may need approval.");
    }
    if (c && c.prereqStatus !== "ok") it.flags.push("Prerequisite text not fully understood: check with your advisor.");
    if (c?.prereq?.ambiguous)
      it.flags.push(`Prerequisite is ambiguous: ${(c.prereq.ambiguityReason ?? "check with your advisor").replace(/\.+$/, "")}.`);
    items.set(code, it);
    return it;
  };

  // ---- 1a. named courses still missing
  for (const s of audit.slots.filter((s) => s.kind === "fixed" && s.status === "open")) {
    for (const code of s.missing) add(code, "required", `Required: ${s.group}.`, s.id);
  }

  // ---- 1b. what-if retakes
  for (const code of o.retake) {
    if (attempts(code) >= 2) notes.push(`${code}: only one retake is planned per course; skipped.`);
    else add(code, "required", "Retake chosen in what-if.");
  }

  // Can a course be taken once the planned courses are done? (prerequisites cost, for picking)
  const assumed = () => {
    const m = new Map(done);
    for (const code of items.keys()) m.set(code, null);
    return m;
  };
  const prereqCost = (code: CourseCode) => {
    const c = catalog.get(code);
    const r = evalPrereq(c?.prereq?.requires ?? null, { done: assumed(), sameTerm: new Set(), credits: 999, programWords: student.programWords, prefer: planned() });
    return r.ok ? 0 : r.missing.length || 50; // missing only a program/standing clause: cannot plan around it
  };

  // ---- 1c. open buckets: the student's picks first, then automatic suggestions
  const openGs = new Set(audit.slots.filter((s) => s.set === "gs" && s.status === "open").map((s) => s.rule?.type === "courseFilter" ? s.rule.gs : undefined).filter(Boolean) as string[]);
  const fillBucket = (s: SlotResult) => {
    let left = s.credits - s.earned;
    for (const code of o.prefer[s.id] ?? []) {
      if (left <= 0) break;
      add(code, "pick", `Your pick for ${s.label}.`, s.id);
      left -= catalog.get(code)?.units ?? 3;
    }
    // Planned courses that also fit (a GS area filled by a course already in the plan costs nothing).
    for (const it of items.values()) {
      if (left <= 0) break;
      if (!it.placeholder && s.accepts?.(it.code) && !it.slots.some((id) => id.startsWith(`${s.set}:`))) {
        it.slots.push(s.id);
        it.reasons.push(`Also counts for ${s.label}.`);
        left -= it.units;
      }
    }
    if (left <= 0) return;
    const cands: { c: CatalogCourse; score: number }[] = [];
    for (const c of catalog.values()) {
      if (!s.accepts?.(c.code) || done.has(c.code) || items.has(c.code) || o.avoid.includes(c.code) || AUTO_SKIP(c.code)) continue;
      if (c.units <= 0 || c.offering?.pattern === "not-offered") continue;
      const cost = prereqCost(c.code);
      if (cost >= 50) continue;
      const doubles = c.gsGold.filter((g) => openGs.has(g)).length;
      const steady = c.offering?.pattern === "fall-and-spring" ? 0 : 1;
      cands.push({ c, score: cost * 10 + steady * 3 - doubles * 4 + (c.prereqStatus === "ok" ? 0 : 5) + level(c.code) / 1000 });
    }
    cands.sort((a, b) => a.score - b.score || a.c.code.localeCompare(b.c.code));
    for (const { c } of cands) {
      if (left <= 0) break;
      add(c.code, "pick", `Suggested for ${s.label} (you can swap it).`, s.id);
      left -= c.units;
    }
    if (left > 0) notes.push(`${s.label}: no course found for ${left} remaining credits.`);
  };
  for (const s of audit.slots.filter((s) => s.kind === "bucket" && s.status === "open" && s.set === "major")) fillBucket(s);
  for (const s of audit.slots.filter((s) => s.kind === "bucket" && s.status === "open" && s.set === "gs")) fillBucket(s);
  for (const s of audit.slots.filter((s) => s.kind === "unknown" && s.status === "open" && s.credits > 0))
    notes.push(`${s.group}: rule not understood, not planned. Check with your advisor.`);

  // ---- 1d. prerequisites the picks still need (cheapest branch), repeated until nothing new
  for (let changed = true, rounds = 0; changed && rounds < 6; rounds++) {
    changed = false;
    for (const it of [...items.values()]) {
      const r = evalPrereq(catalog.get(it.code)?.prereq?.requires ?? null, { done: assumed(), sameTerm: new Set(), credits: 999, programWords: student.programWords, prefer: planned() });
      for (const code of r.missing) {
        if (!items.has(code) && !done.has(code)) {
          add(code, "prerequisite", `Prerequisite for ${it.code}.`);
          changed = true;
        } else if (done.has(code) && !items.has(code)) {
          // Taken, but with too low a grade for this prerequisite: plan a retake.
          add(code, "prerequisite", `${it.code} needs a higher grade in ${code}.`);
          changed = true;
        }
      }
    }
  }

  // ---- 1e. free electives up to the total and the upper-division minimum
  const sum = (f: (it: Item) => boolean) => [...items.values()].filter(f).reduce((n, it) => n + it.units, 0);
  const plannedTotal = audit.totals.earned + audit.totals.inProgress + sum((it) => !it.retake);
  const plannedUpper = audit.totals.upperDivision + sum((it) => !it.retake && level(it.code) >= 300);
  let upperGap = Math.max(0, audit.totals.needUpper - plannedUpper);
  let totalGap = Math.max(0, audit.totals.needTotal - plannedTotal);
  for (let i = 1; totalGap > 0 || upperGap > 0; i++) {
    const upper = upperGap > 0;
    const code = `${upper ? "UPPER" : "ELECTIVE"} ${i}`;
    items.set(code, {
      code,
      title: upper ? "Upper-division elective (300-400 level)" : "Free elective",
      units: 3,
      reasons: [upper ? "Needed for the 45 upper-division credits." : "Needed to reach the total credit hours."],
      flags: [],
      slots: [],
      kind: "elective",
      retake: false,
      placeholder: true,
      order: order++,
    });
    upperGap -= upper ? 3 : 0;
    totalGap -= 3;
  }

  // ---- 2. schedule
  // Chain length: how many planned courses wait on this one (directly or not). Longest chains go first.
  const dependents = new Map<CourseCode, Set<CourseCode>>();
  for (const it of items.values()) {
    const req = catalog.get(it.code)?.prereq?.requires ?? null;
    const r = evalPrereq(req, { done, sameTerm: new Set(), credits: 999, programWords: student.programWords, prefer: planned() });
    for (const code of r.missing) if (items.has(code)) dependents.set(code, (dependents.get(code) ?? new Set()).add(it.code));
  }
  const chainMemo = new Map<CourseCode, number>();
  const chain = (code: CourseCode, seen = new Set<CourseCode>()): number => {
    if (chainMemo.has(code)) return chainMemo.get(code)!;
    if (seen.has(code)) return 0;
    seen.add(code);
    const deps = [...(dependents.get(code) ?? [])];
    const v = deps.length ? 1 + Math.max(...deps.map((d) => chain(d, seen))) : 0;
    chainMemo.set(code, v);
    return v;
  };

  const kindRank = { required: 0, prerequisite: 0, pick: 1, elective: 2 };
  const byPriority = (a: Item, b: Item) =>
    chain(b.code) - chain(a.code) || kindRank[a.kind] - kindRank[b.kind] || level(a.code) - level(b.code) || a.order - b.order;

  const scheduledIn = new Map<CourseCode, string>();
  const finished = new Map(done);
  let credits = audit.totals.earned + audit.totals.inProgress;
  const terms: PlanTerm[] = [];
  let term = o.startTerm;

  for (let n = 0; n < o.maxTerms && scheduledIn.size < items.size; n++, term = nextTerm(term, o.includeSummer)) {
    const summer = termSeason(term) === "summer";
    const cap = o.maxCreditsByTerm[term] ?? (summer ? o.summerMaxCredits : o.maxCredits);
    const chosen: Item[] = [];
    let used = 0;
    const ctx = (sameTerm: Set<CourseCode>): PrereqContext => ({ done: finished, sameTerm, credits, programWords: student.programWords, prefer: planned() });
    // Two passes: courses whose prerequisites are done, then courses that may join them as corequisites.
    for (const pass of [0, 1]) {
      const open = [...items.values()]
        .filter((it) => !scheduledIn.has(it.code) && !chosen.includes(it))
        .filter((it) => !it.notBefore || it.notBefore <= term)
        .filter((it) => it.placeholder ? !summer : offered(catalog.get(it.code), term, o.includeSummer))
        .filter((it) => it.placeholder || evalPrereq(catalog.get(it.code)?.prereq?.requires ?? null, ctx(pass ? new Set(chosen.map((c) => c.code)) : new Set())).ok)
        .sort((a, b) => Number(a.placeholder) - Number(b.placeholder) || byPriority(a, b));
      for (const it of open) {
        if (used + it.units > cap) continue;
        chosen.push(it);
        used += it.units;
      }
    }
    for (const it of chosen) scheduledIn.set(it.code, term);
    for (const it of chosen) if (!it.placeholder) finished.set(it.code, null);
    credits += used;
    if (chosen.length) terms.push({ term, label: termLabel(term), credits: used, courses: chosen.map((it) => finalize(it)) });
    else if (!summer) terms.push({ term, label: termLabel(term), credits: 0, courses: [] });
  }

  function finalize(it: Item): PlannedCourse {
    const c = catalog.get(it.code);
    const reasons = [...it.reasons];
    const deps = [...(dependents.get(it.code) ?? [])].filter((d) => items.has(d));
    if (deps.length) reasons.push(`Unlocks ${deps.slice(0, 4).join(", ")}${deps.length > 4 ? "…" : ""}.`);
    const note = it.placeholder ? null : offerNote(c);
    if (note) reasons.push(note);
    const r = evalPrereq(c?.prereq?.requires ?? null, { done: new Map(), sameTerm: new Set(), credits, programWords: student.programWords, prefer: planned() });
    const before = r.missing.filter((m) => scheduledIn.has(m) || done.has(m));
    if (before.length) reasons.push(`After ${before.map((m) => (scheduledIn.has(m) ? `${m} (${termLabel(scheduledIn.get(m)!)})` : m)).join(", ")}.`);
    const flags = [...it.flags];
    const unchecked = evalPrereq(c?.prereq?.requires ?? null, { done: finished, sameTerm: new Set(), credits: 999, programWords: student.programWords, prefer: planned() }).notes;
    if (unchecked.length) flags.push(`Also requires: ${[...new Set(unchecked)].slice(0, 3).join("; ")}.`);
    return { code: it.code, title: it.title, units: it.units, reasons, flags, slots: it.slots, kind: it.kind, retake: it.retake };
  }

  const unscheduled = [...items.values()]
    .filter((it) => !scheduledIn.has(it.code))
    .map((it) => {
      const r = evalPrereq(catalog.get(it.code)?.prereq?.requires ?? null, { done: finished, sameTerm: new Set(), credits, programWords: student.programWords, prefer: planned() });
      const why = !r.ok
        ? r.missing.length
          ? `prerequisites not planned: ${r.missing.join(", ")}`
          : `requirement the planner cannot meet: ${r.notes.join("; ") || "unknown"}`
        : `not offered in the planned terms`;
      return { code: it.code, why };
    });
  // Drop empty trailing terms.
  while (terms.length && terms[terms.length - 1].courses.length === 0) terms.pop();
  return {
    terms,
    graduation: unscheduled.length ? null : terms.at(-1)?.term ?? null,
    unscheduled,
    notes,
  };
}

// What-if: how many terms later (positive) or earlier (negative) a variant graduates.
export function compareGraduation(base: Plan, variant: Plan): string {
  if (!base.graduation || !variant.graduation) return "Cannot compare: one of the plans leaves courses unscheduled.";
  if (base.graduation === variant.graduation) return `Same graduation term (${termLabel(base.graduation)}).`;
  const later = variant.graduation > base.graduation;
  return `Graduation moves ${later ? "later" : "earlier"}: ${termLabel(base.graduation)} -> ${termLabel(variant.graduation)}.`;
}
