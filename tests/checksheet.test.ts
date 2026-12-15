import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseChecksheet } from "../src/lib/checksheet/parseChecksheet";
import { show } from "../src/lib/requirements/schema";

const html = readFileSync(new URL("../samples/checksheet-cs-2025.html", import.meta.url), "utf8");
const sheet = parseChecksheet(html);

describe("parseChecksheet (CS BS, catalog 2025)", () => {
  it("reads the program totals", () => {
    expect(sheet.totalCredits).toBe(120);
    expect(sheet.upperDivisionCredits).toBe(46);
  });

  it("finds 27 requirement rows worth 99 credits", () => {
    expect(sheet.requirements).toHaveLength(27);
    expect(sheet.requirements.reduce((n, r) => n + (r.credits ?? 0), 0)).toBe(99);
  });

  it("uses CSE 301 (1 credit) in the 2025 catalog", () => {
    const r = sheet.requirements.find((r) => show(r.rule) === "CSE 301");
    expect(r?.credits).toBe(1);
    expect(r?.minGrade).toBe("C");
  });

  it("binds AND tighter than OR (the page breaks the line before every OR)", () => {
    const comp = sheet.requirements.find((r) => r.group === "First-Year Composition");
    expect(show(comp!.rule)).toBe("(ENG 101 + ENG 102) | ENG 105 | (ENG 107 + ENG 108)");
  });

  it("reads one-of choices", () => {
    const shows = sheet.requirements.map((r) => show(r.rule));
    expect(shows).toContain("CSE 412 | CSE 434 | CSE 445");
    expect(shows).toContain("MAT 266 | MAT 271");
  });

  it("pairs lecture and lab inside the Lab Science list and drops duplicates", () => {
    const lab = sheet.requirements.find((r) => r.group === "Lab Science (SCIT)")!;
    expect(lab.credits).toBe(11);
    expect(lab.notes[0]).toMatch(/Two \(SCIT\) courses must be from the same subject area/);
    if (lab.rule?.type !== "courseList") throw new Error("expected a course list");
    const chem = lab.rule.areas.find((a) => a.area === "Chemistry")!;
    expect(chem.options.map(show)).toContain("(CHM 107 + CHM 108)");
    const astro = lab.rule.areas.find((a) => a.area === "Astronomy")!;
    expect(astro.options).toHaveLength(1); // AST 112 is listed twice on the page
  });

  it("reads the page header (plan, year, college)", () => {
    expect([sheet.plan, sheet.catalogYear, sheet.college, sheet.title]).toEqual([
      "ESCSEBS",
      2025,
      "CES",
      "Computer Science, BS",
    ]);
  });

  it("turns '400-Level CSE Elective' into a filter (level comes from the link's level=400-499)", () => {
    const r = sheet.requirements.find((r) => r.credits === 12)!;
    expect(show(r.rule)).toBe("filter:CSE 400+ <=499");
    expect(r.needsReview).toBe(false);
  });

  it("marks the Lab Science list as SCIT", () => {
    const lab = sheet.requirements.find((r) => r.group === "Lab Science (SCIT)")!;
    expect(show(lab.rule)).toBe("list:Lab Science [SCIT]");
  });

  it("keeps notices as info rows", () => {
    expect(sheet.infoRows.some((i) => /Minimum 2.00 Major GPA/.test(i.text))).toBe(true);
  });
});
