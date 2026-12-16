// Top-right corner: the student's avatar with a small menu when signed in, "Sign in" otherwise.
// Hidden when no sign-in provider is configured.
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { auth, providerIds, signIn, signOut } from "@/auth";
import Avatar from "./Avatar";
import MenuDetails from "./MenuDetails";

export default async function UserMenu() {
  if (!providerIds.length) return null;
  let user: { name?: string | null; email?: string | null; image?: string | null } | null = null;
  try {
    user = (await auth())?.user ?? null;
  } catch (e) {
    unstable_rethrow(e); // Next's own "this page is dynamic" signal, not an error
    console.error("auth()", e);
  }
  if (!user)
    return (
      <form action={async () => { "use server"; await signIn(providerIds[0], { redirectTo: "/" }); }}>
        <button className="small">Sign in</button>
      </form>
    );
  return (
    <MenuDetails className="user-menu">
      <summary aria-label="Your account">
        <Avatar name={user.name ?? user.email} image={user.image} size={32} />
      </summary>
      <div className="user-menu-panel card">
        <div className="small-text">
          <b>{user.name ?? "Signed in"}</b>
          {user.email && <div className="muted">{user.email}</div>}
        </div>
        <Link href="/profile">Profile &amp; saved roadmaps</Link>
        <Link href="/start">Plan another major</Link>
        <form action={async () => { "use server"; await signOut({ redirectTo: "/" }); }}>
          <button className="small">Sign out</button>
        </form>
      </div>
    </MenuDetails>
  );
}
