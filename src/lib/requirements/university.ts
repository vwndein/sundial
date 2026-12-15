// University-wide graduation checks, as the DARS audit lists them (CS, catalog 2025-26, read Dec 14, 2026).
// They apply to every bachelor's degree; the matcher (Step 5) checks them after the major and GS sets.
export const UNIVERSITY_RULES = {
  totalCredits: 120,
  upperDivisionCredits: 45, // a program may ask for more (its checksheet header)
  residentCredits: 30, // credits taken at ASU
  maxTwoYearCredits: 64, // credits from community colleges that count toward the 120
  minAsuGpa: 2.0,
} as const;
