"use client";
import { useState } from "react";
import type { Choice } from "@/lib/planner/plan";
import CourseSearch from "./CourseSearch";

// For a "choose a course" slot: quick ideas, a search limited to courses that count, and ASU Class Search.
export default function ChooseBox({ choice, term, onPick }: { choice: Choice; term: string; onPick: (code: string) => void }) {
  const [open, setOpen] = useState(false);
  const subject = choice.filter?.subjects?.length === 1 ? choice.filter.subjects[0] : null;
  const search = `https://catalog.apps.asu.edu/catalog/classes/classlist?campusOrOnlineSelection=A&searchType=all&term=${term}${subject ? `&subject=${subject}` : ""}`;
  return (
    <div className="stack" style={{ gap: 6, marginTop: 6 }}>
      <div className="row small-text">
        <span className="muted">Ideas:</span>
        {choice.ideas.map((c) => (
          <button key={c} className="chip code" onClick={() => onPick(c)} title={`Use ${c}`}>{c}</button>
        ))}
      </div>
      <div className="row small-text">
        <button className="small" onClick={() => setOpen((v) => !v)}>{open ? "Close" : "Choose a course…"}</button>
        <a href={search} target="_blank" rel="noreferrer">ASU Class Search ↗</a>
      </div>
      {open &&
        (choice.options.length > 0 ? (
          <select className="small-text" value="" onChange={(e) => e.target.value && onPick(e.target.value)} aria-label={`Pick a course for ${choice.label}`}>
            <option value="">Pick from {choice.label}…</option>
            {choice.options.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        ) : (
          <CourseSearch filter={choice.filter} placeholder={`Search ${choice.label}…`} onPick={onPick} />
        ))}
    </div>
  );
}
