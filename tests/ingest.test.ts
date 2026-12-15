import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AsuClient } from "../src/lib/asu/client";
import { extractSubjectCodes, runIngest } from "../src/lib/asu/ingest";
import { MemorySnapshotStore } from "../src/lib/db/snapshots";
import type { CourseRecord } from "../src/lib/asu/normalize";

const cse240 = readFileSync(
  new URL("../samples/courses-cse240-2271.json", import.meta.url),
  "utf8",
);

const noWait = { minIntervalMs: 0, sleep: async () => {}, now: () => 0 };

describe("runIngest", () => {
  it("fetches each subject, saves raw snapshots and normalized courses", async () => {
    const urls: string[] = [];
    const client = new AsuClient({
      ...noWait,
      fetchImpl: async (url) => {
        urls.push(url);
        if (url.includes("subject=BAD"))
          return new Response("oops", { status: 404 });
        return new Response(url.includes("subject=CSE") ? cse240 : "[]");
      },
    });
    const store = new MemorySnapshotStore();
    const saved: CourseRecord[] = [];
    const summary = await runIngest({
      client,
      store,
      term: "2271",
      subjects: ["CSE", "MAT", "BAD"],
      saveCourses: async (cs) => void saved.push(...cs),
    });
    expect(urls).toHaveLength(3);
    expect(summary).toMatchObject({
      subjects: 3,
      courses: 1,
      withPrereqText: 1,
    });
    expect(summary.failedSubjects.map((f) => f.subject)).toEqual(["BAD"]);
    expect(store.rows.map((r) => r.source)).toEqual(["courses", "courses"]);
    expect(saved[0].catalogNbr).toBe("240");
  });

  it("prunes old snapshots, keeping the newest per request", async () => {
    const store = new MemorySnapshotStore();
    for (let i = 0; i < 5; i++)
      await store.save("courses", { subject: "CSE", term: "2271" }, { run: i });
    await store.save("courses", { subject: "MAT", term: "2271" }, { run: 0 });
    expect(await store.prune(2)).toBe(3);
    expect(
      store.rows
        .filter((r) => r.params.subject === "CSE")
        .map((r) => (r.payload as { run: number }).run),
    ).toEqual([4, 3]);
  });
});

describe("extractSubjectCodes", () => {
  it("accepts strings or objects and rejects an unknown shape", () => {
    expect(extractSubjectCodes(["MAT", "CSE", "CSE"])).toEqual(["CSE", "MAT"]);
    expect(
      extractSubjectCodes([{ SUBJECT: "ACC" }, { subject: "BIO" }]),
    ).toEqual(["ACC", "BIO"]);
    expect(() => extractSubjectCodes({ weird: 1 })).toThrow(/--subjects/);
  });
  it("reads the real subjects response (CODE, not the 'ABS: ...' SUBJECT label)", () => {
    const real = [
      {
        CODE: "ABS",
        DESCR: "Applied Biological Sciences",
        SUBJECT: "ABS: Applied Biological Sciences",
      },
      { CODE: "ACC", DESCR: "Accountancy", SUBJECT: "ACC: Accountancy" },
      {
        CODE: "AIX",
        DESCR: "Artificial Intelligence",
        SUBJECT: "AIX: Artificial Intelligence",
      },
    ];
    expect(extractSubjectCodes(real)).toEqual(["ABS", "ACC", "AIX"]);
  });
});
