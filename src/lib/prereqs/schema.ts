// Prerequisite trees: what a student must have done before (or while) taking a course.
// ASU publishes prerequisites as free text (Course.enrollReq), e.g. for CSE 240:
//   "Prerequisite(s): ACO 102 with C or better OR CSE 205 with C or better OR Geographic Information
//    Science major; GIS 222 with C or better OR SCAI graduate student; Credit is allowed for only
//    ACO 240 or CSE 240 OR Visiting University Student"
// Step 4 turns each distinct string into a PrereqParse with Claude. This file is the target format.
import { createHash } from "node:crypto";
import { z } from "zod";

export type PNode =
  // timing "concurrent": may be taken in the same term ("pre- or corequisite")
  | { type: "course"; subject: string; catalogNbr: string; minGrade: string | null; timing: "before" | "concurrent" }
  | { type: "allOf"; args: PNode[] }
  | { type: "oneOf"; args: PNode[] }
  | { type: "standing"; minCredits: number | null; text: string } // "minimum 56 hours", "junior standing"
  | { type: "program"; text: string } // a major, college, graduate student, visiting student...
  | { type: "gpa"; min: number }
  | { type: "placement"; text: string } // placement test or score
  | { type: "permission"; text: string } // instructor or department approval
  | { type: "text"; text: string }; // anything else

export type PrereqParse = {
  requires: PNode | null; // null = no requirement
  creditOnlyOne: string[]; // "Credit is allowed for only ACO 240 or CSE 240" -> ["ACO 240", "CSE 240"]
  ambiguous: boolean; // the text can reasonably be read more than one way
  ambiguityReason: string | null;
};

export const pnodeSchema: z.ZodType<PNode> = z.lazy(() =>
  z.discriminatedUnion("type", [
    z.object({
      type: z.literal("course"),
      subject: z.string().regex(/^[A-Z]{2,4}$/),
      catalogNbr: z.string().regex(/^\d{3}[A-Z]?$/),
      minGrade: z.string().nullable(),
      timing: z.enum(["before", "concurrent"]),
    }),
    z.object({ type: z.literal("allOf"), args: z.array(pnodeSchema).min(2) }),
    z.object({ type: z.literal("oneOf"), args: z.array(pnodeSchema).min(2) }),
    z.object({ type: z.literal("standing"), minCredits: z.number().nullable(), text: z.string() }),
    z.object({ type: z.literal("program"), text: z.string().min(1) }),
    z.object({ type: z.literal("gpa"), min: z.number().min(0).max(4.33) }),
    z.object({ type: z.literal("placement"), text: z.string().min(1) }),
    z.object({ type: z.literal("permission"), text: z.string().min(1) }),
    z.object({ type: z.literal("text"), text: z.string().min(1) }),
  ]),
) as z.ZodType<PNode>;

export const prereqParseSchema = z.object({
  requires: pnodeSchema.nullable(),
  creditOnlyOne: z.array(z.string().regex(/^[A-Z]{2,4} \d{3}[A-Z]?$/)),
  ambiguous: z.boolean(),
  ambiguityReason: z.string().nullable(),
});

// Same text, same hash: 12,711 courses share 4,025 distinct undergraduate strings.
export const normalizeReq = (s: string) => s.replace(/\s+/g, " ").trim();
export const reqHash = (s: string) => createHash("sha256").update(normalizeReq(s)).digest("hex").slice(0, 32);

// ---------- canonical form, for comparing two parses ----------
// allOf(A, allOf(B, C)) == allOf(C, B, A): flatten, sort, drop wording from free-text nodes.
export function canon(n: PNode | null): string {
  if (!n) return "none";
  switch (n.type) {
    case "course":
      return `${n.subject} ${n.catalogNbr}${n.minGrade ? `>=${n.minGrade}` : ""}${n.timing === "concurrent" ? "~" : ""}`;
    case "allOf":
    case "oneOf": {
      const flat = n.args.flatMap((a) => (a.type === n.type ? (a as { args: PNode[] }).args : [a]));
      const parts = [...new Set(flat.map(canon))].sort();
      if (parts.length === 1) return parts[0];
      return `${n.type === "allOf" ? "ALL" : "ANY"}(${parts.join(", ")})`;
    }
    case "standing":
      return n.minCredits !== null ? `standing>=${n.minCredits}` : "standing";
    case "gpa":
      return `gpa>=${n.min}`;
    default:
      return n.type; // program, placement, permission, text: the kind matters, the wording does not
  }
}

export function coursesIn(n: PNode | null, out = new Set<string>()): Set<string> {
  if (!n) return out;
  if (n.type === "course") out.add(`${n.subject} ${n.catalogNbr}`);
  if (n.type === "allOf" || n.type === "oneOf") n.args.forEach((a) => coursesIn(a, out));
  return out;
}
