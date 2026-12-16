// Welcome page. Signed out: what Sundial does + sign up / sign in / continue without an account.
// Signed in: pick up the most recent saved roadmap.
import Link from "next/link";
import { currentUser, providerIds, signIn } from "@/auth";
import { db } from "@/lib/server/db";
import { titleFromSlug } from "@/lib/server/programs";
import Logo from "./Logo";

export const dynamic = "force-dynamic";

// "joseph smith" → "Joseph": Google names come as the person typed them.
const firstName = (name: string | null | undefined) => {
  const w = (name ?? "").trim().split(/\s+/)[0] ?? "";
  return w ? w.charAt(0).toUpperCase() + w.slice(1) : "";
};
const yearLabel = (y: number) => `${y}–${String(y + 1).slice(2)}`;

export default async function Welcome() {
  const user = await currentUser().catch(() => null);
  const latest = user ? await db.savedPlan.findFirst({ where: { userId: user.id }, orderBy: { updatedAt: "desc" } }) : null;
  const program = latest ? await db.program.findUnique({ where: { plan: latest.plan } }) : null;
  const google = async () => {
    "use server";
    await signIn(providerIds[0], { redirectTo: "/" });
  };

  return (
    <main className="welcome-page">
      <div className="welcome">
      <section className="welcome-hero">
        <Logo size={64} />
        <span className="tag">For Arizona State University students · unofficial</span>
        <h1>{user ? `Welcome back${firstName(user.name) ? `, ${firstName(user.name)}` : ""}.` : "Welcome to Sundial."}</h1>
        <p className="lead">
          Which courses, which term, until you graduate. Sundial lays out every term for you, then lets you try what-ifs:
          a heavier term, a summer, a retake.
        </p>
        <p className="muted small-text coming-soon">
          Bachelor’s majors for now. Minors, certificates and graduate degrees (master’s, PhD) are coming soon.
        </p>
      </section>

      <aside className="card stack welcome-card">
        {user ? (
          <>
            {latest ? (
              <>
                <h2 style={{ margin: 0 }}>Continue where you left off</h2>
                <div>
                  <b>{program?.title ?? (program ? titleFromSlug(program.slug) : latest.plan)}</b>
                  <div className="muted small-text">Catalog {yearLabel(latest.year)} · saved {latest.updatedAt.toLocaleDateString("en-US", { month: "short", day: "numeric" })}</div>
                </div>
                <Link className="button primary" href={`/plan/${latest.plan}/${latest.year}`}>Open my roadmap</Link>
              </>
            ) : (
              <>
                <h2 style={{ margin: 0 }}>Start your first roadmap</h2>
                <Link className="button primary" href="/start">Choose your major</Link>
              </>
            )}
            <div className="row small-text">
              <Link href="/start">Plan another major</Link>
              <span className="muted">·</span>
              <Link href="/profile">Profile &amp; saved roadmaps</Link>
            </div>
          </>
        ) : (
          <>
            {providerIds.length > 0 && (
              <>
                <h2 style={{ margin: 0 }}>New to Sundial?</h2>
                <form action={google}>
                  <button className="primary wide">Sign up with Google</button>
                </form>
                <form action={google} className="small-text muted">
                  Already have an account? <button className="ghost link">Sign in</button>
                </form>
                <div className="divider small-text muted">or</div>
              </>
            )}
            <Link className="button wide" href="/start">Continue without an account</Link>
            <p className="muted small-text" style={{ margin: 0 }}>
              Without an account your roadmap stays in this browser. Sign in later to keep it on every device.
            </p>
          </>
        )}
      </aside>
      </div>

      <section className="how">
        {[
          ["Choose your major", "Any ASU bachelor’s major and catalog year. Majors marked “Verified” are checked against a DARS audit."],
          ["Tick what you have done", "Done, taking now, or a grade where a requirement needs one. General Studies fill themselves in."],
          ["Get every term to graduation", "Prerequisites in order, each course in a term it is usually offered on your campus, with the reason it is there."],
        ].map(([title, text], i) => (
          <div key={title} className="step card">
            <span className="step-n">{i + 1}</span>
            <b>{title}</b>
            <p className="muted small-text">{text}</p>
          </div>
        ))}
      </section>
    </main>
  );
}
