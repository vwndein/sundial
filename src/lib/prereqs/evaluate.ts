// Score model parses against hand-labelled answers (data/prereq/eval.json).
import { canon, coursesIn, type PrereqParse } from "./schema";

export type EvalItem = { id: string; text: string; usedBy: string[]; expected: PrereqParse | null; note?: string };

export type ItemScore = {
  id: string;
  exact: boolean; // same tree after canon(), same creditOnlyOne
  courseRecall: number; // share of expected courses the model found
  coursePrecision: number; // share of the model's courses that are expected
  ambiguousAgrees: boolean;
  expected: string;
  got: string;
};

const ratio = (a: number, b: number) => (b === 0 ? 1 : a / b);

export function scoreItem(id: string, expected: PrereqParse, got: PrereqParse): ItemScore {
  const e = coursesIn(expected.requires);
  const g = coursesIn(got.requires);
  const hit = [...g].filter((c) => e.has(c)).length;
  const sameCredit = [...expected.creditOnlyOne].sort().join() === [...got.creditOnlyOne].sort().join();
  return {
    id,
    exact: canon(expected.requires) === canon(got.requires) && sameCredit,
    courseRecall: ratio(hit, e.size),
    coursePrecision: ratio(hit, g.size),
    ambiguousAgrees: expected.ambiguous === got.ambiguous,
    expected: canon(expected.requires),
    got: canon(got.requires),
  };
}

export function summarize(scores: ItemScore[], failed: number) {
  const n = scores.length + failed; // a call that failed counts as wrong
  const mean = (f: (s: ItemScore) => number) => (n === 0 ? 0 : scores.reduce((t, s) => t + f(s), 0) / n);
  return {
    items: n,
    failed,
    exact: mean((s) => (s.exact ? 1 : 0)),
    courseRecall: mean((s) => s.courseRecall),
    coursePrecision: mean((s) => s.coursePrecision),
    ambiguousAgreement: mean((s) => (s.ambiguousAgrees ? 1 : 0)),
  };
}
