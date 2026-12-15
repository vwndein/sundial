// Letter grades in ASU order. "Y" is a pass in pass/fail courses.
const ORDER = ["E", "D", "C", "C+", "B-", "B", "B+", "A-", "A", "A+"];

// Does `grade` meet a minimum like "C"? Unknown grades (in progress, or ticked without a grade) count as met;
// the audit marks them as in progress instead.
export function meetsGrade(grade: string | null | undefined, min: string | null | undefined): boolean {
  if (!min || !grade) return true;
  const g = grade.toUpperCase().trim();
  const m = min.toUpperCase().trim();
  if (m === "Y") return g === "Y" || ORDER.indexOf(g) >= ORDER.indexOf("C");
  if (g === "Y") return true;
  const gi = ORDER.indexOf(g);
  const mi = ORDER.indexOf(m);
  if (gi < 0 || mi < 0) return true; // unusual marks (I, X): do not block, the audit flags them
  return gi >= mi;
}

// Credit is earned with D or better (D counts toward 120 hours, not toward a "C or better" slot).
export const earnsCredit = (grade: string | null | undefined) => !grade || meetsGrade(grade, "D");

// Higher is better; unknown grades rank as a pass (C).
export const gradeRank = (g: string | null | undefined) => {
  if (!g) return ORDER.indexOf("C");
  const i = ORDER.indexOf(g.toUpperCase().trim());
  return g.toUpperCase().trim() === "Y" ? ORDER.indexOf("C") : i < 0 ? ORDER.indexOf("C") : i;
};
