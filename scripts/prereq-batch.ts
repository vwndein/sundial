// Step 4.3: parse every distinct undergraduate prerequisite string with the Batch API (half price).
//   npm run prereq:batch -- --submit [--limit 200]   send strings not yet parsed with this prompt version
//   npm run prereq:batch -- --status                 check open batches
//   npm run prereq:batch -- --collect                save results of finished batches
//   npm run prereq:batch -- --submit --retry         resend answers that failed the check, with the problems
// An answer that fails checkParse is stored as "retry" (first time) or "review" (after the retry).
// Strings already parsed with the current PROMPT_VERSION are skipped (cache by text hash).
import { parseArgs } from "node:util";
import Anthropic from "@anthropic-ai/sdk";
import { PrismaClient, Prisma } from "@prisma/client";
import { buildParams, DEFAULT_MODEL, PROMPT_VERSION, readMessage } from "../src/lib/prereqs/llm";
import { groupStrings, isUndergrad } from "../src/lib/prereqs/select";
import { checkParse } from "../src/lib/prereqs/check";
import type { EvalItem } from "../src/lib/prereqs/evaluate";
import { readFileSync } from "node:fs";

const { values } = parseArgs({
  options: {
    submit: { type: "boolean", default: false },
    status: { type: "boolean", default: false },
    collect: { type: "boolean", default: false },
    limit: { type: "string" },
    retry: { type: "boolean", default: false }, // resend rows marked retry/invalid/errored, once
  },
});

const db = new PrismaClient();
const client = new Anthropic();

async function submitRetries() {
  const rows = await db.prereqParse.findMany({
    where: { promptVersion: PROMPT_VERSION, status: { in: ["retry", "invalid", "errored"] }, attempts: { lt: 2 } },
  });
  if (rows.length === 0) return console.log("Nothing to retry.");
  const problemsOf = (e: string | null) => (e ? (JSON.parse(e) as string[]) : []);
  const batch = await client.messages.batches.create({
    requests: rows.map((r: { hash: string; text: string; error: string | null }) => ({
      custom_id: r.hash,
      params: buildParams(r.text, DEFAULT_MODEL, problemsOf(r.error)),
    })),
  });
  await db.prereqBatch.create({
    data: { id: batch.id, promptVersion: PROMPT_VERSION, model: DEFAULT_MODEL, requests: rows.length, status: batch.processing_status },
  });
  await db.prereqParse.updateMany({ where: { hash: { in: rows.map((r: { hash: string }) => r.hash) } }, data: { status: "pending", batchId: batch.id } });
  console.log(`Submitted retry batch ${batch.id}: ${rows.length} strings.`);
}

// The 81 hand-labelled strings (data/prereq/eval.json) are stored from their labels, not from the model:
// a hand answer beats a model answer, and this covers CSE 240, which the model reads wrongly.
async function storeHandLabels() {
  const items = JSON.parse(readFileSync("data/prereq/eval.json", "utf8")) as EvalItem[];
  let n = 0;
  for (const i of items) {
    if (!i.expected) continue;
    const data = {
      text: i.text,
      promptVersion: PROMPT_VERSION,
      model: "hand",
      status: "ok",
      result: i.expected as unknown as Prisma.InputJsonValue,
      ambiguous: i.expected.ambiguous,
      error: null,
      attempts: 0,
      batchId: null,
    };
    await db.prereqParse.upsert({ where: { hash: i.id }, create: { hash: i.id, ...data }, update: data });
    n++;
  }
  console.log(`Stored ${n} hand-labelled answers.`);
}

async function submit() {
  if (values.retry) return submitRetries();
  await storeHandLabels();
  const rows = await db.course.findMany({
    where: { enrollReq: { not: null } },
    select: { subject: true, catalogNbr: true, enrollReq: true },
  });
  const groups = groupStrings(rows.filter((r: { catalogNbr: string }) => isUndergrad(r.catalogNbr)));
  const done = await db.prereqParse.findMany({
    where: { promptVersion: PROMPT_VERSION },
    select: { hash: true },
  });
  const skip = new Set(done.map((d: { hash: string }) => d.hash));
  let todo = groups.filter((g) => !skip.has(g.hash));
  if (values.limit) todo = todo.slice(0, Number(values.limit));
  if (todo.length === 0) return console.log(`Nothing to send: all ${groups.length} strings parsed with prompt ${PROMPT_VERSION}.`);

  const batch = await client.messages.batches.create({
    requests: todo.map((g) => ({ custom_id: g.hash, params: buildParams(g.text) })),
  });
  await db.prereqBatch.create({
    data: { id: batch.id, promptVersion: PROMPT_VERSION, model: DEFAULT_MODEL, requests: todo.length, status: batch.processing_status },
  });
  for (const g of todo) {
    const data = { text: g.text, promptVersion: PROMPT_VERSION, model: DEFAULT_MODEL, status: "pending", batchId: batch.id, error: null, attempts: 0 };
    await db.prereqParse.upsert({ where: { hash: g.hash }, create: { hash: g.hash, ...data }, update: data });
  }
  console.log(`Submitted ${batch.id}: ${todo.length} of ${groups.length} strings. Check with --status (usually under an hour).`);
}

async function status() {
  const open = await db.prereqBatch.findMany({ where: { status: { not: "collected" } } });
  if (open.length === 0) return console.log("No open batches.");
  for (const b of open) {
    const r = await client.messages.batches.retrieve(b.id);
    await db.prereqBatch.update({ where: { id: b.id }, data: { status: r.processing_status === "ended" ? "ended" : r.processing_status } });
    console.log(`${b.id}: ${r.processing_status}`, JSON.stringify(r.request_counts));
  }
}

async function collect() {
  const ended = await db.prereqBatch.findMany({ where: { status: "ended" } });
  if (ended.length === 0) return console.log("No finished batches to collect. Run --status first.");
  for (const b of ended) {
    const counts = { ok: 0, retry: 0, review: 0, errored: 0, ambiguous: 0 };
    for await (const item of await client.messages.batches.results(b.id)) {
      const hash = item.custom_id;
      const row = await db.prereqParse.findUnique({ where: { hash } });
      if (!row) continue;
      const attempts = row.attempts + 1;
      // After a failed retry the string goes to "review": shown as "check with your advisor".
      const failed = (problems: string[], result?: unknown) => ({
        status: attempts >= 2 ? "review" : "retry",
        error: JSON.stringify(problems),
        attempts,
        ...(result ? { result: result as Prisma.InputJsonValue } : {}),
      });
      if (item.result.type !== "succeeded") {
        counts.errored++;
        await db.prereqParse.update({ where: { hash }, data: { status: "errored", error: JSON.stringify([`API: ${item.result.type}`]), attempts } });
        continue;
      }
      let parsed;
      try {
        parsed = readMessage(item.result.message);
      } catch (e) {
        const data = failed([`The answer could not be read: ${e instanceof Error ? e.message.slice(0, 300) : String(e)}`]);
        counts[data.status as "retry" | "review"]++;
        await db.prereqParse.update({ where: { hash }, data });
        continue;
      }
      const problems = checkParse(row.text, parsed);
      if (problems.length) {
        const data = failed(problems, parsed);
        counts[data.status as "retry" | "review"]++;
        await db.prereqParse.update({ where: { hash }, data: { ...data, ambiguous: parsed.ambiguous } });
        continue;
      }
      counts.ok++;
      if (parsed.ambiguous) counts.ambiguous++;
      await db.prereqParse.update({
        where: { hash },
        data: { status: "ok", result: parsed as unknown as Prisma.InputJsonValue, ambiguous: parsed.ambiguous, error: null, attempts },
      });
    }
    await db.prereqBatch.update({ where: { id: b.id }, data: { status: "collected", collectedAt: new Date() } });
    console.log(`${b.id}: ${JSON.stringify(counts)}`);
  }
  const byStatus = await db.prereqParse.groupBy({ by: ["status"], where: { promptVersion: PROMPT_VERSION }, _count: true });
  console.log("All parses:", JSON.stringify(byStatus.map((s: { status: string; _count: number }) => ({ [s.status]: s._count }))));
}

async function main() {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not set in .env");
  await db.$queryRaw`SELECT 1`;
  if (values.submit) await submit();
  else if (values.status) await status();
  else if (values.collect) await collect();
  else throw new Error("Pass --submit, --status or --collect");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
