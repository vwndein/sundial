// Request shapes shared by /api/plan and /api/saved. Limits keep one student's data small (well under 100 KB).
import { z } from "zod";
import { CAMPUS_IDS } from "../offerings/campus";

export const campus = z.enum(CAMPUS_IDS);

export const code = z.string().regex(/^[A-Z]{2,4} \d{3}[A-Z]?(-[A-Z]+)?$/);
export const term = z.string().regex(/^2\d\d[147]$/);

export const attempt = z.object({
  code,
  status: z.enum(["passed", "inProgress", "failed"]),
  grade: z.string().max(3).nullable().optional(),
  term: z.string().regex(/^\d{4}$/).optional(),
  gs: z.array(z.string().regex(/^[A-Z]{4}$/)).max(4).optional(),
});

export const whatIf = z.object({
  maxCredits: z.number().int().min(6).max(19).optional(), // above 19 only per term, with approval
  maxCreditsByTerm: z.record(term, z.number().int().min(6).max(24)).optional(),
  includeSummer: z.boolean().optional(),
  notBefore: z.record(code, term).optional(),
  retake: z.array(code).max(10).optional(),
});

const pins = z.record(z.string().max(20), term);
const prefer = z.record(z.string().max(40), z.array(code).max(10));
const avoid = z.array(code).max(50);

export const planOptions = whatIf.extend({
  startTerm: term.optional(),
  pin: pins.optional(),
  prefer: prefer.optional(),
  avoid: avoid.optional(),
});

// What the planner page keeps per (major, catalog year): in the browser, and in the account when signed in.
export const saved = z.object({
  attempts: z.array(attempt).max(120),
  prefer,
  avoid,
  pins,
  whatIf,
  campus: campus.optional(), // used when not signed in; signed in, the campus comes from the profile
  savedAt: z.string().datetime().optional(),
});
export type SavedData = z.infer<typeof saved>;

export const planKey = z.object({ plan: z.string().regex(/^[A-Z0-9]{4,12}$/), year: z.coerce.number().int().min(2020).max(2030) });

export const profilePatch = z.object({
  campus: campus.nullable().optional(),
  catalogYear: z.number().int().min(2020).max(2030).nullable().optional(),
});
