import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildParams, cleanTree, fromModel, ParseError, readMessage, TOOL } from "../src/lib/prereqs/llm";
import { canon, coursesIn, reqHash, type PrereqParse } from "../src/lib/prereqs/schema";
import { scoreItem, summarize, type EvalItem } from "../src/lib/prereqs/evaluate";
import { groupStrings, isUndergrad, pickEvalCandidates } from "../src/lib/prereqs/select";
import { checkParse, mentionedCourses } from "../src/lib/prereqs/check";
import { SYSTEM_PROMPT } from "../src/lib/prereqs/prompt";

const course = (code: string, minGrade: string | null = "C", concurrent = false) => ({ type: "course", code, minGrade, concurrent });
const VUS = { type: "program", text: "Visiting University Student" };
// CSE 240, as the model would answer it.
const cse240 = {
  requires: {
    type: "oneOf",
    args: [
      course("ACO 102"),
      course("CSE 205"),
      { type: "allOf", args: [{ type: "program", text: "Geographic Information Science major" }, course("GIS 222")] },
      { type: "program", text: "SCAI graduate student" },
      VUS,
    ],
  },
  creditOnlyOne: ["ACO 240", "CSE 240"],
  ambiguous: false,
  ambiguityReason: null,
};
const CSE240_TEXT =
  "Prerequisite(s): ACO 102 with C or better OR CSE 205 with C or better OR Geographic Information Science major; GIS 222 with C or better OR SCAI graduate student; Credit is allowed for only ACO 240 or CSE 240 OR Visiting University Student";

describe("fromModel", () => {
  it("reads the nested CSE 240 answer", () => {
    const p = fromModel(cse240);
    expect(canon(p.requires)).toBe("ANY(ACO 102>=C, ALL(GIS 222>=C, program), CSE 205>=C, program)");
    expect([...coursesIn(p.requires)].sort()).toEqual(["ACO 102", "CSE 205", "GIS 222"]);
    expect(p.creditOnlyOne).toEqual(["ACO 240", "CSE 240"]);
  });

  it("collapses a group of one, keeps 'no requirement' as null, maps concurrent", () => {
    const one = fromModel({ requires: { type: "allOf", args: [course("mat 265", null, true)] }, creditOnlyOne: [], ambiguous: false, ambiguityReason: null });
    expect(one.requires).toEqual({ type: "course", subject: "MAT", catalogNbr: "265", minGrade: null, timing: "concurrent" });
    expect(fromModel({ requires: null, creditOnlyOne: [], ambiguous: false, ambiguityReason: null }).requires).toBeNull();
  });

  it("drops 'credit is allowed' clauses kept as text, and topic text in creditOnlyOne", () => {
    const p = fromModel({
      requires: { type: "allOf", args: [course("SEA 220"), { type: "text", text: "Credit is allowed for only SEA 420 or SEA 598" }] },
      creditOnlyOne: ["SEA 420", "SEA 598 (Functional Ecology of Coral Reefs)"],
      ambiguous: false,
      ambiguityReason: null,
    });
    expect(canon(p.requires)).toBe("SEA 220>=C");
    expect(p.creditOnlyOne).toEqual(["SEA 420", "SEA 598"]);
    expect(cleanTree({ type: "text", text: "Students who have credit for POR 202 may not enroll" })).toBeNull();
  });

  it("rejects malformed answers", () => {
    const base = { creditOnlyOne: [], ambiguous: false, ambiguityReason: null };
    expect(() => fromModel({ ...base, requires: course("CSE 2O5") })).toThrow(ParseError);
    expect(() => fromModel({ ...base, requires: { type: "oneOf", args: [] } })).toThrow(ParseError);
    expect(() => fromModel({ ...base, requires: { type: "maybe" } })).toThrow(ParseError);
    expect(() => fromModel({ ...base, requires: "n1" })).toThrow(ParseError);
  });
});

describe("checkParse", () => {
  it("passes a complete answer", () => {
    expect(checkParse(CSE240_TEXT, fromModel(cse240))).toEqual([]);
  });

  it("catches a dropped last item and a missing Visiting University Student", () => {
    const text = "Prerequisite(s): ENG 101, 105, or 107 with C or better OR Visiting University Student";
    const dropped = fromModel({ requires: { type: "oneOf", args: [course("ENG 101"), course("ENG 105"), VUS] }, creditOnlyOne: [], ambiguous: false, ambiguityReason: null });
    expect(checkParse(text, dropped)).toEqual([expect.stringMatching(/missing from the tree: ENG 107/)]);
    const noVus = fromModel({ requires: { type: "oneOf", args: [course("ENG 101"), course("ENG 105"), course("ENG 107")] }, creditOnlyOne: [], ambiguous: false, ambiguityReason: null });
    expect(checkParse(text, noVus)[0]).toMatch(/Visiting University Student/);
  });

  it("reads course lists, ignores old numbers, levels, hours and exclusion sentences", () => {
    const m = mentionedCourses(
      "Prerequisite(s): FIN 300, FIN 302, or REA 280 (REA 380); one ENG 200- or 300-level course; minimum 120 hours; Students who have credit for POR 202 may not enroll; Credit is allowed for only MAT 267 or 272",
    );
    expect([...m.required].sort()).toEqual(["FIN 300", "FIN 302", "REA 280"]);
    expect([...m.credit].sort()).toEqual(["MAT 267", "MAT 272"]);
  });

  it("accepts every hand-labelled answer in the eval set", () => {
    const items = JSON.parse(readFileSync(new URL("../data/prereq/eval.json", import.meta.url), "utf8")) as EvalItem[];
    for (const i of items) expect(checkParse(i.text, i.expected as PrereqParse), i.text).toEqual([]);
  });
});

describe("scoring", () => {
  it("counts exact matches and partial course overlap", () => {
    const expected = fromModel(cse240);
    const missing: PrereqParse = { ...expected, requires: { type: "oneOf", args: (expected.requires as unknown as { args: never[] }).args.slice(0, 2) } };
    const s = scoreItem("x", expected, missing);
    expect(s.exact).toBe(false);
    expect(s.courseRecall).toBeCloseTo(2 / 3);
    expect(s.coursePrecision).toBe(1);
    expect(scoreItem("y", expected, expected).exact).toBe(true);
    expect(summarize([s], 1).exact).toBe(0); // a failed call counts as wrong
  });
});

describe("select", () => {
  const rows = [
    { subject: "CSE", catalogNbr: "310", enrollReq: "Prerequisite(s): CSE 240  with C or better" },
    { subject: "CSE", catalogNbr: "340", enrollReq: "Prerequisite(s): CSE 240 with C or better" },
    { subject: "CSE", catalogNbr: "598", enrollReq: "Graduate student" },
    { subject: "MAT", catalogNbr: "243", enrollReq: null },
  ];
  it("groups identical text (whitespace aside) and keeps undergraduate courses", () => {
    const g = groupStrings(rows.filter((r) => isUndergrad(r.catalogNbr)));
    expect(g).toHaveLength(1);
    expect(g[0].usedBy).toEqual(["CSE 310", "CSE 340"]);
    expect(g[0].hash).toBe(reqHash("Prerequisite(s): CSE 240 with C or better"));
  });
  it("picks the same eval set every time", () => {
    const many = Array.from({ length: 50 }, (_, i) => ({ subject: "X", catalogNbr: String(100 + i), enrollReq: `req ${i}` }));
    const g = groupStrings(many);
    const a = pickEvalCandidates(g, { top: 3, random: 5, seed: 1 }).map((x) => x.hash);
    expect(pickEvalCandidates(g, { top: 3, random: 5, seed: 1 }).map((x) => x.hash)).toEqual(a);
    expect(a).toHaveLength(8);
  });
});

describe("request and response", () => {
  it("forces the tool, wraps the text, and appends problems on a retry", () => {
    const p = buildParams("Prerequisite(s):   CSE 205");
    expect(p.tool_choice).toEqual({ type: "tool", name: TOOL.name });
    expect(p.messages[0].content).toBe("<enrollreq>Prerequisite(s): CSE 205</enrollreq>");
    expect(p.system).toBe(SYSTEM_PROMPT);
    const r = buildParams("Prerequisite(s): CSE 205", undefined, ["missing CSE 205"]);
    expect(r.messages[0].content).toMatch(/previous answer[\s\S]*missing CSE 205/);
  });
  it("reads the tool call from a message", () => {
    const msg = { content: [{ type: "tool_use", id: "t1", name: TOOL.name, input: cse240 }], stop_reason: "tool_use" } as never;
    expect(readMessage(msg).creditOnlyOne).toHaveLength(2);
    expect(() => readMessage({ content: [], stop_reason: "end_turn" } as never)).toThrow(/no record_prereq/);
  });
});

describe("prompt examples", () => {
  it("are valid answers that pass the check", () => {
    const parts = SYSTEM_PROMPT.split("Example input:\n").slice(1);
    expect(parts).toHaveLength(2); // two real ASU strings that are not in the eval set
    for (const part of parts) {
      const text = /<enrollreq>(.*)<\/enrollreq>/.exec(part)![1];
      const answer = fromModel(JSON.parse(part.split("Example tool input:\n")[1].replace(/`;\s*$/, "").trim()));
      expect(checkParse(text, answer), text).toEqual([]);
    }
  });
});

describe("checkParse, cases found in the 68 review strings", () => {
  it("reads codes without a space and keeps '(or ...)' alternatives", () => {
    expect([...mentionedCourses("Prerequisite(s): Music student; MUP132 with C or better").required]).toEqual(["MUP 132"]);
    expect([...mentionedCourses("Prerequisite(s) with C or better: ASM 104 (or BIO 181 or 282)").required].sort()).toEqual(["ASM 104", "BIO 181", "BIO 282"]);
    expect([...mentionedCourses("Prerequisite(s): BIO 181 (or BIO 188) and BIO 182 (or BIO 187)").required].sort()).toEqual(["BIO 181", "BIO 182", "BIO 187", "BIO 188"]);
    expect([...mentionedCourses("Prerequisite(s): REA 280 (REA 380)").required]).toEqual(["REA 280"]);
  });
});
