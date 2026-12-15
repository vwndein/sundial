// Parse an ASU "Curriculum Checksheet" page (degrees.asu.edu/checksheet/...) into requirement trees.
// CLI: npm run parse:checksheet -- samples/checksheet-cs-2025.html
import * as cheerio from "cheerio";
import type { Element } from "domhandler";

// ---------- Output types (shared requirement-tree format) ----------
export type Course = { subject: string; catalogNbr: string; title: string };
export type Node =
  | { type: "course"; course: Course }
  | { type: "allOf"; args: Node[] }
  | { type: "oneOf"; args: Node[] }
  | { type: "courseList"; name: string; areas: { area: string | null; options: Node[] }[] }
  | { type: "text"; text: string }; // rule the parser does not understand -> "ask advisor"

export type Requirement = {
  group: string;
  rule: Node | null;
  minGrade: string | null;
  credits: number | null;
  notes: string[];
  rawText: string;
};

export type Checksheet = {
  totalCredits: number | null;
  upperDivisionCredits: number | null;
  requirements: Requirement[];
  infoRows: { group: string | null; text: string }[]; // rows with no rule (notices, GPA checks, notes)
};

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

function courseFromLink($: cheerio.CheerioAPI, a: Element): Course {
  // Read subject/number from the href query string, not from the visible text.
  const href = $(a).attr("href") ?? "";
  const q = new URL(href, "https://catalog.apps.asu.edu").searchParams;
  const subject = q.get("subject") ?? "";
  const catalogNbr = q.get("catalogNbr") ?? "";
  const title = clean($(a).text()).replace(new RegExp(`^${subject}\\s+${catalogNbr}\\s*`), "");
  return { subject, catalogNbr, title };
}

// Items joined by connectors. The page breaks the line (<br/>) before every OR,
// so AND binds tighter than OR:  A AND B OR C OR D AND E  ==  (A&B) | C | (D&E)
function combine(items: Node[], ops: ("AND" | "OR")[]): Node | null {
  if (items.length === 0) return null;
  const orGroups: Node[][] = [[items[0]]];
  ops.forEach((op, i) => {
    const next = items[i + 1];
    if (!next) return;
    if (op === "AND") orGroups[orGroups.length - 1].push(next);
    else orGroups.push([next]);
  });
  const ands = orGroups.map((g) => (g.length === 1 ? g[0] : { type: "allOf" as const, args: g }));
  return ands.length === 1 ? ands[0] : { type: "oneOf", args: ands };
}

function parseCourseList($: cheerio.CheerioAPI, name: string, content: Element): Node {
  // Each .courseListRow is one alternative. A row can hold "CHM 107 AND CHM 108" (lecture + lab);
  // a row holding only <strong>Area:</strong> starts a new subject area.
  const areas: { area: string | null; options: Node[] }[] = [];
  let current: { area: string | null; options: Node[] } = { area: null, options: [] };
  const flush = () => {
    if (current.options.length === 0) return;
    const seen = new Set<string>(); // the CS 2025 page lists AST 112 twice
    current.options = current.options.filter((o) => {
      const k = JSON.stringify(o);
      return seen.has(k) ? false : (seen.add(k), true);
    });
    areas.push(current);
  };
  $(content)
    .children(".courseListRow")
    .each((_, row) => {
      const hasLink = $(row).find("a.ttCourse").length > 0;
      const heading = $(row).find("strong").first();
      if (heading.length && !hasLink) {
        flush();
        current = { area: clean(heading.text()).replace(/:$/, ""), options: [] };
        return;
      }
      const items: Node[] = [];
      const ops: ("AND" | "OR")[] = [];
      $(row)
        .find("a.ttCourse, span.connector")
        .each((_, el) => {
          if ($(el).is("a.ttCourse")) {
            if (items.length > ops.length) ops.push("OR");
            items.push({ type: "course", course: courseFromLink($, el) });
          } else {
            const op = clean($(el).text()).toUpperCase();
            if (op === "AND" || op === "OR") ops.push(op);
          }
        });
      const node = combine(items, ops);
      if (node) current.options.push(node);
    });
  flush();
  return { type: "courseList", name, areas };
}

function parseRuleCell($: cheerio.CheerioAPI, td: Element): { rule: Node | null; notes: string[] } {
  const items: Node[] = [];
  const ops: ("AND" | "OR")[] = [];
  const notes: string[] = [];
  const texts: string[] = [];
  const pushItem = (n: Node) => {
    if (items.length > ops.length) ops.push("OR"); // two items with no connector: treat as alternatives
    items.push(n);
  };
  $(td)
    .children()
    .each((_, el) => {
      const $el = $(el);
      if ($el.is("a.ttCourse")) pushItem({ type: "course", course: courseFromLink($, el) });
      else if ($el.is("span.connector-container")) {
        const op = clean($el.find("span.connector").text()).toUpperCase();
        const btn = $el.find("button.toggle-btn");
        if (op === "AND" || op === "OR") ops.push(op);
        else if (btn.length) {
          const id = /toggleCourses\('([^']+)'/.exec(btn.attr("onclick") ?? "")?.[1];
          const content = id ? $(`[id="${id}"]`).get(0) : undefined;
          if (content) pushItem(parseCourseList($, clean(btn.text()), content));
        }
      } else if ($el.is("div.px-1")) notes.push(clean($el.text()));
      else if ($el.is("div.mobile-view, div.courseListContent, br")) {
        /* mobile view repeats grade/credits; list content handled via its button */
      } else if (clean($el.text())) texts.push(clean($el.text()));
    });
  // Loose text directly inside the cell (e.g. "400-Level CSE Elective").
  const ownText = clean(
    $(td)
      .contents()
      .filter((_, n) => n.type === "text")
      .text(),
  );
  if (ownText) texts.unshift(ownText);
  let rule = combine(items, ops);
  if (!rule && texts.length) rule = { type: "text", text: texts.join(" ") };
  return { rule, notes };
}

export function parseChecksheet(html: string): Checksheet {
  const $ = cheerio.load(html);
  const creditText = clean($(".row.credit").text());
  const total = /(\d+)\s*minimum credit hours/i.exec(creditText)?.[1];
  const upper = /(\d+)\s*Upper division/i.exec(creditText)?.[1];

  const requirements: Requirement[] = [];
  const infoRows: Checksheet["infoRows"] = [];
  let group: string | null = null;

  // Cheerio returns a comma selector in document order, so headings and rows interleave correctly.
  $("tr.subsection-header, .section-name, tr.checksheet-requirement").each((_, tr) => {
    const $tr = $(tr);
    if ($tr.hasClass("subsection-header")) {
      group = clean($tr.find(".subsection-name").text());
      return;
    }
    if ($tr.hasClass("section-name")) {
      group = clean($tr.text()).replace(/:$/, "");
      return;
    }
    const tds = $tr.children("td").toArray();
    const rawText = clean($(tds[0]).find(".desktop-view, .mobile-view").remove().end().text());
    const minGrade = clean($(tds[1] ?? "").text()) || null;
    const creditsTxt = clean($(tds[2] ?? "").text());
    const credits = creditsTxt ? Number(creditsTxt.replace(/[^\d.]/g, "")) : null;
    const { rule, notes } = parseRuleCell($, tds[0]);
    // A row with no course and no credits is a notice ("Check: Minimum 2.00 Major GPA").
    if (credits === null && (rule === null || rule.type === "text")) {
      infoRows.push({ group, text: rawText });
      return;
    }
    requirements.push({ group: group ?? "(none)", rule, minGrade, credits, notes, rawText });
  });

  return {
    totalCredits: total ? Number(total) : null,
    upperDivisionCredits: upper ? Number(upper) : null,
    requirements,
    infoRows,
  };
}
