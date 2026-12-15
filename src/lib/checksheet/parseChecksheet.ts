// Parse an ASU "Curriculum Checksheet" page (degrees.asu.edu/checksheet/...) into requirement trees.
// CLI: npm run parse:checksheet -- samples/checksheet-cs-2025.html
import * as cheerio from "cheerio";
import type { Element } from "domhandler";

import { checksheetSchema, hasText, type Checksheet, type Course, type CourseFilter, type Node, type Requirement } from "../requirements/schema";

export type { Checksheet, Course, CourseFilter, Node, Requirement };

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

function courseFromLink($: cheerio.CheerioAPI, a: Element): Course {
  // Read subject/number from the href query string, not from the visible text.
  const href = $(a).attr("href") ?? "";
  const q = new URL(href, "https://catalog.apps.asu.edu").searchParams;
  const subject = q.get("subject") ?? "";
  const catalogNbr = q.get("catalogNbr") ?? "";
  const title = clean($(a).text())
    .replace(new RegExp(`^${subject}\\s+${catalogNbr}\\s*`), "")
    .replace(GS_TAG, ""); // "Global Supply Operations (SUST)": the tag is a GS designation, not part of the title
  return { subject, catalogNbr, title };
}

const GS_TAG = /\s*\(([A-Z]{4})\)$/;

// "<span>400-Level </span><a class="elective" href="...?subject=CSE&level=400-499">CSE Elective</a>"
function filterFromElective($: cheerio.CheerioAPI, a: Element, prefix: string): CourseFilter {
  const href = $(a).attr("href") ?? "";
  const q = new URL(href, "https://catalog.apps.asu.edu").searchParams;
  const label = clean(`${prefix} ${$(a).text()}`);
  const f: CourseFilter = { type: "courseFilter", label };
  const subject = q.get("subject");
  if (subject) f.subjects = [subject];
  Object.assign(f, levelsFrom(q.get("level") ?? label));
  return f;
}

function levelsFrom(s: string): { minLevel?: number; maxLevel?: number } {
  const range = /(\d)\d\d\s*-\s*(\d)\d\d/.exec(s);
  if (range) return { minLevel: Number(range[1]) * 100, maxLevel: Number(range[2]) * 100 + 99 };
  const one = /(\d)00-Level/i.exec(s);
  if (one) return { minLevel: Number(one[1]) * 100, maxLevel: Number(one[1]) * 100 + 99 };
  if (/upper[- ]division/i.test(s)) return { minLevel: 300 };
  return {};
}

// Loose text in a rule cell: a General Studies designation, a level elective, or something else.
type Item = Node | { type: "gsMark"; gs: string; label: string };
function classifyText(t: string): Item {
  const gs = GS_TAG.exec(t);
  if (gs) return { type: "gsMark", gs: gs[1], label: t };
  const lvl = /^(\d)00-Level ([A-Z]{3}) Elective$/i.exec(t);
  if (lvl) return { type: "courseFilter", label: t, subjects: [lvl[2].toUpperCase()], ...levelsFrom(t) };
  return { type: "text", text: t };
}

// "PSY Elective AND Social and Behavioral Sciences (SOBE)" is ONE 3-credit course: a PSY course that
// also carries SOBE. So a GS designation joined by AND narrows its neighbour instead of adding a course.
function attachGs(items: Item[], ops: ("AND" | "OR")[]): { items: Node[]; ops: ("AND" | "OR")[] } {
  const outItems: Node[] = [];
  const outOps: ("AND" | "OR")[] = [];
  items.forEach((it, i) => {
    if (it.type !== "gsMark") {
      if (outItems.length) outOps.push(ops[i - 1] ?? "OR");
      outItems.push(it);
      return;
    }
    const prev = outItems[outItems.length - 1];
    if (i > 0 && ops[i - 1] === "AND" && prev && (prev.type === "courseList" || prev.type === "courseFilter")) {
      prev.gs = it.gs;
      return;
    }
    // A designation on its own: any course that carries it.
    if (outItems.length) outOps.push(ops[i - 1] ?? "OR");
    outItems.push({ type: "courseFilter", label: it.label, gs: it.gs });
  });
  return { items: outItems, ops: outOps };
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
  const items: Item[] = [];
  const ops: ("AND" | "OR")[] = [];
  const notes: string[] = [];
  const texts: string[] = [];
  let prefix = ""; // "<span>400-Level </span>" right before an elective link
  const pushItem = (n: Item) => {
    if (items.length > ops.length) ops.push("OR"); // two items with no connector: treat as alternatives
    items.push(n);
  };
  // Walk text nodes too, in document order: "PSY Elective AND (SOBE)" has the SOBE part as bare text.
  $(td)
    .contents()
    .each((_, el) => {
      if (el.type === "comment") return;
      if (el.type === "text") {
        const t = clean($(el).text());
        if (!t) return;
        const item = classifyText(t);
        if (item.type === "text") texts.push(t);
        else pushItem(item);
        return;
      }
      if (el.type !== "tag") return;
      const $el = $(el);
      if ($el.is("a.ttCourse")) pushItem({ type: "course", course: courseFromLink($, el) });
      else if ($el.is("a.elective")) {
        pushItem(filterFromElective($, el, prefix));
        prefix = "";
      } else if ($el.is("span.connector-container")) {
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
      } else if ($el.is("span") && clean($el.text())) prefix = clean($el.text());
      else if (clean($el.text())) texts.push(clean($el.text()));
    });
  if (prefix) texts.push(prefix);
  const joined = attachGs(items, ops);
  let rule = combine(joined.items, joined.ops);
  if (!rule && texts.length) rule = { type: "text", text: texts.join(" ") };
  return { rule, notes };
}

export function parseChecksheet(html: string): Checksheet {
  const $ = cheerio.load(html);
  const creditText = clean($(".row.credit").text());
  const total = /(\d+)\s*minimum credit hours/i.exec(creditText)?.[1];
  const upper = /(\d+(?:\.\d+)?)\s*Upper division/i.exec(creditText)?.[1]; // SCM: 50.5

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
    requirements.push({ group: group ?? "(none)", rule, minGrade, credits, notes, rawText, needsReview: hasText(rule) });
  });

  const pageText = clean($("body").text());
  const collegeRel = $('a[rel*="type=college"]').first().attr("rel") ?? "";
  const sheet: Checksheet = {
    plan: /Plan Code:\s*([A-Z0-9]+)/.exec(pageText)?.[1] ?? null,
    catalogYear: Number(/Catalog Year:\s*(\d{4})/.exec(pageText)?.[1]) || null,
    college: /[?&]id=([A-Z0-9]+)/.exec(collegeRel)?.[1] ?? null,
    title: clean($(".t1Div h2").first().text()) || null,
    totalCredits: total ? Number(total) : null,
    upperDivisionCredits: upper ? Number(upper) : null,
    requirements,
    infoRows,
  };
  return checksheetSchema.parse(sheet); // fail loudly if the page changed shape
}
