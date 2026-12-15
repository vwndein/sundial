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
| Free-text rules | "400-Level CSE Elective" (12 credits), "two lab courses from the same area" | Keep as `text` / `notes`; write those rules by hand |
| Source contradicts itself | 2025 checksheet: 46 upper-division credits in the header, 45 in the notes | Check against DARS |
| Requirements change by catalog year | CSE 301 (1 credit) in 2025 becomes CSE 300 (3 credits) in 2026 | Requirement trees keyed by catalog year |
| ASU Online sections | `LOCATION: ASUONLINE`, "available exclusively to ASU Online students" | Flag them; campus students can't take them |
| Same time, different session | Session A (1/11–3/2) and B (3/15–4/30) | Only matters for section scheduling, which Sundial leaves to Schedule Planner |
| Seat counts disagree, HTML in fields | `CLAS.ENRLTOT` 65 vs `seatInfo` 66; `STARTTIME: "12:00 PM<br/>&nbsp;"` | Sundial does not use seats or times |
| Prerequisites are free text with OR branches | CSE 240: "ACO 102 … OR CSE 205 … OR …; Credit is allowed for only …" | Step 4: LLM parses into AND/OR trees, flags `ambiguous` |
