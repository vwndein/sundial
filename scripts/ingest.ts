// Nightly ingestion entry point.
//   npm run ingest -- --term 2271                 (all subjects)
//   npm run ingest -- --term 2271 --subjects CSE,MAT
import { parseArgs } from "node:util";
import { PrismaClient } from "@prisma/client";
import { AsuClient } from "../src/lib/asu/client";
import { runIngest } from "../src/lib/asu/ingest";
import { PrismaSnapshotStore } from "../src/lib/db/prismaSnapshots";

const { values } = parseArgs({
  options: {
    term: { type: "string", default: "2271" },
    subjects: { type: "string" },
    keep: { type: "string", default: "3" }, // raw snapshots kept per request
  },
});

const db = new PrismaClient();
const store = new PrismaSnapshotStore(db);
const client = new AsuClient({ minIntervalMs: 1500 });

async function main() {
  const started = Date.now();
  const summary = await runIngest({
    client,
    store,
    term: values.term!,
    subjects: values.subjects?.split(",").map((s) => s.trim().toUpperCase()),
    log: console.log,
    saveCourses: async (courses) => {
      for (const c of courses) {
        const data = {
          crseId: c.crseId,
          title: c.title,
          unitsMin: c.unitsMin,
          unitsMax: c.unitsMax,
          repeatable: c.repeatable,
          gsGold: c.gsGold,
          enrollReq: c.enrollReq,
        };
        const key = { subject: c.subject, catalogNbr: c.catalogNbr };
        await db.course.upsert({
          where: { subject_catalogNbr: key },
          create: { ...key, ...data },
          update: data,
        });
      }
    },
  });
  const pruned = await store.prune(Number(values.keep));
  console.log(
    JSON.stringify(
      {
        ...summary,
        prunedSnapshots: pruned,
        requests: client.requestCount,
        seconds: Math.round((Date.now() - started) / 1000),
      },
      null,
      2,
    ),
  );
  // Exit non-zero if most subjects failed, so the GitHub Actions run shows red.
  if (summary.failedSubjects.length > summary.subjects / 2)
    process.exitCode = 1;
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
