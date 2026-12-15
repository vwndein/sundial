// Is a prerequisite tree met at the start of a term?
import type { PNode } from "../prereqs/schema";
import { meetsGrade } from "./grades";
import type { CourseCode } from "./model";

export type PrereqContext = {
  done: Map<CourseCode, string | null>; // courses finished before the term -> best grade (null = not known yet)
  sameTerm: Set<CourseCode>; // courses planned in the same term (for "pre- or corequisite")
  credits: number; // credit hours earned before the term
  programWords: string[];
};

export type PrereqResult = {
  ok: boolean;
  missing: CourseCode[]; // courses that would make it pass (the cheapest branch)
  notes: string[]; // conditions the planner cannot check (GPA, permission, placement, free text)
};

// Student types a regular undergraduate never is.
const NEVER = /graduate|grad st|postbacc|visiting|non-?deg|barrett|honors/i;

export function programMatches(text: string, words: string[]): boolean {
  if (NEVER.test(text)) return false;
  if (/degree-seeking/i.test(text)) return true;
  return words.some((w) => w && text.toLowerCase().includes(w.toLowerCase()));
}

const OK: PrereqResult = { ok: true, missing: [], notes: [] };

export function evalPrereq(n: PNode | null, ctx: PrereqContext): PrereqResult {
  if (!n) return OK;
  switch (n.type) {
    case "course": {
      const code = `${n.subject} ${n.catalogNbr}`;
      if (ctx.done.has(code) && meetsGrade(ctx.done.get(code), n.minGrade)) return OK;
      if (n.timing === "concurrent" && ctx.sameTerm.has(code)) return OK;
      return { ok: false, missing: [code], notes: [] };
    }
    case "allOf": {
      const parts = n.args.map((a) => evalPrereq(a, ctx));
      return {
        ok: parts.every((p) => p.ok),
        missing: [...new Set(parts.flatMap((p) => p.missing))],
        notes: parts.flatMap((p) => p.notes),
      };
    }
    case "oneOf": {
      const parts = n.args.map((a) => evalPrereq(a, ctx));
      const met = parts.find((p) => p.ok);
      if (met) return met;
      // Not met: report the branch that needs the fewest courses (and has any course at all).
      const best = [...parts].filter((p) => p.missing.length > 0).sort((a, b) => a.missing.length - b.missing.length)[0];
      return { ok: false, missing: best?.missing ?? [], notes: [] };
    }
    case "standing":
      return n.minCredits === null || ctx.credits >= n.minCredits
        ? OK
        : { ok: false, missing: [], notes: [`needs ${n.minCredits} credit hours`] };
    case "program":
      return programMatches(n.text, ctx.programWords) ? OK : { ok: false, missing: [], notes: [n.text] };
    case "gpa":
      return { ok: true, missing: [], notes: [`minimum ${n.min.toFixed(2)} GPA`] };
    default:
      return { ok: true, missing: [], notes: [n.text] }; // placement, permission, text: cannot check
  }
}
