// Infer "when is this course usually offered?" from the terms we have observed.
// Future schedules are not published yet, so the planner relies on this pattern.
import { termSeason, type Season } from "../asu/endpoints";

export type Pattern =
  | "fall-and-spring" // offered every observed fall and spring
  | "fall-only"
  | "spring-only"
  | "irregular" // offered in some, but not all, observed falls or springs
  | "summer-only"
  | "not-offered";

export type OfferingPattern = {
  pattern: Pattern;
  summer: boolean; // offered in at least one observed summer
  counts: Record<Season, { offered: number; observed: number }>;
  lastOffered: string | null; // most recent term code with a section
  // "high" when each regular season it depends on was observed at least twice;
  // one fall and one spring are not enough to call a course "fall-only".
  confidence: "high" | "low";
};

export function inferPattern(offeredTerms: Iterable<string>, observedTerms: Iterable<string>): OfferingPattern {
  const observed = new Set(observedTerms);
  const offered = new Set([...offeredTerms].filter((t) => observed.has(t)));
  const counts: OfferingPattern["counts"] = {
    fall: { offered: 0, observed: 0 },
    spring: { offered: 0, observed: 0 },
    summer: { offered: 0, observed: 0 },
  };
  for (const t of observed) {
    const s = termSeason(t);
    if (!s) continue;
    counts[s].observed++;
    if (offered.has(t)) counts[s].offered++;
  }
  const lastOffered = [...offered].sort().at(-1) ?? null;
  const summer = counts.summer.offered > 0;

  const all = (s: Season) => counts[s].observed > 0 && counts[s].offered === counts[s].observed;
  const none = (s: Season) => counts[s].offered === 0;
  const seen = (s: Season) => counts[s].observed >= 2;

  let pattern: Pattern;
  let confident: boolean;
  if (offered.size === 0) {
    pattern = "not-offered";
    confident = seen("fall") && seen("spring");
  } else if (none("fall") && none("spring")) {
    pattern = "summer-only";
    confident = seen("fall") && seen("spring");
  } else if (all("fall") && all("spring")) {
    pattern = "fall-and-spring";
    confident = seen("fall") || seen("spring");
  } else if (all("fall") && none("spring")) {
    pattern = "fall-only";
    confident = seen("fall") && seen("spring");
  } else if (all("spring") && none("fall")) {
    pattern = "spring-only";
    confident = seen("fall") && seen("spring");
  } else {
    pattern = "irregular";
    confident = seen("fall") && seen("spring");
  }
  return { pattern, summer, counts, lastOffered, confidence: confident ? "high" : "low" };
}

// Can the planner place this course in a future term of this season?
export function offeredInSeason(p: OfferingPattern, season: Season): boolean {
  if (season === "summer") return p.summer;
  switch (p.pattern) {
    case "fall-and-spring":
      return true;
    case "fall-only":
      return season === "fall";
    case "spring-only":
      return season === "spring";
    case "irregular":
      return counts(p, season) > 0; // offered at least once in that season: possible, not guaranteed
    default:
      return false;
  }
}

const counts = (p: OfferingPattern, s: Season) => p.counts[s].offered;
