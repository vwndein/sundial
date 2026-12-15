// Step 3: fetch, parse and store the requirements of one major for one catalog year.
//   npm run requirements -- --plan ESCSEBS --year 2025
//   npm run requirements -- --plan BASCMBS --year 2025 --college CBA --force
//   npm run requirements -- --plan ESCSEBS --year 2025 --write-verified   (start a hand-checked file)
// Prints a one-line-per-requirement summary to compare with DARS.
import { mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { PrismaClient } from "@prisma/client";
import { AsuClient, DEGREES_BASE } from "../src/lib/asu/client";
import { PrismaRequirementStore } from "../src/lib/db/prismaRequirements";
import { PrismaSnapshotStore } from "../src/lib/db/prismaSnapshots";
import { getRequirements } from "../src/lib/requirements/getRequirements";
import { show } from "../src/lib/requirements/schema";

const { values } = parseArgs({
  options: {
    plan: { type: "string" },
    year: { type: "string" },
    college: { type: "string" },
    force: { type: "boolean", default: false },
    "write-verified": { type: "boolean", default: false },
  },
});

const db = new PrismaClient();

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set. Run: cp .env.example .env");
  await db.$queryRaw`SELECT 1`;
  if (!values.plan || !values.year) throw new Error("Pass --plan and --year, e.g. --plan ESCSEBS --year 2025");

  const set = await getRequirements(
    {
      store: new PrismaRequirementStore(db),
      snapshots: new PrismaSnapshotStore(db),
      degrees: new AsuClient({ baseUrl: DEGREES_BASE, minIntervalMs: 1500 }),
    },
    { plan: values.plan, year: Number(values.year), college: values.college?.toUpperCase(), force: values.force },
  );

  const s = set.sheet;
  console.log(`${s.title} | plan ${set.plan} | college ${set.college} | catalog ${set.catalogYear} | source ${set.source}`);
  console.log(`total ${s.totalCredits} credits, upper division ${s.upperDivisionCredits}`);
  let listed = 0;
  for (const r of s.requirements) {
    listed += r.credits ?? 0;
    const flag = r.needsReview ? "  <-- REVIEW" : "";
    console.log(`  [${r.group}] ${r.credits ?? "-"} cr, grade ${r.minGrade ?? "-"}: ${show(r.rule)}${flag}`);
  }
  console.log(`listed on checksheet: ${listed} credits in ${s.requirements.length} rows; info rows: ${s.infoRows.length}`);
  if (set.generalStudies) {
    console.log("General Studies Gold:");
    for (const r of set.generalStudies) console.log(`  ${r.credits} cr: ${show(r.rule)}`);
  }

  if (values["write-verified"]) {
    mkdirSync("data/requirements", { recursive: true });
    const file = `data/requirements/${set.plan}-${set.catalogYear}.json`;
    writeFileSync(file, JSON.stringify(s, null, 2) + "\n");
    console.log(`Wrote ${file}. Compare it with DARS, fix it by hand, then commit it.`);
  }
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
