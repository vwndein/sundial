// Top bar: "Sign in to save" or the student's name + "Sign out". Hidden when no provider is configured.
import { auth, providerIds, signIn, signOut } from "@/auth";

export default async function AuthButton() {
  if (!providerIds.length) return null;
  let name: string | null = null;
  let signedIn = false;
  try {
    const s = await auth();
    signedIn = Boolean(s?.user);
    name = s?.user?.name ?? s?.user?.email ?? null;
  } catch (e) {
    console.error("auth()", e);
  }
  if (signedIn)
    return (
      <form className="row small-text" action={async () => { "use server"; await signOut({ redirectTo: "/" }); }}>
        <span className="muted">{name ?? "Signed in"}</span>
        <button className="small">Sign out</button>
      </form>
    );
  return (
    <form action={async () => { "use server"; await signIn(providerIds.length === 1 ? providerIds[0] : undefined); }}>
      <button className="small">Sign in to save</button>
    </form>
  );
}
