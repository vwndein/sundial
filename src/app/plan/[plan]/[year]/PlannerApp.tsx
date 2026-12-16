"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { PlanResponse } from "@/lib/server/planService";
import { termLabel } from "@/lib/planner/terms";
import { EMPTY, useSaved } from "./state";
import { CAMPUSES } from "@/lib/offerings/campus";
import { useCloudSync, type SyncStatus } from "./sync";
import ProgressTab from "./ProgressTab";
import RoadmapTab from "./RoadmapTab";
import WhatIfTab from "./WhatIfTab";
import CourseDrawer from "./CourseDrawer";

type Tab = "progress" | "roadmap" | "whatif";

const SYNC_LABEL: Record<SyncStatus, string> = {
  off: "Saved in this browser only",
  loading: "Loading your account…",
  saving: "Saving to your account…",
  saved: "Saved to your account",
  error: "Could not reach your account; kept in this browser",
};

type Props = { plan: string; year: number; signedIn: boolean; canSignIn: boolean; profileCampus: string | null };

export default function PlannerApp({ plan, year, signedIn, canSignIn, profileCampus }: Props) {
  const [saved, update, loaded, resetSettings, load] = useSaved(`sundial:v1:${plan}:${year}`);
  const sync = useCloudSync({ signedIn, plan, year, saved, loaded, load });
  // Campus: from the profile when signed in (one setting for every roadmap), else kept with this roadmap.
  const [accountCampus, setAccountCampus] = useState(profileCampus ?? "ALL");
  const campus = signedIn ? accountCampus : saved.campus ?? "ALL";
  const setCampus = (c: string) => {
    if (signedIn) {
      setAccountCampus(c);
      fetch("/api/profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ campus: c === "ALL" ? null : c }) });
    } else update((s) => ({ ...s, campus: c }));
  };
  const [data, setData] = useState<PlanResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>("progress");
  const [open, setOpen] = useState<string | null>(null);
  const seq = useRef(0);

  const refresh = useCallback(async () => {
    const my = ++seq.current;
    setBusy(true);
    try {
      const res = await fetch("/api/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plan,
          year,
          attempts: saved.attempts,
          campus,
          options: { ...saved.whatIf, prefer: saved.prefer, avoid: saved.avoid, pin: saved.pins },
        }),
      });
      const body = await res.json();
      if (my !== seq.current) return; // a newer request is on its way
      if (!res.ok) {
        const where = (body.issues ?? []).map((i: { path: (string | number)[]; message: string }) => `${i.path.join(".")}: ${i.message}`).join("; ");
        throw new Error(`${body.error ?? `HTTP ${res.status}`}${where ? ` (${where})` : ""}`);
      }
      setData(body);
      setError(null);
    } catch (e) {
      if (my === seq.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (my === seq.current) setBusy(false);
    }
  }, [plan, year, saved, campus]);

  // Recompute 400 ms after the last change.
  useEffect(() => {
    if (!loaded) return;
    const t = setTimeout(refresh, 400);
    return () => clearTimeout(t);
  }, [loaded, refresh]);

  const t = data?.totals;
  const grad = data?.plan.graduation;
  return (
    <main className="shell">
      <div className="spread">
        <div>
          <Link href="/" className="small-text">← Change major</Link>
          <h1 style={{ marginTop: 6 }}>{data?.program.title ?? plan}</h1>
          <div className="row small-text muted">
            <span>Catalog {year}–{String(year + 1).slice(2)}</span>
            {data?.program.college && (
              <a href={`https://degrees.asu.edu/checksheet/${year}/${data.program.college}/${plan}/null`} target="_blank" rel="noreferrer">
                ASU checksheet ↗
              </a>
            )}
            <a href={`https://catalog.asu.edu/`} target="_blank" rel="noreferrer">ASU catalog ↗</a>
            {data && <span className={`pill ${data.program.source === "verified" ? "verified" : "beta"}`}>{data.program.source === "verified" ? "Verified against DARS" : "Beta"}</span>}
            <label className="row" style={{ gap: 4 }}>
              <span>Campus</span>
              <select className="small-text" value={campus} onChange={(e) => setCampus(e.target.value)} aria-label="Campus" title={signedIn ? "Saved to your profile" : undefined}>
                {CAMPUSES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </label>
            {busy && <span>Updating…</span>}
            <span title={signedIn ? undefined : canSignIn ? "Sign in (top right) to keep this plan on other devices." : undefined}>
              {SYNC_LABEL[sync.status]}
            </span>
            {signedIn && sync.status !== "off" && (
              <button
                className="ghost small-text"
                onClick={async () => {
                  if (confirm("Delete this roadmap from your account and this browser?") && (await sync.removeFromAccount())) load(EMPTY);
                }}
              >
                Delete from account
              </button>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="error spread" style={{ marginTop: 12 }}>
          <span>{error}</span>
          <button className="small" onClick={resetSettings}>Reset settings (keeps your courses)</button>
        </div>
      )}

      {t && (
        <div className="stats">
          <div className="stat">
            <span className="muted small-text">Credits done</span>
            <b>{t.earned}</b>
            <div className="bar"><span style={{ width: `${Math.min(100, (t.earned / t.needTotal) * 100)}%` }} /></div>
          </div>
          <div className="stat"><span className="muted small-text">In progress</span><b>{t.inProgress}</b><span className="muted small-text">of {t.needTotal} needed</span></div>
          <div className="stat"><span className="muted small-text">Upper division</span><b>{t.upperDivision}</b><span className="muted small-text">of {t.needUpper}</span></div>
          <div className="stat"><span className="muted small-text">Graduation</span><b>{grad ? termLabel(grad) : "—"}</b><span className="muted small-text">{data!.plan.unscheduled.length ? `${data!.plan.unscheduled.length} course(s) not placed` : "with this plan"}</span></div>
        </div>
      )}

      <div className="tabs" role="tablist">
        {([["progress", "1. Your progress"], ["roadmap", "2. Roadmap"], ["whatif", "3. What if…"]] as [Tab, string][]).map(([k, label]) => (
          <button key={k} role="tab" className="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>

      {!data && !error && <p className="muted">Loading requirements and catalog…</p>}
      {data && tab === "progress" && <ProgressTab data={data} saved={saved} update={update} onOpen={setOpen} />}
      {data && tab === "roadmap" && <RoadmapTab data={data} saved={saved} onOpen={setOpen} update={update} />}
      {data && tab === "whatif" && <WhatIfTab data={data} saved={saved} update={update} />}
      {open && <CourseDrawer code={open} onClose={() => setOpen(null)} />}
    </main>
  );
}
