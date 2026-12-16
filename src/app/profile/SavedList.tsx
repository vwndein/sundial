"use client";
// Saved roadmaps: open, move to another catalog year, delete.
// The browser copy of a roadmap is cleared with it, so the next visit does not upload it again.
import { useState } from "react";
import Link from "next/link";

export type SavedRow = { plan: string; year: number; title: string; courses: number; updated: string };
const YEARS = [2026, 2025, 2024];
const yearLabel = (y: number) => `${y}–${String(y + 1).slice(2)}`;
const localKey = (plan: string, year: number) => `sundial:v1:${plan}:${year}`;
function forget(plan: string, year: number) {
  try {
    localStorage.removeItem(localKey(plan, year));
  } catch {
    /* storage unavailable */
  }
}

export default function SavedList({ rows: initial }: { rows: SavedRow[] }) {
  const [rows, setRows] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  async function move(r: SavedRow, year: number) {
    setError(null);
    const res = await fetch(`/api/saved/${r.plan}/${r.year}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ year }) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return setError(body.error ?? "Could not change the catalog year.");
    forget(r.plan, r.year);
    setRows((rs) => rs.map((x) => (x === r ? { ...x, year } : x)));
  }
  async function remove(r: SavedRow) {
    if (!confirm(`Delete your ${r.title} (${yearLabel(r.year)}) roadmap from your account and this browser?`)) return;
    const res = await fetch(`/api/saved/${r.plan}/${r.year}`, { method: "DELETE" });
    if (!res.ok) return setError("Could not delete it.");
    forget(r.plan, r.year);
    setRows((rs) => rs.filter((x) => x !== r));
  }

  if (!rows.length)
    return (
      <p className="muted" style={{ margin: 0 }}>
        Nothing saved yet. <Link href="/start">Start a roadmap</Link>; it saves to your account as you go.
      </p>
    );
  return (
    <div className="stack">
      {error && <div className="error">{error}</div>}
      <table className="list">
        <thead><tr><th>Major</th><th>Catalog year</th><th>Courses</th><th>Saved</th><th /></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={`${r.plan}-${r.year}`}>
              <td><b>{r.title}</b> <span className="code muted small-text">{r.plan}</span></td>
              <td>
                <select value={r.year} onChange={(e) => move(r, Number(e.target.value))} aria-label={`Catalog year for ${r.title}`}>
                  {YEARS.map((y) => <option key={y} value={y}>{yearLabel(y)}</option>)}
                </select>
              </td>
              <td>{r.courses}</td>
              <td className="muted small-text">{new Date(r.updated).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</td>
              <td>
                <div className="row">
                  <Link className="button small" href={`/plan/${r.plan}/${r.year}`}>Open</Link>
                  <button className="ghost small" onClick={() => remove(r)}>Delete</button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small-text" style={{ margin: 0 }}>
        Changing the catalog year keeps your courses; the requirements switch to that year’s catalog.
      </p>
    </div>
  );
}
