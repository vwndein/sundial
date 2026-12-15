// Re-run checkParse on stored answers after the check itself was fixed. No model calls, no cost.
//   npm run prereq:recheck
// Answers in "retry" or "review" whose stored tree now passes become "ok". Prints what is still left.
import { PrismaClient } from "@prisma/client";
import { checkParse } from "../src/lib/prereqs/check";
import { prereqParseSchema } from "../src/lib/prereqs/schema";

const db = new PrismaClient();

async function main() {
  await db.$queryRaw`SELECT 1`;
  const rows = await db.prereqParse.findMany({ where: { status: { in: ["retry", "review"] } } });
  let promoted = 0;
  const left: { text: string; problems: string[] }[] = [];
  for (const r of rows) {
    const parsed = r.result ? prereqParseSchema.safeParse(r.result) : null;
    if (!parsed?.success) {
      left.push({ text: r.text, problems: r.error ? (JSON.parse(r.error) as string[]) : ["no stored answer"] });
      continue;
    }
    const problems = checkParse(r.text, parsed.data);
    if (problems.length === 0) {
      await db.prereqParse.update({ where: { hash: r.hash }, data: { status: "ok", error: null } });
      promoted++;
    } else {
      await db.prereqParse.update({ where: { hash: r.hash }, data: { error: JSON.stringify(problems) } });
      left.push({ text: r.text, problems });
    }
  }
  console.log(`Checked ${rows.length}; now ok: ${promoted}; still failing: ${left.length}`);
  for (const l of left.slice(0, 15)) console.log(`- ${l.text.slice(0, 150)}\n    ${l.problems.join(" ").slice(0, 200)}`);
  const byStatus = await db.prereqParse.groupBy({ by: ["status"], _count: true });
  console.log("All parses:", JSON.stringify(byStatus.map((s: { status: string; _count: number }) => ({ [s.status]: s._count }))));
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
