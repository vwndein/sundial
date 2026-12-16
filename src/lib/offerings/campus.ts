// ASU campuses a student can plan for. "ALL" = any campus (the default).
// Offering.location values: TEMPE, POLY, WEST, DTPHX, ICOURSE (online, open to campus students), ASUONLINE (closed to them), ...
export const CAMPUSES = [
  { id: "ALL", label: "Any campus" },
  { id: "TEMPE", label: "Tempe" },
  { id: "POLY", label: "Polytechnic" },
  { id: "WEST", label: "West Valley" },
  { id: "DTPHX", label: "Downtown Phoenix" },
] as const;
export type CampusId = (typeof CAMPUSES)[number]["id"];
export const CAMPUS_IDS = CAMPUSES.map((c) => c.id) as [CampusId, ...CampusId[]];
export const campusLabel = (id: string | null | undefined) => CAMPUSES.find((c) => c.id === id)?.label ?? "Any campus";

// Does a section at this location count for a student on this campus? iCourse counts everywhere.
export function countsFor(campus: CampusId, location: string): boolean {
  if (location === "ASUONLINE") return false;
  return campus === "ALL" || location === campus || location === "ICOURSE";
}
