// Planner on a small made-up CS catalog. The student below is fictional.
import { describe, expect, it } from "vitest";
import type { OfferingPattern } from "../src/lib/offerings/inferPattern";
import type { PNode } from "../src/lib/prereqs/schema";
import type { Requirement, Node } from "../src/lib/requirements/schema";
import { audit } from "../src/lib/planner/audit";
import { meetsGrade } from "../src/lib/planner/grades";
import type { Catalog, CatalogCourse, StudentRecord } from "../src/lib/planner/model";
import { buildPlan, compareGraduation } from "../src/lib/planner/plan";
import { evalPrereq, programMatches } from "../src/lib/planner/prereqEval";
import { nextTerm, termLabel } from "../src/lib/planner/terms";

// ---------- fixture ----------
const pat = (pattern: OfferingPattern["pattern"]): OfferingPattern => ({
  pattern,
  summer: false,
  counts: { fall: { offered: 2, observed: 2 }, spring: { offered: 2, observed: 3 }, summer: { offered: 0, observed: 2 } },
  lastOffered: "2271",
  confidence: "high",
});
const pc = (code: string, minGrade: string | null = "C"): PNode => {
  const [subject, catalogNbr] = code.split(" ");
  return { type: "course", subject, catalogNbr, minGrade, timing: "before" };
};
const all = (...args: PNode[]): PNode => ({ type: "allOf", args });
const CS_MAJOR: PNode = { type: "program", text: "Computer Science BS major" };

function course(code: string, opts: Partial<CatalogCourse> & { req?: PNode | null } = {}): CatalogCourse {
  return {
    code,
    title: code,
    units: opts.units ?? 3,
    gsGold: opts.gsGold ?? [],
    prereq: opts.req ? { requires: opts.req, creditOnlyOne: [], ambiguous: false, ambiguityReason: null } : null,
    prereqStatus: opts.prereqStatus ?? "ok",
    offering: opts.offering === undefined ? pat("fall-and-spring") : opts.offering,
  };
}

const catalog: Catalog = new Map(
  [
    course("CSE 110", { gsGold: ["QTRS"] }),
    course("CSE 205", { req: pc("CSE 110") }),
    course("CSE 230", { req: pc("CSE 205") }),
    course("CSE 240", { req: pc("CSE 205") }),
    course("MAT 243"),
    course("CSE 310", { req: all(CS_MAJOR, pc("CSE 240"), pc("MAT 243")) }),
    course("CSE 330", { req: all(pc("CSE 230"), pc("CSE 310")) }),
    course("CSE 340", { req: all(pc("CSE 230"), pc("CSE 310")) }),
    course("CSE 355", { req: pc("CSE 310") }),
    course("CSE 360", { req: pc("CSE 240") }),
    course("CSE 485", { req: all(pc("CSE 330"), pc("CSE 340"), pc("CSE 355"), pc("CSE 360")), offering: pat("fall-only") }),
    course("CSE 486", { req: pc("CSE 485"), offering: pat("spring-only") }),
    course("CSE 412", { req: pc("CSE 310") }),
    course("CSE 434", { req: pc("CSE 340") }),
    course("CSE 445", { req: pc("CSE 310") }),
    course("CSE 420", { req: pc("CSE 310") }),
    course("CSE 450", { req: all(pc("CSE 310"), pc("CSE 355")) }),
    course("CSE 494", { req: pc("CSE 310") }),
    course("BIO 130", { units: 4, gsGold: ["SCIT"] }),
    course("BIO 160", { units: 4, gsGold: ["SCIT"] }),
    course("PSY 101", { gsGold: ["SOBE"] }),
    course("HST 109", { gsGold: ["AMIT"] }),
    course("GCU 102", { gsGold: ["GCSI"] }),
    course("ANT 222", { gsGold: ["GCSI", "SUST"] }),
  ].map((c) => [c.code, c]),
);

const req = (group: string, rule: Node, credits: number, minGrade: string | null = "C"): Requirement => ({
  group,
  rule,
  minGrade,
  credits,
  notes: [],
  rawText: group,
  needsReview: false,
});
const nc = (code: string): Node => {
  const [subject, catalogNbr] = code.split(" ");
  return { type: "course", course: { subject, catalogNbr, title: code } };
};
const majorReqs: Requirement[] = [
  ...["CSE 110", "CSE 205", "CSE 230", "CSE 240", "CSE 310", "CSE 330", "CSE 340", "CSE 355", "CSE 360", "CSE 485", "CSE 486", "MAT 243"].map((c) =>
    req("Core", nc(c), 3),
  ),
  req("Electives", { type: "oneOf", args: [nc("CSE 412"), nc("CSE 434"), nc("CSE 445")] }, 3),
  req("Electives", { type: "courseFilter", label: "400-Level CSE Elective", subjects: ["CSE"], minLevel: 400, maxLevel: 499 }, 6),
  req("Lab Science (SCIT)", { type: "courseList", name: "Lab Science", gs: "SCIT", areas: [{ area: "Biology", options: [nc("BIO 130"), nc("BIO 160")] }] }, 8, null),
];
const gs: Requirement[] = ["SOBE", "SCIT", "AMIT", "GCSI", "SUST"].map((g) =>
  req("General Studies Gold", { type: "courseFilter", label: g, gs: g }, g === "SCIT" ? 8 : 3, null),
);
const major = { requirements: majorReqs, totalCredits: 75, upperDivisionCredits: 30 };

const student: StudentRecord = {
  programWords: ["Computer Science", "Comp Sci"],
  attempts: [
    { code: "CSE 110", status: "passed", grade: "A", term: "2257" },
    { code: "CSE 205", status: "passed", grade: "A", term: "2261" },
    { code: "MAT 243", status: "passed", grade: "B", term: "2267" },
    { code: "CSE 240", status: "passed", grade: "D", term: "2267" },
    { code: "BIO 130", status: "passed", grade: "A", term: "2261" },
    { code: "BIO 160", status: "passed", grade: "B+", term: "2267" },
    { code: "PSY 101", status: "passed", grade: "A", term: "2257" },
    { code: "CSE 230", status: "inProgress", term: "2271" },
    { code: "HST 109", status: "inProgress", term: "2271" },
  ],
};

// ---------- tests ----------
describe("grades and terms", () => {
  it("compares letter grades", () => {
    expect(meetsGrade("D", "C")).toBe(false);
    expect(meetsGrade("C+", "C")).toBe(true);
    expect(meetsGrade(null, "C")).toBe(true);
    expect(meetsGrade("Y", "Y")).toBe(true);
  });
  it("steps terms with and without summer", () => {
    expect(nextTerm("2271", false)).toBe("2277");
    expect(nextTerm("2271", true)).toBe("2274");
    expect(nextTerm("2277", false)).toBe("2281");
    expect(termLabel("2277")).toBe("Fall 2027");
  });
});

describe("prerequisite evaluation", () => {
  const ctx = { done: new Map([["CSE 240", "D"]]), sameTerm: new Set<string>(), credits: 40, programWords: ["Computer Science"] };
  it("needs the minimum grade and the major", () => {
    expect(evalPrereq(all(CS_MAJOR, pc("CSE 240")), ctx).missing).toEqual(["CSE 240"]);
    expect(evalPrereq(all(CS_MAJOR, pc("CSE 240", null)), ctx).ok).toBe(true);
    expect(programMatches("SCAI graduate student", ["Computer Science"])).toBe(false);
    expect(programMatches("Computer Science BS or Informatics BS major", ["Computer Science"])).toBe(true);
  });
  it("allows a corequisite in the same term", () => {
    const co: PNode = { type: "course", subject: "NUR", catalogNbr: "475", minGrade: null, timing: "concurrent" };
    expect(evalPrereq(co, { ...ctx, sameTerm: new Set(["NUR 475"]) }).ok).toBe(true);
    expect(evalPrereq(co, ctx).ok).toBe(false);
  });
});

describe("audit", () => {
  const a = audit(student, catalog, major, gs);
  const slot = (group: string, i = 0) => a.slots.filter((s) => s.group === group)[i];

  it("does not let a D fill a C-or-better slot, but counts its credits", () => {
    const s240 = a.slots.find((s) => s.missing.includes("CSE 240"))!;
    expect(s240.status).toBe("open");
    expect(s240.notes.join()).toMatch(/taken with D/);
    expect(a.totals.earned).toBe(3 + 3 + 3 + 3 + 4 + 4 + 3); // CSE 240 (D) earns credit
    expect(a.totals.inProgress).toBe(6);
  });

  it("lets one lab course fill both the major's Lab Science and GS SCIT", () => {
    expect(slot("Lab Science (SCIT)").status).toBe("done");
    expect(a.slots.find((s) => s.set === "gs" && s.rule?.type === "courseFilter" && s.rule.gs === "SCIT")!.used).toEqual(["BIO 130", "BIO 160"]);
  });

  it("marks in-progress courses as in progress", () => {
    expect(a.slots.find((s) => s.used.includes("CSE 230"))!.status).toBe("inProgress");
  });

  it("fills the narrow elective slot before the broad one", () => {
    const withElective: StudentRecord = { ...student, attempts: [...student.attempts, { code: "CSE 412", status: "passed", grade: "A" }] };
    const b = audit(withElective, catalog, major, gs);
    expect(b.slots.find((s) => s.used.includes("CSE 412"))!.rule?.type).toBe("oneOf");
  });
});

describe("plan", () => {
  const a = audit(student, catalog, major, gs);
  const plan = buildPlan(a, catalog, student, { startTerm: "2277" });
  const termOf = (code: string) => plan.terms.find((t) => t.courses.some((c) => c.code === code))?.term;
  const find = (code: string) => plan.terms.flatMap((t) => t.courses).find((c) => c.code === code)!;

  it("schedules everything and respects prerequisites and grades", () => {
    expect(plan.unscheduled).toEqual([]);
    expect(termOf("CSE 240")).toBe("2277"); // retake first
    expect(find("CSE 240").retake).toBe(true);
    expect(termOf("CSE 310")! > termOf("CSE 240")!).toBe(true);
    expect(termOf("CSE 485")! > termOf("CSE 340")!).toBe(true);
  });

  it("puts fall-only and spring-only courses in their season", () => {
    expect(termOf("CSE 485")!.endsWith("7")).toBe(true);
    expect(termOf("CSE 486")!.endsWith("1")).toBe(true);
    expect(find("CSE 485").reasons.join(" ")).toMatch(/fall only/);
  });

  it("keeps every term under the credit limit and explains each course", () => {
    for (const t of plan.terms) expect(t.credits).toBeLessThanOrEqual(15);
    for (const c of plan.terms.flatMap((t) => t.courses)) expect(c.reasons.length).toBeGreaterThan(0);
    expect(find("CSE 310").reasons.join(" ")).toMatch(/After CSE 240 \(Fall 2027\)/);
  });

  it("fills open buckets, preferring a course that also covers another open GS area, and skips topics courses", () => {
    const codes = plan.terms.flatMap((t) => t.courses.map((c) => c.code));
    expect(codes).toContain("ANT 222"); // GCSI + SUST in one course
    expect(codes).not.toContain("CSE 494");
    expect(find("CSE 412").reasons[0]).toMatch(/Required: Electives/); // the 412 | 434 | 445 slot
    expect(plan.terms.flatMap((t) => t.courses).filter((c) => c.slots.includes("major:13"))).toHaveLength(2); // 6 credits of CSE 4xx
  });

  it("what-if: delaying the capstone moves graduation later", () => {
    const delayed = buildPlan(a, catalog, student, { startTerm: "2277", notBefore: { "CSE 485": "2307" } });
    expect(delayed.graduation! > plan.graduation!).toBe(true);
    expect(compareGraduation(plan, delayed)).toMatch(/later/);
  });

  it("what-if: a retake of a course already taken twice is refused", () => {
    const twice: StudentRecord = { ...student, attempts: [...student.attempts, { code: "PSY 101", status: "passed", grade: "C" }] };
    const p = buildPlan(audit(twice, catalog, major, gs), catalog, twice, { startTerm: "2277", retake: ["PSY 101"] });
    expect(p.notes.join()).toMatch(/only one retake/);
  });
});

describe("prerequisite branches (found on real data, Dec 15)", () => {
  const SE: PNode = { type: "program", text: "Software Engineering BS major" };
  const cse340: PNode = {
    type: "oneOf",
    args: [all(CS_MAJOR, pc("CSE 310")), all(SE, pc("SER 222")), { type: "program", text: "SCAI graduate student" }],
  };
  const ctx = { done: new Map<string, string | null>(), sameTerm: new Set<string>(), credits: 60, programWords: ["Computer Science"] };
  it("never suggests a branch for another major", () => {
    expect(evalPrereq(cse340, ctx).missing).toEqual(["CSE 310"]);
  });
  it("prefers the branch that uses a course already in the plan", () => {
    const either: PNode = { type: "oneOf", args: [pc("CPI 485"), pc("CSE 485")] };
    expect(evalPrereq(either, { ...ctx, prefer: new Set(["CSE 485"]) }).missing).toEqual(["CSE 485"]);
  });
  it("reports a requirement no course can fix as blocked", () => {
    const r = evalPrereq(SE, ctx);
    expect([r.ok, r.blocked]).toEqual([false, true]);
  });
});
