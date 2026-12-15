// The hand-labelled eval set must be valid, match its hashes, and not overlap the prompt's examples.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { EvalItem } from "../src/lib/prereqs/evaluate";
import { SYSTEM_PROMPT } from "../src/lib/prereqs/prompt";
import { prereqParseSchema, reqHash } from "../src/lib/prereqs/schema";

const items = JSON.parse(readFileSync(new URL("../data/prereq/eval.json", import.meta.url), "utf8")) as EvalItem[];

describe("data/prereq/eval.json", () => {
  it("has a valid answer for every item", () => {
    expect(items.length).toBeGreaterThanOrEqual(70);
    for (const i of items) expect(() => prereqParseSchema.parse(i.expected), i.text).not.toThrow();
  });
  it("keys each item by the hash of its text", () => {
    for (const i of items) expect(i.id).toBe(reqHash(i.text));
  });
  it("shares no string with the prompt's examples (no answer leaks into the prompt)", () => {
    for (const i of items) expect(SYSTEM_PROMPT.includes(i.text), i.text).toBe(false);
  });
});
