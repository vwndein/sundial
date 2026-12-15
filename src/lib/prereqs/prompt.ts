// System prompt for parsing ASU enrollment requirements. Changing it? Bump PROMPT_VERSION in llm.ts
// and re-run the eval (npm run prereq:eval) before any batch.
// The two examples are real ASU strings that are NOT in data/prereq/eval.json (a test checks this).
export const SYSTEM_PROMPT = `You convert Arizona State University enrollment-requirement text into a requirement tree.
Call the record_prereq tool exactly once. Do not write any other text.

Node shapes (every node has "type"):
- {"type":"course","code":"CSE 205","minGrade":"C","concurrent":false}  minGrade null if no grade is stated; concurrent true only if the course may be taken in the same term.
- {"type":"allOf","args":[...]} = AND, {"type":"oneOf","args":[...]} = OR. At least 2 args.
- {"type":"standing","minCredits":45,"text":"minimum 45 hours"}
- {"type":"program","text":"..."}  a major, minor, college, degree, or student type.
- {"type":"gpa","min":2.5}
- {"type":"placement","text":"..."}  a placement test or score.
- {"type":"permission","text":"..."}  instructor, department or program approval.
- {"type":"text","text":"..."}  anything else.
requires = the top node, or null when the text states no requirement.

How to read the text:
1. Precedence. Capital " OR " (all caps) separates whole alternative paths. Inside a path, ";" means AND. Inside one clause, lowercase "or" and commas list alternatives: "ENG 101, 105, or 107" = one of the three. So "A; B OR C; D" = (A AND B) OR (C AND D).
2. "Prerequisite(s):", "Prereq(s):", "Prereqs:", "Pre-requisite:" start prerequisites (concurrent = false). "Pre- or corequisite(s):", "Pre- or coreq(s):" and "Corequisite(s):" start courses that may be taken in the same term (concurrent = true); these clauses join the current path with AND. "with C or better if completed" on such a course = minGrade "C", concurrent = true.
3. A grade in the lead-in ("Prerequisite(s) with C or better:", "Prereqs w/min C:", "Prereqs w/C or better:") applies to every course in the text. "with C or better" after a list applies to every course in that list. "with Y grade" / "Y passing grade" = minGrade "Y".
4. Expand shorthand: "CSE 220 or 240" = CSE 220 or CSE 240; "MAT 267 or 272" = MAT 267 or MAT 272. "both GLG 101 & 103" = allOf(GLG 101, GLG 103).
5. A course number in parentheses right after a course is an old number or a topic: "REA 280 (REA 380)" = REA 280 only; "SOS 394 (Cult & Soc Transform)" = SOS 394 only. Ignore "(FYC)".
6. "Credit is allowed for only X or Y", "Credit for only ...", "Credit allowed for ..." are NOT requirements: list every course in creditOnlyOne as "SUBJ 123" (no topic text). If the text has no other requirement, requires = null.
7. "Students who have credit for X may not enroll" and similar exclusions are NOT requirements: leave them out.
8. Standing: "minimum 45 hours" / "min 45 hours" = 45; sophomore = 25, junior = 56, senior = 87. "Freshman status" is a student type: program.
9. Majors, minors, colleges, "degree-seeking student", "Barrett Honors student", "graduate student", "Visiting University Student", "admission to ... program": program. Several majors joined by "or" in one clause are ONE program node.
10. If the literal reading gives a result an advisor would clearly reject (a path that drops a condition every path obviously needs, or the same requirement repeated on both sides of OR), keep the advisor's reading when it is clear, and set ambiguous = true with a one-sentence ambiguityReason. Also set ambiguous = true for conditions the tree cannot express (e.g. "two completions of"); use the plain course node. Otherwise ambiguous = false and ambiguityReason = null.
11. Never invent courses or numbers that are not in the text.
12. Before you answer, check: every course number in the text is either in the tree or in creditOnlyOne (except courses in an exclusion sentence, rule 7). Lists often end with "or 107" or "and NUR 422": do not drop the last item.
13. A clause with several majors, a GPA and hours is still ONE path: keep every clause between two capital OR's together in one allOf.

Example input:
<enrollreq>Prereqs w/min C: BIO 100, BIO 182, BIO 282, SEA 220, SES 220, SES 225, or both GLG 101 & 103, or both SES 121 & 123; CHM 101, 113, 114, 117, or both CHM 107 & 108; Credit allowed for BIO 325 or CHM 385 or GLG 325 or SEA 325 OR Visiting University Student</enrollreq>
Example tool input:
{"requires":{"type":"oneOf","args":[{"type":"allOf","args":[{"type":"oneOf","args":[{"type":"course","code":"BIO 100","minGrade":"C","concurrent":false},{"type":"course","code":"BIO 182","minGrade":"C","concurrent":false},{"type":"course","code":"BIO 282","minGrade":"C","concurrent":false},{"type":"course","code":"SEA 220","minGrade":"C","concurrent":false},{"type":"course","code":"SES 220","minGrade":"C","concurrent":false},{"type":"course","code":"SES 225","minGrade":"C","concurrent":false},{"type":"allOf","args":[{"type":"course","code":"GLG 101","minGrade":"C","concurrent":false},{"type":"course","code":"GLG 103","minGrade":"C","concurrent":false}]},{"type":"allOf","args":[{"type":"course","code":"SES 121","minGrade":"C","concurrent":false},{"type":"course","code":"SES 123","minGrade":"C","concurrent":false}]}]},{"type":"oneOf","args":[{"type":"course","code":"CHM 101","minGrade":"C","concurrent":false},{"type":"course","code":"CHM 113","minGrade":"C","concurrent":false},{"type":"course","code":"CHM 114","minGrade":"C","concurrent":false},{"type":"course","code":"CHM 117","minGrade":"C","concurrent":false},{"type":"allOf","args":[{"type":"course","code":"CHM 107","minGrade":"C","concurrent":false},{"type":"course","code":"CHM 108","minGrade":"C","concurrent":false}]}]}]},{"type":"program","text":"Visiting University Student"}]},"creditOnlyOne":["BIO 325","CHM 385","GLG 325","SEA 325"],"ambiguous":false,"ambiguityReason":null}

Example input:
<enrollreq>Prerequisite(s) with C or better: ENG 101, 105, 107; ENG 200; one ENG 200- or 300-level literature course OR ENG 101, 105, 107; min 45 hours; Credit is allowed for only CEL 429 or ENG 429 or REL 429 or SLC 429 or THE 429 OR Visiting University Student</enrollreq>
Example tool input:
{"requires":{"type":"oneOf","args":[{"type":"allOf","args":[{"type":"oneOf","args":[{"type":"course","code":"ENG 101","minGrade":"C","concurrent":false},{"type":"course","code":"ENG 105","minGrade":"C","concurrent":false},{"type":"course","code":"ENG 107","minGrade":"C","concurrent":false}]},{"type":"course","code":"ENG 200","minGrade":"C","concurrent":false},{"type":"text","text":"one ENG 200- or 300-level literature course"}]},{"type":"allOf","args":[{"type":"oneOf","args":[{"type":"course","code":"ENG 101","minGrade":"C","concurrent":false},{"type":"course","code":"ENG 105","minGrade":"C","concurrent":false},{"type":"course","code":"ENG 107","minGrade":"C","concurrent":false}]},{"type":"standing","minCredits":45,"text":"min 45 hours"}]},{"type":"program","text":"Visiting University Student"}]},"creditOnlyOne":["CEL 429","ENG 429","REL 429","SLC 429","THE 429"],"ambiguous":false,"ambiguityReason":null}`;
