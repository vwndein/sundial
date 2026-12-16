// The signed-in student's saved plan for one (major, catalog year).
// GET → { data, updatedAt } (data null if nothing saved), PUT ← the planner page's state, DELETE removes it,
// PATCH ← { year } moves it to another catalog year (refused if a plan for that year exists).
import { NextResponse } from "next/server";
import { currentUserId } from "@/auth";
import { db } from "@/lib/server/db";
import { planKey, saved } from "@/lib/server/schemas";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ plan: string; year: string }> };

async function who(ctx: Ctx) {
  const userId = await currentUserId();
  const key = planKey.safeParse(await ctx.params);
  if (!userId) return { error: NextResponse.json({ error: "Sign in to save to your account." }, { status: 401 }) };
  if (!key.success) return { error: NextResponse.json({ error: "Unknown plan" }, { status: 400 }) };
  return { userId, ...key.data };
}

export async function GET(_req: Request, ctx: Ctx) {
  const w = await who(ctx);
  if ("error" in w) return w.error;
  const row = await db.savedPlan.findUnique({ where: { userId_plan_year: { userId: w.userId, plan: w.plan, year: w.year } } });
  return NextResponse.json({ data: row?.data ?? null, updatedAt: row?.updatedAt ?? null });
}

export async function PUT(req: Request, ctx: Ctx) {
  const w = await who(ctx);
  if ("error" in w) return w.error;
  const text = await req.text();
  if (text.length > 100_000) return NextResponse.json({ error: "Too large" }, { status: 413 });
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* handled below */
  }
  const parsed = saved.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: "Invalid data", issues: parsed.error.issues.slice(0, 5) }, { status: 400 });
  const where = { userId_plan_year: { userId: w.userId, plan: w.plan, year: w.year } };
  const row = await db.savedPlan.upsert({
    where,
    create: { userId: w.userId, plan: w.plan, year: w.year, data: parsed.data },
    update: { data: parsed.data },
  });
  return NextResponse.json({ updatedAt: row.updatedAt });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const w = await who(ctx);
  if ("error" in w) return w.error;
  await db.savedPlan.deleteMany({ where: { userId: w.userId, plan: w.plan, year: w.year } });
  return NextResponse.json({ ok: true });
}

export async function PATCH(req: Request, ctx: Ctx) {
  const w = await who(ctx);
  if ("error" in w) return w.error;
  const to = planKey.shape.year.safeParse((await req.json().catch(() => null))?.year);
  if (!to.success) return NextResponse.json({ error: "Invalid year" }, { status: 400 });
  const taken = await db.savedPlan.findUnique({ where: { userId_plan_year: { userId: w.userId, plan: w.plan, year: to.data } } });
  if (taken) return NextResponse.json({ error: `You already have a ${to.data} plan for this major.` }, { status: 409 });
  const moved = await db.savedPlan.updateMany({ where: { userId: w.userId, plan: w.plan, year: w.year }, data: { year: to.data } });
  if (!moved.count) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true, year: to.data });
}
