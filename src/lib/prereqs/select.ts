// Group courses by their prerequisite text, and pick strings for the hand-labelled eval set.
import { normalizeReq, reqHash } from "./schema";

export type ReqGroup = { hash: string; text: string; usedBy: string[] };

export const isUndergrad = (catalogNbr: string) => {
  const n = parseInt(catalogNbr, 10);
  return Number.isFinite(n) && n < 500;
};

export function groupStrings(rows: { subject: string; catalogNbr: string; enrollReq: string | null }[]): ReqGroup[] {
  const groups = new Map<string, ReqGroup>();
  for (const r of rows) {
    if (!r.enrollReq || !normalizeReq(r.enrollReq)) continue;
    const hash = reqHash(r.enrollReq);
    const g = groups.get(hash) ?? { hash, text: normalizeReq(r.enrollReq), usedBy: [] };
    g.usedBy.push(`${r.subject} ${r.catalogNbr}`);
    groups.set(hash, g);
  }
  // Most-used strings first: getting those right matters most.
  return [...groups.values()].sort((a, b) => b.usedBy.length - a.usedBy.length || a.hash.localeCompare(b.hash));
}

// Small seeded PRNG so the same database always gives the same eval set.
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The `top` most-used strings, plus `random` others drawn with a fixed seed, plus every string used by
// a course in `mustInclude` (e.g. the CS core), so the eval covers what our first users will see.
export function pickEvalCandidates(
  groups: ReqGroup[],
  opts: { top: number; random: number; seed: number; mustInclude?: string[] },
): ReqGroup[] {
  const picked = new Map<string, ReqGroup>();
  for (const g of groups.slice(0, opts.top)) picked.set(g.hash, g);
  const must = new Set(opts.mustInclude ?? []);
  for (const g of groups) if (g.usedBy.some((c) => must.has(c))) picked.set(g.hash, g);
  const rest = groups.filter((g) => !picked.has(g.hash));
  const rand = mulberry32(opts.seed);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  for (const g of rest.slice(0, opts.random)) picked.set(g.hash, g);
  return [...picked.values()];
}
