// The signed-in student's profile: campus and default catalog year, saved roadmaps, account deletion.
import { redirect } from "next/navigation";
import { currentUser } from "@/auth";
import { db } from "@/lib/server/db";
import { titleFromSlug } from "@/lib/server/programs";
import Avatar from "../Avatar";
import ProfileForm from "./ProfileForm";
import SavedList, { type SavedRow } from "./SavedList";
import DeleteAccount from "./DeleteAccount";

export const dynamic = "force-dynamic";

export default async function Profile() {
  const user = await currentUser().catch(() => null);
  if (!user) redirect("/");
  const plans = await db.savedPlan.findMany({ where: { userId: user.id }, orderBy: { updatedAt: "desc" } });
  const programs = await db.program.findMany({ where: { plan: { in: plans.map((p) => p.plan) } } });
  const rows: SavedRow[] = plans.map((p) => {
    const prog = programs.find((x) => x.plan === p.plan);
    const data = p.data as { attempts?: unknown[] } | null;
    return {
      plan: p.plan,
      year: p.year,
      title: prog?.title ?? (prog ? titleFromSlug(prog.slug) : p.plan),
      courses: data?.attempts?.length ?? 0,
      updated: p.updatedAt.toISOString(),
    };
  });

  return (
    <main className="shell stack" style={{ maxWidth: 820 }}>
      <div className="row" style={{ gap: 14 }}>
        <Avatar name={user.name ?? user.email} image={user.image} size={56} />
        <div>
          <h1 style={{ margin: 0 }}>{user.name ?? "Your profile"}</h1>
          {user.email && <div className="muted small-text">{user.email}</div>}
        </div>
      </div>

      <section className="card stack">
        <h2 style={{ margin: 0 }}>Defaults</h2>
        <ProfileForm campus={user.campus ?? "ALL"} catalogYear={user.catalogYear ?? 2025} />
      </section>

      <section className="card stack">
        <h2 style={{ margin: 0 }}>Saved roadmaps</h2>
        <SavedList rows={rows} />
      </section>

      <section className="card stack">
        <h2 style={{ margin: 0 }}>Delete account</h2>
        <p className="muted small-text" style={{ margin: 0 }}>
          Removes your account and every saved roadmap from Sundial. Copies in this browser are cleared too.
        </p>
        <DeleteAccount />
      </section>
    </main>
  );
}
