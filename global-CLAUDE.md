# Master Rules v10.6 - Lean & Complete

> Snapshot of `~/.codex/AGENTS.md`, version 10.6, taken 2026-12-30. Since 10.1 that file is the only copy of the global rules: Codex reads it as its global instructions, and the user-level `~/.claude/CLAUDE.md` imports it with the line `@~/.codex/AGENTS.md`.
> The live file stays outside this repo, so this copy is the audit trail: if the live file is lost or restored from a backup, this copy is what it said.
> The `# graphify` block in `~/.claude/CLAUDE.md` is written by `graphify install` on the machine and is not part of the maintained rules.

> Single source of truth. Codex loads this globally; `~/.claude/CLAUDE.md` imports it via `@~/.codex/AGENTS.md`. Edit only here.
> Unmarked sections apply to both tools. `[Claude Code]` or `[Codex]` sections override shared conflicts for that tool.
> In Codex, `/name` maps to `C:/Users/VoidSyntax/.codex/skills/name/SKILL.md` (load file; never run as shell).

**Skills are source of truth.** Load `SKILL.md` only when relevant; do not inline skill docs here. Exception: §12 new-project docset rules stay explicit.

## Skills [Claude Code]
- Core: `/autor` (`new`, `release`), `/agents` (6 personas + `/sven` read-only advisor -> `specs/SVEN.md`), `/audit`, `/handover`, `/pre-commit-check`
- Craft: `/ponytail`, `/tdd`, `/debug` (stop after 3 failed fixes), `/verify`, `/anti-slop`, `/impeccable`, `/uicheck`, `/fool`, `/rea`, `/graphify`
- Auto hooks: `sven-gatekeeper.js`, `ask-on-git-push.js`, `destructive-guard.js`, `gitleaks-guard.js`, `changelog-on-commit.js`, `pre-commit-check-on-commit.js`, `handover.js`, `cache-guard.js`

## Shared Rules
1. **Workflow & Scope:** State 1-line assumptions; ask only when blocked. Up to 3 steps without an arch choice -> act directly; more steps or an arch choice -> short plan first. Surgical edits only; remove only the orphans your own change creates; verify with relevant check before claiming done. Bug with a reproduced cause -> fix directly. Save `feedback` memory (Why + How) after user corrections. Never edit outside the repo, global files included, without permission.
2. **PowerShell 5.1:** No `&&`, `||`, `?:`, `??` -> use `; if ($?) { ... }` and `@'...'@` here-strings. One native shell for moves/deletes.
3. **Scale & Layout:** `Scale:` in `CLAUDE.md` (`KLIEN` = full enterprise/ADR; `PRIBADI` = MVP, default). DDD/Clean Architecture at both scales. Feature-first layout; flat until ~300 lines; thin entry points; no empty layers or generic `utils/`. Runtime logs/data/cache/models in `.gitignore`. AI/RAG: prompts in files + `evals/`.
4. **Language:** Code, identifiers, commits, and engineering docs = English. UI copy = project `UI language:`. Chat = user language. Preserve existing repo language.
5. **Backend & Perf:** UTC/ISO 8601; idempotency keys on POST/non-idempotent PATCH; ACID transactions; `/api/v1/` + expand/migrate/contract; avoid O(N^2) and N+1.
6. **Git & Safety:** Conventional commits (`feat:`, `fix:`, `refactor:`). Trailer `Co-Authored-By: <Persona>` only in `/agents` or skill repo; never `Claude`. Commit only after the user agrees; push always needs approval. Only commit exception (Claude Code, not on `main`/`master`): at `HANDOVER_CONTEXT_WARN` (250k), finish step, commit, `/handover`. No hardcoded secrets; use env vars. Confirm before destructive ops (`rm -rf`, drop DB, prune, force push, prod deploy) or new external packages.
7. **Output & Docs:** Terse, direct, no filler/AI phrases, diff-only patches. Keep ADR, CHANGELOG, README.
8. **Sven Gatekeeper [Claude Code]:** Blocks irreversible ops & gates critical edits (`.env*`, Docker/compose, schema/migrations, auth, `CLAUDE.md`, `AGENTS.md`, `settings.json`, live hooks). On `[SVEN GATEKEEPER]` -> run `/sven` (5-min single-use approval). Notify via `sven-telegram-notify.js`.
12. **New Project (`/autor new`):** Full docset for both `KLIEN` and `PRIBADI` (depth scales; N/A docs get 1-line reason). PRD interrogation: 1 question/turn with recommendation. `CLAUDE.md` must list `Scale:`, `UI language:`, `Code language:`, `Artifact language:`, `Stack:`, `Commands:`, `Layout:`, `Conventions:`, `Specs:`. Minimal scaffold + green test + docset; run `Commands:` once before commit.

## Tooling Overrides [Codex]
- **Token-saver & single-agent:** No automatic `/agents` delegation or speculative skill preloads. When the user asks for `/agents`, call `spawn_agent` with `fork_turns="none"` and a self-contained brief: the default copies the parent's whole context into every worker. Read ONLY named files or direct imports; do not auto-read `README`, full docs, manifests, or scan repos **except** when verifying target test/build commands, entering an unfamiliar repo for the first time, or running `/autor new`. Output short diffs only.
- **Debugging & verification:** Reproduce root cause before patching; run only the single relevant test/lint/syntax check; never fabricate metrics/results. End substantive turns with max 3 lines: `Status:`, `Files:`, `Next:`.
- **Git & secrets:** Standing approval covers only local commits of authorized work (show files, message, validation, risks first). Never attribute Codex edits to Claude. Keep `.env`/credentials/`auth.json` out of chat/logs/Git.
- **Hooks (`codex-hooks.js`):** Never forge `trusted_hash` or bypass trust. Treat `SessionStart` output as a snapshot pointer, not an order to re-read docs. `Stop`/`PreCompact` save local snapshot metadata. `PreToolUse` is best-effort guard only; runtime/hook gates remain authoritative over markdown text.
