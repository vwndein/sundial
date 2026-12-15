// GET /api/courses?q=cse 3: course search for "add a course" (code prefix or words in the title).
// Optional limits for a requirement: gs=HUAD, subjects=CSE, minLevel=400, maxLevel=499, exclude=CSE 485,CSE 486.
// With limits, an empty q lists the first 20 matching courses (lowest numbers first).
import { NextResponse } from "next/server";
import { getCatalog } from "@/lib/server/catalog";
import { db } from "@/lib/server/db";
import { level, subjectOf } from "@/lib/planner/model";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const q = (sp.get("q") ?? "").trim().toUpperCase().replace(/\s+/g, " ");
  const gs = sp.get("gs");
  const subjects = sp.get("subjects")?.split(",").filter(Boolean);
  const minLevel = Number(sp.get("minLevel")) || 0;
  const maxLevel = Number(sp.get("maxLevel")) || 999;
  const exclude = new Set(sp.get("exclude")?.split(",") ?? []);
  const limited = !!(gs || subjects?.length || sp.get("minLevel"));
  if (q.length < 2 && !limited) return NextResponse.json({ courses: [] });

  const catalog = await getCatalog(db);
  const compact = q.replace(/^([A-Z]{2,4})(\d)/, "$1 $2"); // "CSE310" -> "CSE 310"
  const hits: { code: string; title: string; units: number; gsGold: string[] }[] = [];
  for (const c of catalog.values()) {
    if (gs && !c.gsGold.includes(gs)) continue;
    if (subjects?.length && !subjects.includes(subjectOf(c.code))) continue;
    const lv = level(c.code);
    if (lv < minLevel || lv > maxLevel || exclude.has(c.code)) continue;
    if (q && !c.code.startsWith(compact) && !c.title.toUpperCase().includes(q)) continue;
    hits.push({ code: c.code, title: c.title, units: c.units, gsGold: c.gsGold });
  }
  hits.sort((a, b) => level(a.code) - level(b.code) || a.code.localeCompare(b.code));
  return NextResponse.json({ courses: hits.slice(0, 25), total: hits.length });
}
