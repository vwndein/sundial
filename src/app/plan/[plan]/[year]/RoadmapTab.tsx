"use client";
import { useState } from "react";
import type { PlanResponse } from "@/lib/server/planService";
import type { Saved } from "./state";
import ChooseBox from "./ChooseBox";
import { nextTerm, termLabel } from "@/lib/planner/terms";

type Props = { data: PlanResponse; saved: Saved; onOpen: (code: string) => void; update: (f: (s: Saved) => Saved) => void };

// ASU Class Search for one course in one term (opens the public catalog site).
const classSearch = (code: string, term: string) => {
  const [subject, nbr] = code.split(" ");
  return `https://catalog.apps.asu.edu/catalog/classes/classlist?campusOrOnlineSelection=A&catalogNbr=${nbr}&searchType=all&subject=${subject}&term=${term}`;
};

export default function RoadmapTab({ data, saved, onOpen, update }: Props) {
  const { plan } = data;
  const first = plan.terms[0];
  const [copied, setCopied] = useState(false);
  const real = first?.courses.filter((c) => c.kind !== "elective" && !c.code.includes("#")) ?? [];
  const isSlot = (code: string) => code.includes("#"); // "major:18#1": a choose-a-course slot
  const pick = (slotId: string, code: string) =>
    update((s) => ({ ...s, prefer: { ...s.prefer, [slotId]: [...new Set([...(s.prefer[slotId] ?? []), code])] } }));
  const unpick = (slotId: string, code: string) =>
    update((s) => {
      const left = (s.prefer[slotId] ?? []).filter((c) => c !== code);
      const prefer = { ...s.prefer };
      if (left.length) prefer[slotId] = left;
      else delete prefer[slotId];
      return { ...s, prefer };
    });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(real.map((c) => c.code).join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked: the list is on screen to copy by hand */
    }
  };

  const w = saved.whatIf;
  // Terms a course can be moved to: the plan's terms plus two more after the last one.
  const moveTerms = plan.terms.map((t) => t.term);
  for (let i = 0; i < 2 && moveTerms.length; i++) moveTerms.push(nextTerm(moveTerms[moveTerms.length - 1], !!w.includeSummer));
  const move = (code: string, term: string) =>
    update((s) => {
      const pins = { ...s.pins };
      if (term) pins[code] = term;
      else delete pins[code];
      return { ...s, pins };
    });
  const whatIf = [
    w.maxCredits ? `up to ${w.maxCredits} credits per term` : null,
    ...Object.entries(w.maxCreditsByTerm ?? {}).map(([t, n]) => `${n} credits in ${termLabel(t)} (approved)`),
    w.includeSummer ? "summer terms" : null,
    ...Object.entries(w.notBefore ?? {}).map(([c]) => `${c} delayed`),
    ...(w.retake ?? []).map((c) => `${c} retaken`),
  ].filter(Boolean);
  return (
    <div className="stack">
      {whatIf.length > 0 && (
        <div className="callout spread">
          <span>What-if on: {whatIf.join(", ")}. {data.base?.comparison}</span>
          <button className="small" onClick={() => update((s) => ({ ...s, whatIf: {} }))}>Back to default plan</button>
        </div>
      )}
      {first && (
        <div className="card spread">
          <div>
            <h3 style={{ marginBottom: 4 }}>Next term: {first.label}</h3>
            <div className="row">
              {real.map((c) => (
                <a key={c.code} className="chip code" href={classSearch(c.code, first.term)} target="_blank" rel="noreferrer" title="Open in ASU Class Search">{c.code} ↗</a>
              ))}
            </div>
            <p className="muted small-text" style={{ margin: "6px 0 0" }}>Add these to ASU Schedule Planner to pick sections and times.</p>
          </div>
          <button onClick={copy}>{copied ? "Copied" : "Copy course list"}</button>
        </div>
      )}

      {plan.unscheduled.length > 0 && (
        <div className="error">
          <b>Could not place:</b>
          <ul style={{ margin: "4px 0 0" }}>{plan.unscheduled.map((u) => <li key={u.code}><span className="code">{u.code}</span>: {u.why}</li>)}</ul>
        </div>
      )}
      {plan.notes.map((n, i) => <div key={i} className="callout">{n}</div>)}
      {Object.keys(saved.pins).length > 0 && (
        <div className="row small-text muted">
          {Object.keys(saved.pins).length} course(s) moved by you.
          <button className="small" onClick={() => update((s) => ({ ...s, pins: {} }))}>Undo all moves</button>
        </div>
      )}

      <div className="terms">
        {data.current.courses.length > 0 && (
          <section className="card term" style={{ background: "var(--info-soft)" }}>
            <h3>{termLabel(data.current.term)} <span className="muted small-text">now · {data.current.courses.reduce((n, c) => n + c.units, 0)} cr</span></h3>
            {data.current.courses.map((c) => (
              <button key={c.code} className="course" onClick={() => onOpen(c.code)}>
                <span className="code"><b>{c.code}</b></span> {c.title}
                <div className="small-text muted">{c.units} cr · taking now</div>
              </button>
            ))}
          </section>
        )}
        {plan.terms.map((t) => (
          <section key={t.term} className="card term">
            <h3>{t.label} <span className="muted small-text">{t.credits} cr</span></h3>
            {t.courses.length === 0 && <p className="muted small-text">Nothing can be taken this term with the current settings.</p>}
            {t.courses.map((c) => (
              <div key={c.code} className={`course kind-${c.kind}`}>
                <div className="spread">
                  {isSlot(c.code) ? (
                    <span><b>Choose:</b> {c.title}</span>
                  ) : (
                    <button className="ghost" style={{ padding: 0, textAlign: "left" }} onClick={() => c.kind !== "elective" && onOpen(c.code)}>
                      <span className="code"><b>{c.code}</b></span> {c.title}
                    </button>
                  )}
                  <span className="small-text muted">
                    {c.units} cr{c.retake ? " · retake" : ""}
                    {c.choose && !isSlot(c.code) && (
                      <button className="ghost small" title="Go back to choosing" onClick={() => unpick(c.choose!.slotId, c.code)}>change</button>
                    )}
                  </span>
                </div>
                <ul className="reasons">{c.reasons.filter((r) => !(isSlot(c.code) && r.startsWith("Ideas:"))).map((r, i) => <li key={i}>{r}</li>)}</ul>
                {c.flags.map((f, i) => <div key={i} className="flag">⚠ {f}</div>)}
                <div className="row small-text" style={{ marginTop: 4 }}>
                  {saved.pins[c.code] ? (
                    <button className="ghost small" onClick={() => move(c.code, "")}>📌 Moved by you · undo</button>
                  ) : (
                    <select className="small-text" value="" onChange={(e) => e.target.value && move(c.code, e.target.value)} aria-label={`Move ${c.code} to another term`}>
                      <option value="">Move to…</option>
                      {moveTerms.filter((x) => x !== t.term).map((x) => <option key={x} value={x}>{termLabel(x)}</option>)}
                    </select>
                  )}
                </div>
                {isSlot(c.code) && c.choose && <ChooseBox choice={c.choose} term={t.term} onPick={(code) => pick(c.choose!.slotId, code)} />}
              </div>
            ))}
          </section>
        ))}
      </div>
      <p className="muted small-text">
        Bold left edge: required. Gold edge: your choice (pick from the ideas, search, or ASU Class Search; “change” undoes a pick).
        Dashed: free elective, any course.
        Terms are placed from past offering patterns; ASU publishes each schedule a few months ahead.
      </p>
    </div>
  );
}
