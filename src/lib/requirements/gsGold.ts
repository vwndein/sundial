// General Studies Gold: university-wide requirements for students who start in Fall 2024 or later.
// Source: https://catalog.asu.edu/ug_gsr (read Dec 14, 2026): nine areas, 35 credit hours.
// The major checksheet does not list these, so Sundial adds them as a second requirement set.
//
// A course counts for an area when it carries the designation (Course.gsGold, from the catalog API).
// The same course may also count toward the major: "PSY Elective AND (SOBE)" on the SCM checksheet
// is written exactly so that one course covers both.
//
// Codes: SOBE, SCIT, QTRS, MATH, CIVI, GCSI and SUST appear on checksheets. HUAD and AMIT do not
// appear on the two checksheets we have; check them against the database:
//   SELECT DISTINCT unnest("gsGold") AS code FROM "Course" ORDER BY 1;
import type { Requirement } from "./schema";

const area = (gs: string, label: string, credits: number, notes: string[] = []): Requirement => ({
  group: "General Studies Gold",
  rule: { type: "courseFilter", label: `${label} (${gs})`, gs },
  minGrade: null,
  credits,
  notes,
  rawText: `${label} (${gs})`,
  needsReview: false,
});

export const GS_GOLD_TOTAL = 35;

export const GS_GOLD: Requirement[] = [
  area("HUAD", "Humanities, Arts and Design", 6, ["Two courses."]),
  area("SOBE", "Social and Behavioral Sciences", 3),
  area("SCIT", "Scientific Thinking in Natural Sciences", 8, ["Two courses; these courses include lab experiences."]),
  area("QTRS", "Quantitative Reasoning", 3),
  area("MATH", "Mathematics", 3, [
    "Must be completed by 30 credit hours in residence at ASU; after that, a MAT course every semester until met.",
  ]),
  area("AMIT", "American Institutions", 3),
  area("CIVI", "Governance and Civic Engagement", 3),
  area("GCSI", "Global Communities, Societies and Individuals", 3),
  area("SUST", "Sustainability", 3),
];
