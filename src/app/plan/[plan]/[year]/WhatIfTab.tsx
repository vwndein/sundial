"use client";
import { useState } from "react";
import type { PlanResponse } from "@/lib/server/planService";
import type { Saved } from "./state";

type Props = { data: PlanResponse; saved: Saved; update: (f: (s: Saved) => Saved) => void };

export default function WhatIfTab({ data, saved, update }: Props) {
  const w = saved.whatIf;
  const set = (patch: Partial<Saved["whatIf"]>) => update((s) => ({ ...s, whatIf: { ...s.whatIf, ...patch } }));
  // Real courses only: "choose a course" slots (codes like "major:18#1") cannot be delayed by name.
  const planned = data.plan.terms
    .flatMap((t) => t.courses)
    .filter((c) => c.kind !== "elective" && /^[A-Z]{2,4} \d{3}/.test(c.code))
    .sort((a, b) => a.code.localeCompare(b.code));
  const terms = data.plan.terms.map((t) => ({ term: t.term, label: t.label }));
  const [delayCode, setDelayCode] = useState("");
  const [delayTerm, setDelayTerm] = useState("");
  const passed = [...new Set(saved.attempts.filter((a) => a.status === "passed").map((a) => a.code))];
  const active = !!(w.maxCredits || w.includeSummer || w.retake?.length || Object.keys(w.notBefore ?? {}).length || Object.keys(w.maxCreditsByTerm ?? {}).length);
  const [olTerm, setOlTerm] = useState("");
  const [olCredits, setOlCredits] = useState(21);

  return (
    <div className="stack" style={{ maxWidth: 760 }}>
      <div className={active ? "callout" : "card"}>
        {active ? (
          <>
            <b>{data.base?.comparison}</b>
            <div className="small-text">The Roadmap tab now shows this what-if. <button className="small" onClick={() => update((s) => ({ ...s, whatIf: {} }))}>Reset to default</button></div>
          </>
        ) : (
          <span className="muted">Change anything below; the Roadmap tab and the graduation term update.</span>
        )}
      </div>

      <div className="card stack">
        <h3>Credits per term</h3>
        <div className="row">
          <input type="range" min={12} max={19} value={w.maxCredits ?? 15} onChange={(e) => set({ maxCredits: Number(e.target.value) === 15 ? undefined : Number(e.target.value) })} aria-label="Maximum credits per term" />
          <b>{w.maxCredits ?? 15}</b>
        </div>
        <div className="callout small-text">
          More than 19 credits in a term needs an overload approval: ask your advisor first. If it was approved, set that term’s limit here.
        </div>
        <div className="row small-text">
          <select value={olTerm} onChange={(e) => setOlTerm(e.target.value)} aria-label="Term with an approved overload">
            <option value="">Approved term…</option>
            {terms.map((t) => <option key={t.term} value={t.term}>{t.label}</option>)}
          </select>
          <select value={olCredits} onChange={(e) => setOlCredits(Number(e.target.value))} aria-label="Approved credits">
            {[20, 21, 22, 23, 24].map((n) => <option key={n} value={n}>{n} credits</option>)}
          </select>
          <button className="small" disabled={!olTerm} onClick={() => { set({ maxCreditsByTerm: { ...w.maxCreditsByTerm, [olTerm]: olCredits } }); setOlTerm(""); }}>Set</button>
        </div>
        <div className="row">
          {Object.entries(w.maxCreditsByTerm ?? {}).map(([t, n]) => (
            <span key={t} className="chip small-text">{terms.find((x) => x.term === t)?.label ?? t}: {n} credits (approved)
              <button aria-label={`Remove overload for ${t}`} onClick={() => { const m = { ...w.maxCreditsByTerm }; delete m[t]; set({ maxCreditsByTerm: Object.keys(m).length ? m : undefined }); }}>×</button>
            </span>
          ))}
        </div>
      </div>

      <div className="card row spread">
        <div><h3 style={{ margin: 0 }}>Summer terms</h3><span className="small-text muted">Up to 6 credits each summer.</span></div>
        <label className="row"><input type="checkbox" checked={!!w.includeSummer} onChange={(e) => set({ includeSummer: e.target.checked || undefined })} /> Take summer classes</label>
      </div>

      <div className="card stack">
        <h3>Delay a course</h3>
        <div className="row">
          <select value={delayCode} onChange={(e) => setDelayCode(e.target.value)} aria-label="Course to delay">
            <option value="">Course…</option>
            {planned.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.title}</option>)}
          </select>
          <span className="muted">not before</span>
          <select value={delayTerm} onChange={(e) => setDelayTerm(e.target.value)} aria-label="Earliest term">
            <option value="">Term…</option>
            {terms.slice(1).map((t) => <option key={t.term} value={t.term}>{t.label}</option>)}
          </select>
          <button disabled={!delayCode || !delayTerm} onClick={() => { set({ notBefore: { ...w.notBefore, [delayCode]: delayTerm } }); setDelayCode(""); setDelayTerm(""); }}>Apply</button>
        </div>
        <div className="row">
          {Object.entries(w.notBefore ?? {}).map(([c, t]) => (
            <span key={c} className="chip"><span className="code">{c}</span> ≥ {terms.find((x) => x.term === t)?.label ?? t}
              <button aria-label={`Remove delay for ${c}`} onClick={() => { const nb = { ...w.notBefore }; delete nb[c]; set({ notBefore: Object.keys(nb).length ? nb : undefined }); }}>×</button>
            </span>
          ))}
        </div>
      </div>

      <div className="card stack">
        <h3>Retake for a better grade</h3>
        <span className="small-text muted">At most one retake per course. Courses below a required grade are already planned as retakes.</span>
        <div className="row">
          <select value="" onChange={(e) => e.target.value && set({ retake: [...new Set([...(w.retake ?? []), e.target.value])] })} aria-label="Course to retake">
            <option value="">Course you passed…</option>
            {passed.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          {(w.retake ?? []).map((c) => (
            <span key={c} className="chip code">{c}
              <button aria-label={`Remove retake of ${c}`} onClick={() => { const r = (w.retake ?? []).filter((x) => x !== c); set({ retake: r.length ? r : undefined }); }}>×</button>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
