// ASU catalog API endpoints, as observed in Chrome DevTools on catalog.apps.asu.edu (Dec 2026).
// These are internal, undocumented endpoints: if ASU changes them, ingestion fails loudly and
// the site keeps serving the last good data from the database.
import { AsuClient } from "./client";

// Term codes: "2" + two-digit year + season digit. 2271 = Spring 2027 (confirmed in Class Search).
// VERIFY: fall = 7 and summer = 4 are inferred, not yet confirmed.
export function termCode(year: number, season: "spring" | "summer" | "fall"): string {
  const digit = { spring: "1", summer: "4", fall: "7" }[season];
  return `2${String(year % 100).padStart(2, "0")}${digit}`;
}

export const endpoints = {
  // VERIFY in DevTools: seen as "terms" and "subjects?sl=Y&term=2271" on the Course Catalog Search page;
  // the exact path under the API base is assumed to match "search/classes" and "search/courses".
  terms: () => ({ path: "/search/terms", params: {} }),
  subjects: (term: string) => ({ path: "/search/subjects", params: { sl: "Y", term } }),
  // Confirmed for subject + catalogNbr. VERIFY: whether leaving out catalogNbr returns the whole subject.
  courses: (term: string, subject: string, catalogNbr?: string) => ({
    path: "/search/courses",
    params: { refine: "Y", campusOrOnlineSelection: "A", subject, catalogNbr, term },
  }),
  // Confirmed. Results come back in pages; the response carries a scrollId (Elasticsearch scroll).
  classes: (term: string, subject: string, catalogNbr?: string) => ({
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
    },
  }),
} as const;

export type Endpoint = { path: string; params: Record<string, string | undefined> };

export async function fetchEndpoint<T = unknown>(client: AsuClient, e: Endpoint): Promise<T> {
  return client.getJson<T>(e.path, e.params);
}
