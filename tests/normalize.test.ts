import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { nextScrollId, normalizeClasses, normalizeCourses } from "../src/lib/asu/normalize";
import { termCode } from "../src/lib/asu/endpoints";

const load = (f: string) => JSON.parse(readFileSync(new URL(`../samples/${f}`, import.meta.url), "utf8"));

describe("normalizeCourses", () => {
  it("reads CSE 240 and its prerequisite text from the real response", () => {
    const [c] = normalizeCourses(load("courses-cse240-2271.json"));
    expect(c).toMatchObject({ crseId: "104186", subject: "CSE", catalogNbr: "240", unitsMin: 3, repeatable: false, gsGold: [] });
    expect(c.enrollReq).toMatch(/^Prerequisite\(s\): ACO 102 with C or better OR CSE 205/);
  });

  it("accepts a wrapped payload and skips malformed rows", () => {
    const out = normalizeCourses({ courses: [{ CRSEID: "1", SUBJECT: "MAT", CATALOGNBR: "243" }, { nope: true }] });
    expect(out).toHaveLength(1);
    expect(out[0].enrollReq).toBeNull();
  });
});

describe("normalizeClasses", () => {
  it("reads the 9 CSE 240 sections of Spring 2027 and flags ASU Online ones", () => {
    const payload = load("classes-cse240-2271.json");
    const out = normalizeClasses(payload);
    expect(out).toHaveLength(9);
    expect(new Set(out.map((o) => o.crseId))).toEqual(new Set(["104186"]));
    expect(out.filter((o) => o.onlineOnlyForAsuOnline)).toHaveLength(3);
    expect(out.find((o) => o.classNbr === "16206")?.session).toBe("A");
    expect(nextScrollId(payload)).toMatch(/^FGluY2x1ZGV/);
  });
});

describe("termCode", () => {
  it("encodes Spring 2027 as 2271", () => {
    expect(termCode(2027, "spring")).toBe("2271");
  });
});
