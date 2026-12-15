// Step 4.2: run the model on the hand-labelled eval set and score it. Run this before any batch.
//   npm run prereq:eval                 (all labelled items)
//   npm run prereq:eval -- --min 0.9    (exit with an error below 90% exact)
// Unlabelled items ("expected": null) are skipped. Costs a few cents (one call per item).
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import Anthropic from "@anthropic-ai/sdk";
import { buildParams, DEFAULT_MODEL, ParseError, PROMPT_VERSION, readMessage } from "../src/lib/prereqs/llm";
import { checkParse } from "../src/lib/prereqs/check";
import { scoreItem, summarize, type EvalItem, type ItemScore } from "../src/lib/prereqs/evaluate";
import { prereqParseSchema } from "../src/lib/prereqs/schema";

const { values } = parseArgs({
  options: { min: { type: "string", default: "0.9" }, model: { type: "string" }, only: { type: "string" } },
});

async function main() {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not set in .env");
  const model = values.model ?? DEFAULT_MODEL;
  const items = (JSON.parse(readFileSync("data/prereq/eval.json", "utf8")) as EvalItem[]).filter(
    (i) => i.expected && (!values.only || i.id.startsWith(values.only)),
  );
  if (items.length === 0) throw new Error("No labelled items in data/prereq/eval.json");
  const client = new Anthropic();

  const scores: ItemScore[] = [];
  const failures: { id: string; error: string }[] = [];
  let retried = 0;
  const outputs: Record<string, unknown> = {};
  const queue = [...items];
  // 4 calls at a time: fast enough, far below rate limits.
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let item = queue.shift(); item; item = queue.shift()) {
        try {
          // Same flow as the batch: one answer, a check against the text, at most one retry.
          let problems: string[] = [];
          let got = null;
          for (let attempt = 0; attempt < 2 && (attempt === 0 || problems.length); attempt++) {
            try {
              got = readMessage(await client.messages.create(buildParams(item.text, model, problems)));
              problems = checkParse(item.text, got);
            } catch (e) {
              if (!(e instanceof ParseError)) throw e;
              problems = [`The answer could not be read: ${e.message}`];
              got = null;
            }
            if (attempt === 1) retried++;
          }
          if (!got) throw new Error(problems.join(" "));
          outputs[item.id] = got;
          scores.push(scoreItem(item.id, prereqParseSchema.parse(item.expected), got));
        } catch (e) {
          failures.push({ id: item.id, error: e instanceof Error ? e.message : String(e) });
        }
      }
    }),
  );

  const summary = summarize(scores, failures.length);
  writeFileSync("data/prereq/eval-last.json", JSON.stringify({ model, promptVersion: PROMPT_VERSION, summary, scores, failures, outputs }, null, 2) + "\n");
  for (const s of scores.filter((s) => !s.exact)) {
    const text = items.find((i) => i.id === s.id)!.text;
    console.log(`\n[${s.id.slice(0, 8)}] ${text.slice(0, 160)}\n  expected: ${s.expected}\n  got:      ${s.got}`);
  }
  for (const f of failures) console.log(`\n[${f.id.slice(0, 8)}] FAILED: ${f.error}`);
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  console.log(
    `\nmodel ${model}, prompt ${PROMPT_VERSION}: ${summary.items} items, exact ${pct(summary.exact)}, ` +
      `course recall ${pct(summary.courseRecall)}, precision ${pct(summary.coursePrecision)}, ` +
      `ambiguous flag agrees ${pct(summary.ambiguousAgreement)}, failed ${summary.failed}, retried ${retried}`,
  );
  if (summary.exact < Number(values.min)) {
    console.error(`Exact match ${pct(summary.exact)} is below --min ${values.min}. Fix the prompt before the batch.`);
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
