import { describe, expect, it } from "vitest";
import { saved } from "../src/lib/server/schemas";

const ok = {
  attempts: [{ code: "CSE 110", status: "passed", grade: "A" }, { code: "HST 328", status: "inProgress", gs: ["CIVI"] }],
  prefer: { "major:18": ["CSE 434"] },
  avoid: [],
  pins: { "CSE 365": "2277" },
  whatIf: { maxCredits: 18, maxCreditsByTerm: { "2271": 22 } },
  savedAt: "2026-12-15T23:40:00.000Z",
};

describe("saved plan shape", () => {
  it("accepts what the planner page keeps", () => {
    expect(saved.safeParse(ok).success).toBe(true);
  });
  it("rejects a max above 19 for every term (only one approved term may go higher)", () => {
    expect(saved.safeParse({ ...ok, whatIf: { maxCredits: 21 } }).success).toBe(false);
  });
  it("rejects anything that is not a course code", () => {
    expect(saved.safeParse({ ...ok, attempts: [{ code: "<script>", status: "passed" }] }).success).toBe(false);
  });
});
