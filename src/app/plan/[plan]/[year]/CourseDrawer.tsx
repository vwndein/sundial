"use client";
import { useEffect, useState } from "react";

type Detail = {
  code: string;
  title: string;
  units: number;
  gsGold: string[];
  prereqText: string | null;
  prereqReadable: string | null;
  prereqStatus: string;
  ambiguous: string | null;
  creditOnlyOne: string[];
  offering: { pattern: string; summer: boolean; counts: Record<string, { offered: number; observed: number }>; lastOffered: string | null; confidence: string } | null;
  catalogUrl: string;
};

const PATTERN: Record<string, string> = {
  "fall-and-spring": "Every fall and spring",
  "fall-only": "Fall only",
  "spring-only": "Spring only",
  irregular: "Some terms only",
  "summer-only": "Summer only",
  "not-offered": "Not offered in the last 2 years",
};

export default function CourseDrawer({ code, onClose }: { code: string; onClose: () => void }) {
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setD(null);
    setErr(null);
    fetch(`/api/courses/${encodeURIComponent(code)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status === 404 ? "Not in the catalog" : `HTTP ${r.status}`))))
      .then(setD)
      .catch((e) => setErr(e.message));
  }, [code]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} />
      <aside className="drawer stack" role="dialog" aria-label={`${code} details`}>
        <div className="spread"><span className="code muted">{code}</span><button className="ghost" onClick={onClose} aria-label="Close">×</button></div>
        {err && <div className="error">{err}</div>}
        {!d && !err && <p className="muted">Loading…</p>}
        {d && (
          <>
            <h2>{d.title}</h2>
            <div className="row small-text"><span>{d.units} credits</span>{d.gsGold.map((g) => <span key={g} className="pill beta">{g}</span>)}</div>
            <div>
              <h3>Prerequisites</h3>
              <p style={{ margin: 0 }}>{d.prereqReadable ?? (d.prereqText ? "Could not read this one automatically." : "None listed.")}</p>
              {d.ambiguous && <p className="flag small-text" style={{ color: "var(--warn)" }}>⚠ Ambiguous: {d.ambiguous}</p>}
              {d.prereqStatus !== "ok" && <p className="small-text" style={{ color: "var(--warn)" }}>⚠ Check this with your advisor.</p>}
              {d.creditOnlyOne.length > 0 && <p className="small-text muted">Credit allowed for only one of: {d.creditOnlyOne.join(", ")}.</p>}
              {d.prereqText && <details className="small-text muted"><summary>ASU’s wording</summary>{d.prereqText}</details>}
            </div>
            <div>
              <h3>When it is offered</h3>
              {d.offering ? (
                <>
                  <p style={{ margin: 0 }}>{PATTERN[d.offering.pattern] ?? d.offering.pattern}{d.offering.summer ? ", also in summer" : ""}.</p>
                  <p className="small-text muted" style={{ margin: 0 }}>
                    Seen in {d.offering.counts.fall.offered}/{d.offering.counts.fall.observed} falls, {d.offering.counts.spring.offered}/{d.offering.counts.spring.observed} springs, {d.offering.counts.summer.offered}/{d.offering.counts.summer.observed} summers
                    {d.offering.confidence === "low" ? " (little data)" : ""}.
                  </p>
                </>
              ) : (
                <p className="muted" style={{ margin: 0 }}>No section history for this subject.</p>
              )}
            </div>
            <a href={d.catalogUrl} target="_blank" rel="noreferrer">Open in the ASU course catalog ↗</a>
          </>
        )}
      </aside>
    </>
  );
}
