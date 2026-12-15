// Turn raw offerings into one OfferingPattern per course.
// Observed terms are counted PER SUBJECT: a subject fetched for 1 term must not be judged
// against terms fetched only for other subjects (that made every MAT course "irregular").
import { inferPattern, type OfferingPattern } from "./inferPattern";

type CourseKey = { subject: string; catalogNbr: string };

export function buildPatterns(
  courses: CourseKey[],
  offerings: (CourseKey & { term: string })[], // campus-available sections only
  ingests: { subject: string; term: string }[], // (term, subject) pairs fully fetched
): (CourseKey & OfferingPattern)[] {
  const observedBySubject = new Map<string, Set<string>>();
  for (const i of ingests) {
    const set = observedBySubject.get(i.subject) ?? new Set<string>();
    set.add(i.term);
    observedBySubject.set(i.subject, set);
  }
  const offeredBy = new Map<string, Set<string>>();
  for (const o of offerings) {
    const k = `${o.subject} ${o.catalogNbr}`;
    const set = offeredBy.get(k) ?? new Set<string>();
    set.add(o.term);
    offeredBy.set(k, set);
  }
  // Subjects never fetched get no row at all: "no data" is not the same as "not offered".
  return courses.flatMap((c) => {
    const observed = observedBySubject.get(c.subject);
    if (!observed) return [];
    return [{ ...c, ...inferPattern(offeredBy.get(`${c.subject} ${c.catalogNbr}`) ?? [], observed) }];
  });
}
