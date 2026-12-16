"use client";
// Keeps the browser copy and the account copy of a plan in step while the student is signed in.
// On open: the newer copy wins (by savedAt); an account with nothing saved gets this browser's copy.
// After that, every change is saved to the account 1 s after the last edit. If saving fails, the browser copy stays.
import { useEffect, useRef, useState } from "react";
import { isEmpty, type Saved } from "./state";

export type SyncStatus = "off" | "loading" | "saving" | "saved" | "error";

export function useCloudSync(opts: { signedIn: boolean; plan: string; year: number; saved: Saved; loaded: boolean; load: (s: Saved) => void }) {
  const { signedIn, plan, year, saved, loaded, load } = opts;
  const url = `/api/saved/${plan}/${year}`;
  const [status, setStatus] = useState<SyncStatus>(signedIn ? "loading" : "off");
  const ready = useRef(false); // true once the first exchange with the account is done
  const lastSent = useRef<string | null>(null);

  useEffect(() => {
    if (!signedIn || !loaded || ready.current) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as { data: Saved | null };
        if (cancelled) return;
        const remote = body.data;
        const localNewer = !remote || (saved.savedAt ?? "") > (remote.savedAt ?? "");
        if (remote && !localNewer) {
          lastSent.current = JSON.stringify(remote);
          load(remote);
          setStatus("saved");
        } else if (!isEmpty(saved)) {
          await put(saved);
        } else setStatus("saved");
        ready.current = true;
      } catch {
        if (!cancelled) setStatus("error");
        ready.current = true;
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn, loaded, url]);

  async function put(s: Saved) {
    const body = JSON.stringify(s);
    if (body === lastSent.current) return;
    setStatus("saving");
    try {
      const res = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body });
      if (!res.ok) throw new Error(String(res.status));
      lastSent.current = body;
      setStatus("saved");
    } catch {
      setStatus("error");
    }
  }

  useEffect(() => {
    if (!signedIn || !ready.current) return;
    if (isEmpty(saved) && lastSent.current === null) return; // nothing in the account and nothing to add
    const t = setTimeout(() => put(saved), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved, signedIn]);

  async function removeFromAccount() {
    const res = await fetch(url, { method: "DELETE" });
    if (res.ok) {
      lastSent.current = null; // the next real change creates it again
      setStatus("saved");
    }
    return res.ok;
  }

  return { status, removeFromAccount };
}
