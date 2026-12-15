// Ask Claude to parse one prerequisite string. The same request goes to the Messages API (eval)
// and to the Batch API (all ~4,050 strings, half price).
//
// The model answers by calling one tool, `record_prereq`, with a nested tree. Prompt p2 used a flat
// node list with child ids instead; in the first eval it produced 2 broken answers out of 81 (a missing
// node id, a list sent as a string), so p3 uses plain nesting. `fromModel` normalises the answer,
// `cleanTree` removes clauses that are not requirements, and Zod checks the result.
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { normalizeReq, prereqParseSchema, type PNode, type PrereqParse } from "./schema";
import { SYSTEM_PROMPT } from "./prompt";

export const PROMPT_VERSION = "p3"; // bump when the prompt or schema changes: cached parses are redone
export const DEFAULT_MODEL = process.env.PREREQ_MODEL ?? "claude-haiku-5-5";

export const TOOL: Anthropic.Tool = {
  name: "record_prereq",
  description: "Record the parsed prerequisite tree for the given ASU enrollment-requirement text.",
  input_schema: {
    type: "object",
    properties: {
      requires: {
        type: ["object", "null"],
        description:
          "The requirement tree (node shapes in the system prompt), or null if the text states no requirement.",
      },
      creditOnlyOne: { type: "array", items: { type: "string" }, description: 'e.g. ["ACO 240", "CSE 240"]' },
      ambiguous: { type: "boolean" },
      ambiguityReason: { type: ["string", "null"] },
    },
    required: ["requires", "creditOnlyOne", "ambiguous", "ambiguityReason"],
  },
};

export class ParseError extends Error {}

const answerSchema = z.object({
  requires: z.unknown().nullable().optional(),
  creditOnlyOne: z.array(z.string()).default([]),
  ambiguous: z.boolean().default(false),
  ambiguityReason: z.string().nullable().default(null),
});

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

// Model node -> PNode. Accepts the prompt's shapes; anything else is a ParseError.
function toNode(raw: unknown, depth = 0): PNode {
  if (depth > 12) throw new ParseError("tree too deep");
  if (!raw || typeof raw !== "object") throw new ParseError(`node is not an object: ${JSON.stringify(raw)}`);
  const n = raw as Record<string, unknown>;
  switch (n.type) {
    case "course": {
      const code = str(n.code).toUpperCase().replace(/\s+/g, " ");
      const m = /^([A-Z]{2,4}) (\d{3}[A-Z]?)$/.exec(code);
      if (!m) throw new ParseError(`bad course code "${n.code}"`);
      return {
        type: "course",
        subject: m[1],
        catalogNbr: m[2],
        minGrade: str(n.minGrade) || null,
        timing: n.concurrent === true ? "concurrent" : "before",
      };
    }
    case "allOf":
    case "oneOf": {
      const args = Array.isArray(n.args) ? n.args.map((a) => toNode(a, depth + 1)) : [];
      if (args.length === 0) throw new ParseError(`${n.type} without args`);
      return args.length === 1 ? args[0] : { type: n.type, args };
    }
    case "standing":
      return { type: "standing", minCredits: typeof n.minCredits === "number" ? n.minCredits : null, text: str(n.text) };
    case "gpa":
      if (typeof n.min !== "number") throw new ParseError("gpa without min");
      return { type: "gpa", min: n.min };
    case "program":
    case "placement":
    case "permission":
    case "text":
      return { type: n.type, text: str(n.text) || n.type };
    default:
      throw new ParseError(`unknown node type "${String(n.type)}"`);
  }
}

// Clauses the model sometimes keeps as `text` although the prompt says they are not requirements.
const NOT_A_REQUIREMENT = /^\s*credit\b|credit (is )?allowed|may not enroll|students who have credit/i;

export function cleanTree(n: PNode | null): PNode | null {
  if (!n) return null;
  if (n.type === "text" && NOT_A_REQUIREMENT.test(n.text)) return null;
  if (n.type !== "allOf" && n.type !== "oneOf") return n;
  const args = n.args.map(cleanTree).filter((a): a is PNode => a !== null);
  if (args.length === 0) return null;
  return args.length === 1 ? args[0] : { type: n.type, args };
}

export function fromModel(input: unknown): PrereqParse {
  const a = answerSchema.parse(input);
  return prereqParseSchema.parse({
    requires: cleanTree(a.requires ? toNode(a.requires) : null),
    creditOnlyOne: a.creditOnlyOne.map((s) => normalizeReq(s.replace(/\([^)]*\)/g, "")).toUpperCase()),
    ambiguous: a.ambiguous,
    ambiguityReason: a.ambiguous ? a.ambiguityReason : null,
  });
}

// `problems`: what a previous answer got wrong (from checkParse or a ParseError), for one retry.
export function buildParams(
  text: string,
  model = DEFAULT_MODEL,
  problems: string[] = [],
): Anthropic.MessageCreateParamsNonStreaming {
  let content = `<enrollreq>${normalizeReq(text)}</enrollreq>`;
  if (problems.length) {
    content +=
      `\nA previous answer for this text had these problems:\n- ${problems.join("\n- ")}\n` +
      "Re-read the text and give the complete corrected answer.";
  }
  return {
    model,
    max_tokens: 3000,
    system: SYSTEM_PROMPT,
    tools: [TOOL],
    tool_choice: { type: "tool", name: TOOL.name },
    messages: [{ role: "user", content }],
  };
}

// Pull the tool call out of a response and turn it into a checked tree.
export function readMessage(msg: Anthropic.Message): PrereqParse {
  const call = msg.content.find((b): b is Anthropic.ToolUseBlock => b.type === "tool_use" && b.name === TOOL.name);
  if (!call) throw new ParseError(`no ${TOOL.name} call (stop_reason ${msg.stop_reason})`);
  try {
    return fromModel(call.input);
  } catch (e) {
    if (e instanceof ParseError) throw e;
    throw new ParseError(e instanceof Error ? e.message.slice(0, 300) : String(e));
  }
}
