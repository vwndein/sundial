// DELETE /api/account: removes the student's account, sign-ins and every saved plan (cascade).
import { NextResponse } from "next/server";
import { currentUserId } from "@/auth";
import { db } from "@/lib/server/db";

export const dynamic = "force-dynamic";

export async function DELETE() {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  await db.user.delete({ where: { id: userId } });
  return NextResponse.json({ ok: true });
}
