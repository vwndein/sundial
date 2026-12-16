// PATCH /api/profile ← { campus?, catalogYear? }: the signed-in student's defaults.
import { NextResponse } from "next/server";
import { currentUserId } from "@/auth";
import { db } from "@/lib/server/db";
import { profilePatch } from "@/lib/server/schemas";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request) {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const text = await req.text();
  if (text.length > 2_000) return NextResponse.json({ error: "Request too large" }, { status: 413 });
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* reported as invalid below */
  }
  const parsed = profilePatch.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: "Invalid request", issues: parsed.error.issues.slice(0, 5) }, { status: 400 });
  const u = await db.user.update({ where: { id: userId }, data: parsed.data, select: { campus: true, catalogYear: true } });
  return NextResponse.json(u);
}
