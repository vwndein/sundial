import { describe, expect, it } from "vitest";
import { countsFor } from "../src/lib/offerings/campus";

describe("campus offerings", () => {
  it("counts the student's campus and iCourse, never ASU Online", () => {
    expect(countsFor("POLY", "POLY")).toBe(true);
    expect(countsFor("POLY", "ICOURSE")).toBe(true);
    expect(countsFor("POLY", "TEMPE")).toBe(false);
    expect(countsFor("POLY", "ASUONLINE")).toBe(false);
  });
  it("any campus counts every campus but ASU Online", () => {
    expect(countsFor("ALL", "WEST")).toBe(true);
    expect(countsFor("ALL", "ASUONLINE")).toBe(false);
  });
});
