import { describe, expect, it } from "vitest";
import { buildPatterns } from "../src/lib/offerings/buildPatterns";

const SEVEN = ["2251", "2254", "2257", "2261", "2264", "2267", "2271"];

describe("buildPatterns", () => {
  it("judges each subject only against the terms fetched for that subject", () => {
    // CSE fetched for 7 terms, MAT only for Spring 2027 (the bug: MAT 243 came out "irregular").
    const ingests = [...SEVEN.map((term) => ({ subject: "CSE", term })), { subject: "MAT", term: "2271" }];
    const offerings = [
      ...["2251", "2257", "2261", "2267", "2271"].map((term) => ({ subject: "CSE", catalogNbr: "240", term })),
      { subject: "MAT", catalogNbr: "243", term: "2271" },
    ];
    const courses = [
      { subject: "CSE", catalogNbr: "240" },
      { subject: "MAT", catalogNbr: "243" },
    ];
    const out = buildPatterns(courses, offerings, ingests);
    expect(out.find((p) => p.subject === "CSE")?.pattern).toBe("fall-and-spring");
    const mat = out.find((p) => p.subject === "MAT")!;
    expect(mat.pattern).toBe("spring-only");
    expect(mat.confidence).toBe("low"); // one spring, no fall observed
  });

  it("writes no pattern for subjects never fetched", () => {
    const out = buildPatterns([{ subject: "ACC", catalogNbr: "231" }], [], [{ subject: "CSE", term: "2271" }]);
    expect(out).toEqual([]);
  });
});
