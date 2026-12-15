import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MemorySnapshotStore } from "../src/lib/db/snapshots";
import { getRequirements, RequirementsError, type Deps } from "../src/lib/requirements/getRequirements";
import { MemoryRequirementStore } from "../src/lib/requirements/memoryStore";
import { checksheetSchema, show } from "../src/lib/requirements/schema";
import { GS_GOLD, GS_GOLD_TOTAL } from "../src/lib/requirements/gsGold";

const scmHtml = readFileSync(new URL("../samples/checksheet-scm-2025.html", import.meta.url), "utf8");

function setup(pages: Record<string, string>, now = new Date("2026-12-14T12:00:00Z")) {
  const store = new MemoryRequirementStore();
  store.programs.set("BASCMBS", { campus: "ASU00", slug: "supply-chain-management", college: null });
  const snapshots = new MemorySnapshotStore();
  const requested: string[] = [];
  const clock = { now };
  const deps: Deps = {
    store,
    snapshots,
    degrees: {
      async getText(path: string) {
        requested.push(path);
        if (!(path in pages)) throw new Error(`404 ${path}`);
        return pages[path];
      },
    },
    readVerified: () => null,
    now: () => clock.now,
  };
  return { deps, store, snapshots, requested, clock };
}

const majorPage = `<a href="/checksheet/2026/CBA/BASCMBS/null">Curriculum</a>`;
const pages = {
  "/bachelors/major/ASU00/BASCMBS/supply-chain-management": majorPage,
  "/checksheet/2025/CBA/BASCMBS/null": scmHtml,
};

describe("getRequirements", () => {
  it("finds the college on the major page, then fetches, stores and snapshots the checksheet", async () => {
    const { deps, store, snapshots, requested } = setup(pages);
    const set = await getRequirements(deps, { plan: "bascmbs", year: 2025 });
    expect(requested).toEqual(["/bachelors/major/ASU00/BASCMBS/supply-chain-management", "/checksheet/2025/CBA/BASCMBS/null"]);
    expect(set.source).toBe("parsed");
    expect(set.college).toBe("CBA");
    expect(set.sheet.requirements).toHaveLength(33);
    expect(store.programs.get("BASCMBS")?.college).toBe("CBA");
    expect(snapshots.rows.map((r) => r.source)).toEqual(["checksheet"]);
  });

  it("uses the cache for 7 days, then fetches again", async () => {
    const t = setup(pages);
    await getRequirements(t.deps, { plan: "BASCMBS", year: 2025 });
    t.clock.now = new Date("2026-12-20T12:00:00Z"); // 6 days later
    await getRequirements(t.deps, { plan: "BASCMBS", year: 2025 });
    expect(t.requested).toHaveLength(2);
    t.clock.now = new Date("2026-12-22T12:00:00Z"); // 8 days later; college now known, no major page
    await getRequirements(t.deps, { plan: "BASCMBS", year: 2025 });
    expect(t.requested.slice(2)).toEqual(["/checksheet/2025/CBA/BASCMBS/null"]);
  });

  it("refuses a page that shows another catalog year", async () => {
    const { deps, store } = setup({ "/checksheet/2026/CBA/BASCMBS/null": scmHtml });
    await expect(getRequirements(deps, { plan: "BASCMBS", year: 2026, college: "CBA" })).rejects.toThrow(
      /catalog year 2025, expected 2026/,
    );
    expect(store.sets.size).toBe(0);
  });

  it("prefers a hand-verified file", async () => {
    const { deps, requested } = setup(pages);
    const parsed = await getRequirements(setup(pages).deps, { plan: "BASCMBS", year: 2025 });
    const verified = checksheetSchema.parse(JSON.parse(JSON.stringify(parsed.sheet))); // as if read from JSON
    deps.readVerified = (plan, year) => (plan === "BASCMBS" && year === 2025 ? verified : null);
    const set = await getRequirements(deps, { plan: "BASCMBS", year: 2025 });
    expect(set.source).toBe("verified");
    expect(requested).toEqual([]);
  });

  it("asks for --college when the plan is unknown", async () => {
    const { deps } = setup(pages);
    await expect(getRequirements(deps, { plan: "XXXXXBS", year: 2025 })).rejects.toBeInstanceOf(RequirementsError);
  });

  it("adds General Studies Gold (35 credits, nine areas) for 2024+ catalogs only", async () => {
    const { deps } = setup(pages);
    const set = await getRequirements(deps, { plan: "BASCMBS", year: 2025 });
    expect(set.generalStudies).toBe(GS_GOLD);
    expect(GS_GOLD).toHaveLength(9);
    expect(GS_GOLD.reduce((n, r) => n + (r.credits ?? 0), 0)).toBe(GS_GOLD_TOTAL);
    expect(GS_GOLD.map((r) => show(r.rule))).toContain("filter:any [SOBE]");
  });
});
