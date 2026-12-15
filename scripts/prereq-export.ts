// Step 4.1: group courses by prerequisite text and pick the eval candidates.
//   npm run prereq:export
// Writes data/prereq/strings.json (every distinct undergraduate string, not committed) and, only if it
// does not exist yet, data/prereq/eval.json (candidates with "expected": null, to be labelled by hand).
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { groupStrings, isUndergrad, pickEvalCandidates } from "../src/lib/prereqs/select";
import type { EvalItem } from "../src/lib/prereqs/evaluate";

const db = new PrismaClient();
// CS courses our first users take: their prerequisites must be in the eval set.
const CS_CORE = ["CSE 205", "CSE 230", "CSE 240", "CSE 310", "CSE 330", "CSE 340", "CSE 355", "CSE 360", "CSE 365", "CSE 485", "CSE 486", "MAT 243", "MAT 266", "MAT 267", "MAT 343", "IEE 380"];

async function main() {
  await db.$queryRaw`SELECT 1`;
  const rows = await db.course.findMany({
    where: { enrollReq: { not: null } },
    select: { subject: true, catalogNbr: true, enrollReq: true },
  });
  const groups = groupStrings(rows.filter((r: { catalogNbr: string }) => isUndergrad(r.catalogNbr)));
  mkdirSync("data/prereq", { recursive: true });
  writeFileSync("data/prereq/strings.json", JSON.stringify(groups, null, 1) + "\n");

  const candidates = pickEvalCandidates(groups, { top: 20, random: 45, seed: 2026, mustInclude: CS_CORE });
  const evalFile = "data/prereq/eval.json";
  if (existsSync(evalFile)) {
    console.log(`${evalFile} exists; not overwritten.`);
  } else {
    const items: EvalItem[] = candidates.map((g) => ({ id: g.hash, text: g.text, usedBy: g.usedBy.slice(0, 5), expected: null }));
    writeFileSync(evalFile, JSON.stringify(items, null, 2) + "\n");
    console.log(`Wrote ${items.length} eval candidates to ${evalFile}.`);
  }
  const lengths = groups.map((g) => g.text.length).sort((a, b) => a - b);
  console.log(
    JSON.stringify(
      {
        coursesWithText: rows.length,
        undergradStrings: groups.length,
        undergradCourses: groups.reduce((n, g) => n + g.usedBy.length, 0),
        top5: groups.slice(0, 5).map((g) => ({ uses: g.usedBy.length, text: g.text.slice(0, 90) })),
        medianChars: lengths[Math.floor(lengths.length / 2)],
        maxChars: lengths[lengths.length - 1],
      },
      null,
      2,
    ),
  );
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
