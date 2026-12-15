// Where raw ASU responses are kept. The ingestion code only talks to this interface,
// so tests use the in-memory version and production uses Postgres (via Prisma).
import { createHash } from "node:crypto";

export type SnapshotSource = "terms" | "subjects" | "courses" | "classes" | "checksheet";

export interface SnapshotStore {
  save(source: SnapshotSource, params: Record<string, string | undefined>, payload: unknown): Promise<void>;
  // Keep only the newest `keep` snapshots per (source, params) so the free database tier never fills up.
  prune(keep: number): Promise<number>;
}

// A stable key for "the same request": source + sorted params.
export function paramsKey(source: SnapshotSource, params: Record<string, string | undefined>): string {
  const sorted = Object.entries(params)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return createHash("sha256").update(source + JSON.stringify(sorted)).digest("hex").slice(0, 32);
}

export class MemorySnapshotStore implements SnapshotStore {
  rows: { source: SnapshotSource; key: string; params: Record<string, string | undefined>; payload: unknown; at: number }[] = [];
  private clock = 0;

  async save(source: SnapshotSource, params: Record<string, string | undefined>, payload: unknown) {
    this.rows.push({ source, key: paramsKey(source, params), params, payload, at: this.clock++ });
  }

  async prune(keep: number) {
    const byKey = new Map<string, typeof this.rows>();
    for (const r of this.rows) byKey.set(r.key, [...(byKey.get(r.key) ?? []), r]);
    const kept = [...byKey.values()].flatMap((rs) => rs.sort((a, b) => b.at - a.at).slice(0, keep));
    const removed = this.rows.length - kept.length;
    this.rows = kept;
    return removed;
  }
}
