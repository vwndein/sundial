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

// A real request is a few KB. The cap also keeps oversized input away from the validator.
const MAX_BYTES = 100_000;

export async function POST(req: Request) {
  const text = await req.text();
  if (text.length > MAX_BYTES) return NextResponse.json({ error: "Request too large" }, { status: 413 });
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* reported as invalid below */
  }
  const parsed = body.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: "Invalid request", issues: parsed.error.issues.slice(0, 5) }, { status: 400 });
  try {
    return NextResponse.json(await runPlan(parsed.data));
  } catch (e) {
    console.error(e);
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg.slice(0, 300) }, { status: 500 });
  }
}
