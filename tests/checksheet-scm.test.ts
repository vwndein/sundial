// Second major, second college: the parser must not be tuned to the CS page only.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseChecksheet } from "../src/lib/checksheet/parseChecksheet";
import { show } from "../src/lib/requirements/schema";

const html = readFileSync(new URL("../samples/checksheet-scm-2025.html", import.meta.url), "utf8");
const sheet = parseChecksheet(html);
const shows = sheet.requirements.map((r) => show(r.rule));

describe("parseChecksheet (Supply Chain Management BS, catalog 2025)", () => {
  it("reads the header, including a decimal upper-division minimum", () => {
    expect([sheet.plan, sheet.catalogYear, sheet.college]).toEqual(["BASCMBS", 2025, "CBA"]);
    expect(sheet.totalCredits).toBe(120);
    expect(sheet.upperDivisionCredits).toBe(50.5); // was read as 5 before the fix
  });

  it("finds 33 rows worth 89 credits, with quarter-credit WPC courses", () => {
    expect(sheet.requirements).toHaveLength(33);
    expect(sheet.requirements.reduce((n, r) => n + (r.credits ?? 0), 0)).toBe(89);
    expect(sheet.requirements.find((r) => show(r.rule) === "WPC 148")?.credits).toBe(0.25);
  });

  it("reads 'PSY Elective AND (SOBE)' as ONE course: a PSY course that carries SOBE", () => {
    expect(shows).toContain("filter:PSY [SOBE]");
    expect(shows).toContain("filter:SOC [SOBE]");
    const psy = sheet.requirements.find((r) => show(r.rule) === "filter:PSY [SOBE]")!;
    expect(psy.credits).toBe(3);
  });

  it("puts GCSI on the International Business list instead of adding a second course", () => {
    const ib = sheet.requirements.find((r) => r.rule?.type === "courseList")!;
    expect(show(ib.rule)).toBe("list:Upper Division International Business Course [GCSI]");
    if (ib.rule?.type !== "courseList") throw new Error("expected a list");
    expect(ib.rule.areas[0].options.map(show)).toEqual(["AGB 302", "ECN 306", "MGT 302", "MKT 425", "SCM 463"]);
  });

  it("drops the GS tag from course titles", () => {
    const scm = sheet.requirements.find((r) => show(r.rule) === "SCM 300")!;
    if (scm.rule?.type !== "course") throw new Error("expected a course");
    expect(scm.rule.course.title).toBe("Global Supply Operations");
  });

  it("keeps the transfer-student rules as notes", () => {
    const career = sheet.requirements.find((r) => show(r.rule) === "WPC 248 | WPC 347")!;
    expect(career.notes[0]).toMatch(/New transfer students will take WPC 347/);
  });

  it("has nothing left as free text", () => {
    expect(sheet.requirements.filter((r) => r.needsReview)).toEqual([]);
  });
});
