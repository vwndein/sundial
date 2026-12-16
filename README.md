# Sundial

**A degree planner for ASU students: which course to take in which term, until graduation.**

Pick your major and catalog year, tick the courses you have done, and Sundial lays out every remaining term.
Prerequisites come in order, each course lands in a term it is usually offered on your campus, and every
placement says why it is there. Then you can try what-ifs: a heavier term, a summer, a retake, or moving a course yourself.

ASU's Schedule Planner already picks sections and times. Sundial works one level up, on the multi-year plan.

> Unofficial and not affiliated with Arizona State University. Always confirm your plan with your academic advisor.

<!-- Screenshot: add docs/roadmap.png (Roadmap tab, example student) and uncomment:
![Sundial roadmap](docs/roadmap.png)
-->
<!-- Demo: add the link once deployed (Step 6c) and the 2-minute video (Step 7). -->

## What it does

| | |
| --- | --- |
| **Your progress** | Every requirement of the major and General Studies Gold, filled from the courses you tick. One course can count for the major and a GS area at the same time; a D earns credit but does not fill a "C or better" slot. |
| **Roadmap** | Term by term until graduation. Required courses and long prerequisite chains go first. Electives stay "Choose a course" slots, with ideas and a link to class search, until you pick one. You can move any course to another term; broken prerequisites become warnings, never silent changes. |
| **What if…** | Up to 19 credits a term, an approved overload for one term, summer terms, a retake, "not before" a given term. The graduation term is compared with your base plan. |
| **Account (optional)** | Without an account, everything stays in your browser. Sign in with Google to keep your roadmaps on every device. The profile holds your campus and default catalog year; you can delete a roadmap or your whole account. |

## How it works

```mermaid
flowchart LR
  A[ASU catalog API<br/>courses + prerequisite text] --> D[(Postgres)]
  B[ASU class search<br/>sections, 7 terms] --> D
  C[degrees.asu.edu<br/>checksheets] --> D
  D --> P[Claude Batch API<br/>prerequisite text → AND/OR trees]
  P --> D
  D --> E[Audit<br/>courses → requirement slots]
  E --> F[Planner<br/>term-by-term schedule]
  F --> W[Next.js web app]
```

1. **Ingest.** About 15,000 courses come from ASU's catalog API, with sections from 7 terms of class search. Requests are slow and polite: one every 1.5 s, with backoff. Raw responses are kept as snapshots.
2. **When is a course offered?** Patterns such as fall-only or every term come from the terms each course was actually offered, counted per campus. iCourse counts for every campus; ASU Online sections do not count, because campus students cannot take them.
3. **Requirements.** Checksheet HTML becomes a requirement tree for each (major, catalog year). General Studies Gold is added on top. Computer Science 2025 is hand-checked against a real DARS audit and marked *Verified*; the other majors are parsed automatically and marked *Beta*.
4. **Prerequisites.** About 4,050 free-text prerequisite strings (for example `"CSE 230 or EEE 230 with C or better; CSE 310"`) are parsed into typed trees by Claude through the Batch API, with a forced tool call. Every parse is then checked in code: each course in the text must appear in the tree. A failed check gets one retry, then is flagged for review.
5. **Audit and plan.** A matcher fills the most specific slot first. A greedy scheduler then places courses term by term, respecting prerequisites, corequisites, offering patterns, credit limits and courses you pinned.

## Numbers

| | |
| --- | --- |
| Prerequisite strings parsed | ~4,050; 99% pass the code checks, 36 flagged for review |
| Prerequisite eval (81 hand-labeled cases) | 72.8% → **93.8% exact match** after moving to nested trees with check-and-retry |
| Tests | 106 (Vitest), no network needed |
| Design decisions recorded | 26, plus a table of data traps, in [DECISIONS.md](DECISIONS.md) |

## Stack

Next.js 15 (App Router, React 19) · TypeScript · Postgres 16 · Prisma 6 · Zod · Auth.js v5 (Google) · Anthropic SDK (Batch API) · cheerio · Vitest · GitHub Actions

## Run locally

Requirements: Node 20 or newer, Docker.

```bash
cp .env.example .env     # then fill in the values (never commit .env)
npm install              # also runs `prisma generate`
npm run db:up            # Postgres in Docker, port 5433
npm run db:migrate
npm test

# Data (a few hours in full; start with a few subjects)
npm run ingest -- --term 2271 --subjects CSE,MAT
npm run ingest:classes -- --terms 2251,2254,2257,2261,2264,2267,2271 --subjects CSE,MAT
npm run programs
npm run requirements -- --plan ESCSEBS --year 2025

# Prerequisites (needs ANTHROPIC_API_KEY)
npm run prereq:export
npm run prereq:eval                 # score the prompt on the 81 hand labels
npm run prereq:batch -- --submit    # then --status, --collect

npm run patterns                    # offering patterns per campus, from data already ingested
npm run dev                         # http://localhost:3000
```

Sign-in is optional locally. Without `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`, the app runs with browser storage only.

## Layout

```
src/app/              Next.js pages and API routes (plan, courses, saved plans, profile, auth)
src/lib/asu/          ASU API client, endpoints, normalization, ingestion
src/lib/checksheet/   checksheet HTML → requirement trees
src/lib/requirements/ requirement schema, General Studies Gold, verified files
src/lib/prereqs/      prerequisite schema, LLM prompt, code checks, eval
src/lib/offerings/    offering patterns, campuses
src/lib/planner/      audit, planner, grades, terms
data/requirements/    hand-verified requirement trees (CS 2025)
data/prereq/          hand-labeled eval set
scripts/              command-line entry points
samples/              real ASU responses used as test fixtures
tests/                Vitest
```

## Privacy

Sundial stores nothing about you unless you sign in. Then it keeps your Google name, email and photo, plus the
roadmaps you save; Google access tokens are not stored. Your courses are never sent to Claude: the LLM only reads
ASU's public prerequisite text. You can delete everything from your profile.

## Contact

Built by Van Den Pham. Questions or bugs: vpham128@asu.edu or a GitHub issue.
