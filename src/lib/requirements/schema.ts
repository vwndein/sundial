// The requirement-tree format shared by degree requirements (Step 3) and prerequisites (Step 4).
// Everything stored in the database or in data/requirements/*.json is checked against these schemas.
import { z } from "zod";

export type Course = { subject: string; catalogNbr: string; title: string };

// "Any course that matches": "PSY Elective AND (SOBE)" or "400-Level CSE Elective".
// All given fields must match the same course.
export type CourseFilter = {
  type: "courseFilter";
  label: string; // the page's own wording, shown to the user
  subjects?: string[]; // e.g. ["PSY"]
  minLevel?: number; // 300 = upper division, 400 = 400-level
  maxLevel?: number;
  gs?: string; // General Studies Gold designation, e.g. "SOBE"
  exclude?: string[]; // courses that never count here, e.g. ["MAT 343"] (DARS "NOT FROM")
};

export type Node =
  | { type: "course"; course: Course }
  | { type: "allOf"; args: Node[] }
  | { type: "oneOf"; args: Node[] }
  // Pick from a named list. `gs` set: the chosen course must also carry that designation.
  | {
      type: "courseList";
      name: string;
      gs?: string;
      // Lab Science (DARS): at least this many of the credits from ONE area, the rest from another.
      minFromOneArea?: number;
      areas: { area: string | null; options: Node[] }[];
    }
  | CourseFilter
  | { type: "text"; text: string }; // a rule the parser does not understand -> "ask your advisor"

export type Requirement = {
  group: string;
  rule: Node | null;
  minGrade: string | null;
  credits: number | null; // with a list or a filter: total credits to earn from it
  notes: string[];
  rawText: string;
  needsReview: boolean; // the rule contains text the planner cannot check
};

export type Checksheet = {
  plan: string | null; // read back from the page, used to catch a wrong URL
  catalogYear: number | null; // 2025 for "2025 - 2026"
  college: string | null; // e.g. "CES", "CBA"
  title: string | null; // "Supply Chain Management, BS"
  totalCredits: number | null;
  upperDivisionCredits: number | null;
  requirements: Requirement[];
  infoRows: { group: string | null; text: string }[]; // notices, GPA checks, notes
  // Caps across requirements, e.g. "at most 6 credits of CSE 484/492/493/499, FSE 301/404" (from DARS).
  limits?: Limit[];
  // Set when a person checked this set against DARS by hand.
  review?: { source: string; date: string; changes: string[] };
};

export type Limit = { courses: string[]; maxCredits?: number; maxCourses?: number; note: string };

const courseSchema = z.object({ subject: z.string().min(2), catalogNbr: z.string().min(1), title: z.string() });

const filterSchema = z.object({
  type: z.literal("courseFilter"),
  label: z.string(),
  subjects: z.array(z.string()).optional(),
  minLevel: z.number().int().optional(),
  maxLevel: z.number().int().optional(),
  gs: z.string().optional(),
  exclude: z.array(z.string()).optional(),
});

export const nodeSchema: z.ZodType<Node> = z.lazy(() =>
  z.discriminatedUnion("type", [
    z.object({ type: z.literal("course"), course: courseSchema }),
    z.object({ type: z.literal("allOf"), args: z.array(nodeSchema).min(1) }),
    z.object({ type: z.literal("oneOf"), args: z.array(nodeSchema).min(1) }),
    z.object({
      type: z.literal("courseList"),
      name: z.string(),
      gs: z.string().optional(),
      minFromOneArea: z.number().positive().optional(),
      areas: z.array(z.object({ area: z.string().nullable(), options: z.array(nodeSchema) })),
    }),
    filterSchema,
    z.object({ type: z.literal("text"), text: z.string() }),
  ]),
) as z.ZodType<Node>;

export const requirementSchema = z.object({
  group: z.string(),
  rule: nodeSchema.nullable(),
  minGrade: z.string().nullable(),
  credits: z.number().nonnegative().nullable(),
  notes: z.array(z.string()),
  rawText: z.string(),
  needsReview: z.boolean(),
});

export const checksheetSchema = z.object({
  plan: z.string().nullable(),
  catalogYear: z.number().int().nullable(),
  college: z.string().nullable(),
  title: z.string().nullable(),
  totalCredits: z.number().nullable(),
  upperDivisionCredits: z.number().nullable(),
  requirements: z.array(requirementSchema),
  infoRows: z.array(z.object({ group: z.string().nullable(), text: z.string() })),
  limits: z
    .array(
      z.object({
        courses: z.array(z.string()).min(1),
        maxCredits: z.number().positive().optional(),
        maxCourses: z.number().int().positive().optional(),
        note: z.string(),
      }),
    )
    .optional(),
  review: z.object({ source: z.string(), date: z.string(), changes: z.array(z.string()) }).optional(),
});

// True if any part of the tree is free text.
export function hasText(n: Node | null): boolean {
  if (!n) return true;
  switch (n.type) {
    case "text":
      return true;
    case "allOf":
    case "oneOf":
      return n.args.some(hasText);
    case "courseList":
      return n.areas.some((a) => a.options.some(hasText));
    default:
      return false;
  }
}

// Compact one-line form of a tree, for logs, tests and the DARS comparison.
export function show(n: Node | null): string {
  if (!n) return "null";
  switch (n.type) {
    case "course":
      return `${n.course.subject} ${n.course.catalogNbr}`;
    case "allOf":
      return `(${n.args.map(show).join(" + ")})`;
    case "oneOf":
      return n.args.map(show).join(" | ");
    case "courseList":
      return `list:${n.name}${n.gs ? ` [${n.gs}]` : ""}`;
    case "courseFilter": {
      const parts = [
        n.subjects?.join("/") ?? "any",
        n.minLevel ? `${n.minLevel}+` : "",
        n.maxLevel ? `<=${n.maxLevel}` : "",
        n.gs ? `[${n.gs}]` : "",
        n.exclude?.length ? `not ${n.exclude.join(",")}` : "",
      ].filter(Boolean);
      return `filter:${parts.join(" ")}`;
    }
    case "text":
      return `text:${n.text}`;
  }
}
