# `/autor new` — wizard proyek baru

Dibaca `autor/SKILL.md` saat `/autor new` dijalankan. Section 4 di sana = rekomendasi pipeline.

**Action:** Start new project workflow:

**Step 1:** Ask project type:
```
📋 What type of project?
1. 🌐 Web Application
2. 📡 REST/GraphQL API
3. 🔧 CLI Tool
4. 📦 NPM Library
5. 📱 Mobile App
6. 🎮 Game
```

**Step 1b:** Ask two questions in the same turn:

1. **UI language** — Indonesian, English, or both. The product's language is the user's call.
2. **Scale** — `PRIBADI` (MVP, satu orang, tanpa SLA klien) or `KLIEN` (enterprise, ADR docs, full docs, DDD/Clean Architecture, CI dan rilis sebagai ganti). Scale menentukan rute pipeline dan jadi harus dijawab di sini. Kalau user tidak menjawab, pakai default `PRIBADI` dan sebut default itu di ringkasan.

Never ask the code language: it is English by the user's global rules, and only user-facing text follows the UI language.

**Step 2:** Run `/satria` to turn the idea into `specs/PRD.md`, then end your turn: summarize the PRD and its assumptions and ask for approval. In the summary, name every data shape or interface the PRD relies on but does not define (a stored file format, a payload, a schema), e.g. "FR-DATA-003 checks 'the expected shape' of the data file; the shape is not defined". Each one adds Athena to the route in Step 6, so the owner can define it now or accept the extra phase. For a product with several features, Satria uses roadmap mode and writes `specs/ROADMAP.md` with one PRD per epic — summarize the roadmap and the first epic instead. Plan mode may not hold in a headless or auto session, so the stop is yours to make. Do not run Step 3 or invoke `/athena` in the same turn; Satria's `[HANDOFF]` line is not a trigger here.

**Step 2a — Interrogation depth.** The PRD stage is a conversation, not a form. Before Satria writes the PRD, the open branches are walked one question per turn, each with the answer Claude recommends, until no branch is left open or the owner says "enough". The branches that must be closed or written under **Risks** before the PRD is written:

| Branch | The question that closes it |
|---|---|
| User | Who exactly is the user? A role, not "users". |
| Problem | What do they do today without this product? |
| Scope | What is the smallest thing that is worth shipping? |
| Non-goals | What is explicitly out? |
| Success | Which number says this worked? |
| Data | What is stored, whose is it, how long is it kept? |
| Integrations | What outside systems does it touch? |
| Auth | Who may do what? |
| Edge cases | What happens when it is empty, duplicated, concurrent, or offline? |
| Constraints | Budget, deadline, team, must-use tools. |
| Non-functional | Performance, security, privacy, accessibility, i18n. |
| Risks | What could sink it, and what is the early warning? |

One question per turn, not a batch: an owner answers one thing well and ignores three. A branch the owner does not answer goes under **Risks** and the HANDOFF `Open:` line, highest impact first. Never write the PRD and ask afterwards.

**Step 2b — Mockup (only when the PRD has a UI):** after the owner approves the PRD, invoke `/impeccable` and `/anti-slop` (Skill tool) and follow `/impeccable` sections 1, 2, and 2b in this session: write `specs/DESIGN.md`, then the static screens in `specs/mockup/` with their shots. Append a `specs/HANDOFF.md` entry for the mockup: a `## [MOCKUP] autor — <UTC time>` heading with `Input:`, `Output:`, `Decisions:`, `Open:`, `Next:` lines. The time comes from `date -u +%Y-%m-%dT%H:%M:%SZ`; if you cannot run it, write the date only, never a made-up time. The entry carries the `impeccable:` result of `/impeccable` section 6: a counted score with the items you really checked, never a number the checklist happens to have. Show the owner the decisions and read out the shots, then end your turn and ask **Lanjut** / **Revisi** / **Stop**. On **Revisi**, change the mockup and ask again. Step 3 starts only after **Lanjut**. No UI in the PRD (an API, a CLI, a library): skip this step and say so.

**Step 3:** Scaffold the project yourself; there is no scaffolding skill. Use the stack from the approved PRD, the scale from Step 1b, and the folder layout from the user's global `CLAUDE.md` rules. Create: `git init` if needed, `.gitignore` (the stack's ignores plus `specs/.pending/` and `specs/.state.md`), `.env.example` (no secrets, every variable the code or the PRD reads; the scaffold has no feature code yet, so the PRD is usually the only source), a manifest with start/test scripts, one passing test, the **project `CLAUDE.md`**, the **document set** (Step 3a), and `specs/CHECKLIST.md` (**Read `~/.claude/skills/autor/checklist.md` and follow it**: fill the Documents table from the files on disk and one Acceptance row per AC in the approved PRD).

**Step 3a — The document set.** Read `~/.claude/skills/autor/docset.md` and create **every file in it**, at every scale. Each file gets its headings from the template and whatever content the approved PRD already answers; the rest is written as a real, honest statement of the current state ("Not deployed yet: this file holds the plan for the first deploy."), never as "TBD" and never as a restatement of its own heading. A document that does not apply to this project type is still created, with one line saying why (`Not applicable: no public API.`) — a missing file and an inapplicable document are different facts.

Scale changes the depth, not the set. On `PRIBADI` each document is one honest page: the plan, not a description of a running system. On `KLIEN` it holds the detail the shape asks for. The set never shrinks.

Ownership travels with the file: the persona that owns a document in `docset.md` fills it in its phase, and the checklist row moves from `☐` to `✅` with its evidence. The scaffold's job is that no document is missing and no row is a lie about what is in it.

Write `README.md` and the project `CLAUDE.md` before the install command: a manifest can point at the README (`readme = "README.md"` in `pyproject.toml`, `"readme"` in `package.json`), and the build that the install step triggers fails on a missing file (`uv add` stopped with `failed to open file … README.md` in the 2026-11-30 trial).

The project `CLAUDE.md`:

```markdown
# <project> — Claude Code and Codex guide
Scale: <PRIBADI or KLIEN from Step 1b>
UI language: <language of labels, messages, and copy, from Step 1b>
Code language: English (identifiers, comments, file names, DB columns, enums, API fields)
Artifact language: English (PRD, ADR, HANDOFF, ROADMAP, docs, commit messages, PR bodies)
Stack: <language + version, framework, database>
Commands: <install>, <run>, <test>, <lint if any>
Layout: <top folders and what lives where>
Conventions: <what is fixed so far; Athena adds the rest from the ADR>
Specs: specs/PRD.md, specs/ROADMAP.md, specs/CHECKLIST.md, specs/ADR.md, specs/DESIGN.md, specs/HANDOFF.md, specs/GLOSSARY.md, docs/ARCHITECTURE.md, docs/API.md, docs/TESTING.md, docs/DEPLOYMENT.md, docs/CI.md, docs/CONTRIBUTING.md, docs/RUNBOOK.md, docs/SECURITY.md, docs/BACKUP-DR.md, docs/USER_GUIDE.md, docs/UX-COPY.md, docs/METRICS.md, docs/SUPPORT.md, docs/SUPPORT-TIERS.md (add `, specs/handoff/ (archive of closed epics)` once an epic closes, `, specs/mockup/` once `/impeccable` writes it, and `, specs/FIXES.md` once `/debug` writes it)
```

The `Commands:` line holds commands that really exist in the scaffold — the install command, the run command, the test command. Never list a command you have not run.

`README.md` is a stub, but always with these sections so every project starts from the same skeleton (English headings, artifact language):

```markdown
# <project>

<One or two sentences: what it does and who it is for.>

## Stack

## Getting started

## Commands

## Architecture

## Configuration

## Contributing
```

The `## Contributing` section points at `docs/CONTRIBUTING.md`, and `## Architecture` at `docs/ARCHITECTURE.md`, so the stub and the real documents cannot drift apart.

Install nothing from the internet unless the user allowed it. No feature code.

**Step 3b — Gate "project ready":** before the commit offer, check every item and report one line each (pass / fail plus the evidence):

1. **Commands run** — every command in the project `CLAUDE.md` `Commands:` line was executed once and exited 0. A command that was not run is a fail, not a pass. Run the install command and the test command at minimum.
2. **One green test** — the scaffold's test passes and prints its result.
3. **`.env.example`** — lists every variable the code or the PRD reads, holds no real value and no secret.
4. **Project `CLAUDE.md`** — carries all nine keys: `Scale:`, `UI language:`, `Code language:`, `Artifact language:`, `Stack:`, `Commands:`, `Layout:`, `Conventions:`, `Specs:`.
5. **Clean tree** — `git status --short` shows only the scaffold files, and runtime output (`logs/`, `data/`, build artifacts) is gitignored.
6. **Mockup** — UI project: `specs/DESIGN.md` exists, every file in `specs/mockup/*.html` has its two shots, and the owner chose **Lanjut** at Step 2b. No UI: `n/a`.
7. **Checklist** — `specs/CHECKLIST.md` exists, its Documents table matches the files on disk, its Acceptance table has one row per AC in the PRD, and no row whose owner is not on this project's route reads `☐`: a document with content reads `✅` "written at scaffold; owner not on this route" (a PRIBADI project's `specs/ADR.md`), and work no route will do reads `n/a` with the reason (the mockup of a project with no UI).
8. **Document set** — the 23 files of `autor/docset.md` exist on disk (plus `specs/mockup/` for a UI project and `docs/openapi.*` for a project with a public API), and every one of them either holds content under its headings or says in one line why it does not apply. A file whose headings are all empty, or that holds "TBD", "to be written", or a restatement of its own heading, is a fail. Match "TBD" and "TODO" in capitals only: the roadmap's `todo` status is a value, not a placeholder. Report the count of files on disk and the count in the template; they must match.

If an item fails: fix it and re-run the gate. If it cannot be fixed, report the failure and stop before Step 4 — never offer a commit for a scaffold whose commands do not run.

**Step 4:** Detect the stack from the manifests (`package.json`, `*.csproj`, `go.mod`, `pyproject.toml`, ...). Append a `specs/HANDOFF.md` entry for the scaffold: a `## [SCAFFOLD] autor — <UTC time from date -u>` heading, then `Input:`, `Output:`, `Decisions:`, `Open:`, `Next:` lines covering stack, scale, layout, scripts, which commands the gate ran and their result, and what is not verified yet. Never invent a time; write the date only if you cannot run `date`. No CI file here — `ci.yml` belongs to Frans (see `frans/SKILL.md`); add one line to `Open:` instead, in English like the rest of the entry, e.g. `No CI yet; ask Frans to add CI once the repo has a remote and a lockfile.`

**Step 5:** Offer a commit of the scaffold: show `git status --short` and the message (`chore: scaffold <project>` with `Co-Authored-By: Satria`; this persona trailer is the user's attribution rule and replaces Claude Code's default `Co-Authored-By: Claude …` line), then ask **Commit** / **Ubah pesan** / **Lewati**. Commit only on **Commit**; if you cannot ask (headless), leave it uncommitted and say so. Never push. The Step 3b gate must have passed; if you fixed something after the gate, run the gate again before this offer.

**Step 6:** End with the persona pipeline recommendation (section 4), then stop. Take the route from `~/.claude/skills/agents/SKILL.md` section 1 for the scale chosen in Step 1b; do not restate it here. The approved PRD already exists, so the recommendation starts after Satria. A bare "lanjut" or "continue" only advances the current wizard step; it is never permission to start a persona. Start Athena, Hexa, or any later phase only after the user says "mulai pipeline" or runs `/agents`.
