// Step 1 of a roadmap: choose the major and catalog year.
import MajorPicker from "../MajorPicker";
import { currentUser } from "@/auth";

export const dynamic = "force-dynamic";

export default async function Start() {
  const user = await currentUser().catch(() => null);
  return (
    <main className="shell">
      <section style={{ maxWidth: 720, margin: "24px 0 20px" }}>
        <h1>Choose your major</h1>
        <p className="muted">Then tick the courses you have done; the roadmap updates as you go.</p>
      </section>
      <MajorPicker defaultYear={user?.catalogYear ?? 2025} />
    </main>
  );
}
