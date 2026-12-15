import { describe, expect, it } from "vitest";
import { checksheetPath, collegeFromMajorPage, parseSitemap } from "../src/lib/programs/programs";

describe("parseSitemap", () => {
  it("keeps bachelor's majors only, once each", () => {
    const xml = `<urlset>
      <url><loc>https://degrees.asu.edu/bachelors/major/ASU00/ESCSEBS/computer-science</loc></url>
      <url><loc> https://degrees.asu.edu/bachelors/major/ASU00/BASCMBS/supply-chain-management </loc></url>
      <url><loc>https://degrees.asu.edu/bachelors/major/ASU00/ESCSEBS/computer-science</loc></url>
      <url><loc>https://degrees.asu.edu/minors/major/ASU00/LAHSTMIN/history</loc></url>
      <url><loc>https://degrees.asu.edu/masters-phd/major/ASU00/ESCSEMS/computer-science</loc></url>
    </urlset>`;
    expect(parseSitemap(xml)).toEqual([
      { campus: "ASU00", plan: "BASCMBS", slug: "supply-chain-management" },
      { campus: "ASU00", plan: "ESCSEBS", slug: "computer-science" },
    ]);
  });
});

describe("collegeFromMajorPage", () => {
  it("reads the college code from the checksheet link, newest year first", () => {
    const html = `<a href="/checksheet/2025/CBA/BASCMBS/null">2025</a> <a href="https://degrees.asu.edu/checksheet/2026/CBA/BASCMBS/null">2026</a>`;
    expect(collegeFromMajorPage(html, "BASCMBS")).toEqual({ college: "CBA", year: 2026 });
  });
  it("ignores other plans and returns null when there is no link", () => {
    expect(collegeFromMajorPage(`<a href="/checksheet/2026/CBA/BAACCBS/null">x</a>`, "BASCMBS")).toBeNull();
  });
  it("builds the checksheet path", () => {
    expect(checksheetPath(2025, "CES", "ESCSEBS")).toBe("/checksheet/2025/CES/ESCSEBS/null");
  });
});
