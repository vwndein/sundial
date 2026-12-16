// Recompute OfferingPattern for every course and every campus from all terms fetched so far.
// Only active sections count, never ASU Online (closed to campus students); iCourse counts for every campus.
import type { PrismaClient } from "@prisma/client";
import { buildPatterns } from "./buildPatterns";
import { CAMPUS_IDS, countsFor } from "./campus";

export async function recomputePatterns(db: PrismaClient): Promise<Record<string, Record<string, number>>> {
  const ingests = await db.classIngest.findMany({ select: { subject: true, term: true } });
  const offerings = await db.offering.findMany({
    where: { status: "A", asuOnlineOnly: false },
    distinct: ["subject", "catalogNbr", "term", "location"],
    select: { subject: true, catalogNbr: true, term: true, location: true },
  });
  const courses = await db.course.findMany({ select: { subject: true, catalogNbr: true } });
  const out: Record<string, Record<string, number>> = {};
  await db.offeringPattern.deleteMany({});
  for (const campus of CAMPUS_IDS) {
    const mine = offerings.filter((o) => countsFor(campus, o.location));
    const data = buildPatterns(courses, mine, ingests).map((p) => ({
      campus,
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
    for (let i = 0; i < data.length; i += 1000) await db.offeringPattern.createMany({ data: data.slice(i, i + 1000) });
    const dist: Record<string, number> = {};
    for (const d of data) dist[d.pattern] = (dist[d.pattern] ?? 0) + 1;
    out[campus] = dist;
  }
  return out;
}
