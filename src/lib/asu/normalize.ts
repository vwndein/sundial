// Turn raw ASU API payloads into small, typed records. Raw payloads stay in raw_snapshots,
// so when we find a new trap in the data we can re-run these functions without calling ASU again.
import { z } from "zod";

// ---------- courses ----------
const RawCourse = z
  .object({
    CRSEID: z.string(),
    SUBJECT: z.string(),
    CATALOGNBR: z.string(),
    COURSETITLELONG: z.string().optional().default(""),
    UNITSMINIMUM: z.string().optional(),
    UNITSMAXIMUM: z.string().optional(),
    CRSEREPEATABLE: z.string().optional(),
    GSGOLD: z.string().optional().default(""),
    COLLEGEMAP: z
      .array(z.object({ INFO: z.object({ ENROLLREQ: z.string().nullable().optional() }).passthrough() }).passthrough())
      .optional()
      .default([]),
  })
  .passthrough();

export type CourseRecord = {
  crseId: string;
  subject: string;
  catalogNbr: string;
  title: string;
  unitsMin: number | null;
  unitsMax: number | null;
  repeatable: boolean;
  gsGold: string[]; // General Studies Gold designations, e.g. ["QTRS"]
  enrollReq: string | null; // free-text prerequisites, parsed later by the LLM step
};

const num = (s?: string) => (s && s.trim() !== "" && !Number.isNaN(Number(s)) ? Number(s) : null);

export function normalizeCourses(payload: unknown): CourseRecord[] {
  // The courses endpoint returns a bare array. Some ASU endpoints wrap results ({ courses: [...] }),
  // so accept both rather than crash on a shape change.
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray((payload as { courses?: unknown[] })?.courses)
      ? (payload as { courses: unknown[] }).courses
      : [];
  const out: CourseRecord[] = [];
  for (const item of list) {
    const parsed = RawCourse.safeParse(item);
    if (!parsed.success) continue; // skip malformed rows; the raw snapshot keeps them for debugging
    const c = parsed.data;
    const req = c.COLLEGEMAP.map((m) => m.INFO.ENROLLREQ?.trim()).find((r) => r) ?? null;
    out.push({
      crseId: c.CRSEID,
      subject: c.SUBJECT.trim(),
      catalogNbr: c.CATALOGNBR.trim(),
      title: c.COURSETITLELONG.trim(),
      unitsMin: num(c.UNITSMINIMUM),
      unitsMax: num(c.UNITSMAXIMUM),
      repeatable: c.CRSEREPEATABLE === "Y",
      gsGold: c.GSGOLD.split(/[\s,]+/).filter(Boolean),
      enrollReq: req,
    });
  }
  return out;
}

// ---------- classes (sections) ----------
// For Sundial we only need "was this course offered in this term, on which campus, in which mode".
// Seats and meeting times belong to ASU's Schedule Planner.
export type OfferingRecord = {
  term: string;
  classNbr: string;
  crseId: string;
  subject: string;
  catalogNbr: string;
  session: string; // A, B or C
  location: string; // TEMPE, WEST, POLY, DTPHX, ICOURSE, ASUONLINE, ...
  mode: string; // P (in person), HY (hybrid), OL (online)
  status: string; // CLASSSTAT: A = active
  // ASU Online sections are closed to campus students. iCourse sections are online too,
  // but open to campus students, so they still count for a campus student's plan.
  asuOnlineOnly: boolean;
};

export function normalizeClasses(payload: unknown): OfferingRecord[] {
  const classes = (payload as { classes?: { CLAS?: Record<string, unknown> }[] })?.classes ?? [];
  return classes.flatMap((c) => {
    const k = c.CLAS;
    if (!k || typeof k.CLASSNBR !== "string") return [];
    const s = (key: string) => (typeof k[key] === "string" ? (k[key] as string).trim() : "");
    return [
      {
        term: s("STRM"),
        classNbr: s("CLASSNBR"),
        crseId: s("CRSEID"),
        subject: s("SUBJECT"),
        catalogNbr: s("CATALOGNBR"),
        session: s("SESSIONCODE"),
        location: s("LOCATION"),
        mode: s("INSTRUCTIONMODE"),
        status: s("CLASSSTAT"),
        asuOnlineOnly: s("LOCATION") === "ASUONLINE",
      },
    ];
  });
}

export function totalCount(payload: unknown): number | null {
  const v = (payload as { total?: { value?: unknown } })?.total?.value;
  return typeof v === "number" ? v : null;
}

export function nextScrollId(payload: unknown): string | null {
  const id = (payload as { scrollId?: unknown })?.scrollId;
  return typeof id === "string" && id.length > 0 ? id : null;
}
