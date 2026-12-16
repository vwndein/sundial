// Auth.js: sign-in only so a student can keep their plan across devices.
// Providers turn on when their keys are in .env (AUTH_GITHUB_ID, AUTH_GOOGLE_ID). With none, the app has no sign-in
// and everything stays in the browser, as before.
import NextAuth from "next-auth";
import { unstable_rethrow } from "next/navigation";
import type { Adapter } from "next-auth/adapters";
import GitHub from "next-auth/providers/github";
import Google from "next-auth/providers/google";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { db } from "@/lib/server/db";

export const providerIds = [
  ...(process.env.AUTH_GITHUB_ID ? (["github"] as const) : []),
  ...(process.env.AUTH_GOOGLE_ID ? (["google"] as const) : []),
];

// Sundial never calls GitHub or Google on the student's behalf, so their access tokens are not stored.
const base = PrismaAdapter(db) as Adapter;
const adapter: Adapter = {
  ...base,
  linkAccount: (account) =>
    base.linkAccount!({ ...account, access_token: undefined, refresh_token: undefined, id_token: undefined, expires_at: undefined }),
};

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter,
  providers: [...(process.env.AUTH_GITHUB_ID ? [GitHub] : []), ...(process.env.AUTH_GOOGLE_ID ? [Google] : [])],
  session: { strategy: "database" },
});

// The signed-in user's id, or null. A database outage reads as signed out instead of breaking the page.
export async function currentUserId(): Promise<string | null> {
  if (!providerIds.length) return null;
  try {
    return (await auth())?.user?.id ?? null;
  } catch (e) {
    unstable_rethrow(e); // Next's own "this page is dynamic" signal, not an error
    console.error("auth()", e);
    return null;
  }
}

// The signed-in user with their profile fields, or null.
export async function currentUser() {
  const id = await currentUserId();
  if (!id) return null;
  return db.user.findUnique({ where: { id }, select: { id: true, name: true, email: true, image: true, campus: true, catalogYear: true } });
}
