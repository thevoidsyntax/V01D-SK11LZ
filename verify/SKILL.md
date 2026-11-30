---
name: verify
description: "Evidence before claims: run the command that proves a status, read its output, then report it with that output."
when_to_use: "Use right before saying work is done, fixed, passing, built, or deployed; before a commit, a push, a PR, or a HANDOFF entry; and before passing on a subagent's success report."
metadata:
  version: "1.0.0"
---

# Verify

A status you did not check in this turn is a guess. Report what the output shows, not what the change was meant to do.

Adapted from `verification-before-completion` in obra/superpowers (MIT).

## The gate

Before any line that says or implies "done", "fixed", "passes", "works", "clean":

1. **Name the proof.** Which command or observation would show the claim is false if it were false?
2. **Run it now,** in full, after the last edit. A result from before an edit is stale. A run on one file is not a run on the suite.
3. **Read the output:** exit code, pass and fail counts, warnings. Not only the last line.
4. **Report what it shows,** quoting the line that decides it: `34 passed, 0 failed`, `exit 0`. If it shows a failure, the status is the failure.

Could not run it (no command, denied, needs a device or a login)? Say "not verified" and why. Never round that up to done.

## What proves what

| Claim | Proof | Not proof |
|-------|-------|-----------|
| Tests pass | the project test command, full suite, 0 failed, count not lower than before | one test file, "should pass" |
| Bug fixed | the original repro now gives the right result (`/debug` step 1) | the code changed |
| Regression test is real | it failed before the fix (`/tdd` red evidence) | it passes |
| Build or type check clean | the build or type-check command, exit 0 | linter clean |
| Requirement met | each acceptance criterion checked against output, one by one | tests are green |
| UI works | `/uicheck` on the served page | the code looks right |
| Subagent finished | `git status` / `git diff --stat` and the files it named, read | its reply says "done" |
| Committed or pushed | `git log -1`, `git status -sb` | the command was sent |

## Wording

- Banned until the proof is run: "should work", "probably", "looks good", "seems fixed", "done!".
- Partial proof gets a partial claim: "unit tests pass (12/12); not run against the real database".
- Hooks and gates (`/dina`, `pre-commit-check`, the orchestrator's green check) do not replace this step. They catch what slipped past it.
