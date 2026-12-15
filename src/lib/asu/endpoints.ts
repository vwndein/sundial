// ASU catalog API endpoints, as observed in Chrome DevTools on catalog.apps.asu.edu (Dec 2026).
// These are internal, undocumented endpoints: if ASU changes them, ingestion fails loudly and
// the site keeps serving the last good data from the database.
import { AsuClient } from "./client";

// Term codes: "2" + two-digit year + season digit (confirmed from the terms endpoint, Dec 2026):
// spring 1, summer 4, fall 7. 2271 = Spring 2027, 2267 = Fall 2026, 2264 = Summer 2026.
export type Season = "spring" | "summer" | "fall";

export function termCode(year: number, season: Season): string {
  const digit = { spring: "1", summer: "4", fall: "7" }[season];
  return `2${String(year % 100).padStart(2, "0")}${digit}`;
}

export function termSeason(code: string): Season | null {
  return ({ "1": "spring", "4": "summer", "7": "fall" } as const)[code.slice(-1) as "1" | "4" | "7"] ?? null;
}

// Name of the query parameter that carries the scroll id on page 2+.
// Confirmed Dec 14, 2026: MAT 2271 returned 441/441 sections over 3 pages with "scrollId".
// fetchAllClasses still checks it: if page 2 repeated page 1 it would throw PaginationError.
export const SCROLL_PARAM = "scrollId";

export const endpoints = {
  // VERIFY in DevTools: seen as "terms" and "subjects?sl=Y&term=2271" on the Course Catalog Search page;
  // the exact path under the API base is assumed to match "search/classes" and "search/courses".
  terms: () => ({ path: "/search/terms", params: {} }),
  subjects: (term: string) => ({ path: "/search/subjects", params: { sl: "Y", term } }),
  // Confirmed: without catalogNbr it returns the whole subject as a bare array (CSE: 124, MAT: 110 for 2271).
  courses: (term: string, subject: string, catalogNbr?: string) => ({
    path: "/search/courses",
    params: { refine: "Y", campusOrOnlineSelection: "A", subject, catalogNbr, term },
  }),
  // Confirmed. Pages of at most 200 sections; the response carries total.value and a scrollId
  // (Elasticsearch scroll). MAT 2271: 441 sections = 200 + 200 + 41.
  classes: (term: string, subject: string, catalogNbr?: string, scrollId?: string) => ({
    path: "/search/classes",
    params: {
      refine: "Y",
      campusOrOnlineSelection: "A",
      honors: "F",
      promod: "F",
      searchType: "all",
      subject,
      catalogNbr,
      term,
      [SCROLL_PARAM]: scrollId,
    },
  }),
} as const;

export type Endpoint = { path: string; params: Record<string, string | undefined> };

export async function fetchEndpoint<T = unknown>(client: AsuClient, e: Endpoint): Promise<T> {
  return client.getJson<T>(e.path, e.params);
}
