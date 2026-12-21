# Document set — what every new project gets

Read by `/autor new` (Step 3 creates the files, Step 3b checks them), by every persona that owns a document, by `/autor scan`, and by `/autor release`.

Master Rules §12 is the rule; this file is the shape. A document that does not apply to the project still gets created and says why in one line — `Not applicable: <reason>` — because a missing file and an inapplicable document are different facts, and the checklist needs to tell them apart.

Naming: `specs/` holds the artifacts of the build (what the product is, what was decided, what is checked). `docs/` holds the documents a reader arrives for (how it works, how to run it, how to use it). `README.md` and `CHANGELOG.md` stay at the root.

Language: every file in this set is written in English (the project's `Artifact language:`), except the user-facing copy the product shows, which follows the project's `UI language:`. The templates below are English.

## The list — 23 files

Count them: the gate compares this number with the number of files on disk.

1. `specs/PRD.md`
2. `specs/ROADMAP.md`
3. `specs/CHECKLIST.md`
4. `specs/ADR.md`
5. `specs/DESIGN.md`
6. `specs/GLOSSARY.md`
7. `specs/HANDOFF.md`
8. `README.md`
9. `CHANGELOG.md`
10. `docs/ARCHITECTURE.md`
11. `docs/API.md`
12. `docs/TESTING.md`
13. `docs/DEPLOYMENT.md`
14. `docs/CI.md`
15. `docs/CONTRIBUTING.md`
16. `docs/RUNBOOK.md`
17. `docs/SECURITY.md`
18. `docs/BACKUP-DR.md`
19. `docs/USER_GUIDE.md`
20. `docs/UX-COPY.md`
21. `docs/METRICS.md`
22. `docs/SUPPORT.md`
23. `docs/SUPPORT-TIERS.md`

Two more files join the set conditionally and are counted separately: `specs/mockup/` (a project with a UI) and `docs/openapi.*` (a project with a public API). `specs/AUDIT.md`, `specs/FIXES.md`, `specs/contracts.*`, and `specs/prd/*.md` are written during the build, not in the scaffold, and are not part of the count.

`specs/CHECKLIST.md` is in the count and has no template section here on purpose: its shape is `autor/checklist.md`, which owns it.

## What the set is based on

The set follows what the widely used project templates do, kept to one file per document and one owner per file:

- **github/spec-kit** (156k stars, MIT): the same split between a requirements artifact, a plan, a checklist, and a constitution, and the same rule that a checklist item is ticked by the reviewer with evidence, never by the implementer. Its per-feature `spec.md` / `plan.md` / `tasks.md` layout is a feature-level split; the set here is project-level, because the PRD and the ADR already hold the feature-level detail.
- **The checklist semantics are already in this repo**: `autor/checklist.md` writes a `✅` as "done, with its evidence", and `n/a` as "does not apply, with the reason". The document set follows that rule for files instead of rows.

No text was copied from either. The parts taken are the decisions about what a project needs written down and who writes it.

## Tier 1 — Core (every project, every scale)

| File | Owner | Written by |
|---|---|---|
| `specs/PRD.md` | Satria | the PRD stage |
| `specs/ROADMAP.md` | Satria | the PRD stage |
| `specs/CHECKLIST.md` | the project | `/autor new` Step 3, rows edited in place |
| `specs/ADR.md` | Athena | the design stage |
| `specs/DESIGN.md` | Hexa | the UI stage (`/impeccable`) |
| `specs/GLOSSARY.md` | Athena | the design stage |
| `specs/HANDOFF.md` | the pipeline | every phase |
| `README.md` | Vika | the scaffold, refreshed by Vika |
| `CHANGELOG.md` | Vika | the scaffold, cut by `/autor release` |

### `specs/PRD.md`

```markdown
# PRD — <project>

## Goals
## Scope
## Out of scope
## Personas
## User stories
## Requirements
## Acceptance criteria
## Non-functional requirements
## Success metrics
## Risks
## Open questions
## Revision history
```

Each story maps to at least one `FR-<AREA>-<NNN>` and one `AC-NNN` (Given/When/Then). Every requirement uses "shall". Numbers, not adjectives. The error path and the edge case sit next to the happy path. A UI product adds a **Product feel** section (audience, tone, 2–3 reference products, what to avoid) — `/impeccable` designs from it. **Success metrics** names the number that says the product worked; `docs/METRICS.md` defines how it is measured.

### `specs/ROADMAP.md`

Written for every project, including a single-PRD one: a product of one epic still has a milestone and a place to record it.

```markdown
# Roadmap — <project>

## Current position
## Epics
| Epic | Title | Milestone | Depends on | Status | PRD |
|------|-------|-----------|------------|--------|-----|
| E1 | <title> | M1 | - | todo | specs/prd/E1-<slug>.md |

## Milestones
- M1 — <outcome reached>
```

A project with one PRD writes one epic and one milestone. A project with several features writes one PRD per epic under `specs/prd/`, and `specs/PRD.md` becomes the product index with a `Current PRD: <path>` line. `Status` lives only here.

### `specs/CHECKLIST.md`

The template and the rules live in `autor/checklist.md`. Its Documents table lists every file in this set, so the checklist always says which documents exist and which are still open.

### `specs/ADR.md`

Athena's format, unchanged, with an index table at the top:

```markdown
# ADR — <project>

| ADR | Title | Status |
|-----|-------|--------|
| ADR-001 | <title> | Accepted |

## ADR-001: <title>
Status: Accepted
Context:
Decision:
Alternatives rejected:
Consequences:
```

Ends with `## Review focus` (at most 5 inputs most likely to slip past a happy-path test).

### `specs/DESIGN.md`

Created in every project. A project with a UI fills it in; a project without one writes `Not applicable: no UI.` and nothing else.

```markdown
# Design — <project>

## Direction
## Type scale
## Color
## Density
## Shape
## Motion
## Components
## Accessibility
## Token file
```

### `specs/GLOSSARY.md`

Written for every project, even an English-only one: an empty table is a fact about the vocabulary, and the file exists so a later non-English term has a place to land.

```markdown
# Glossary — <project>

| Product term (UI language) | English identifier (code) |
|---|---|
```

### `specs/HANDOFF.md`

Append-only. The scaffold writes the first entry (`## [SCAFFOLD] autor — <UTC time>`); every pipeline phase appends its own. The entry shape is `Input:`, `Output:`, `Decisions:`, `Open:`, `Next:` — see `agents/progress.md` and the persona skills.

```markdown
# Handoff — <project>

## [SCAFFOLD] autor — 2026-12-10T09:00:00Z
Input:
Output:
Decisions:
Open:
Next:
```

### `README.md`

The seven fixed sections, in this order: Stack, Getting started, Commands, Architecture, Configuration, Contributing. A one-line description above them says what the project is and who it is for.

### `CHANGELOG.md`

Keep a Changelog shape. `## [Unreleased]` holds what changed since the last release; a released version sits under `## [x.y.z]` with its date and a rollback note. A new project holds `## [Unreleased]` only: no version heading and no compare links until `/autor release` cuts the first version, because a heading for a release that never happened claims a tag that does not exist.

## Tier 2 — Engineering

| File | Owner | Written by |
|---|---|---|
| `docs/ARCHITECTURE.md` | Athena | the design stage |
| `docs/API.md` | Athena | the design stage, kept true by Vika |
| `docs/TESTING.md` | Dina | the gate stage |
| `docs/DEPLOYMENT.md` | Frans | the infra stage |
| `docs/CI.md` | Frans | the infra stage |
| `docs/CONTRIBUTING.md` | Vika | the docs stage |

### `docs/ARCHITECTURE.md`

```markdown
# Architecture — <project>

## System overview
## Layers and modules
## Dependency rules
## Data flow
## Key components
| Component | Responsibility | Depends on | ADR |
|---|---|---|---|

## Storage
## External dependencies
## Scaling and performance
## Trade-offs
## Deployment topology
```

### `docs/API.md`

The human contract next to the machine one (`docs/openapi.*`, when the project has an API).

```markdown
# API — <project>

## Base URL and versioning
## Authentication
## Authorization
## Endpoints
| Method | Path | Purpose | Auth |
|---|---|---|---|

## Request and response shapes
## Error format
## Pagination
## Idempotency
## Rate limits
## Examples
```

A project without an API writes `Not applicable: no public API.` and creates no `docs/openapi.*`.

### `docs/TESTING.md`

```markdown
# Testing — <project>

## Test strategy
## Levels
| Level | What it covers | Tool | Command |
|---|---|---|---|

## Fixtures and test data
## Coverage target
## What is not tested, and why
## Golden sets and evals
## Flaky test policy
```

### `docs/DEPLOYMENT.md`

```markdown
# Deployment — <project>

## Environments
## Build
## Deploy
## Configuration
| Variable | Purpose | Where it is set | Secret? |
|---|---|---|---|

## Release process
## Rollback
```

### `docs/CI.md`

```markdown
# CI — <project>

## Triggers
## Jobs
| Job | What it runs | Required |
|---|---|---|

## Required checks
## Secrets policy
## Branch protection
```

### `docs/CONTRIBUTING.md`

```markdown
# Contributing — <project>

## Development setup
## Branch and commit conventions
## Pull request process
## Code review
## Tests required
## Release process
```

## Tier 3 — Operations

| File | Owner | Written by |
|---|---|---|
| `docs/RUNBOOK.md` | Frans | the infra stage |
| `docs/SECURITY.md` | Dina | the gate stage |
| `docs/BACKUP-DR.md` | Frans | the infra stage |
| `docs/SUPPORT.md` | Vika | the docs stage |
| `docs/SUPPORT-TIERS.md` | Satria | the PRD stage |

### `docs/RUNBOOK.md`

```markdown
# Runbook — <project>

## Health check
## Start
## Stop
## Restart
## Deploy
## Roll back
## Restore
## Common incidents
| Symptom | Check | Action |
|---|---|---|

## Escalation
```

### `docs/SECURITY.md`

```markdown
# Security — <project>

## Threat model
## Authentication and authorization
## Secrets handling
## Dependency policy
## Data protection
| Data | Where it lives | Retention | Encrypted |
|---|---|---|---|

## Reporting a vulnerability
## Security review checklist
```

### `docs/BACKUP-DR.md`

```markdown
# Backup and disaster recovery — <project>

## What is backed up
## Schedule
## Retention
## Restore drill
## RPO and RTO
## Disaster recovery plan
```

### `docs/SUPPORT.md`

```markdown
# Support — <project>

## How to get help
## Channels
## Response targets
## What to include in a report
## Known issues
```

### `docs/SUPPORT-TIERS.md`

What the tiers are and what each one gets. Satria writes it in the PRD stage, because the tiers are a product decision, not an operational one.

```markdown
# Support tiers — <project>

| Tier | Who it is for | What it gets | Response target | Channel |
|---|---|---|---|---|
```

## Tier 4 — Product

| File | Owner | Written by |
|---|---|---|
| `docs/USER_GUIDE.md` | Vika | the docs stage |
| `docs/UX-COPY.md` | Hexa | the UI stage, seeded by the PRD's Product feel |
| `docs/METRICS.md` | Satria | the PRD stage |
| `specs/GLOSSARY.md` | Athena | Tier 1 — shared with the build |

### `docs/USER_GUIDE.md`

```markdown
# User guide — <project>

## Install
## First run
## Tasks
### <task name>
1. ...
2. ...

## Troubleshooting
## FAQ
```

### `docs/UX-COPY.md`

The copy rules the code follows, so a message added later matches the ones already shipped.

```markdown
# UX copy — <project>

## Tone
## Voice
## Terminology
| Use this | Not this |
|---|---|

## Message catalogue
| Key | Message | Notes |
|---|---|---|

## Error copy
## Numbers, dates, and units
```

### `docs/METRICS.md`

```markdown
# Metrics — <project>

## North star
## Key metrics
| Metric | Definition | Source | Reviewed |
|---|---|---|---|

## Events
| Event | Fires when | Properties |
|---|---|---|

## Review cadence
```

## Which documents a project type skips

Nothing is skipped silently. A document that does not apply is created with one line saying so, and the checklist row reads `n/a` with that reason.

| Project type | Does not apply |
|---|---|
| CLI tool | `docs/API.md` (and `docs/openapi.*`) |
| Library | `docs/DEPLOYMENT.md`, `docs/RUNBOOK.md`, `docs/BACKUP-DR.md`, `docs/USER_GUIDE.md` |
| Backend service | `specs/DESIGN.md` (no UI) |
| Anything with no UI | `specs/DESIGN.md` |
| A library with no user-facing text | `docs/UX-COPY.md` |

`docs/UX-COPY.md` applies to anything a person reads — a screen, CLI output, `--help`, an error message, an email. Only a library that ships no text of its own skips it.

`docs/DEPLOYMENT.md`, `docs/CI.md`, `docs/RUNBOOK.md`, `docs/BACKUP-DR.md`, and `docs/SECURITY.md` always apply: they are short on a project that has not deployed yet, and their first line says the state ("Not deployed yet: this file holds the plan for the first deploy."). A missing file is a gap in the process; a file that says "not applicable" is a decision.

## Rules

1. **The set is fixed.** A project gets every file above. A new document is added to this file first, then to the checklist template, then to the project.
2. **Created in the scaffold, filled by the owner.** `/autor new` Step 3 writes each file with its headings and whatever the PRD already answers; the persona that owns a file completes it in its phase. A heading with no content is an open row in the checklist, not a finished document.
3. **A section that can only be written later says so.** A section about real routes, a real test suite, or a real deploy states the fact ("written after the first deploy; see docs/DEPLOYMENT.md for the plan") instead of being filled with a guess. The checklist row stays `☐` until the owner persona runs, and the Notes name who owns it. When the owner is not on this project's route, the scaffold's version stands: the row is `✅` with "written at scaffold; owner not on this route" once the headings hold content, per `autor/checklist.md`. On PRIBADI, Vika's closing phase brings the documents that describe behaviour in line with the code (`agents/SKILL.md` section 1).
4. **One document, one owner.** The table above is the owner. Two owners on one file means two writers, and the second edit is lost. The one stand-in: on a PRIBADI route, Vika corrects a behaviour document whose owner is not on the route (Athena's architecture and API, Frans's runbook), keeping the owner's shape. The phases run one after another, so no edit is lost, and when the owner later runs, the document is the owner's again.
5. **An empty file is never a finished file.** A document whose headings are all empty is `☐` in the checklist. The evidence column names the section that fills it.
6. **No placeholder prose.** "TBD", "to be written", "lorem ipsum", and a restatement of the heading are defects in a document, the same way they are in code. Write the known part and mark the rest as an open question in the PRD or the HANDOFF entry.
7. **The checklist is the index.** `specs/CHECKLIST.md` Documents table lists every file in this set with its owner and status. A file on disk that is not in the table, or a `✅` row for a file that is not on disk, is a defect in the checklist. A `☐` or `n/a` row for a file that does not exist yet is not.
8. **Scale changes the depth, not the set.** `PRIBADI` means a document is one honest page instead of five, and the ops documents say what the plan is instead of describing a running system. It never means the document is absent.
