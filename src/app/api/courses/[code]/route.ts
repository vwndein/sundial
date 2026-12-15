// GET /api/courses/CSE%20340: detail panel (prerequisites in words, when it is usually offered).
import { NextResponse } from "next/server";
import { describePrereq } from "@/lib/prereqs/describe";
import { getCatalog } from "@/lib/server/catalog";
import { db } from "@/lib/server/db";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ code: string }> }) {
  const code = decodeURIComponent((await ctx.params).code).toUpperCase();
  const c = (await getCatalog(db)).get(code);
  if (!c) return NextResponse.json({ error: "Unknown course" }, { status: 404 });
  const [subject, catalogNbr] = code.split(" ");
  const row = (await db.course.findUnique({ where: { subject_catalogNbr: { subject, catalogNbr } }, select: { enrollReq: true } })) as {
    enrollReq: string | null;
  } | null;
  return NextResponse.json({
    code: c.code,
    title: c.title,
    units: c.units,
    gsGold: c.gsGold,
    prereqText: row?.enrollReq ?? null,
    prereqReadable: c.prereq ? describePrereq(c.prereq.requires) : null,
    prereqStatus: c.prereqStatus,
    ambiguous: c.prereq?.ambiguous ? c.prereq.ambiguityReason : null,
    creditOnlyOne: c.prereq?.creditOnlyOne ?? [],
    offering: c.offering,
    catalogUrl: `https://catalog.apps.asu.edu/catalog/courses/courselist?subject=${subject}&catalogNbr=${catalogNbr}`,
  });
}
