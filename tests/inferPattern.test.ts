import { describe, expect, it } from "vitest";
import { inferPattern, offeredInSeason } from "../src/lib/offerings/inferPattern";
import { termSeason } from "../src/lib/asu/endpoints";

// Spring 2025 .. Spring 2027: 3 springs, 2 falls, 2 summers.
const OBSERVED = ["2251", "2254", "2257", "2261", "2264", "2267", "2271"];

describe("termSeason", () => {
  it("reads the season digit", () => {
    expect(["2271", "2264", "2267", "2109"].map(termSeason)).toEqual(["spring", "summer", "fall", null]);
  });
});

describe("inferPattern", () => {
  it("every fall and spring, plus one summer", () => {
    const p = inferPattern(["2251", "2257", "2261", "2264", "2267", "2271"], OBSERVED);
    expect(p).toMatchObject({ pattern: "fall-and-spring", summer: true, lastOffered: "2271", confidence: "high" });
    expect(p.counts.spring).toEqual({ offered: 3, observed: 3 });
  });

  it("fall only, seen in both observed falls", () => {
    const p = inferPattern(["2257", "2267"], OBSERVED);
    expect(p).toMatchObject({ pattern: "fall-only", summer: false, confidence: "high" });
    expect(offeredInSeason(p, "fall")).toBe(true);
    expect(offeredInSeason(p, "spring")).toBe(false);
  });

  it("spring only", () => {
    expect(inferPattern(["2251", "2261", "2271"], OBSERVED).pattern).toBe("spring-only");
  });

  it("irregular: one of two falls, every spring", () => {
    const p = inferPattern(["2251", "2257", "2261", "2271"], OBSERVED);
    expect(p.pattern).toBe("irregular");
    expect(offeredInSeason(p, "fall")).toBe(true); // possible, not guaranteed
  });

  it("is not confident about fall-only after a single fall", () => {
    const p = inferPattern(["2267"], ["2267", "2271"]);
    expect(p).toMatchObject({ pattern: "fall-only", confidence: "low" });
  });

  it("summer only and not offered", () => {
    expect(inferPattern(["2254", "2264"], OBSERVED).pattern).toBe("summer-only");
    const none = inferPattern([], OBSERVED);
    expect(none).toMatchObject({ pattern: "not-offered", lastOffered: null });
    expect(offeredInSeason(none, "fall")).toBe(false);
  });

  it("ignores offered terms that were not observed", () => {
    expect(inferPattern(["2237", "2257", "2267"], OBSERVED).counts.fall).toEqual({ offered: 2, observed: 2 });
  });
});
