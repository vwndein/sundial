// GET /api/programs: bachelor's majors from the sitemap (Step 3), with a "verified" flag for majors whose
// requirements were checked against DARS by hand.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { titleFromSlug } from "@/lib/server/programs";

export const dynamic = "force-dynamic";

export async function GET() {
  let verified: string[] = [];
  try {
    verified = readdirSync(join(process.cwd(), "data/requirements")).filter((f) => f.endsWith(".json"));
  } catch {
    /* no verified files deployed */
  }
  const rows = (await db.program.findMany({ orderBy: { plan: "asc" } })) as { plan: string; slug: string; title: string | null }[];
  const programs = rows
    .filter((p) => !/^\d/.test(p.plan)) // "9HOHONALL" (Honors College) and similar are not majors
    .map((p) => ({
      plan: p.plan,
      title: p.title ?? titleFromSlug(p.slug),
      verifiedYears: verified.filter((f) => f.startsWith(`${p.plan}-`)).map((f) => Number(f.slice(p.plan.length + 1, -5))),
    }))
    .sort((a, b) => a.title.localeCompare(b.title));
  return NextResponse.json({ programs }, { headers: { "Cache-Control": "public, max-age=3600" } });
}
