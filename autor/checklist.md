# `specs/CHECKLIST.md` — project checklist

Read by `/autor new` (Step 3 creates the file), by every persona that owns a section below, by `/autor scan`, and by `/autor release`. HANDOFF says what happened in a phase and is archived per epic; this file says what is done for the project now, on one screen. It is edited in place: a row is updated, never stacked.

Status values: `✅` done, `☐` not done, `n/a` does not apply (with the reason in Notes). A `✅` names its evidence (a test, a command, a file); a `✅` without evidence is a `☐`.

A row whose owner is not on this project's route is `n/a`, not `☐`, and the Notes give the reason: a PRIBADI project that never ran Athena has no ADR and no contracts, so those rows read `n/a`, not an open box that no one will close. `☐` means "this is in scope and not done yet".

## Template

```markdown
# Checklist — <project>

## Documents

| Document | Path | Owner | Status | Notes |
|---|---|---|---|---|
| PRD | specs/PRD.md | Satria | ✅ | |
| Roadmap | specs/ROADMAP.md | Satria | n/a | single PRD |
| Design decisions | specs/DESIGN.md | /impeccable | ☐ | |
| Mockup | specs/mockup/ | /impeccable | ☐ | |
| ADR | specs/ADR.md | Athena | ☐ | n/a when Athena is not on the route |
| Contracts | specs/contracts.* | Athena | ☐ | n/a when there is no API |
| Audit | specs/AUDIT.md | Dina | ☐ | |
| Fix log | specs/FIXES.md | /debug | n/a | no bug fixed yet; a fix writes the first entry |
| README | README.md | autor, Vika | ✅ | stub |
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
| Health endpoint the deploy checks | KLIEN | ☐ | |
| Database backup restored once | KLIEN | ☐ | |
| Runbook in docs/ (start, stop, roll back, restore) | KLIEN | ☐ | |
| Structured logs with no secret or personal data | KLIEN | ☐ | |
```

On a PRIBADI project the KLIEN rows are written `n/a`, not deleted, so a later move to KLIEN shows what is missing.

## Who writes what

| Section | Writes | Checks |
|---|---|---|
| Documents | `/autor new` fills it from the files on disk; every persona sets the row of the document it wrote | `/autor scan` reports every `☐` |
| Acceptance | Satria adds one row per AC when a PRD (or an epic PRD) is written; Hexa fills Evidence with the test that covers it | Dina runs the evidence and sets `✅`; an in-scope AC still at `☐` after Hexa is a blocking finding |
| UI | Hexa replaces the row of each screen it built or changed, with the same numbers as its HANDOFF `impeccable:`, `uicheck:`, `taste:`, `a11y:` lines | Dina |
| Release | Frans sets the rows he can prove; Hexa sets the test row | `/autor release` stops before the tag while a row for the project's scale is `☐` |

A persona that finds no `specs/CHECKLIST.md` skips its row and says so under `Open:`; it does not create the file mid-pipeline. `/autor scan` reports the missing file and offers to create it from this template, with the Documents table built from the files on disk.
