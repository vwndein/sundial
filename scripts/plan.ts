// Step 5: audit + term-by-term plan for one student, from the database and data/student.json.
//   npm run plan -- --plan ESCSEBS --year 2025
//   npm run plan -- --plan ESCSEBS --year 2025 --max 18 --summer            (what-if: overload, summer)
//   npm run plan -- --plan ESCSEBS --year 2025 --delay "CSE 486:2297"       (what-if: take it later)
//   npm run plan -- --plan ESCSEBS --year 2025 --retake "MAT 343"           (what-if: retake for a better grade)
// data/student.json is private (git-ignored). data/student.example.json shows the format.
import { existsSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { PrismaClient } from "@prisma/client";
import { AsuClient, DEGREES_BASE } from "../src/lib/asu/client";
import { PrismaRequirementStore } from "../src/lib/db/prismaRequirements";
import { PrismaSnapshotStore } from "../src/lib/db/prismaSnapshots";
import type { OfferingPattern, Pattern } from "../src/lib/offerings/inferPattern";
import { audit } from "../src/lib/planner/audit";
import type { Catalog, StudentRecord } from "../src/lib/planner/model";
import { buildPlan, compareGraduation, type Plan, type PlanOptions } from "../src/lib/planner/plan";
import { termLabel } from "../src/lib/planner/terms";
import { prereqParseSchema, reqHash } from "../src/lib/prereqs/schema";
import { getRequirements } from "../src/lib/requirements/getRequirements";

const { values } = parseArgs({
  options: {
    plan: { type: "string", default: "ESCSEBS" },
    year: { type: "string", default: "2025" },
    student: { type: "string", default: "data/student.json" },
    start: { type: "string", default: "2277" },
    max: { type: "string" },
    summer: { type: "boolean", default: false },
    delay: { type: "string", multiple: true },
    retake: { type: "string", multiple: true },
    json: { type: "boolean", default: false },
  },
});

const db = new PrismaClient();

async function loadCatalog(): Promise<Catalog> {
  const [courses, parses, patterns] = await Promise.all([
    db.course.findMany({ select: { subject: true, catalogNbr: true, title: true, unitsMin: true, gsGold: true, enrollReq: true } }),
    db.prereqParse.findMany({ select: { hash: true, status: true, result: true } }),
    db.offeringPattern.findMany(),
  ]);
  const parseBy = new Map<string, { hash: string; status: string; result: unknown }>(parses.map((p: { hash: string; status: string; result: unknown }) => [p.hash, p]));
  const patternBy = new Map<string, OfferingPattern>(
    patterns.map((p: Record<string, unknown>) => [
      `${p.subject} ${p.catalogNbr}`,
      {
        pattern: p.pattern as Pattern,
        summer: p.summer as boolean,
        counts: {
          fall: { offered: p.fallOffered as number, observed: p.fallObserved as number },
          spring: { offered: p.springOffered as number, observed: p.springObserved as number },
          summer: { offered: p.summerOffered as number, observed: p.summerObserved as number },
        },
        lastOffered: (p.lastOffered as string | null) ?? null,
        confidence: p.confidence as "high" | "low",
      } satisfies OfferingPattern,
    ]),
  );
  const catalog: Catalog = new Map();
  for (const c of courses as { subject: string; catalogNbr: string; title: string; unitsMin: number | null; gsGold: string[]; enrollReq: string | null }[]) {
    const code = `${c.subject} ${c.catalogNbr}`;
    const p = c.enrollReq ? parseBy.get(reqHash(c.enrollReq)) : undefined;
    const parsed = p?.result ? prereqParseSchema.safeParse(p.result) : null;
    catalog.set(code, {
      code,
      title: c.title,
      units: c.unitsMin ?? 3,
      gsGold: c.gsGold,
      prereq: parsed?.success ? parsed.data : null,
      prereqStatus: !c.enrollReq ? "ok" : p?.status === "ok" ? "ok" : p ? "review" : "missing",
      offering: patternBy.get(code) ?? null,
    });
  }
  return catalog;
}

function printPlan(p: Plan) {
  for (const t of p.terms) {
    console.log(`\n${t.label} (${t.credits} credits)`);
    for (const c of t.courses) {
      console.log(`  ${c.code.padEnd(9)} ${c.title.slice(0, 38).padEnd(38)} ${String(c.units).padStart(2)} cr${c.retake ? "  [retake]" : ""}`);
      for (const r of c.reasons) console.log(`      - ${r}`);
      for (const f of c.flags) console.log(`      ! ${f}`);
    }
  }
  for (const u of p.unscheduled) console.log(`\nNOT SCHEDULED: ${u.code}: ${u.why}`);
  for (const n of p.notes) console.log(`NOTE: ${n}`);
  console.log(`\nGraduation: ${p.graduation ? termLabel(p.graduation) : "not reachable with these settings"}`);
}

async function main() {
  await db.$queryRaw`SELECT 1`;
  if (!existsSync(values.student!)) throw new Error(`${values.student} not found. Copy data/student.example.json and fill it in.`);
  const student = JSON.parse(readFileSync(values.student!, "utf8")) as StudentRecord;
  const reqs = await getRequirements(
    {
      store: new PrismaRequirementStore(db),
      snapshots: new PrismaSnapshotStore(db),
      degrees: new AsuClient({ baseUrl: DEGREES_BASE, minIntervalMs: 1500 }),
    },
    { plan: values.plan!, year: Number(values.year) },
  );
  const catalog = await loadCatalog();
  const a = audit(student, catalog, reqs.sheet, reqs.generalStudies);

  if (!values.json) {
    console.log(`${reqs.sheet.title} (${reqs.source}), catalog ${reqs.catalogYear}`);
    console.log(`Earned ${a.totals.earned} + in progress ${a.totals.inProgress} of ${a.totals.needTotal}; upper division ${a.totals.upperDivision} of ${a.totals.needUpper}`);
    console.log("\nOpen requirements:");
    for (const s of a.slots.filter((s) => s.status === "open")) {
      const what = s.kind === "fixed" ? s.missing.join(" + ") : `${s.label}: ${s.credits - s.earned} of ${s.credits} credits still needed`;
      console.log(`  [${s.set}] ${s.group}: ${what}${s.notes.length ? `  (${s.notes.join(" ")})` : ""}`);
    }
  }

  const base: PlanOptions = { startTerm: values.start! };
  const variant: PlanOptions = {
    ...base,
    maxCredits: values.max ? Number(values.max) : undefined,
    includeSummer: values.summer,
    notBefore: Object.fromEntries((values.delay ?? []).map((d) => d.split(":").map((x) => x.trim()) as [string, string])),
    retake: values.retake ?? [],
  };
  const isWhatIf = values.max || values.summer || values.delay?.length || values.retake?.length;
  const plan = buildPlan(a, catalog, student, isWhatIf ? variant : base);
  if (values.json) return console.log(JSON.stringify({ audit: { ...a, slots: a.slots.map(({ accepts, ...s }) => s) }, plan }, null, 2));
  printPlan(plan);
  if (isWhatIf) console.log(`What-if vs. default plan: ${compareGraduation(buildPlan(a, catalog, student, base), plan)}`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
