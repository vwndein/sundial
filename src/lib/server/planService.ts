// What the web app's API routes call. Plain data in, plain data out (no functions), so the result can be
// sent as JSON. The same audit/plan functions run in the CLI (scripts/plan.ts) and in tests.
import { pathsOf } from "@/lib/planner/paths";
import { AsuClient, DEGREES_BASE } from "../asu/client";
import { PrismaRequirementStore } from "../db/prismaRequirements";
import { PrismaSnapshotStore } from "../db/prismaSnapshots";
import { audit, withStudentDesignations, type SlotResult } from "../planner/audit";
import type { Attempt, StudentRecord } from "../planner/model";
import { buildPlan, compareGraduation, type Plan, type PlanOptions } from "../planner/plan";
import { getRequirements } from "../requirements/getRequirements";
import { getCatalog } from "./catalog";
import type { CampusId } from "@/lib/offerings/campus";
import { db } from "./db";
import { programWordsFor, titleFromSlug } from "./programs";

export type SlotFilter = { subjects?: string[]; minLevel?: number; maxLevel?: number; gs?: string; exclude?: string[] };
// options: named courses the slot lists; filter: for "any course with HUAD", "any CSE 4xx", the search limits.
// paths: for a slot with alternatives ("ENG 101 + 102, or 107 + 108, or 105"), each way to finish it.
export type SlotView = Omit<SlotResult, "accepts" | "rule"> & { options: string[]; filter?: SlotFilter; paths?: string[][] };

export type PlanResponse = {
  program: { plan: string; year: number; title: string; source: "verified" | "parsed"; college: string };
  totals: { earned: number; inProgress: number; upperDivision: number; needTotal: number; needUpper: number };
  slots: SlotView[];
  plan: Plan;
  base?: { graduation: string | null; comparison: string }; // set when what-if options were given
  current: { term: string; courses: { code: string; title: string; units: number }[] }; // "Taking now"
};

const degrees = () => new AsuClient({ baseUrl: DEGREES_BASE, minIntervalMs: 1500 });

export async function requirementsFor(plan: string, year: number) {
  return getRequirements(
    { store: new PrismaRequirementStore(db), snapshots: new PrismaSnapshotStore(db), degrees: degrees() },
    { plan, year },
  );
}

// Up to 40 named courses a slot accepts, for the "pick a course" lists in the UI.
function optionsOf(s: SlotResult): string[] {
  const out: string[] = [];
  const walk = (n: SlotResult["rule"]) => {
    if (!n || out.length >= 40) return;
    if (n.type === "course") out.push(`${n.course.subject} ${n.course.catalogNbr}`);
    else if (n.type === "allOf" || n.type === "oneOf") n.args.forEach(walk);
    else if (n.type === "courseList") n.areas.forEach((a) => a.options.forEach(walk));
  };
  walk(s.rule);
  return [...new Set(out)];
}

export async function runPlan(input: {
  plan: string;
  year: number;
  attempts: Attempt[];
  campus?: CampusId;
  options: Omit<PlanOptions, "startTerm"> & { startTerm?: string };
}): Promise<PlanResponse> {
  const [reqs, baseCatalog] = await Promise.all([requirementsFor(input.plan, input.year), getCatalog(db, input.campus ?? "ALL")]);
  const program = await db.program.findUnique({ where: { plan: reqs.plan } });
  const title = reqs.sheet.title ?? (program ? titleFromSlug(program.slug) : reqs.plan);
  const student: StudentRecord = { attempts: input.attempts, programWords: programWordsFor(title, reqs.college) };
  const catalog = withStudentDesignations(baseCatalog, student);
  const a = audit(student, catalog, reqs.sheet, reqs.generalStudies);

  const startTerm = input.options.startTerm ?? process.env.SUNDIAL_START_TERM ?? "2277";
  const opts: PlanOptions = { ...input.options, startTerm };
  const isWhatIf = !!(opts.maxCredits || opts.includeSummer || opts.retake?.length || Object.keys(opts.notBefore ?? {}).length || Object.keys(opts.maxCreditsByTerm ?? {}).length);
  const plan = buildPlan(a, catalog, student, opts);
  const basePlan = isWhatIf ? buildPlan(a, catalog, student, { startTerm, prefer: opts.prefer, avoid: opts.avoid, pin: opts.pin }) : null;

  const currentTerm = process.env.SUNDIAL_CURRENT_TERM ?? "2271";
  const current = {
    term: currentTerm,
    courses: input.attempts
      .filter((x) => x.status === "inProgress")
      .map((x) => ({ code: x.code, title: catalog.get(x.code)?.title ?? x.code, units: catalog.get(x.code)?.units ?? 3 })),
  };

  return {
    current,
    program: { plan: reqs.plan, year: reqs.catalogYear, title, source: reqs.source, college: reqs.college },
    totals: a.totals,
    slots: a.slots.map(({ accepts, rule, ...s }) => {
      const filter: SlotFilter | undefined =
        rule?.type === "courseFilter"
          ? { subjects: rule.subjects, minLevel: rule.minLevel, maxLevel: rule.maxLevel, gs: rule.gs, exclude: rule.exclude }
          : rule?.type === "courseList" && rule.gs
            ? { gs: rule.gs }
            : undefined;
      const paths = s.kind === "fixed" ? pathsOf(rule) : null;
      return { ...s, options: optionsOf({ ...s, rule } as SlotResult), filter, paths: paths && paths.length > 1 ? paths : undefined };
    }),
    plan,
    base: basePlan ? { graduation: basePlan.graduation, comparison: compareGraduation(basePlan, plan) } : undefined,
  };
}
