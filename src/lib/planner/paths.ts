import type { SlotResult } from "./audit";

// Every way to finish a slot made only of courses, allOf and oneOf. Up to 8 ways; null if it has other parts.
// For allOf(oneOf(A, B), oneOf(C, D)) the "matching" pairs come first (A + C, B + D), then the mixes (A + D, B + C),
// so "ENG 101 + 102", "ENG 107 + 108" lead and "ENG 101 + 108" follows.
export function pathsOf(n: SlotResult["rule"]): string[][] | null {
  if (!n) return null;
  if (n.type === "course") return [[`${n.course.subject} ${n.course.catalogNbr}`]];
  if (n.type === "oneOf") {
    const out: string[][] = [];
    for (const a of n.args) {
      const p = pathsOf(a);
      if (!p) return null;
      out.push(...p);
    }
    return out.slice(0, 8);
  }
  if (n.type === "allOf") {
    const parts = n.args.map(pathsOf);
    if (parts.some((p) => !p)) return null;
    let combos: { path: string[]; idx: number[] }[] = [{ path: [], idx: [] }];
    for (const part of parts as string[][][]) {
      combos = combos.flatMap((c) => part.map((p, i) => ({ path: [...c.path, ...p], idx: [...c.idx, i] })));
      if (combos.length > 64) return null;
    }
    const aligned = (c: { idx: number[] }) => c.idx.every((i) => i === c.idx[0]);
    return [...combos.filter(aligned), ...combos.filter((c) => !aligned(c))].map((c) => c.path).slice(0, 8);
  }
  return null;
}
