---
name: debug
description: "Root-cause debugging: check the fix logs for a known fix, reproduce, isolate, test ranked hypotheses, fix the cause, verify with the original repro, record the fix."
when_to_use: "Use when a bug, failing test, crash, or wrong output has no known cause yet, before changing any code, including an error that looks familiar from another project. Stops after 3 failed fixes. Hexa runs it on the bugfix route."
metadata:
  version: "1.1.0"
---

# Debug

No fix before a root cause. A change made to see if it helps is a guess, and a guess that passes hides the bug.

## 0. Known fixes first

Two fix logs hold bugs already solved: `specs/FIXES.md` in the project, and `~/.claude/fixes/FIXES.md` for causes outside any one project (toolchain, OS, shell, library, service). Either may be missing.

- [ ] Grep both for the distinctive part of the error text (an error code, an exception name, a quoted message), not the whole line: paths and line numbers differ between runs.
- [ ] A hit is the first hypothesis in section 3, with its recorded check as the cheapest check. It is not the answer: reproduce in section 1 and verify in section 5 as for any bug. A known fix that does not hold gets a new entry, and the old one a line `Superseded by F-<n>`.

## 1. Reproduce

- [ ] One exact command or input that fails, run now, with the real output captured (error text, stack trace, wrong value).
- [ ] If it cannot be reproduced, say so and ask for the missing input. Do not fix what you cannot see fail.
- [ ] Flaky: run it 10 times and record the rate. A flaky failure is a race, shared state, time, or order until shown otherwise.

## 2. Isolate

- [ ] Shrink the failing input or the failing test to the smallest case that still fails.
- [ ] Read the real error top to bottom, then the code at the frame it names. Not the one you expect it to name.
- [ ] Regression: `git bisect` or `git diff <last-good>` finds the change that introduced it.
- [ ] Walk the data backwards from the wrong value to the first place it was already wrong.

## 3. Hypotheses

Write at most three, each with the observation that would prove it wrong.

| Hypothesis | Would be wrong if | Cheapest check |
|------------|-------------------|----------------|
| `user_id` is null after the cache hit | the log shows a non-null id at line 88 | one log line, rerun |

- Test the cheapest first, one variable at a time. Add a log or an assertion, not a fix.
- Record each hypothesis as confirmed or ruled out, with the output that decided it.

## 4. Fix

- [ ] The change sits at the cause, not at the symptom: no catch-and-ignore, no retry on a deterministic failure, no `sleep` for a race.
- [ ] Behavior bug: a failing test first (`/tdd`), then the fix. The test is the original repro, kept.
- [ ] Surgical: no cleanup or refactor of the code around it in the same change.

## 5. Verify

- [ ] The original repro from section 1 now passes, run again, not assumed.
- [ ] The full suite is green, with the project's own command.
- [ ] Callers and siblings of the changed code checked for the same defect.

## 6. Stop rule

Three failed fixes on the same bug: stop. Write what was ruled out and what the evidence says now, then question the assumption underneath (wrong layer, wrong spec, wrong tool) and ask the user. Inside `/agents`, write `Open: needs Sven` in the HANDOFF entry.

## 7. Anti-patterns

| Anti-pattern | What it hides |
|--------------|---------------|
| Fix first, explain later | The bug moves; the cause stays |
| Several changes at once | The one that mattered is unknown |
| Blaming the library or the environment without a minimal repro | The defect is usually in your own call |
| Deleting the failing test or loosening the assertion | The failure is gone, the bug is not |
| "Should work now" | Nothing. Only a rerun is evidence |

## 8. Result line

```text
debug: cause src/cart.ts:88 (stale price read after cache hit)
- known: none (specs/FIXES.md, global log)
- repro: npm test -- cart.spec.ts → "expected 40, got 55"
- ruled out: 2 (rounding, currency mix)
- verified: same command green; full suite 212/212
- fixlog: F-3
```

The repro and verify lines are copied from real runs. Never write them from memory. `known:` names the entry that matched in section 0 (`known: F-1`, or `known: global F-4`), or `none`.

## 9. Record the fix

Only after section 5 passed. Append one entry to `specs/FIXES.md` (create it with a `# Fix log` heading when missing); ids run `F-1`, `F-2`, … and never change:

```markdown
## F-3: cart total wrong after a cached price
Error: expected 40, got 55
Cause: src/cart.ts:88 read the price before the cache refresh finished
Fix: await the refresh before reading; commit or files changed
Test: tests/cart.spec.ts::uses refreshed price
Date: 2026-12-09
Global: no
```

- `Error:` holds the exact text a future search will grep for. `Cause:` is the root cause from section 3, not the symptom.
- `Global:` is `no` when the cause lives in this project's code. When it lives outside the project (a toolchain, OS, shell, library version, or service behaviour), the same cause will come back in another project: ask the user before writing to `~/.claude/fixes/FIXES.md`, because it is outside the repo. On yes, append the entry there with the next global id, the project name, paths, data, and every secret removed, and write `Global: F-<n>` here. Where you cannot ask (a pipeline subagent), write `Global: proposed`; the orchestrator offers it at the commit (`/agents` section 7).
- When `specs/CHECKLIST.md` exists, set the Fix log row of its Documents table to `✅`.
