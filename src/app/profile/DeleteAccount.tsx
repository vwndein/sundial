"use client";
import { useState } from "react";

export default function DeleteAccount() {
  const [busy, setBusy] = useState(false);
  return (
    <div>
      <button
        className="danger"
        disabled={busy}
        onClick={async () => {
          if (!confirm("Delete your Sundial account and every saved roadmap? This cannot be undone.")) return;
          setBusy(true);
          const res = await fetch("/api/account", { method: "DELETE" });
          if (!res.ok) {
            setBusy(false);
            alert("Could not delete the account. Try again.");
            return;
          }
          try {
            for (const k of Object.keys(localStorage)) if (k.startsWith("sundial:")) localStorage.removeItem(k);
          } catch {
            /* storage unavailable */
          }
          window.location.href = "/";
        }}
      >
        Delete my account
      </button>
    </div>
  );
}
