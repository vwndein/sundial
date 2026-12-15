import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AsuClient } from "../src/lib/asu/client";
import { fetchAllClasses, PaginationError } from "../src/lib/asu/classes";
import { normalizeClasses, totalCount } from "../src/lib/asu/normalize";
import { MemorySnapshotStore } from "../src/lib/db/snapshots";

const mat = JSON.parse(readFileSync(new URL("../samples/classes-mat-2271-page.json", import.meta.url), "utf8"));
const noWait = { minIntervalMs: 0, sleep: async () => {}, now: () => 0 };

// Build a fake page of sections with the given class numbers.
const page = (nbrs: string[], total: number, scrollId: string | null) => ({
  classes: nbrs.map((n) => ({ CLAS: { ...mat.classes[0].CLAS, CLASSNBR: n } })),
  total: { value: total, relation: "eq" },
  scrollId,
});

describe("normalizeClasses on a real MAT page", () => {
  it("reads sections and tells ASU Online from iCourse", () => {
    const out = normalizeClasses(mat);
    expect(out).toHaveLength(30);
    expect(totalCount(mat)).toBe(441);
    expect(out.filter((o) => o.location === "ICOURSE").every((o) => !o.asuOnlineOnly)).toBe(true);
    expect(out.filter((o) => o.location === "ASUONLINE").every((o) => o.asuOnlineOnly)).toBe(true);
    expect(out[0]).toMatchObject({ term: "2271", subject: "MAT", catalogNbr: "114", status: "A" });
  });
});

describe("fetchAllClasses", () => {
  it("follows scroll pages until it has all sections", async () => {
    const urls: string[] = [];
    const pages = [page(["1", "2"], 5, "s1"), page(["3", "4"], 5, "s2"), page(["5"], 5, "s3")];
    const client = new AsuClient({
      ...noWait,
      fetchImpl: async (url) => {
        urls.push(url);
        return new Response(JSON.stringify(pages[urls.length - 1]));
      },
    });
    const store = new MemorySnapshotStore();
    const r = await fetchAllClasses(client, store, "2271", "MAT");
    expect(r).toMatchObject({ total: 5, pages: 3 });
    expect(r.offerings.map((o) => o.classNbr)).toEqual(["1", "2", "3", "4", "5"]);
    expect(urls[0]).not.toContain("scrollId");
    expect(urls[1]).toContain("scrollId=s1");
    expect(urls[2]).toContain("scrollId=s2");
    expect(store.rows.map((x) => x.params.page)).toEqual(["1", "2", "3"]);
  });

  it("stops after one page when everything fits", async () => {
    const client = new AsuClient({ ...noWait, fetchImpl: async () => new Response(JSON.stringify(page(["1"], 1, "s"))) });
    const r = await fetchAllClasses(client, new MemorySnapshotStore(), "2271", "CSE");
    expect(r.pages).toBe(1);
  });

  it("throws if the API ignores the scroll parameter and repeats page 1", async () => {
    const client = new AsuClient({ ...noWait, fetchImpl: async () => new Response(JSON.stringify(page(["1", "2"], 5, "s1"))) });
    await expect(fetchAllClasses(client, new MemorySnapshotStore(), "2271", "MAT")).rejects.toBeInstanceOf(PaginationError);
  });
});
