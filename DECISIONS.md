# Decisions

Each entry: what we decided, why, and what we gave up.

## 001. Sundial plans *which courses, which term*; ASU's Schedule Planner picks sections

ASU already offers Schedule Planner (College Scheduler): it generates conflict-free weekly schedules and
sends them to the enrollment cart. Competing with it is pointless. Nothing official answers "what should I
take each term until I graduate, and what happens if I retake X?". Sundial does that and hands a course
list to Schedule Planner.

## 002. Bachelor's degrees, one major first

The data model allows several programs per student (major + minor), but the MVP enables one major.
Graduate programs are out of scope: few prerequisite chains, mostly advisor-driven.

## 003. Next.js full stack, no separate backend server

API routes run on Vercel; ingestion is a script run by GitHub Actions on a schedule; Postgres is a hosted
free tier. No always-on server to pay for. Relay (another project) already shows a standalone Go backend.

## 004. Only the backend calls ASU, once a night

ASU's catalog API allows CORS from `catalog.apps.asu.edu` only and sits behind Cloudflare, so browsers
can't call it anyway. Ingestion runs nightly, waits 1.5 s between requests and backs off on 429/5xx
(honouring `Retry-After`). It sends exactly what the public page sends (`Authorization: Bearer null`)
and never sends cookies. User clicks never trigger a request to ASU.

## 005. Keep raw responses, normalize separately

Every response is stored in `RawSnapshot` before normalization. When a new data trap shows up we
re-run normalization without calling ASU again. Only the newest 3 snapshots per request are kept, so the
free database tier does not fill up.

## 006. The endpoints are internal and undocumented

Found with Chrome DevTools. `classes` and `courses` are confirmed; `courses` without `catalogNbr`
returns a whole subject in one response (Dec 14, 2026: CSE 124 courses, MAT 110, 221 with prerequisite
text). Still to verify: the exact paths of `terms` and `subjects`. If an endpoint changes, ingestion fails loudly and the site keeps serving the
last good data.

## 007. Requirements come from the checksheet page, not the Major Map

The 2025 Major Map shows "Major Map Unavailable". The checksheet page
(`degrees.asu.edu/checksheet/{year}/{college}/{plan}/null`) is server-rendered HTML (XHTML, jQuery 1.8),
so a plain HTML parser (cheerio) is enough: no headless browser, no extra API.

## 008. In checksheet rows, AND binds tighter than OR

The page puts a line break before every OR, so
`ENG 101 AND ENG 102 OR ENG 105 OR ENG 107 AND ENG 108` means
`(ENG 101 + ENG 102) | ENG 105 | (ENG 107 + ENG 108)`. Inside a course list, each row is one option, and
"CHM 107 AND CHM 108" in one row is a lecture + lab pair.

## 009. Infer "when is a course offered" from 7 past terms

Future schedules are not published, so the planner needs a pattern per course. We fetch sections for
Spring 2025 through Spring 2027 (3 springs, 2 falls, 2 summers): calling a course "fall-only" needs at
least two falls, and 4 terms would give only one. Past terms never change, so each (term, subject) is
fetched once (`ClassIngest` table); only the current term is fetched again. Only campus-available sections
count: active (`CLASSSTAT` A) and not ASU Online. iCourse sections are online but open to campus students,
so they count. Each pattern carries a confidence: "low" when a season it depends on was seen only once.

## 010. Follow every scroll page, and fail loudly if paging breaks

`classes` returns at most 200 sections per page plus `total.value` and a `scrollId`
(MAT 2271: 441 = 200 + 200 + 41). Reading only page 1 would silently lose most sections of big subjects.
`fetchAllClasses` follows `scrollId` until it has `total` sections. If a later page adds nothing new
(the scroll parameter was ignored and page 1 came back), it throws instead of looping or saving a partial
subject.

## 011. Majors from the sitemap, college codes from each major page

The bachelors search page has no JSON API (no request contains a plan code). `degrees.asu.edu/sitemap.xml`
lists every major as `/bachelors/major/ASU00/{PLAN}/{slug}`; it is published for machines, so it is the
stable way to read the list (`npm run programs`, one request). The checksheet URL also needs a college code
(`/checksheet/2025/CBA/BASCMBS/null`), which the sitemap lacks, so `getRequirements` reads it once from the
major page's checksheet link and stores it on `Program`.

## 012. Requirement sets: verified file > 7-day cache > fresh parse

`getRequirements(plan, year)` returns `data/requirements/{PLAN}-{YEAR}.json` if it exists (checked by hand
against DARS, committed to git), else the database row if it is under 7 days old, else it fetches the
checksheet, keeps the raw HTML as a snapshot, parses and stores it. It refuses a page whose plan code or
catalog year differs from the request, so a redirect or an error page is never stored as requirements.

## 013. A GS designation joined by AND narrows the same course

"PSY Elective AND Social and Behavioral Sciences (SOBE)" is worth 3 credits: one PSY course that carries
SOBE, not a PSY course plus a SOBE course. The parser attaches the designation to its neighbour
(`courseFilter.gs`, `courseList.gs`). General Studies Gold itself (9 areas, 35 credits, catalog.asu.edu/ug_gsr)
is a separate requirement set for catalog years 2024+, and a course may count toward both.

## 014. DARS wins over the checksheet; differences are written down in the file

CS 2025 was compared with a real DARS audit (Dec 14, 2026). Where they differ, the verified file follows
DARS and lists each change in its `review.changes`. DARS also had rules the checksheet page does not show:
caps on some electives (`limits`), a NOT FROM list for technical electives (`courseFilter.exclude`) and
"8 credits from one lab area + 3 from another" (`courseList.minFromOneArea`). University-wide checks
(120 total, 45 upper division, 30 at ASU, 64 max from two-year schools, 2.0 GPA) are in `university.ts`.

## 015. Prerequisites: one LLM call per distinct string, checked by schema and by an eval set

12,711 courses share 4,025 distinct undergraduate prerequisite strings, so each string is parsed once and
cached by a hash of its text (`PrereqParse`, keyed by `reqHash`). Claude Haiku answers by calling one forced
tool whose input is a flat node list with child ids, not a nested tree: no recursive schema, and `fromFlat`
rebuilds the tree and Zod checks it. Answers that fail the schema are stored as `invalid`, never as data.
Before the full run, the prompt must score at least 90% exact on ~70 hand-labelled strings
(`npm run prereq:eval`). The full run uses the Batch API (half price). A prompt change bumps
`PROMPT_VERSION`, which makes older rows stale.

## 016. Loose text: the advisor's reading, flagged

ASU writes prerequisites by hand. CSE 240's text, read literally, would require GIS 222 of every student.
The parser takes the reading an advisor would use and sets `ambiguous` with a reason; the planner shows
those courses with "check with your advisor" instead of trusting the tree blindly.

## 017. Check every answer against the text, retry once, then send it to review

First eval (prompt p2, Claude Haiku, Dec 15): 72.8% exact, course recall 94.8%, 2 of 81 answers unreadable.
Most misses were visible from the text alone: a dropped last item ("ENG 101, 105, or 107" -> 101, 105),
a dropped "OR Visiting University Student", a "Credit is allowed" clause kept as a requirement.
`checkParse` extracts every course the text names (expanding "ENG 101, 105, or 107", skipping old numbers
in parentheses, "200-level" and exclusion sentences) and requires each one in the tree or in
`creditOnlyOne`. A failing answer is sent once more with the list of problems; if it fails again it is
stored as `review`, which the planner shows as "check with your advisor". The check accepts all 81
hand-labelled answers, so it never rejects a correct parse. p3 also switched the tool answer from a flat
node list to a nested tree (the flat list caused both unreadable answers).

## 018. Hand labels beat model answers

Prompt p3 scored 93.8% exact on the eval set (course recall and precision 100%, 1 retry). Of the 5 misses,
3 are the strings labelled ambiguous and 1 is CSE 240, which the model groups wrongly. `prereq:batch --submit`
first stores the 81 hand-labelled answers as `model = "hand"`, so those strings never use a model answer.

## 019. The check must not be stricter than the text

Full run (Dec 15): 3,984 of 4,052 strings ok, 68 in review. Reading the review rows showed most were the
check's fault, not the model's: codes written without a space ("MUP132", "CSE110") and alternatives in
parentheses ("ASM 104 (or BIO 181 or 282)") that the check had thrown away as old numbers. Both are fixed,
and `npm run prereq:recheck` re-checks stored answers without calling the model. "Complete three from
CRJ 100, 302, ..." (k of n) has no node type yet and stays in review.

## 020. Audit: most specific slot first; GS matched separately

Within the major a course fills one slot, and slots are filled from the most specific (named courses) to
the broadest (the list or filter that accepts the most catalog courses). This is a greedy order, not a full
bipartite matching: it is simple to explain and gave the same assignment as DARS on the CS 2025 audit.
General Studies Gold is a second, independent matching, so one course can fill a major slot and a GS area,
as DARS does (BIO 130 for Lab Science and SCIT). A grade below the slot minimum leaves the slot open but
still earns credit.

## 021. Planner: needs first, then a greedy term-by-term schedule

The planner first lists what is needed: missing named courses, picks for open credit buckets (a course that
also fills an open GS area scores higher; internships, honors and topics courses are never auto-picked),
the prerequisites those picks still need (a low grade in a prerequisite plans a retake), then free and
upper-division electives up to 120 / 45. It then fills each term up to the credit limit with courses whose
prerequisites are done, that are offered that season (from the Step 2 patterns), longest prerequisite chain
first. GPA, permission and placement clauses cannot be checked and are shown as flags. What-if options
(credit limit, summer, delay, retake) rerun the same function and compare graduation terms.

## 022. Web app: one POST, state in the browser until sign-in

The page sends the student's courses and what-if settings to `POST /api/plan` and gets back the audit and the
plan as plain JSON; the server stores nothing (Step 6b adds sign-in and saving). Courses are kept in
localStorage per (major, catalog year), wrapped in try/catch so a blocked storage only loses persistence.
The catalog (~15,000 courses with prerequisite trees and offering patterns) is loaded once per server process
and cached for an hour. Recomputing happens 400 ms after the last change; responses from older requests are
dropped. Suggested picks can be swapped ("avoid"), and the next term's list links to ASU Class Search;
section times stay in ASU Schedule Planner.

## 023. Electives stay "choose a course" until the student picks

Auto-picking a specific elective (DAT 300 for a CS student) looked like advice the planner cannot give.
Open credit buckets now become placeholders ("Choose: 400-Level CSE Elective"), one per 3 credits, with a few
ideas, a search limited to courses that count, and an ASU Class Search link. A placeholder is placed in the term
where a typical choice could be taken (its "proxy": the best-scoring course). The student's pick replaces it.

## 024. The student can move courses; credits above 19 only per approved term

Feedback from the first user (Dec 15): the plan should read like a catalog and be editable. Within a term,
required courses now come before choices, then the longest prerequisite chain, then lower levels, then the
checksheet order. Any course or choice slot can be moved to another term ("pin"); a move is always honoured and
broken prerequisites or an unusual season become flags, never silent changes. The everyday limit goes up to 19
credits; above that the student sets an approved limit for one term after talking to an advisor. A
term-by-term template from ASU's Major Map would be a better default, but the CS 2025 Major Map is not published.

## 025. Sign-in only to save across devices; the browser copy stays the default

Sundial works without an account; everything stays in the browser. Signing in (Auth.js v5, GitHub or Google,
whichever has keys in `.env`) saves the same JSON per (student, major, catalog year) in `SavedPlan`. On open, the
newer copy wins by `savedAt`; an empty account takes the browser's copy. Changes are saved 1 s after the last edit,
and a failed save leaves the browser copy untouched. The OAuth access tokens are dropped before they reach the
database: Sundial never calls GitHub or Google for the student. The student can delete one plan or the whole account
(`DELETE /api/account`, cascades). Sessions live in the database (no JWT), so signing out on the server ends them.

## 026. Welcome page, profile, campus; no ASU logo

The site opens on a welcome page: sign up or sign in with Google, or continue without an account. Choosing a
major moved to `/start`. Signed in, the avatar opens a menu (profile, another major, sign out); the profile holds
the campus and the default catalog year, lists saved roadmaps (open, move to another catalog year, delete) and can
delete the account. Offering patterns are now computed per campus (`OfferingPattern.campus`: ALL, TEMPE, POLY, WEST,
DTPHX), counting that campus plus iCourse; a course never seen on the student's campus falls back to the all-campus
pattern with a note, so it is still planned. Sundial does not show the ASU logo: it is ASU's trademark and the site
is unofficial; the welcome page says "for Arizona State University students · unofficial" in plain text instead.

## 027. Deploy on free tiers; raw snapshots stay local; audit findings triaged

Vercel Hobby (web) and Neon Free (Postgres, 1 GB per project). The local database is 369 MB, of which 326 MB is
`RawSnapshot` (ASU responses kept for re-parsing); the web never reads it, so only the tables the app uses are copied
to Neon (~36 MB). Prisma uses Neon's pooled URL at runtime and the direct URL for migrations (`DIRECT_URL`).
`npm audit` (Dec 15) lists 14 findings. All fixes are major upgrades (Next 16, Prisma 7, Zod 4, Vitest 5). Vitest and
the Prisma CLI never run in production; PostCSS runs at build time on our own CSS; cheerio parses ASU pages, not user
input. The one that touches user input is Zod (memory exhaustion on oversized input), so every API route now caps
the request body (100 KB for a plan, 2 KB for a profile change) before validating. The major upgrades are a separate
task after launch.

## Data traps found so far

| Trap | Example | Handling |
| --- | --- | --- |
| Cross-listed courses share one `crseId` | Keying `Course` by `crseId` kept 14,837 of 14,961 rows: 124 subject/number pairs were overwritten | Key by (`subject`, `catalogNbr`); `crseId` is indexed, not unique. Found by comparing the job's count with the table's row count |
| Observed terms differ by subject | After fetching CSE for 7 terms and MAT for 1, every MAT course came out "irregular" (seen in 1 of 3 springs) | Count observed terms per subject (`buildPatterns`); subjects never fetched get no pattern, since "no data" is not "not offered" |
| `classes` is paged | 200 sections per page; MAT 2271 has 441 | Follow `scrollId` until `total.value`; throw if a page repeats |
| iCourse vs ASU Online | `LOCATION: ICOURSE` (online, open to campus students) vs `ASUONLINE` (closed to them) | Count iCourse, drop ASU Online when inferring patterns |
| Term labels have trailing spaces | `"Summer 2018 "` | `trim()` labels; use the code, not the label |
| Subjects response uses `CODE` | `{"CODE":"ABS","SUBJECT":"ABS: Applied Biological Sciences"}` | Read `CODE` first |
| Checksheet lists only 99 of 120 credits | General Studies Gold lives on a separate page (`catalog.asu.edu/ug_gsr`) | Add General Studies as its own requirement set; course designations come from `GSGOLD` |
| Grade and credits appear twice | desktop columns and `div.mobile-view` | Read the desktop columns only |
| Course listed twice | AST 112 twice under Lab Science | Drop exact duplicates |
| Free-text rules | "400-Level CSE Elective" (12 credits), "two lab courses from the same area" | The elective link carries `level=400-499`, so it becomes a filter; the lab rule stays a note for the planner |
| Decimal credits | SCM: 50.5 upper-division credits, WPC 148 worth 0.25 | Parse numbers with decimals (50.5 was first read as 5) |
| GS tag inside course titles | "SCM 300 Global Supply Operations (SUST)" | Strip the tag from the title; designations come from `GSGOLD` |
| AND that does not add a course | "PSY Elective AND (SOBE)" = one 3-credit course | Attach the designation to the elective (decision 013) |
| Rules that depend on the student | SCM: WPC 248 for continuing students, WPC 347 for transfers; WPC 150 waived for transfers | Kept as notes; the planner asks the user |
| Source contradicts itself | 2025 checksheet: 46 upper-division credits in the header, 45 in the notes | Check against DARS |
| Requirements change by catalog year | CSE 301 (1 credit) in 2025 becomes CSE 300 (3 credits) in 2026 | Requirement trees keyed by catalog year |
| ASU Online sections | `LOCATION: ASUONLINE`, "available exclusively to ASU Online students" | Flag them; campus students can't take them |
| Same time, different session | Session A (1/11–3/2) and B (3/15–4/30) | Only matters for section scheduling, which Sundial leaves to Schedule Planner |
| Seat counts disagree, HTML in fields | `CLAS.ENRLTOT` 65 vs `seatInfo` 66; `STARTTIME: "12:00 PM<br/>&nbsp;"` | Sundial does not use seats or times |
| Prerequisites are free text with OR branches | CSE 240: "ACO 102 … OR CSE 205 … OR …; Credit is allowed for only …" | Step 4: LLM parses into AND/OR trees, flags `ambiguous` |
| Checksheet is not the whole truth | CS 2025: DARS also accepts MAT 275 for Calc III, any CSE 4xx / MAT 3xx-4xx as technical electives, GLG 101 without lab | Verified file per (major, year), changes listed in `review.changes` |
| Rules only DARS shows | "FSE 301 or CSE 484, not both"; at most 6 hours of CSE 484/492/493/499 | `limits` in the verified file |
| A D passes the course but not the requirement | CSE 240 with a D: counted as a free elective, slot still unmet (C minimum) | The matcher checks `minGrade` per requirement, not just "passed" |
| Hand labels must keep the source wording | Hand label "CS BS or CSE BSE major" (abbreviated) did not match the student's "Computer Science", so CSE 330/340/355 looked impossible | Program nodes copy the clause word for word; the planner matches words, not meaning |
| A branch for another major looks cheapest | CSE 340: the Software Engineering path (SER 222) was suggested to a CS student | Program clauses that do not match the student mark a branch `blocked`; blocked branches are never suggested |
| "X or Y" where the plan already has Y | CSE 486: "CPI 485 or CSE 485" reported CPI 485 | Prefer branches made of courses already in the plan |
| Checksheet pairs FYC courses too strictly | ENG 101 + ENG 108 is valid in DARS, not in "(101+102) or 105 or (107+108)" | Verified file: (101 or 107) and (102 or 108), or 105 |
