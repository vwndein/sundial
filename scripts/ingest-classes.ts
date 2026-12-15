// Step 2: fetch sections for several terms, then infer when each course is offered.
//   npm run ingest:classes -- --terms 2251,2254,2257,2261,2264,2267,2271 --subjects CSE
//   npm run ingest:classes -- --terms 2251,2254,2257,2261,2264,2267,2271        (all subjects)
// Past terms never change, so a (term, subject) already fetched is skipped unless --force.
// The current term (--current, default 2271) is always fetched again.
import { parseArgs } from "node:util";
import { PrismaClient } from "@prisma/client";
import { AsuClient } from "../src/lib/asu/client";
import { fetchAllClasses, PaginationError } from "../src/lib/asu/classes";
import { PrismaSnapshotStore } from "../src/lib/db/prismaSnapshots";
import { buildPatterns } from "../src/lib/offerings/buildPatterns";

const { values } = parseArgs({
  options: {
    terms: { type: "string" },
    subjects: { type: "string" },
    current: { type: "string", default: "2271" },
    force: { type: "boolean", default: false },
  },
});

const db = new PrismaClient();
const store = new PrismaSnapshotStore(db);
const client = new AsuClient({ minIntervalMs: 1500 });

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set. Run: cp .env.example .env");
  await db.$queryRaw`SELECT 1`;
  if (!values.terms) throw new Error("Pass --terms, e.g. --terms 2251,2254,2257,2261,2264,2267,2271");

  const terms = values.terms.split(",").map((t) => t.trim());
  const subjects = values.subjects
    ? values.subjects.split(",").map((s) => s.trim().toUpperCase())
    : (await db.course.findMany({ distinct: ["subject"], select: { subject: true }, orderBy: { subject: "asc" } })).map(
        (r: { subject: string }) => r.subject,
      );

  const started = Date.now();
  const failures: { term: string; subject: string; error: string }[] = [];
  let fetched = 0;
  let skipped = 0;
  let sections = 0;

  for (const term of terms) {
    for (const [i, subject] of subjects.entries()) {
      const tag = `[${term} ${i + 1}/${subjects.length}] ${subject}`;
      if (!values.force && term < values.current!) {
        const done = await db.classIngest.findUnique({ where: { term_subject: { term, subject } } });
        if (done) {
          skipped++;
          continue;
        }
      }
      try {
        const r = await fetchAllClasses(client, store, term, subject);
        await db.$transaction([
          db.offering.deleteMany({ where: { term, subject } }),
          db.offering.createMany({ data: r.offerings, skipDuplicates: true }),
          db.classIngest.upsert({
            where: { term_subject: { term, subject } },
            create: { term, subject, sections: r.offerings.length, pages: r.pages },
            update: { sections: r.offerings.length, pages: r.pages, finishedAt: new Date() },
          }),
        ]);
        fetched++;
        sections += r.offerings.length;
        console.log(`${tag}: ${r.offerings.length}/${r.total} sections, ${r.pages} page(s)`);
      } catch (err) {
        failures.push({ term, subject, error: (err as Error).message });
        console.log(`${tag}: FAILED ${(err as Error).message}`);
        // A pagination error means the scroll parameter is wrong: every big subject will fail the same way.
        if (err instanceof PaginationError) throw err;
      }
    }
  }

  const patterns = await recomputePatterns();
  console.log(
    JSON.stringify(
      { terms, subjects: subjects.length, fetched, skipped, sections, failures, patterns, requests: client.requestCount, seconds: Math.round((Date.now() - started) / 1000) },
      null,
      2,
    ),
  );
  if (failures.length > 0) process.exitCode = 1;
}

// Recompute OfferingPattern for every course from all terms fetched so far.
// Only campus-available sections count: active, and not ASU Online (iCourse counts).
async function recomputePatterns(): Promise<Record<string, number>> {
  const ingests = await db.classIngest.findMany({ select: { subject: true, term: true } });
  const offerings = await db.offering.findMany({
    where: { status: "A", asuOnlineOnly: false },
    distinct: ["subject", "catalogNbr", "term"],
    select: { subject: true, catalogNbr: true, term: true },
  });
  const courses = await db.course.findMany({ select: { subject: true, catalogNbr: true } });
  const data = buildPatterns(courses, offerings, ingests).map((p) => ({
    subject: p.subject,
    catalogNbr: p.catalogNbr,
    pattern: p.pattern,
    summer: p.summer,
    fallOffered: p.counts.fall.offered,
    fallObserved: p.counts.fall.observed,
    springOffered: p.counts.spring.offered,
    springObserved: p.counts.spring.observed,
    summerOffered: p.counts.summer.offered,
    summerObserved: p.counts.summer.observed,
    lastOffered: p.lastOffered,
    confidence: p.confidence,
  }));
  await db.offeringPattern.deleteMany({});
  for (let i = 0; i < data.length; i += 1000) await db.offeringPattern.createMany({ data: data.slice(i, i + 1000) });

  const dist: Record<string, number> = {};
  for (const d of data) dist[d.pattern] = (dist[d.pattern] ?? 0) + 1;
  return dist;
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
