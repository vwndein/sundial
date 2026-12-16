"use client";
// The student's courses and settings live in this browser (localStorage) until they sign in.
// Storage can be unavailable (private mode, blocked): then everything still works for the session.
import { useEffect, useState } from "react";
import type { Attempt } from "@/lib/planner/model";

export type WhatIf = {
  maxCredits?: number; // 12-19 for every term
  maxCreditsByTerm?: Record<string, number>; // an approved overload (20-24) for one term
  includeSummer?: boolean;
  notBefore?: Record<string, string>;
  retake?: string[];
};
// pins: courses the student moved to a term on the Roadmap (part of their plan, not a what-if).
// savedAt: when the student last changed anything, to tell which copy is newer (this browser or the account).
export type Saved = { attempts: Attempt[]; prefer: Record<string, string[]>; avoid: string[]; pins: Record<string, string>; whatIf: WhatIf; campus?: string; savedAt?: string };

export const EMPTY: Saved = { attempts: [], prefer: {}, avoid: [], pins: {}, whatIf: {} };

// Settings saved by an older version may break newer rules (the slider used to go to 21; now 19).
export function migrate(s: Saved): Saved {
  const out = { ...EMPTY, ...s, whatIf: { ...(s.whatIf ?? {}) } };
  if (out.whatIf.maxCredits && out.whatIf.maxCredits > 19) out.whatIf.maxCredits = 19;
  if (out.whatIf.maxCredits && out.whatIf.maxCredits < 12) delete out.whatIf.maxCredits;
  return out;
}

export function isEmpty(s: Saved) {
  return !s.attempts.length && !Object.keys(s.pins).length && !Object.keys(s.prefer).length && !s.avoid.length;
}

// [state, update (a change by the student), loaded, resetSettings, load (replace with a copy from the account)]
export function useSaved(key: string): [Saved, (f: (s: Saved) => Saved) => void, boolean, () => void, (s: Saved) => void] {
  const [state, setState] = useState<Saved>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) setState(migrate(JSON.parse(raw) as Saved));
    } catch {
      /* storage unavailable or corrupt: start empty */
    }
    setLoaded(true);
  }, [key]);
  const write = (next: Saved) => {
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* keep in memory only */
    }
  };
  const update = (f: (s: Saved) => Saved) =>
    setState((prev) => {
      const next = { ...f(prev), savedAt: new Date().toISOString() };
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* keep in memory only */
      }
      return next;
    });
  // Last resort when saved data cannot be used: keep the courses, drop everything else.
  const resetSettings = () => update((s) => ({ ...EMPTY, attempts: s.attempts }));
  const load = (s: Saved) => {
    const next = migrate(s);
    write(next);
    setState(next);
  };
  return [state, update, loaded, resetSettings, load];
}

export function upsertAttempt(attempts: Attempt[], a: Attempt): Attempt[] {
  const same = attempts.find((x) => x.code === a.code && x.status === a.status && x.term === a.term);
  if (same?.gs?.length || a.gs?.length) a = { ...a, gs: [...new Set([...(same?.gs ?? []), ...(a.gs ?? [])])] };
  const rest = attempts.filter((x) => !(x.code === a.code && x.status === a.status && x.term === a.term));
  return [...rest.filter((x) => x.code !== a.code || x.status !== "inProgress"), a];
}
