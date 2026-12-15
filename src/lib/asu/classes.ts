// Step 2: fetch every section of one subject in one term, following the scroll pages.
import { AsuClient } from "./client";
import { endpoints, fetchEndpoint } from "./endpoints";
import { nextScrollId, normalizeClasses, totalCount, type OfferingRecord } from "./normalize";
import type { SnapshotStore } from "../db/snapshots";

export class PaginationError extends Error {}

export type FetchClassesResult = { offerings: OfferingRecord[]; total: number; pages: number };

const MAX_PAGES = 50; // 50 x 200 = 10,000 sections: far more than any subject has

export async function fetchAllClasses(
  client: AsuClient,
  store: SnapshotStore,
  term: string,
  subject: string,
): Promise<FetchClassesResult> {
  const byClassNbr = new Map<string, OfferingRecord>();
  let scrollId: string | undefined;
  let total: number | null = null;

  for (let page = 1; page <= MAX_PAGES; page++) {
    const e = endpoints.classes(term, subject, undefined, scrollId);
    const payload = await fetchEndpoint(client, e);
    // Store each page under its own key so pages don't prune each other.
    await store.save("classes", { term, subject, page: String(page) }, payload);

    total ??= totalCount(payload);
    const rows = normalizeClasses(payload);
    const before = byClassNbr.size;
    for (const r of rows) byClassNbr.set(r.classNbr, r);

    const done = total === null || byClassNbr.size >= total || rows.length === 0;
    if (done) return { offerings: [...byClassNbr.values()], total: total ?? byClassNbr.size, pages: page };

    // A later page that adds nothing new means the scroll parameter was ignored and the API
    // sent page 1 again. Stop instead of looping, and say what to check.
    if (page > 1 && byClassNbr.size === before) {
      throw new PaginationError(
        `${subject} ${term}: page ${page} repeated earlier sections (${byClassNbr.size}/${total}). ` +
          "Check SCROLL_PARAM in endpoints.ts against the page-2 Request URL in DevTools.",
      );
    }
    const next = nextScrollId(payload);
    if (!next) {
      throw new PaginationError(`${subject} ${term}: got ${byClassNbr.size}/${total} sections and no scrollId for the next page.`);
    }
    scrollId = next;
  }
  throw new PaginationError(`${subject} ${term}: more than ${MAX_PAGES} pages.`);
}
