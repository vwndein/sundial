// Display names for majors and the words used to match "... major" clauses in prerequisites.
export function titleFromSlug(slug: string): string {
  return slug
    .split("-")
    .map((w) => (["and", "of", "in", "the", "for"].includes(w) ? w : w[0]?.toUpperCase() + w.slice(1)))
    .join(" ");
}

// ASU abbreviates majors in prerequisite text ("Comp Sci", "Cmp Sci"); add the common short forms.
const SHORT: Record<string, string[]> = {
  "computer science": ["Comp Sci", "Cmp Sci", "Computer Science"],
  "software engineering": ["Software Engr", "Software Engineering"],
  "computer systems engineering": ["Comp Sys Engr", "Comp Sys Egr", "Computer Systems Engineering"],
  "data science": ["Data Sci", "Data Science"],
  informatics: ["Informatics"],
  "supply chain management": ["Supply Chain", "W. P. Carey", "WPC"],
};
const COLLEGE_WORDS: Record<string, string[]> = {
  CES: ["Fulton", "Engineering undergrad", "Engr undergrad", "Engineering undergraduate"],
  CBA: ["W. P. Carey", "WPC", "Business"],
};

export function programWordsFor(title: string, college: string | null): string[] {
  const base = title.replace(/,?\s*(BS|BA|BSE|BSD|BFA|BAS)$/i, "").trim();
  return [...new Set([base, ...(SHORT[base.toLowerCase()] ?? []), ...(college ? COLLEGE_WORDS[college] ?? [] : [])])];
}
