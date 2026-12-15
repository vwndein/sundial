// POST /api/plan: audit + term-by-term plan for the courses the student entered.
// Nothing is stored here: the student's courses live in their browser until they sign in (Step 6b).
import { NextResponse } from "next/server";
import { z } from "zod";
import { runPlan } from "@/lib/server/planService";

export const dynamic = "force-dynamic";

const code = z.string().regex(/^[A-Z]{2,4} \d{3}[A-Z]?(-[A-Z]+)?$/);
const body = z.object({
  plan: z.string().regex(/^[A-Z0-9]{4,12}$/),
  year: z.number().int().min(2020).max(2030),
  attempts: z
    .array(
      z.object({
        code,
        status: z.enum(["passed", "inProgress", "failed"]),
        grade: z.string().max(3).nullable().optional(),
        term: z.string().regex(/^\d{4}$/).optional(),
        gs: z.array(z.string().regex(/^[A-Z]{4}$/)).max(4).optional(),
      }),
    )
    .max(120),
  options: z
    .object({
      startTerm: z.string().regex(/^2\d\d[147]$/).optional(),
      maxCredits: z.number().int().min(6).max(19).optional(), // above 19 only per term, with approval
      maxCreditsByTerm: z.record(z.string().regex(/^2\d\d[147]$/), z.number().int().min(6).max(24)).optional(),
      pin: z.record(z.string().max(20), z.string().regex(/^2\d\d[147]$/)).optional(),
      includeSummer: z.boolean().optional(),
      notBefore: z.record(code, z.string().regex(/^2\d\d[147]$/)).optional(),
      retake: z.array(code).max(10).optional(),
      prefer: z.record(z.string(), z.array(code).max(10)).optional(),
      avoid: z.array(code).max(50).optional(),
    })
    .default({}),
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
