// The planner's catalog: every course with its units, GS designations, parsed prerequisites (Step 4)
// and offering pattern (Step 2). ~15,000 rows, loaded once per server process and kept for an hour.
import type { PrismaClient } from "@prisma/client";
import type { OfferingPattern, Pattern } from "../offerings/inferPattern";
import type { Catalog } from "../planner/model";
import { prereqParseSchema, reqHash } from "../prereqs/schema";
import type { CampusId } from "../offerings/campus";

type ParseRow = { hash: string; status: string; result: unknown };
type PatternRow = {
  campus: string;
  subject: string;
  catalogNbr: string;
  pattern: string;
  summer: boolean;
  fallOffered: number;
  fallObserved: number;
  springOffered: number;
  springObserved: number;
  summerOffered: number;
  summerObserved: number;
  lastOffered: string | null;
  confidence: string;
};
type CourseRow = { subject: string; catalogNbr: string; title: string; unitsMin: number | null; gsGold: string[]; enrollReq: string | null };

// campus: the student's campus. A course never seen there falls back to the all-campus pattern, marked `elsewhere`.
export async function loadCatalog(db: PrismaClient, campus: CampusId = "ALL"): Promise<Catalog> {
  const [courses, parses, patterns] = (await Promise.all([
    db.course.findMany({ select: { subject: true, catalogNbr: true, title: true, unitsMin: true, gsGold: true, enrollReq: true } }),
    db.prereqParse.findMany({ select: { hash: true, status: true, result: true } }),
    db.offeringPattern.findMany({ where: { campus: { in: [...new Set(["ALL", campus])] } } }),
  ])) as [CourseRow[], ParseRow[], PatternRow[]];
  const parseBy = new Map<string, ParseRow>(parses.map((p) => [p.hash, p]));
  const toPattern = (p: PatternRow): OfferingPattern => ({
    pattern: p.pattern as Pattern,
    summer: p.summer,
    counts: {
      fall: { offered: p.fallOffered, observed: p.fallObserved },
      spring: { offered: p.springOffered, observed: p.springObserved },
      summer: { offered: p.summerOffered, observed: p.summerObserved },
    },
    lastOffered: p.lastOffered,
    confidence: p.confidence as "high" | "low",
  });
  const all = new Map<string, OfferingPattern>();
  const here = new Map<string, OfferingPattern>();
  for (const p of patterns) (p.campus === "ALL" ? all : here).set(`${p.subject} ${p.catalogNbr}`, toPattern(p));
  const pick = (code: string): { offering: OfferingPattern | null; elsewhere?: boolean } => {
    if (campus === "ALL") return { offering: all.get(code) ?? null };
    const h = here.get(code);
    if (h && h.pattern !== "not-offered") return { offering: h };
    const a = all.get(code);
    return a && a.pattern !== "not-offered" ? { offering: a, elsewhere: true } : { offering: h ?? a ?? null };
  };
  const catalog: Catalog = new Map();
  for (const c of courses) {
    const code = `${c.subject} ${c.catalogNbr}`;
    const p = c.enrollReq ? parseBy.get(reqHash(c.enrollReq)) : undefined;
    const parsed = p?.result ? prereqParseSchema.safeParse(p.result) : null;
    catalog.set(code, {
      code,
      title: c.title,
      units: c.unitsMin ?? 3,
      gsGold: c.gsGold,
      prereq: parsed?.success ? parsed.data : null,
      prereqStatus: !c.enrollReq ? "ok" : p?.status === "ok" ? "ok" : p ? "review" : "missing",
      ...pick(code),
    });
  }
  return catalog;
}

const cache = new Map<CampusId, { at: number; catalog: Promise<Catalog> }>();
const TTL_MS = 60 * 60 * 1000;

export function getCatalog(db: PrismaClient, campus: CampusId = "ALL"): Promise<Catalog> {
  const hit = cache.get(campus);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.catalog;
  const entry = { at: Date.now(), catalog: loadCatalog(db, campus) };
  cache.set(campus, entry);
  entry.catalog.catch(() => cache.delete(campus)); // a failed load is retried on the next request
  return entry.catalog;
}
