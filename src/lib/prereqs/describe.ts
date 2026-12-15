// A prerequisite tree in plain English, for the course detail panel.
import type { PNode } from "./schema";

export function describePrereq(n: PNode | null, top = true): string {
  if (!n) return "None";
  switch (n.type) {
    case "course":
      return `${n.subject} ${n.catalogNbr}${n.minGrade ? ` (${n.minGrade} or better)` : ""}${n.timing === "concurrent" ? " (may be taken at the same time)" : ""}`;
    case "allOf": {
      const s = n.args.map((a) => describePrereq(a, false)).join(" and ");
      return top ? s : `(${s})`;
    }
    case "oneOf": {
      const s = n.args.map((a) => describePrereq(a, false)).join(" or ");
      return top ? s : `(${s})`;
    }
    case "standing":
      return n.minCredits !== null ? `${n.minCredits}+ credit hours` : n.text;
    case "gpa":
      return `GPA ${n.min.toFixed(2)}+`;
    default:
      return n.text;
  }
}
