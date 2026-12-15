// Where the list of majors and each major's college code come from.
//
// - Majors: degrees.asu.edu/sitemap.xml, which lists every program page, e.g.
//     https://degrees.asu.edu/bachelors/major/ASU00/BASCMBS/supply-chain-management
//   The bachelors search page has no JSON API (checked in DevTools, Dec 14, 2026); the sitemap is
//   published for crawlers, so it is the stable, intended way to read the list.
// - College code: the checksheet URL needs it (/checksheet/2025/CBA/BASCMBS/null) and the sitemap does
//   not have it. The major page links to its checksheet, so we read it from that link.

export type ProgramRef = { campus: string; plan: string; slug: string };

// Plan codes: ESCSEBS, BASCMBS ... (letters and digits).
const MAJOR_PATH = /\/bachelors\/major\/([A-Z0-9]+)\/([A-Z0-9]+)\/([a-z0-9-]+)/;

export function parseSitemap(xml: string): ProgramRef[] {
  const seen = new Map<string, ProgramRef>();
  for (const m of xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)) {
    const hit = MAJOR_PATH.exec(m[1]);
    if (!hit) continue; // minors, graduate programs, other pages
    const [, campus, plan, slug] = hit;
    if (!seen.has(plan)) seen.set(plan, { campus, plan, slug });
  }
  return [...seen.values()].sort((a, b) => a.plan.localeCompare(b.plan));
}

// Find "/checksheet/2026/CBA/BASCMBS" in a major page. The year in that link is the newest catalog
// the page offers; the college code is what we need.
export function collegeFromMajorPage(html: string, plan: string): { college: string; year: number } | null {
  const re = new RegExp(`/checksheet/(\\d{4})/([A-Z0-9]+)/${plan}\\b`, "g");
  let best: { college: string; year: number } | null = null;
  for (const m of html.matchAll(re)) {
    const year = Number(m[1]);
    if (!best || year > best.year) best = { college: m[2], year };
  }
  return best;
}

export const checksheetPath = (year: number, college: string, plan: string) =>
  `/checksheet/${year}/${college}/${plan}/null`;

export const majorPath = (p: ProgramRef) => `/bachelors/major/${p.campus}/${p.plan}/${p.slug}`;
