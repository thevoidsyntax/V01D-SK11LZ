# Push and pull request after a commit

Read by `agents/SKILL.md` section 7 after the commit is approved.

After a commit, only when the branch is not `main`/`master`, remote `origin` exists, and `gh auth status` succeeds. Otherwise print one line saying why and stop; never push.

1. Ask with AskUserQuestion: **Push + PR** / **Hanya push** / **Selesai**. KLIEN: **Push + PR** first. This question is the only approval: no dialog follows a plain push.
2. Push with a plain `git push -u origin <branch>` run inside the repo. Write the branch name out: the hook denies a variable, `-C`, and `-c`.
3. PR: write the body to a temp file outside the repo (run it through `/anti-slop`), then `gh pr create --base <default> --head <branch> --title "<commit subject>" --body-file <file>`. Get the default branch from `gh repo view --json defaultBranchRef -q .defaultBranchRef.name`. The body has: Summary, Changes (the CHANGELOG line), Route with Dina's last `STATUS:`, Open items from HANDOFF, How to test, and the personas that worked. All in English. No Claude attribution line, same as the commit trailers.
4. Review: invoke `/code-review` with the full PR URL at medium effort, without `--comment`; a bare number fails when the session's directory is not this repo. Before printing, compare each finding with `specs/ADR.md`, the PRD's out-of-scope list, and `specs/AUDIT.md`. Print the new findings first, then one line for each finding those files already accept: `accepted: <finding> (ADR-008)`. At most 10 lines in all. The user decides whether to fix (a new bugfix route on the same branch) or ignore. No automatic loop, no automatic comments.
5. CI: run `gh pr checks <number>` once and print the result.

The pipeline never merges. Merging is the user's call.
