// Step 1 ingestion: subjects -> courses for one term, keeping every raw response.
import { AsuClient } from "./client";
import { endpoints, fetchEndpoint } from "./endpoints";
import { normalizeCourses, type CourseRecord } from "./normalize";
import type { SnapshotStore } from "../db/snapshots";

export type IngestOptions = {
  client: AsuClient;
  store: SnapshotStore;
  term: string;
  subjects?: string[]; // skip the subjects call, e.g. ["CSE", "MAT"] while testing
  saveCourses: (courses: CourseRecord[]) => Promise<void>;
  log?: (msg: string) => void;
};

export type IngestSummary = {
  term: string;
  subjects: number;
  courses: number;
  withPrereqText: number;
  failedSubjects: { subject: string; error: string }[];
};

// The subjects payload shape is not confirmed yet, so accept the likely ones and fail clearly otherwise.
export function extractSubjectCodes(payload: unknown): string[] {
  const list = Array.isArray(payload)
    ? payload
    : ((payload as { subjects?: unknown[]; data?: unknown[] })?.subjects ??
      (payload as { data?: unknown[] })?.data ??
      []);
  const codes = list
    .map((s) => {
      if (typeof s === "string") return s;
      const o = s as Record<string, unknown>;
      // Real shape (Dec 2026): {"CODE":"ABS","DESCR":"Applied Biological Sciences","SUBJECT":"ABS: Applied Biological Sciences"}.
      // CODE first: SUBJECT holds "ABS: ..." and would not match the code pattern.
      return (o.CODE ?? o.code ?? o.SUBJECT ?? o.subject ?? o.value) as
        | string
        | undefined;
    })
    .filter(
      (c): c is string =>
        typeof c === "string" && /^[A-Z]{2,4}$/.test(c.trim()),
    )
    .map((c) => c.trim());
  if (codes.length === 0) {
    throw new Error(
      "Could not read subject codes from the subjects response. Save one response to samples/ and update extractSubjectCodes, or pass --subjects CSE,MAT.",
    );
  }
  return [...new Set(codes)].sort();
}

export async function runIngest(opts: IngestOptions): Promise<IngestSummary> {
  const log = opts.log ?? (() => {});
  let subjects = opts.subjects;
  if (!subjects) {
    const e = endpoints.subjects(opts.term);
    const payload = await fetchEndpoint(opts.client, e);
    await opts.store.save("subjects", e.params, payload);
    subjects = extractSubjectCodes(payload);
  }
  log(`term ${opts.term}: ${subjects.length} subjects`);

  const summary: IngestSummary = {
    term: opts.term,
    subjects: subjects.length,
    courses: 0,
    withPrereqText: 0,
    failedSubjects: [],
  };
  for (const [i, subject] of subjects.entries()) {
    try {
      const e = endpoints.courses(opts.term, subject);
      const payload = await fetchEndpoint(opts.client, e);
      await opts.store.save("courses", e.params, payload);
      const courses = normalizeCourses(payload);
      await opts.saveCourses(courses);
      summary.courses += courses.length;
      summary.withPrereqText += courses.filter((c) => c.enrollReq).length;
      log(
        `[${i + 1}/${subjects.length}] ${subject}: ${courses.length} courses`,
      );
    } catch (err) {
      // One broken subject must not stop the whole night's run.
      summary.failedSubjects.push({ subject, error: (err as Error).message });
      log(
        `[${i + 1}/${subjects.length}] ${subject}: FAILED ${(err as Error).message}`,
      );
    }
  }
  return summary;
}
