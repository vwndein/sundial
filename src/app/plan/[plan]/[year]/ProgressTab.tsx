"use client";
import type { PlanResponse, SlotView } from "@/lib/server/planService";
import type { Attempt } from "@/lib/planner/model";
import CourseSearch from "./CourseSearch";
import BucketPick, { type PickMode } from "./BucketPick";
import { upsertAttempt, type Saved } from "./state";

const GRADES = ["", "A+", "A", "A-", "B+", "B", "B-", "C+", "C", "D", "E", "Y", "W"];
const STATUS_LABEL = { done: "Done", inProgress: "In progress", open: "Open" } as const;

// "ENG 101/102" for courses of one subject, "MAT 266" for one course, "A + B" otherwise.
function pathLabel(p: string[]) {
  const subj = p[0].split(" ")[0];
  return p.length > 1 && p.every((c) => c.startsWith(subj + " ")) ? `${subj} ${p.map((c) => c.slice(subj.length + 1)).join("/")}` : p.join(" + ");
}
// A mix (ENG 101 + 108) when another path of the same length starts with the same course but differs (ENG 101 + 102 came first).
function isMix(p: string[], all: string[][]) {
  if (p.length < 2) return false;
  const i = all.indexOf(p);
  return all.slice(0, i).some((q) => q.length === p.length && (q[0] === p[0] || q[q.length - 1] === p[p.length - 1]));
}

type Props = { data: PlanResponse; saved: Saved; update: (f: (s: Saved) => Saved) => void; onOpen: (code: string) => void };

export default function ProgressTab({ data, saved, update, onOpen }: Props) {
  const add = (code: string, status: Attempt["status"], gs?: string[]) =>
    update((s) => ({ ...s, attempts: upsertAttempt(s.attempts, { code, status, grade: s.attempts.find((a) => a.code === code)?.grade ?? null, gs }) }));
  const setAt = (i: number, patch: Partial<Attempt>) =>
    update((s) => ({ ...s, attempts: s.attempts.map((a, j) => (j === i ? { ...a, ...patch, status: patch.grade === "E" || patch.grade === "W" ? "failed" : patch.status ?? a.status } : a)) }));
  const plan = (slotId: string, code: string) =>
    update((st) => ({ ...st, prefer: { ...st.prefer, [slotId]: [...new Set([...(st.prefer[slotId] ?? []), code])] } }));
  const unplan = (slotId: string, code: string) =>
    update((st) => {
      const left = (st.prefer[slotId] ?? []).filter((c) => c !== code);
      const prefer = { ...st.prefer };
      if (left.length) prefer[slotId] = left;
      else delete prefer[slotId];
      return { ...st, prefer };
    });
  const pickFor = (slotId: string) => (code: string, mode: PickMode) => (mode === "plan" ? plan(slotId, code) : add(code, mode));
  const remove = (i: number) => update((s) => ({ ...s, attempts: s.attempts.filter((_, j) => j !== i) }));

  const groups = new Map<string, SlotView[]>();
  for (const s of data.slots) groups.set(`${s.set}|${s.group}`, [...(groups.get(`${s.set}|${s.group}`) ?? []), s]);

  return (
    <div className="progress-grid">
      <section className="stack">
        <h2>Requirements</h2>
        <p className="muted small-text" style={{ margin: 0 }}>
          Tick what you have done. A course counts once in your major, and may also count for General Studies: a course you
          add anywhere fills every General Studies area it carries (e.g. ARS 100 fills HUAD).
        </p>
        {[...groups.entries()].map(([key, slots]) => (
          <div key={key} className="card req-group">
            <h3>{key.split("|")[1]}</h3>
            {slots.map((s) => (
              <div key={s.id} className="req">
                <div><span className={`pill ${s.status}`}>{STATUS_LABEL[s.status]}</span></div>
                <div className="stack" style={{ gap: 6 }}>
                  <div className="small-text">
                    {s.kind === "fixed" ? s.label : `${s.label}: ${s.earned} of ${s.credits} credits`}
                  </div>
                  {s.used.length > 0 && (
                    <div className="row">{s.used.map((c) => <button key={c} className="chip code" onClick={() => onOpen(c)}>{c}</button>)}</div>
                  )}
                  {s.status === "open" && s.paths && (() => {
                    const row = (p: string[]) => (
                      <div key={p.join("+")} className="row">
                        <span className="code">{pathLabel(p)}</span>
                        <button className="small" onClick={() => p.forEach((c) => add(c, "passed"))}>Done</button>
                        <button className="small" onClick={() => p.forEach((c) => add(c, "inProgress"))}>Taking now</button>
                      </div>
                    );
                    const main = s.paths.filter((p) => !isMix(p, s.paths!));
                    const mixes = s.paths.filter((p) => isMix(p, s.paths!));
                    return (
                      <div className="stack small-text" style={{ gap: 6 }}>
                        {main.map(row)}
                        {mixes.length > 0 && (
                          <details>
                            <summary className="muted">Mixed pair? ({mixes.map(pathLabel).join(", ")})</summary>
                            <div className="stack" style={{ gap: 6, marginTop: 6 }}>{mixes.map(row)}</div>
                          </details>
                        )}
                      </div>
                    );
                  })()}
                  {s.status === "open" && s.kind === "fixed" && !s.paths && s.missing.map((c) => (
                    <div key={c} className="row small-text">
                      <button className="ghost code" onClick={() => onOpen(c)}>{c}</button>
                      <button className="small" onClick={() => add(c, "passed")}>Done</button>
                      <button className="small" onClick={() => add(c, "inProgress")}>Taking now</button>
                    </div>
                  ))}
                  {s.status === "open" && s.kind === "bucket" && (s.options.length > 0 || s.filter) && (
                    <BucketPick slot={s} planned={saved.prefer[s.id] ?? []} onPick={pickFor(s.id)} onUnplan={(c) => unplan(s.id, c)} />
                  )}
                  {s.status === "open" && s.set === "gs" && s.filter?.gs && (
                    <details className="small-text">
                      <summary className="muted">Not in the list? Designations change by term: add the course you took as {s.filter.gs}</summary>
                      <div style={{ marginTop: 6 }}>
                        <CourseSearch placeholder={`Any course, counted as ${s.filter.gs}…`} onPick={(c) => add(c, "passed", [s.filter!.gs!])} />
                      </div>
                    </details>
                  )}
                  {s.notes.map((n, i) => <div key={i} className="small-text muted">{n}</div>)}
                </div>
              </div>
            ))}
          </div>
        ))}
      </section>

      <aside className="stack">
        <h2>Your courses</h2>
        <CourseSearch onPick={(c) => add(c, "passed")} />
        <p className="muted small-text" style={{ margin: 0 }}>
          Grades matter only where a requirement needs a minimum (most need C). Leave blank if you are not sure.
        </p>
        <div className="card" style={{ padding: 0 }}>
          <table className="list">
            <thead><tr><th>Course</th><th>Status</th><th>Grade</th><th /></tr></thead>
            <tbody>
              {saved.attempts.length === 0 && <tr><td colSpan={4} className="muted">No courses yet. Use “Done” on the left or search above.</td></tr>}
              {saved.attempts.map((a, i) => (
                <tr key={`${a.code}-${i}`}>
                  <td>
                    <button className="ghost code" onClick={() => onOpen(a.code)}>{a.code}</button>
                    {a.gs?.map((g) => (
                      <span key={g} className="chip small-text" title="You marked this designation">
                        as {g}
                        <button aria-label={`Remove ${g} from ${a.code}`} onClick={() => update((st) => ({ ...st, attempts: st.attempts.map((x, j) => (j === i ? { ...x, gs: x.gs?.filter((y) => y !== g) } : x)) }))}>×</button>
                      </span>
                    ))}
                  </td>
                  <td>
                    <select value={a.status} onChange={(e) => setAt(i, { status: e.target.value as Attempt["status"] })} aria-label={`Status of ${a.code}`}>
                      <option value="passed">Done</option>
                      <option value="inProgress">Taking now</option>
                      <option value="failed">Failed / withdrew</option>
                    </select>
                  </td>
                  <td>
                    <select value={a.grade ?? ""} onChange={(e) => setAt(i, { grade: e.target.value || null })} aria-label={`Grade in ${a.code}`}>
                      {GRADES.map((g) => <option key={g} value={g}>{g || "—"}</option>)}
                    </select>
                  </td>
                  <td><button className="ghost" onClick={() => remove(i)} aria-label={`Remove ${a.code}`}>×</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </aside>
    </div>
  );
}
