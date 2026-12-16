// PATCH /api/profile ← { campus?, catalogYear? }: the signed-in student's defaults.
import { NextResponse } from "next/server";
import { currentUserId } from "@/auth";
import { db } from "@/lib/server/db";
import { profilePatch } from "@/lib/server/schemas";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request) {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const parsed = profilePatch.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request", issues: parsed.error.issues.slice(0, 5) }, { status: 400 });
  const u = await db.user.update({ where: { id: userId }, data: parsed.data, select: { campus: true, catalogYear: true } });
  return NextResponse.json(u);
}
