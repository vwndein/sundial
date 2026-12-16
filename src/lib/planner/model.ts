// Shared types for the audit (what is done) and the planner (what to take when).
// Everything here is plain data, so the same functions run in tests, in the CLI and in the web app.
import type { OfferingPattern } from "../offerings/inferPattern";
import type { PrereqParse } from "../prereqs/schema";

export type CourseCode = string; // "CSE 240"

export type CatalogCourse = {
  code: CourseCode;
  title: string;
  units: number; // credit hours (Course.unitsMin)
  gsGold: string[]; // General Studies Gold designations, e.g. ["QTRS"]
  prereq: PrereqParse | null; // null: no requirement text
  prereqStatus: "ok" | "review" | "missing"; // review/missing: shown as "check with your advisor"
  offering: OfferingPattern | null; // null: subject never fetched; treated as "any regular term"
  // true: not seen on the student's campus (or iCourse) in the observed terms, so `offering` is the all-campus pattern.
  elsewhere?: boolean;
};

export type Catalog = Map<CourseCode, CatalogCourse>;

// What the student has done. A course may appear twice (a retake): every attempt is listed.
export type Attempt = {
  code: CourseCode;
  status: "passed" | "inProgress" | "failed"; // failed = E/W/no credit
  grade?: string | null; // "A+", "B-", "D", "Y"; null/absent when not known yet
  term?: string; // "2267"
  // General Studies designations the course carried when the student took it. ASU applies the designation
  // in force at the time, which can differ from today's catalog (our Course.gsGold).
  gs?: string[];
};

export type StudentRecord = {
  attempts: Attempt[];
  // Words that describe the student's own program, to read prerequisite clauses such as
  // "Computer Science BS or Informatics BS major". Matched case-insensitively.
  programWords: string[];
};

export const level = (code: CourseCode) => parseInt(code.split(" ")[1] ?? "0", 10);
export const subjectOf = (code: CourseCode) => code.split(" ")[0];
