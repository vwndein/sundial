// Check a model answer against the text itself, without a model.
//
// The first eval run (Dec 15, 72.8% exact) showed the model's commonest slip: it drops the last course
// of a list ("ENG 101, 105, or 107" -> 101 and 105 only) or a whole clause. Those slips are visible
// from the text alone: every course the text names must end up in the tree or in creditOnlyOne.
// `checkParse` lists what is missing or extra; the caller asks the model again with that list.
import { coursesIn, type PNode, type PrereqParse } from "./schema";

// "CSE 110" and "CSE110" (both appear), then bare numbers that reuse the last subject.
const COURSE = /\b([A-Z]{2,4})\s*(\d{3}[A-Z]?)\b(?![-\d])|\b(\d{3}[A-Z]?)\b(?![-\d.])(?!\s*hours)/g;
const EXCLUSION = /may not enroll|students who have credit/i;

// Courses named in the text: those in requirement clauses, and those in "Credit is allowed for only".
export function mentionedCourses(text: string): { required: Set<string>; credit: Set<string> } {
  const required = new Set<string>();
  const credit = new Set<string>();
  for (const seg of text.split(/;| OR /)) {
    if (EXCLUSION.test(seg)) continue; // "students who have credit for X may not enroll": not a requirement
    const target = /^\s*credit\b/i.test(seg) ? credit : required;
    // Drop old numbers and topics, "REA 280 (REA 380)", but keep alternatives, "ASM 104 (or BIO 181 or 282)".
    const clean = seg.replace(/\(([^)]*)\)/g, (all, inner: string) => (/^\s*(or|and)\b/i.test(inner) ? ` ${inner} ` : " "));
    let subject: string | null = null;
    for (const m of clean.matchAll(COURSE)) {
      if (m[1]) {
        subject = m[1];
        target.add(`${m[1]} ${m[2]}`);
      } else if (subject) {
        target.add(`${subject} ${m[3]}`); // "ENG 101, 105, or 107"
      }
    }
  }
  return { required, credit };
}

function programTexts(n: PNode | null, out: string[] = []): string[] {
  if (!n) return out;
  if (n.type === "program") out.push(n.text);
  if (n.type === "allOf" || n.type === "oneOf") n.args.forEach((a) => programTexts(a, out));
  return out;
}

export function checkParse(text: string, p: PrereqParse): string[] {
  const { required, credit } = mentionedCourses(text);
  const tree = coursesIn(p.requires);
  const given = new Set(p.creditOnlyOne);
  const problems: string[] = [];
  const missing = [...required].filter((c) => !tree.has(c) && !given.has(c));
  const extra = [...tree].filter((c) => !required.has(c) && !credit.has(c));
  const missingCredit = [...credit].filter((c) => !given.has(c) && !tree.has(c));
  if (missing.length) problems.push(`These courses are in the text but missing from the tree: ${missing.join(", ")}.`);
  if (extra.length) problems.push(`These courses are in the tree but not in the text: ${extra.join(", ")}.`);
  if (missingCredit.length) problems.push(`These "credit is allowed for only" courses are missing from creditOnlyOne: ${missingCredit.join(", ")}.`);
  if (p.requires && /visiting university student/i.test(text) && !programTexts(p.requires).some((t) => /visiting/i.test(t))) {
    problems.push(`The text ends with "OR Visiting University Student", which must be an alternative at the top of the tree.`);
  }
  return problems;
}
