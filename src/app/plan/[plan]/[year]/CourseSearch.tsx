"use client";
import { useEffect, useState } from "react";
import type { SlotFilter } from "@/lib/server/planService";

type Hit = { code: string; title: string; units: number; gsGold: string[] };

// Search the catalog. With a filter (a GS area, "any CSE 4xx"), results are limited to courses that count,
// and the list opens on focus even before typing.
export default function CourseSearch({ onPick, placeholder, filter }: { onPick: (code: string) => void; placeholder?: string; filter?: SlotFilter }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [hits, setHits] = useState<Hit[]>([]);
  const [total, setTotal] = useState(0);
  const key = JSON.stringify(filter ?? {});
  useEffect(() => {
    if (!open || (q.trim().length < 2 && !filter)) return setHits([]);
    const p = new URLSearchParams({ q });
    if (filter?.gs) p.set("gs", filter.gs);
    if (filter?.subjects?.length) p.set("subjects", filter.subjects.join(","));
    if (filter?.minLevel) p.set("minLevel", String(filter.minLevel));
    if (filter?.maxLevel) p.set("maxLevel", String(filter.maxLevel));
    if (filter?.exclude?.length) p.set("exclude", filter.exclude.join(","));
    const ctl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/courses?${p}`, { signal: ctl.signal })
        .then((r) => r.json())
        .then((d) => { setHits(d.courses ?? []); setTotal(d.total ?? 0); })
        .catch(() => {});
    }, 200);
    return () => { clearTimeout(t); ctl.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, open, key]);
  return (
    <div style={{ position: "relative" }} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <input type="search" value={q} onFocus={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        placeholder={placeholder ?? "Add a course: CSE 310, calculus…"} aria-label={placeholder ?? "Search courses"} style={{ width: "100%" }} />
      {open && hits.length > 0 && (
        <div className="picker-list" style={{ position: "absolute", left: 0, right: 0, zIndex: 4, maxHeight: 300 }}>
          {hits.map((h) => (
            <button key={h.code} className="picker-item" onMouseDown={(e) => e.preventDefault()} onClick={() => { onPick(h.code); setQ(""); setOpen(false); }}>
              <span><span className="code">{h.code}</span> {h.title}</span>
              <span className="muted small-text">{h.gsGold.join(" ")} {h.units} cr</span>
            </button>
          ))}
          {total > hits.length && <div className="muted small-text" style={{ padding: "8px 14px" }}>{total - hits.length} more: type to narrow down.</div>}
        </div>
      )}
    </div>
  );
}
