// getRequirements(plan, year): the degree requirements for one major and catalog year.
//
// Order of sources:
//   1. data/requirements/{PLAN}-{YEAR}.json  -- checked by hand against DARS ("verified")
//   2. the database, if fetched less than 7 days ago ("parsed")
//   3. degrees.asu.edu: fetch the checksheet, keep the raw HTML as a snapshot, parse, save ("parsed")
// General Studies Gold is added for catalog years 2024 and later.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { SnapshotStore } from "../db/snapshots";
import { parseChecksheet } from "../checksheet/parseChecksheet";
import { checksheetPath, collegeFromMajorPage, majorPath } from "../programs/programs";
import { GS_GOLD } from "./gsGold";
import { checksheetSchema, type Checksheet, type Requirement } from "./schema";

export const CACHE_DAYS = 7;
export const FIRST_GOLD_YEAR = 2024; // General Studies Gold starts with Fall 2024 students

export type Source = "verified" | "parsed";

export type StoredSet = {
  plan: string;
  catalogYear: number;
  college: string;
  source: Source;
  sheet: Checksheet;
  fetchedAt: Date;
};

export type RequirementSet = StoredSet & {
  generalStudies: Requirement[] | null; // null: older catalog (General Studies Maroon), not supported yet
};

export interface RequirementStore {
  getSet(plan: string, year: number): Promise<StoredSet | null>;
  putSet(set: StoredSet): Promise<void>;
  getProgram(plan: string): Promise<{ campus: string; slug: string; college: string | null } | null>;
  setProgramInfo(plan: string, info: { college: string; title: string | null }): Promise<void>;
}

export type Deps = {
  store: RequirementStore;
  snapshots: SnapshotStore;
  degrees: { getText(path: string): Promise<string> }; // AsuClient with baseUrl degrees.asu.edu
  readVerified?: (plan: string, year: number) => Checksheet | null;
  now?: () => Date;
};

export class RequirementsError extends Error {}

export function readVerifiedFile(plan: string, year: number, dir = join(process.cwd(), "data/requirements")) {
  const file = join(dir, `${plan}-${year}.json`);
  if (!existsSync(file)) return null;
  return checksheetSchema.parse(JSON.parse(readFileSync(file, "utf8")));
}

export async function getRequirements(
  deps: Deps,
  args: { plan: string; year: number; college?: string; force?: boolean },
): Promise<RequirementSet> {
  const plan = args.plan.toUpperCase();
  const { year } = args;
  const now = deps.now?.() ?? new Date();
  const withGs = (s: StoredSet): RequirementSet => ({ ...s, generalStudies: year >= FIRST_GOLD_YEAR ? GS_GOLD : null });

  const verified = (deps.readVerified ?? readVerifiedFile)(plan, year);
  if (verified) {
    return withGs({ plan, catalogYear: year, college: verified.college ?? "", source: "verified", sheet: verified, fetchedAt: now });
  }

  if (!args.force) {
    const cached = await deps.store.getSet(plan, year);
    if (cached && now.getTime() - cached.fetchedAt.getTime() < CACHE_DAYS * 86_400_000) return withGs(cached);
  }

  const college = args.college ?? (await resolveCollege(deps, plan));
  const path = checksheetPath(year, college, plan);
  const html = await deps.degrees.getText(path);
  await deps.snapshots.save("checksheet", { plan, year: String(year), college }, { html });

  const sheet = parseChecksheet(html);
  // The page can quietly show something else (another year, an error page); refuse to store it.
  if (sheet.plan !== plan) throw new RequirementsError(`${path}: page shows plan ${sheet.plan}, expected ${plan}`);
  if (sheet.catalogYear !== year)
    throw new RequirementsError(`${path}: page shows catalog year ${sheet.catalogYear}, expected ${year}`);
  if (sheet.requirements.length === 0) throw new RequirementsError(`${path}: no requirement rows found`);

  const set: StoredSet = { plan, catalogYear: year, college, source: "parsed", sheet, fetchedAt: now };
  await deps.store.putSet(set);
  await deps.store.setProgramInfo(plan, { college, title: sheet.title });
  return withGs(set);
}

// College code: from the database if we saw it before, otherwise from the major page's checksheet link.
async function resolveCollege(deps: Deps, plan: string): Promise<string> {
  const program = await deps.store.getProgram(plan);
  if (!program) throw new RequirementsError(`Unknown plan ${plan}. Run "npm run programs" first, or pass --college.`);
  if (program.college) return program.college;
  const page = await deps.degrees.getText(majorPath({ campus: program.campus, plan, slug: program.slug }));
  const found = collegeFromMajorPage(page, plan);
  if (!found) throw new RequirementsError(`No checksheet link on the ${plan} major page. Pass --college.`);
  return found.college;
}
