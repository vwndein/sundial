"use client";
// Campus and default catalog year. Saved on change.
import { useState } from "react";
import { CAMPUSES } from "@/lib/offerings/campus";

const YEARS = [2026, 2025, 2024];

export default function ProfileForm(props: { campus: string; catalogYear: number }) {
  const [campus, setCampus] = useState(props.campus);
  const [year, setYear] = useState(props.catalogYear);
  const [status, setStatus] = useState<string | null>(null);

  async function save(patch: { campus?: string | null; catalogYear?: number }) {
    setStatus("Saving…");
    const res = await fetch("/api/profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
    setStatus(res.ok ? "Saved" : "Could not save");
  }

  return (
    <div className="stack">
      <label className="stack" style={{ gap: 4 }}>
        <span className="small-text"><b>Campus</b></span>
        <select
          value={campus}
          onChange={(e) => {
            setCampus(e.target.value);
            save({ campus: e.target.value === "ALL" ? null : e.target.value });
          }}
        >
          {CAMPUSES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
        <span className="muted small-text">
          Roadmaps use the terms a course is usually offered on this campus (iCourse counts everywhere). A course never seen
          here is still planned, with a note.
        </span>
      </label>
      <label className="stack" style={{ gap: 4 }}>
        <span className="small-text"><b>Catalog year for new roadmaps</b></span>
        <select
          value={year}
          onChange={(e) => {
            setYear(Number(e.target.value));
            save({ catalogYear: Number(e.target.value) });
          }}
        >
          {YEARS.map((y) => <option key={y} value={y}>{y}–{String(y + 1).slice(2)}</option>)}
        </select>
        <span className="muted small-text">Usually the year you started at ASU; it is printed at the top of your DARS audit.</span>
      </label>
      {status && <span className="muted small-text" role="status">{status}</span>}
    </div>
  );
}
