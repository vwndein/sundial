# Sundial

Sundial helps ASU students decide **which courses to take in which term** until they graduate, and try
"what-if" scenarios (retake a course, take an overload, push a course back). Picking sections and times
stays with ASU's own Schedule Planner: Sundial complements it rather than competing with it.

> Unofficial tool. Always confirm your plan with your academic advisor.

## Status

| Step | What | Status |
| --- | --- | --- |
| 1 | Repo, ingestion of ASU courses (+ prerequisite text), checksheet parser | done |
| 2 | Ingest sections for 7 terms, infer which term each course is offered | done |
| 3 | Requirement trees per (program, catalog year); CS 2025 checked against DARS | in progress |
| 4 | LLM parses prerequisite text into AND/OR trees, with an eval set | |
| 5 | Course-to-requirement matching, term-by-term planner, what-if | |
| 6 | UI, sign-in, deploy | |
| 7 | README, demo, first users | |

## Architecture (so far)

```
GitHub Actions (nightly)  ──►  ASU catalog API  (slow, polite: 1 request / 1.5 s, backoff on 429/5xx)
        │
        ▼
  raw_snapshots (JSONB, newest 3 kept)  ──►  normalize  ──►  Course table
Next.js (web + API routes)  ──►  Postgres            (browsers never call ASU directly)
```

## Run locally

```bash
cp .env.example .env
npm install            # also runs `prisma generate`
npm run db:up          # Postgres in Docker
npm run db:migrate     # creates the tables
npm test               # unit tests, no network needed

# Try ingestion on two subjects first
npm run ingest -- --term 2271 --subjects CSE,MAT

# Step 2: sections for 7 terms, then offering patterns (CSE first)
npm run ingest:classes -- --terms 2251,2254,2257,2261,2264,2267,2271 --subjects CSE

# Parse a saved checksheet page
npm run parse:checksheet -- samples/checksheet-cs-2025.html

# Step 3: list of majors, then requirements for one (major, catalog year)
npm run programs
npm run requirements -- --plan ESCSEBS --year 2025
```

## Layout

```
src/lib/asu/          ASU API client, endpoints, normalization, ingestion
src/lib/checksheet/   checksheet HTML -> requirement trees
src/lib/requirements/ tree schema (zod), General Studies Gold, getRequirements (verified > cache > fetch)
src/lib/programs/     majors from the sitemap, college code from the major page
src/lib/db/           raw snapshot storage (Postgres, plus an in-memory version for tests)
scripts/              command-line entry points
samples/              real responses saved from ASU, used as test fixtures
tests/                Vitest
```

Design decisions and data traps are recorded in [DECISIONS.md](DECISIONS.md).
