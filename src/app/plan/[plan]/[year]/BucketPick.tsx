"use client";
// Picking a course for a requirement that accepts several: mark it done, taking now, or plan it.
// "Plan it" goes to the Roadmap as the course for that requirement (same as choosing it there).
import { useState } from "react";
import type { SlotView } from "@/lib/server/planService";
import CourseSearch from "./CourseSearch";

export type PickMode = "passed" | "inProgress" | "plan";
const MODES: [PickMode, string][] = [["passed", "Done"], ["inProgress", "Taking now"], ["plan", "Plan it"]];

export default function BucketPick({ slot, planned, onPick, onUnplan }: {
  slot: SlotView;
  planned: string[];
  onPick: (code: string, mode: PickMode) => void;
  onUnplan: (code: string) => void;
}) {
  const [mode, setMode] = useState<PickMode>("passed");
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="seg small-text" role="radiogroup" aria-label={`How to add a course for ${slot.label}`}>
        {MODES.map(([m, label]) => (
          <button key={m} role="radio" aria-checked={mode === m} className={mode === m ? "on" : ""} onClick={() => setMode(m)}>
            {label}
          </button>
        ))}
      </div>
      {slot.options.length > 0 ? (
        <select className="small-text" value="" onChange={(e) => e.target.value && onPick(e.target.value, mode)} aria-label={`Pick a course for ${slot.label}`}>
          <option value="">Pick a course from this list…</option>
          {slot.options.filter((o) => !slot.used.includes(o) && !planned.includes(o)).map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      ) : (
        slot.filter && <CourseSearch filter={slot.filter} placeholder={`Search ${slot.filter.gs ?? slot.label} courses…`} onPick={(c) => onPick(c, mode)} />
      )}
      {planned.length > 0 && (
        <div className="row small-text">
          <span className="muted">Planned:</span>
          {planned.map((c) => (
            <span key={c} className="chip code">
              {c}
              <button aria-label={`Remove ${c} from the plan`} onClick={() => onUnplan(c)}>×</button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
