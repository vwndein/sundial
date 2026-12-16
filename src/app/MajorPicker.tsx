"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

type Program = { plan: string; title: string; verifiedYears: number[] };
const YEARS = [2026, 2025, 2024];

export default function MajorPicker({ defaultYear = 2025 }: { defaultYear?: number }) {
  const router = useRouter();
  const [programs, setPrograms] = useState<Program[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [plan, setPlan] = useState<string | null>(null);
  const [year, setYear] = useState(YEARS.includes(defaultYear) ? defaultYear : 2025);

  useEffect(() => {
    fetch("/api/programs")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d) => setPrograms(d.programs))
      .catch((e) => setError(`Could not load majors (${e.message}).`));
  }, []);

  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return (programs ?? []).filter((p) => words.every((w) => p.title.toLowerCase().includes(w) || p.plan.toLowerCase().includes(w)));
  }, [programs, q]);
  const chosen = programs?.find((p) => p.plan === plan);

  return (
    <div className="card stack" style={{ maxWidth: 720 }}>
      <h2>1. Your major</h2>
      {error && <div className="error">{error}</div>}
      <input
        type="search"
        placeholder={programs ? `Search ${programs.length} bachelor's majors, e.g. "computer science"` : "Loading majors…"}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        aria-label="Search majors"
      />
      <div className="picker-list" role="listbox" aria-label="Majors">
        {shown.slice(0, 60).map((p) => (
          <button key={p.plan} className="picker-item" aria-pressed={p.plan === plan} onClick={() => setPlan(p.plan)}>
            <span>
              {p.title} <span className="code muted">{p.plan}</span>
            </span>
            {p.verifiedYears.length ? <span className="pill verified">Verified {p.verifiedYears.join(", ")}</span> : <span className="pill beta">Beta</span>}
          </button>
        ))}
        {programs && shown.length === 0 && <p className="muted" style={{ padding: 14 }}>No major matches “{q}”.</p>}
      </div>

      <h2 style={{ marginTop: 8 }}>2. Catalog year</h2>
      <p className="muted small-text" style={{ margin: 0 }}>
        Usually the year you started at ASU. It is printed at the top of your DARS audit (“Catalog Year”).
      </p>
      <div className="row">
        {YEARS.map((y) => (
          <button key={y} className={y === year ? "primary" : ""} onClick={() => setYear(y)}>
            {y}–{String(y + 1).slice(2)}
          </button>
        ))}
      </div>

      {chosen && !chosen.verifiedYears.includes(year) && (
        <div className="callout">
          Beta: {chosen.title} {year}–{String(year + 1).slice(2)} is read automatically from ASU’s published checksheet and has
          not been checked against a DARS audit yet. Treat the plan as a draft.
        </div>
      )}
      <div>
        <button className="primary" disabled={!plan} onClick={() => router.push(`/plan/${plan}/${year}`)}>
          Continue
        </button>
      </div>
    </div>
  );
}
