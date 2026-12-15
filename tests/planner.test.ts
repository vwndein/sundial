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

  it("leaves electives as 'choose a course' slots, with ideas that fit", () => {
    const all = plan.terms.flatMap((t) => t.courses);
    const gcsi = all.find((c) => c.choose?.filter?.gs === "GCSI")!;
    expect(gcsi.code).toMatch(/^gs:\d+#1$/);
    expect(gcsi.choose!.ideas[0]).toBe("ANT 222"); // also covers SUST
    const cse4xx = all.filter((c) => c.slots.includes("major:13"));
    expect(cse4xx).toHaveLength(2); // 6 credits = two choices
    expect(cse4xx[0].choose!.filter).toMatchObject({ subjects: ["CSE"], minLevel: 400 });
    expect(cse4xx.flatMap((c) => c.choose!.ideas)).not.toContain("CSE 494");
    expect(find("CSE 412").reasons[0]).toMatch(/Required: Electives/); // the 412 | 434 | 445 slot stays a real course
  });

  it("puts the student's own pick in place of the slot", () => {
    const picked = buildPlan(a, catalog, student, { startTerm: "2277", prefer: { "major:13": ["CSE 450", "CSE 420"] } });
    const mine = picked.terms.flatMap((t) => t.courses).filter((c) => c.slots.includes("major:13"));
    expect(mine.map((c) => c.code).sort()).toEqual(["CSE 420", "CSE 450"]);
    expect(mine[0].choose?.slotId).toBe("major:13");
    expect(picked.terms.findIndex((t) => t.courses.some((c) => c.code === "CSE 450"))).toBeGreaterThan(
      picked.terms.findIndex((t) => t.courses.some((c) => c.code === "CSE 355")),
    );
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

describe("student-marked GS designations", () => {
  it("lets a course count for an area the catalog does not list today", () => {
    const s: StudentRecord = { ...student, attempts: [...student.attempts, { code: "REL 100", status: "passed", grade: "A", gs: ["GCSI"] }] };
    const a = audit(s, catalog, major, gs);
    const gcsi = a.slots.find((x) => x.set === "gs" && x.rule?.type === "courseFilter" && x.rule.gs === "GCSI")!;
    expect(gcsi.used).toEqual(["REL 100"]);
    expect(gcsi.status).toBe("done");
  });
});

describe("elective picks", () => {
  it("prefers the major's own subject for a major elective", () => {
    const withDat = new Map(catalog);
    withDat.set("DAT 300", course("DAT 300")); // level 300 would win on number alone
    const broad: Requirement[] = [...majorReqs.slice(0, 12), req("Technical Electives", { type: "courseFilter", label: "Technical Electives", minLevel: 300, maxLevel: 499 }, 3)];
    const a = audit(student, withDat, { ...major, requirements: broad }, null);
    const p = buildPlan(a, withDat, student, { startTerm: "2277" });
    const pick = p.terms.flatMap((t) => t.courses).find((c) => c.kind === "pick")!;
    expect(pick.choose!.ideas[0].startsWith("CSE")).toBe(true);
  });
});

describe("moving courses between terms", () => {
  const a = audit(student, catalog, major, gs);
  it("puts a moved course in the chosen term and flags a broken prerequisite", () => {
    const p = buildPlan(a, catalog, student, { startTerm: "2277", pin: { "CSE 355": "2277" } });
    const fall27 = p.terms.find((t) => t.term === "2277")!;
    const c355 = fall27.courses.find((c) => c.code === "CSE 355")!;
    expect(c355.reasons[0]).toBe("Moved here by you.");
    expect(c355.flags.join()).toMatch(/CSE 310 would not be done yet/);
  });
  it("moves a course later without breaking the rest", () => {
    const p = buildPlan(a, catalog, student, { startTerm: "2277", pin: { "CSE 360": "2287" } });
    expect(p.terms.find((t) => t.courses.some((c) => c.code === "CSE 360"))!.term).toBe("2287");
    expect(p.unscheduled).toEqual([]);
  });
  it("takes required courses before choices within a term", () => {
    const p = buildPlan(a, catalog, student, { startTerm: "2277" });
    for (const t of p.terms) {
      const kinds = t.courses.map((c) => c.kind);
      const firstPick = kinds.indexOf("pick");
      if (firstPick >= 0) expect(kinds.slice(firstPick).includes("required")).toBe(false);
    }
  });
});

describe("moved course with a corequisite in the same term", () => {
  it("does not flag a 'pre- or corequisite' course planned alongside", () => {
    const co: CatalogCourse = course("CSE 365", { req: all(pc("CSE 230"), { type: "course", subject: "CSE", catalogNbr: "310", minGrade: "C", timing: "concurrent" }) });
    const cat2: Catalog = new Map(catalog).set("CSE 365", co);
    const extra = [...majorReqs, req("Core", nc("CSE 365"), 3)];
    const a = audit(student, cat2, { ...major, requirements: extra }, gs);
    const base = buildPlan(a, cat2, student, { startTerm: "2277" });
    const term310 = base.terms.find((t) => t.courses.some((c) => c.code === "CSE 310"))!.term;
    const p = buildPlan(a, cat2, student, { startTerm: "2277", pin: { "CSE 365": term310 } });
    const c = p.terms.flatMap((t) => t.courses).find((x) => x.code === "CSE 365")!;
    expect(c.flags.filter((f) => f.includes("would not be done"))).toEqual([]);
  });
});

describe("upper-division count", () => {
  it("counts 'choose a 400-level course' slots as upper division", () => {
    const a = audit(student, catalog, major, gs);
    const p = buildPlan(a, catalog, student, { startTerm: "2277" });
    const upper = p.terms.flatMap((t) => t.courses).filter((c) => c.code.startsWith("UPPER"));
    // 45 needed; planned: 8 required 300/400 courses (24) + two CSE 4xx slots (6) = 30, so 15 more = 5 electives.
    // Before the fix the two slots were not counted and 7 were added.
    expect(upper).toHaveLength(5);
  });
});

describe("slot paths", () => {
  it("lists the matching First-Year Composition pairs first, then ENG 105, then the mixes", async () => {
    const { pathsOf } = await import("../src/lib/planner/paths");
    const c = (n: string) => ({ type: "course" as const, course: { subject: "ENG", catalogNbr: n, title: "" } });
    const rule = { type: "oneOf" as const, args: [
      { type: "allOf" as const, args: [{ type: "oneOf" as const, args: [c("101"), c("107")] }, { type: "oneOf" as const, args: [c("102"), c("108")] }] },
      c("105"),
    ] };
    expect(pathsOf(rule as never)).toEqual([
      ["ENG 101", "ENG 102"], ["ENG 107", "ENG 108"], ["ENG 101", "ENG 108"], ["ENG 107", "ENG 102"], ["ENG 105"],
    ]);
  });
});
