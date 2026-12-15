// The hand-checked CS 2025 set (data/requirements/ESCSEBS-2025.json), compared with DARS on Dec 14, 2026.
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readVerifiedFile } from "../src/lib/requirements/getRequirements";
import { show } from "../src/lib/requirements/schema";

const sheet = readVerifiedFile("ESCSEBS", 2025, join(__dirname, "../data/requirements"))!;
const shows = sheet.requirements.map((r) => show(r.rule));

describe("verified ESCSEBS 2025", () => {
  it("loads, passes the schema and records the DARS review", () => {
    expect(sheet.review?.source).toMatch(/DARS/);
    expect(sheet.requirements).toHaveLength(27);
    expect(sheet.requirements.every((r) => !r.needsReview)).toBe(true);
  });

  it("applies the DARS differences", () => {
    expect(shows).toContain("MAT 267 | CSE 259 | MAT 275");
    expect(sheet.upperDivisionCredits).toBe(45);
    const lab = sheet.requirements.find((r) => r.group === "Lab Science (SCIT)")!;
    expect(lab.rule?.type === "courseList" && lab.rule.minFromOneArea).toBe(8);
    expect(sheet.limits).toHaveLength(4);
  });

  it("lets any CSE 4xx or MAT 3xx/4xx count as a technical elective, except the NOT FROM list", () => {
    const te = sheet.requirements.find((r) => r.rule?.type === "courseList" && r.rule.name === "Technical Electives")!;
    if (te.rule?.type !== "courseList") throw new Error("expected a list");
    const opts = te.rule.areas[0].options.map(show);
    expect(opts).toContain("SER 416");
    expect(opts.some((o) => o.startsWith("filter:MAT 300+ <=499 not ") && o.includes("MAT 343"))).toBe(true);
  });
});

describe("verified ESCSEBS 2025, first-year composition", () => {
  it("accepts ENG 101 with ENG 108, as DARS does", () => {
    const fyc = sheet.requirements.find((r) => r.group === "First-Year Composition")!;
    expect(show(fyc.rule)).toBe("(ENG 101 | ENG 107 + ENG 102 | ENG 108) | ENG 105");
  });
});
