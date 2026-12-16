// POST /api/plan: audit + term-by-term plan for the courses the student entered.
// Nothing is stored here. Saving to an account is /api/saved.
import { NextResponse } from "next/server";
import { z } from "zod";
import { runPlan } from "@/lib/server/planService";
import { attempt, campus, planKey, planOptions } from "@/lib/server/schemas";

export const dynamic = "force-dynamic";

const body = z.object({
  plan: planKey.shape.plan,
  year: z.number().int().min(2020).max(2030),
  attempts: z.array(attempt).max(120),
  campus: campus.optional(),
  options: planOptions.default({}),
});

export async function POST(req: Request) {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request", issues: parsed.error.issues.slice(0, 5) }, { status: 400 });
  try {
    return NextResponse.json(await runPlan(parsed.data));
  } catch (e) {
    console.error(e);
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg.slice(0, 300) }, { status: 500 });
  }
}
