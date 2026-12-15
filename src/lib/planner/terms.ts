import { termCode, termSeason, type Season } from "../asu/endpoints";

export const termYear = (code: string) => 2000 + parseInt(code.slice(1, 3), 10);

export function termLabel(code: string): string {
  const s = termSeason(code);
  return `${s ? s[0].toUpperCase() + s.slice(1) : "?"} ${termYear(code)}`;
}

// The term after `code`. Summer is skipped unless asked for.
export function nextTerm(code: string, includeSummer: boolean): string {
  const y = termYear(code);
  const s = termSeason(code) as Season;
  if (s === "spring") return includeSummer ? termCode(y, "summer") : termCode(y, "fall");
  if (s === "summer") return termCode(y, "fall");
  return termCode(y + 1, "spring");
}

export { termSeason };
