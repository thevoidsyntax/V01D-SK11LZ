# `specs/CHECKLIST.md` — project checklist

Read by `/autor new` (Step 3 creates the file), by every persona that owns a section below, by `/autor scan`, and by `/autor release`. HANDOFF says what happened in a phase and is archived per epic; this file says what is done for the project now, on one screen. It is edited in place: a row is updated, never stacked.

Status values: `✅` done, `☐` not done, `n/a` does not apply (with the reason in Notes). A `✅` names its evidence (a test, a command, a file); a `✅` without evidence is a `☐`.

`☐` means "this is in scope and someone on this project's route will still do it". A row whose owner is not on the route is never `☐`, because nobody will close it:

- A document in the set that holds content is `✅`, and the Notes say why no owner touched it: "written at scaffold; owner not on this route". The scaffold's version stands as the project's record. A PRIBADI project that never runs Athena still has `specs/ADR.md` with the ADRs the scaffold drew from the PRD, so that row is `✅`, not `n/a`.
- Work that no route will do, and a document that does not apply, are `n/a` with the reason: the contracts of a project whose PRD already fixes the data shape, the mockup of a project with no UI, `docs/API.md` of a CLI with no public API.

`n/a` means "does not apply". It never stands for "applies, but nobody on this route owns it".

The Documents table lists **every file in the document set** (`autor/docset.md`), not only the ones a route happens to touch. A file on disk that is not in the table, and a `✅` row for a file that is not on disk, are both defects in the checklist. A `☐` or `n/a` row for a file that does not exist yet is how the table records that the file is still missing or does not apply: the audit report before Dina runs, the mockup of a project with no UI, the OpenAPI file of a project with no API.

## Template

```markdown
# Checklist — <project>

## Documents

| Document | Path | Owner | Status | Notes |
|---|---|---|---|---|
| PRD | specs/PRD.md | Satria | ✅ | |
| Roadmap | specs/ROADMAP.md | Satria | ☐ | one epic is enough for a small product |
| Checklist | specs/CHECKLIST.md | the project | ✅ | this file; rows edited in place |
| Design decisions | specs/DESIGN.md | Hexa | ☐ | n/a for a project with no UI |
| Mockup | specs/mockup/ | Hexa | ☐ | n/a for a project with no UI |
| ADR | specs/ADR.md | Athena | ☐ | ✅ "written at scaffold; owner not on this route" when Athena is not on the route |
| Contracts | specs/contracts.* | Athena | ☐ | n/a when there is no API |
| Glossary | specs/GLOSSARY.md | Athena | ☐ | |
| Handoff log | specs/HANDOFF.md | the pipeline | ✅ | one entry per phase |
| Audit | specs/AUDIT.md | Dina | ☐ | |
| Fix log | specs/FIXES.md | /debug | n/a | no bug fixed yet; a fix writes the first entry |
| Architecture | docs/ARCHITECTURE.md | Athena | ☐ | |
| API | docs/API.md | Athena | ☐ | n/a when there is no public API |
| OpenAPI | docs/openapi.* | Vika | ☐ | n/a when there is no public API |
| Testing | docs/TESTING.md | Dina | ☐ | |
| Security | docs/SECURITY.md | Dina | ☐ | |
| Deployment | docs/DEPLOYMENT.md | Frans | ☐ | |
| CI | docs/CI.md | Frans | ☐ | |
| Contributing | docs/CONTRIBUTING.md | Vika | ☐ | |
| Runbook | docs/RUNBOOK.md | Frans | ☐ | |
| Backup and DR | docs/BACKUP-DR.md | Frans | ☐ | |
| User guide | docs/USER_GUIDE.md | Vika | ☐ | |
| UX copy | docs/UX-COPY.md | Hexa | ☐ | n/a for a library with no user-facing text |
| Metrics | docs/METRICS.md | Satria | ☐ | |
| Support | docs/SUPPORT.md | Vika | ☐ | |
| Support tiers | docs/SUPPORT-TIERS.md | Satria | ☐ | |
| README | README.md | Vika | ✅ | stub |
| Changelog | CHANGELOG.md | Vika | ☐ | |

## Acceptance

| AC | FR | Evidence (test file::name, or manual step) | Status |
|---|---|---|---|
| AC-001 | FR-AUTH-001 | | ☐ |

## UI

| Screen | Mockup | impeccable | uicheck 360 / 1280 | taste | a11y |
|---|---|---|---|---|---|
| login | specs/mockup/login.html | | | | |

## Release

| Item | Scale | Status | Evidence |
|---|---|---|---|
| Full test suite green | all | ☐ | |
| `[Unreleased]` in CHANGELOG describes the release | all | ☐ | |
| Rollback note written | all | ☐ | |
| `.env.example` lists every variable, no secret | all | ☐ | |
| Every migration has a down path or a written manual rollback | all | ☐ | |
| Every document in the set exists and holds content or a reason | all | ☐ | |
| Health endpoint the deploy checks | KLIEN | ☐ | |
| Database backup restored once | KLIEN | ☐ | |
| Runbook in docs/ (start, stop, roll back, restore) | KLIEN | ☐ | |
| Structured logs with no secret or personal data | KLIEN | ☐ | |
```

On a PRIBADI project the KLIEN rows are written `n/a`, not deleted, so a later move to KLIEN shows what is missing.

## Who writes what

| Section | Writes | Checks |
|---|---|---|
| Documents | `/autor new` fills it from the files on disk, one row per file in the document set (`autor/docset.md`); every persona sets the row of the document it wrote | `/autor scan` reports every `☐` row, and a file on disk that no row names, or a `✅` row for a file that is not on disk |
| Acceptance | Satria adds one row per AC when a PRD (or an epic PRD) is written; Hexa fills Evidence with the test that covers it | Dina runs the evidence and sets `✅`; an in-scope AC still at `☐` after Hexa is a blocking finding |
| UI | Hexa replaces the row of each screen it built or changed, with the same numbers as its HANDOFF `impeccable:`, `uicheck:`, `taste:`, `a11y:` lines | Dina |
| Release | Frans sets the rows he can prove; Hexa sets the test row | `/autor release` stops before the tag while a row for the project's scale is `☐` |

A document row is `✅` only when the file's own headings hold content: a file that exists but is empty, or holds "TBD" or a restatement of its heading, is `☐` with the section that fills it named in Notes.

A persona that finds no `specs/CHECKLIST.md` skips its row and says so under `Open:`; it does not create the file mid-pipeline. `/autor scan` reports the missing file and offers to create it from this template, with the Documents table built from the files on disk.
