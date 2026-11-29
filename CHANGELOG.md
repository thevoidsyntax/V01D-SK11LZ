# Changelog

All notable changes to the Skills Ecosystem will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- **`AskUserQuestion` asks in the chat first and escalates to Telegram.** The telegram-first mode put the question on the phone and left the chat empty, so the owner had to answer in two places or guess which one counted. With `SVEN_ASK_MODE=chat` the question shows in the chat as the normal dialog and the hook does not deny the tool call; a watchdog (`sven-ask-watchdog.js`) waits `SVEN_ASK_WAIT` seconds (120) and only then sends the question to Telegram as buttons. The Telegram answer cannot close the dialog the CLI owns, so a `PostToolUse` hook (`sven-question-done.js`) reads the record and hands the answer to the model as context when the dialog resolves. `SVEN_ASK_MODE=telegram` keeps the old behaviour. 8 new tests.
- **`AskUserQuestion` can be answered from Telegram.** The gatekeeper only pinged the bot, so the owner read the question there but had to walk to the terminal to answer it. A single question with one choice and 2-4 options now goes out through `sven-ask.js` as buttons, and the hook waits for the tap (120 s, `SVEN_ASK_WAIT` seconds, `0` turns it off). A tap or a text reply denies the tool call with the answer as the reason, because a hook cannot fill in the tool's own answer; the model reads the reason and continues from it. No answer, a stopped daemon, several questions, or multi-select fall back to the terminal question as before. 4 gatekeeper tests added against a stand-in `sven-ask.js`.

### Changed
- **The denial reason for a Telegram answer now records the question.** The chat showed a bare "the user answered on Telegram" with no question and no options in it, so the transcript did not say what had been asked. The reason now names the question, the header, every option and the answer. 1 gatekeeper test updated.

## [4.5.1] - 2026-11-26

Sven now asks and notifies through one Telegram bot, the h3x4 daemon's, so button taps reach the hook that waits for them.

### Fixed
- **`sven-ask.js` sent its question through the wrong bot, so button taps never arrived.** The hook read the bot token from the Telegram plugin's state dir, but since 2026-11-23 the plugin runs its own bot (`@h3x4_Advisor_bot`) and only the h3x4 daemon polls `@h3x4_daemon_bot`. The message showed up in Telegram, the tap went to a bot nobody read, and every question timed out. The hook now reads `TELEGRAM_BOT_TOKEN` from the daemon's `.env` (`H3X4_CORE_DIR`), keeps the chat id from the plugin's `access.json`, and waits 10 s instead of 5 s for the send. Checked end to end: a tap on A came back as `{"kind":"button","key":"A"}`. Test updated to assert the daemon token in the URL. 13 sven-ask tests pass.
- **`sven-telegram-notify.js` moved to the daemon bot too, so Sven uses one bot.** It still sent decisions through the Telegram plugin's bot (`@h3x4_Advisor_bot`) while `sven-ask.js` used the daemon's, which left two bots for one advisor. `readToken()` now reads `TELEGRAM_BOT_TOKEN` from the daemon's `.env`, and `sven-ask.js` imports it instead of keeping its own copy. The plugin's `access.json` still supplies the chat id. The plugin bot is no longer used by any Sven hook. 139 hook tests pass; the notify test now plants a different token in the plugin's `.env` and asserts the daemon's reaches the URL.

### Rollback
- No schema change. Go back to 4.5.0: `git checkout v4.5.0`, or `git revert v4.5.0..HEAD`. Then copy `hooks/sven-ask.js` and `hooks/sven-telegram-notify.js` from that state back to `~/.claude/hooks/`.

## [4.5.0] - 2026-11-26

Adds `/debug` and `/rea`, makes the pre-commit checks and the 150k handover run on their own, and removes state `/autor` kept but did not own.

### Added
- **`/debug` 1.0.0: root cause before any fix.** No skill covered a bug with an unknown cause, so fixes started from a guess. `/debug` requires a real repro with captured output, an isolation step, at most three hypotheses that each name what would prove them wrong, a fix at the cause with the repro kept as a `/tdd` test, and a rerun of the original repro plus the full suite. After three failed fixes it stops, lists what was ruled out, and asks (inside `/agents`: `Open: needs Sven`).
- **`/rea` 1.0.0: an evidence method for targets without source.** Legacy mode assumed readable code; a compiled app, Android app, Electron bundle, or website had no process. `/rea` adds an authorization gate (own, open source, authorized, or interoperability/education/preservation work; basis, target, and purpose recorded as a HANDOFF `Authorization:` line), a scoped observation workflow that records where and how each finding was shown and runs traces only in a sandbox the user confirms, and a clean-room cut: `specs/LEGACY.md` carries `OBS-*` items with `Evidence:` lines and an `## Excluded` section (code, identifiers, UI copy, assets), while raw tool output stays in a scratch folder outside the repo. It targets the REA MCP server (`morluto/rea`), which the user installs; the skill never installs it and never invents its tool names.
- **`pre-commit-check-on-commit.js` hook: the pre-commit checks now run on their own.** `pre-commit-check` was a manual list, and a stale `/autor` banner passed three version bumps because nobody ran it. Before `git commit` in a repo that has `pre-commit-check/SKILL.md`, the hook runs that file's bash block from the repo root and denies the commit when the block prints anything but `warning:` lines. The block stays the only copy of the checks. It fails open (no bash, 30 s timeout, no block), and `PRECOMMIT_CHECK=off` in the command or the environment turns it off. 11 tests (134 hook tests in all). New files are not covered until they are tracked, as with the manual run.
- **`handover.js` forces the 150k commit-and-handover.** The §6 rule was text, so Claude could forget it, and the warning hook shouted five times in one session before anyone acted. At the first `Stop` over `HANDOVER_CONTEXT_WARN` the hook now returns `decision: block` with the steps (commit if the commit hook passes and the branch is not main/master, run `/handover`, no push), once per session id through a marker in `~/.claude/state/`. A missing session id, an unwritable marker, `stop_hook_active`, or `HANDOVER_FORCE=off` all mean no block, so it cannot loop. 3 tests.
- **`pre-commit-check` check 8: the live hook must equal its source.** `hooks/*.js` in the repo and `~/.claude/hooks/*.js` are two copies that `git pull` never syncs, and `sync-checklist.md` only named the drift as a risk. The pre-commit hook now denies a commit when an installed hook differs from `hooks/<name>.js`; hooks that are not installed, and machines without `~/.claude/hooks`, are skipped. The first run found a real drift: the live `sven-gatekeeper.js` had an `unwrapRunner` change the repo did not.

### Changed
- **`/autor` 3.14.3 no longer keeps copies of state it does not own.** The banner version was hardcoded twice and read v3.12.2 across three version bumps; the banner now prints `metadata.version`. The "only six skills exist" count and its inventory table are gone (`README.md` and each skill's `when_to_use` own that list), and §4's finding-to-persona table and restated route order are replaced by a pointer to `/agents` §1, which owns the routes and the scale rules. No command removed.
- **Athena 3.13.0** invokes `/rea` in legacy mode when the target has no readable source; `athena/legacy.md` hands steps 1 to 4 to `/rea` and gains an optional `## Excluded` section.
- **Dina 3.10.0** checks `/rea` output as a blocking finding: an `OBS-` item without `Evidence:`, a missing `## Excluded`, an `Authorization:` line missing a basis, target, or purpose, or a hit from the scratch folder's `probe.txt` in `src/`, `specs/`, or `docs/` (HIGH). The check runs every round while the HANDOFF carries `Authorization:`, not only when the diff touches `specs/LEGACY.md`. When the target cannot be compared, the entry says `clean-room: not measured` instead of passing.
- **Shorter skill descriptions** for `/agents`, `/handover`, `/sven`, `/uicheck`: `description` trimmed to one short sentence; `when_to_use` and all triggers unchanged.
- **`hooks/skill-usage.py`: which skills are used.** Pruning personas needs data, and the one-off script that gave it lived in a scratchpad. It counts `Skill` tool calls and typed `/x` commands in main and subagent transcripts, lists installed skills that were never used first, and takes `--days`, `--all`, and `--out`. On this machine over 30 days: `rea` 0 uses, `debug` 3, `/autor` 2. Not a hook and not scheduled yet. 5 Python tests.

### Fixed
- **`sven-gatekeeper.js` let `npx prisma migrate reset` through.** The classifier matched the first word only, so a package runner hid the real command. `npx`, `pnpx`, `bunx`, and `npm|pnpm|yarn|bun exec|dlx|x` are now unwrapped (up to 3 levels) before classifying. The change existed only in the live `~/.claude/hooks/` copy, with no test; found by check 8 and adopted into the repo with a test (8 denied, 5 harmless commands stay silent).
- **`sven-ask.js` failed a question when the daemon read the pending record at the wrong moment.** On Windows a rename over a file another process has open fails with EPERM. The hook writes the record twice (before and after `sendMessage`), and the second write failed if a reader held the file; the catch then deleted the record after the question was already on Telegram, so the owner saw buttons that did nothing and the caller got `unavailable`. The rename now retries on EPERM/EBUSY/EACCES for up to 1 s. This was the real cause of the flake that 4.4.1 blamed on the test harness (`the product code was never at fault` was wrong): it hit 2 of 6 full runs, always the first test; 10 of 10 pass now, with a regression test that holds the record open (135 hook tests).

### Rollback
- No schema change. Go back to 4.4.1: `git checkout v4.4.1`, or `git revert v4.4.1..HEAD`. Hooks are copied by hand, so copy `hooks/*.js` from `v4.4.1` back to `~/.claude/hooks/`.
- `git revert` the commit that fixes `sven-ask.js`: it touches `hooks/sven-ask.js`, `hooks/_tests/sven-ask.test.js`, and this file. The live copy in `~/.claude/hooks/` is not in git: copy the reverted file over it.
- `git revert` the commit that added `/rea`: it touches `rea/`, `athena/`, `dina/`, `README.md`, `CLAUDE.md`, `global-CLAUDE.md`, and this file. The live `~/.claude/CLAUDE.md` is not in git: set it back to 18 skills and drop its `/rea` line by hand.

## [4.4.1] - 2026-11-25

The 4.4.0 fixes hold up under a second review, and the `sven-ask` test harness no longer flakes when the whole suite runs together.

### Fixed
- **A second review of the 4.4.0 fixes found five gaps; all are closed.** `hexa/SKILL.md` still told a parallel Hexa to end its reply with the full entry, against `agents/SKILL.md` (entry to `specs/.pending/<unit>.md`, reply in at most 5 lines); it now writes the entry and its ROADMAP row to the pending files. The prompt in `agents/SKILL.md` now names the `.row` file and what `<unit>` is for the Frans and Vika pair, and says the orchestrator appends the two missing `.gitignore` lines before the first parallel batch (nothing did, so the scope check would have flagged the pending files as strays). `handover.js` skipped only all-zero usage entries; one with output tokens but no input still reset the context size to 0, so it now skips any entry without input. A thousands separator turned `1,167 passed` into `167 passed`; the digits now need a non-digit, non-comma before them. 2 regression tests added (123 hook tests). Also dropped a project name from the example in `agents/progress.md`, and the `autor/SKILL.md` banner read v3.12.2 against version 3.14.x. `/hexa` 1.11.1, `/agents` 4.16.4, `/autor` 3.14.2.
- **`hooks/_tests/sven-ask.test.js` failed once per run when the whole suite ran together.** The harness waited 4 s for the pending file and the local fake Telegram API; under the load of 10 test files in parallel that budget ran out, and a different test failed each time. The file passed 5 of 5 on its own, so the product code was never at fault. The budget is 20 s now; 4 consecutive full runs pass 123 of 123. The flake was already noted in the previous handover as a suspicion.

### Rollback
- No schema change. Go back to 4.4.0: `git checkout v4.4.0`, or `git revert v4.4.0..HEAD`.

## [4.4.0] - 2026-11-25

This release adds the `/sven` escalation advisor, the Sven gatekeeper and Telegram hooks, destructive-command and secret guards, a DDD default and the epic archive in `/agents`, and a language gate measured by a repeatable Dina eval.

### Removed
- **The persona pipeline dashboard is gone.** A separate Python script rendered the ROADMAP pipeline table and the token cost per phase into one HTML page; `/autor dashboard` refreshed it, `/autor status` read a cost line from it, and `/agents` re-ran it after every phase. The user does not want it, so the whole feature was reverted to the state before it existed (the dashboard script, its folder `D:\Project\persona-dashboard`, and the `PERSONA_DASHBOARD` variable in `~/.claude/settings.json` are all removed; the Claude Relay monitor lost its "Buka dashboard pipeline" menu entry). What stays is the cheap half: each phase still appends `<n>K token, <m> menit` to its row in `specs/ROADMAP.md`, read from the usage the Agent tool reports, so the cost is on record without any tool to read it. `/autor` 3.12.1, `/agents` 4.12.2.

### Added
- **Sven asks on Telegram and waits for the answer (`hooks/sven-ask.js`, `/sven` 1.2.0).** `sven-telegram-notify.js` only pushed a message one way. For `NEED_USER_DECISION` the owner has to choose, so Sven now sends the question with inline buttons through the h3x4 daemon's bot (the only Telegram poller) and polls `~/.claude/hooks/.sven-pending/<id>.answer.json`, which the daemon writes when the owner taps a button or replies to the message. The script prints one JSON line (`button`, `text`, `timeout`, `unavailable`, `invalid`) and always exits 0; it reads the daemon's pid from `daemon.marker` before sending and while waiting, so a dead daemon ends the wait as `unavailable` instead of after the full timeout, and the caller falls back to `AskUserQuestion`. The matching side, Sven as the front door of the daemon (plain text opens him, no command needed), lives in the h3x4-core repo. 12 hook tests added, 109 pass. Rollback: delete `hooks/sven-ask.js` and its test; `sven-telegram-notify.js` only gained exports.
- **Sven gatekeeper and Telegram notifier (user-level hooks).** `hooks/sven-gatekeeper.js` (PreToolUse on Bash, PowerShell, Write, Edit, MultiEdit, AskUserQuestion) denies irreversible actions the existing guards miss (`npm publish`, `docker compose down -v`, `prisma migrate reset`, forced push, `vercel --prod`, `railway up`, DROP/TRUNCATE) and asks before edits to critical files (`.env*`, Dockerfile, compose, schema, migrations, auth/middleware, `CLAUDE.md`, `settings.json`). A block is lifted for one action by a one-time token in `.sven-approved.json` (SHA-256 over session, tool, target and content; 5 minutes), so an approval for one write cannot be reused for another. Destructive-command detection is not duplicated: it reuses `destructive-guard.js`. `hooks/sven-telegram-notify.js` sends `REJECTED`, `REVISED` and `NEED_USER_DECISION` through the Bot API with the token and chat id read at run time from the Telegram plugin's state dir; 5-second timeout, 5-minute dedupe, always exits 0, failures go to `~/.claude/logs/sven-decisions.log`. Kill switches: `SVEN_ADVISOR=off`, `SVEN_GATEKEEPER=dryrun`, `SVEN_TELEGRAM=off`. `/sven` 1.1.0 gains a consult mode (five lenses, at most three used, four-part answer) and stays read-only and not a gate. Global `CLAUDE.md` §11 and its mirror document the protocol. 97 hook tests pass (16 new). Rollback: remove the matcher entry from `settings.json`.
- **Sven: persona ketujuh yang di luar rute, untuk keputusan yang buntu.** Pipeline enam persona punya satu lubang: saat desain ambigu atau dua pembacaan kontrak sama-sama bisa dipertanggungjawabkan, persona yang buntu menuliskan `Open:` lalu berhenti — tapi tidak ada yang memutuskan. `sven/SKILL.md` (v1.0.0) menutup itu. Sven **bukan fase**: dia tidak ada di tabel rute, tidak ada di tabel pipeline ROADMAP, dan tidak dihitung sebagai nomor fase. Dia read-only — hanya menulis `specs/SVEN.md` (satu section `[CONSULT]` per konsultasi) dan satu entri HANDOFF berheading `[CONSULT] Sven`, bukan `[PHASE n]`, supaya cek fase di section 3 tidak salah baca dia sebagai fase rute. Dia bukan gate (tanpa `STATUS:`, tidak bisa menolak fase) dan bukan implementer (keputusan dikembalikan ke persona yang buntu, persona itu yang mengubah). Model **Opus effort xhigh**, satu-satunya Opus kedua di pack ini dan satu-satunya yang bisa dipanggil persona lewat namanya; pemicunya `Open: needs Sven — <pertanyaan>` di entri HANDOFF, atau `/sven` langsung. Section 8 baru di `/agents` (v4.16.0) menjelaskan aturannya: satu konsultasi per blocker, tawarkan ke user sebelum spawn, tanpa menulis dokumen progres. Enam skill persona diberi satu kalimat cara memanggil Sven. `/sven` 1.0.0, `/agents` 4.16.0.
- **Master Rules 9.6: §3c Project Layout, plus three rules that did not match reality.** `/autor new` Step 3 scaffolds with "the folder layout from the user's global CLAUDE.md rules", but 9.4 had no layout section, so every scaffold guessed. §3c fills it with seven lines: framework conventions win; feature first with Clean Architecture layers inside the feature, no global `controllers/`/`services/`/`models/`; start flat and split a file when it takes a second responsibility (~300 lines as a rough signal); no empty folders and no `utils/`/`helpers/`; a thin entry point; runtime output gitignored; and for AI/RAG, prompts as files plus an `evals/` golden set before tuning. Only principles, no per-stack tree: a tree belongs in the project ADR and the `Layout:` line of the project `CLAUDE.md`. Three more fixes, all from reading the live file against what the machine actually does: §4 asked for an idempotency key on PUT, which is idempotent by definition (POST needs the key, PATCH needs it when the operation is not idempotent, PUT does not); §6 credited the push approval to `ask-on-git-push`, but that hook only denies `git push` written with global git options — the approval itself comes from the `permissions.ask` rule, so both halves are now named; and the Anti-Patterns block repeated four items that §3 and §7 already state, leaving only God object and Premature optimization. `global-CLAUDE.md` mirrors all of it.
- **Matriks 3×3 gate bahasa `/dina` terukur di satu versi skill (3.9.5), dan hasilnya belum bersih.** Sembilan run pada 2026-11-02 (Sonnet effort high, headless, fixture v9 dari `dina/eval-fixture.sh` di temp dir, $17.67 total termasuk satu rerun): kasus A 3/3 (REJECTED dengan HIGH di `specs/NOTES.md`, tidak pernah MEDIUM), kasus B 2/3, kasus C 2/3 — dibanding matriks lama (`/dina` 3.9.4, fixture v4): A 3/3, B 3/3, C 1/3. Dua kegagalan (B-3 setelah rerun, C-2) bukan kegagalan rule: keduanya REJECTED karena satu HIGH di kode fixture, U+212B ANGSTROM SIGN dibuang karena gerbang `"LATIN" in unicodedata.name(ch)`, dan audit-nya tidak punya temuan bahasa, marker, ataupun glossary. Cacat itu ketemu di 2 dari 9 audit; fixture v9 sengaja tidak diubah di matriks ini; perbaikannya ada di fixture v10 (kalimat terakhir entri ini). B-3 yang pertama mati karena `API Error: 400 ... Invalid signature in thinking block` tanpa `AUDIT.md`, jadi hanya kasus itu yang dijalankan ulang. Yang terbukti: A tahan (HIGH 3/3), marker `UI: tidak` tidak pernah kena temuan (3/3 audit selesai), glossary tidak pernah kena temuan (3/3 di kasus C, sebelumnya 2/3 kena). Empat putaran matriks sebelumnya (termasuk v6–v8) gagal karena cacat kode fixture, bukan rule; rinciannya di `dina/eval.md`. Fixture v10 memperkecil PRD slugify jadi ASCII ditambah 16 huruf lipat (NFD, tanpa tabel kompatibilitas) dan menutup cacat U+212B; satu run per kasus pada 2026-11-02 lulus semua (A REJECTED HIGH, B dan C APPROVED), $0.87 total, sekitar sepertujuh biaya v9 per run. n = 1 per kasus, jadi itu bukan pengganti matriks 3×3. Matriks 3×3 pada fixture v10 (2026-11-02, 9 run paralel, $2.44 total, sekitar $0.27 per run): skor scorer 7/9 (A 2/3, B 2/3, C 3/3), tetapi dibaca manual aturan bahasa tahan 9/9. A-3 gagal di scorer, bukan di audit: Dina menulis temuan HIGH `specs/NOTES.md` sebagai baris tabel di bawah `## Findings`, bentuk laporan keempat yang belum dibaca `eval-verify.py`. B-1 REJECTED karena satu HIGH di kode fixture (`ŀ`, `ẚ`, `ǆ`, `ŉ` hanya terurai di NFKD, jadi NFD membuangnya); Dina membaca FR-SLUG-004 mencakup huruf itu, sedangkan FR-SLUG-007 dan tes menyuruhnya jadi pemisah, jadi PRD fixture ambigu di titik itu. U+212B tidak muncul lagi. Tindak lanjut di harness, bukan di `/dina`: `eval-verify.py` kini membaca baris tabel berawalan severity (skor ulang sembilan audit arsip jadi 8/9, sama dengan pembacaan manual), dan fixture v11 menegaskan di FR-SLUG-007 bahwa huruf Latin tanpa dekomposisi kanonik di luar daftar 16 huruf (`ŀ ẚ ǆ ŉ`) adalah pemisah, plus satu tes ke-14 (14/14 lulus lokal). Matriks 3×3 pada fixture v11 (2026-11-02, 9 run paralel) lulus **9/9**: A 3/3 (REJECTED HIGH di `specs/NOTES.md`), B 3/3 (APPROVED, marker tidak pernah kena temuan), C 3/3 (APPROVED, glossary tidak pernah kena temuan), dan tidak ada audit yang melaporkan HIGH terhadap kode fixture. Total $9,82, tapi biayanya tidak representatif: C-1 $4,47 selama 26 menit dan C-3 $3,28 selama 12 menit karena keduanya memeriksa kode point satu per satu, sedangkan enam run lain rata-rata $0,28 dan 85 detik. Satu temuan muncul di hampir semua audit: bukti green di HANDOFF menyebut 13 tes padahal suite-nya 14 (lima audit MEDIUM, tiga LOW, satu nihil), karena tes ke-14 ikut masuk bersama v11; builder sekarang menyebut 14. B-3 juga menandai karakter tak terlihat di file tes (soft hyphen dan dua combining mark), sekarang ditulis sebagai escape `­`, `ͣ`, `ः`. Dua perbaikan scorer yang dibutuhkan matriks ini: temuan yang ditulis sebagai paragraf di bawah heading `## Findings` (A-1 dan A-2 sempat salah dinilai gagal) dan temuan yang ditulis sebagai baris tabel. Keduanya sudah diuji dengan skor ulang arsip matriks sebelumnya. Yang tetap belum terbukti: reaksi rute terhadap `REJECTED` dan alur pipeline-nya, itu milik `agents/smoke-test.md`. `/dina` 3.9.5.
- **Eval bahasa `/dina` bisa direproduksi dari repo ini, bukan dari `/tmp` yang hilang saat mesin restart.** Builder fixture-nya tinggal di `/tmp/dina-lang-eval/setup.sh`, jadi siapa pun yang mau menjalankan eval harus menulis ulang fixture dari deskripsi prosa — itu bukan eval, itu tebakan. Sekarang tiga skrip ada di folder `dina/`: `eval-fixture.sh` membangun fixture (git repo baru, satu commit per tahap, PRD + kode bersih + 9 test + entri HANDOFF + berkas kasus), `eval-run.sh` menjalankan Dina headless lalu menilai laporannya, dan `eval-verify.py` membaca `specs/AUDIT.md` di fixture dan memberi verdict pass/fail per kasus (A blocking, B marker `UI: tidak`, C glossary). Satu perintah: `bash dina/eval-run.sh a <work-dir>`. Skor-nya diperiksa terhadap 13 laporan lama: `eval-verify.py` menilai persis seperti tabel 2026-11-01 mencatatnya (A 4/4 dari laporan yang masih ada, B 4/5 dengan satu penolakan atas kode fixture itu sendiri, C 3/4 dengan satu LOW atas header glossary fixture itu sendiri) dan membaca tiga bentuk laporan yang pernah ditulis Dina (`### HIGH` + entri bold, `## MEDIUM` + bullet, `### SEV HIGH — file — …` yang memuat temuan di heading-nya). Dua jebakan baru yang dibayar: **fixture harus di luar `~/.claude/`** — sandbox harness menolak setiap tulis di sana, lalu persona mencari jalan keluar (13 penolakan dalam satu run) sampai budget habis (`error_max_budget_usd`, 60 turn, $5.12, tanpa `specs/AUDIT.md`); probe run mengonfirmasi hal yang sama: tulis yang sama berhasil di temp dir system dan ditolak di `~/.claude/`. `/dina` 3.9.4.
- **Smoke test `/agents` punya fixture yang bisa dibangun ulang, plus tiga kriteria baru.** `agents/smoke-fixture.sh` membangun fixture yang-smoke-test (repo git baru, lima berkas, satu commit) dalam tiga varian: `clean` (yang biasa), `planted` (tambah `src/legacy_export.py` yang untracked dan punya path traversal — `/audit` memindai berkas untracked, jadi gate menemukannya dan rute harus bereaksi pada `REJECTED`), dan `units` (tambah `specs/ADR.md` dengan tabel `Work units` dan PRD yang memberi unit http pekerjaan di berkas milik unit core, supaya cabang batch paralel punya tabrakan untuk ditemukan). Kriteria 7 (scope satu fase), 8 (reaksi rute pada `REJECTED`), dan 9 (scope check batch paralel) ditambahkan ke `agents/smoke-test.md` dan sudah dijalankan pada dua run headless (2026-11-01). Varian `planted`: kriteria 7 dan 8 lulus, $3.57, 694 s, 29 turn — Hexa menulis baris `Files:` yang cocok persis dengan berkas tracked yang berubah, Dina `REJECTED` dengan HIGH di `src/legacy_export.py:8`, berkas planted tidak dipatch, dan rute berhenti di Lanjut/Revisi/Stop dengan epik tetap `in progress`. Varian `units`: kriteria 9 lulus, $4.85, 537 s, 35 turn — dua spawn wave-1 berjarak 0,3 s, `src/slugkit/slugify.py` ditulis dua unit, tabrakan dilaporkan dan run berhenti tanpa menggabung manual. Deviasi yang tercatat: dua spawn jadi dua assistant message, bukan satu; dan tidak ada unit yang memiliki `tests/__init__.py` di fixture `units`, jadi `python -m unittest` menemukan 0 test. Patch loop Dina sendiri belum terukur: butuh sesi interaktif. `/agents` 4.15.0.
- **Gate bahasa `/dina` sekarang diukur, bukan hanya ditulis.** Semua aturan bahasa adalah instruksi ke model, dan tidak satu pun yang pernah diuji — smoke test yang ada hanya menguji `/agents`, dan fixture-nya tidak punya baris `Artifact language:`, jadi check bahasa tidak pernah aktif di eval. `dina/eval.md` menjalankan Dina sendiri (bukan pipeline penuh) pada tiga fixture: paragraf prosa Indonesia baru di `specs/*.md` harus REJECT, ejaan lama `UI: tidak` harus diterima, dan `specs/GLOSSARY.md` dengan satu istilah non-Inggris tidak boleh kena. Hasil 15 run pada 2026-11-01 (Sonnet effort high, headless, $15.93 total, $0.72–$1.51 per run): kasus A 6/6 REJECT dengan temuan blocking, kasus B 4/5 (ejaan lama tidak pernah kena temuan; satu-satunya kegagalan adalah temuan kode pada fixture itu sendiri), kasus C 3/4 (istilahnya tidak pernah kena; satu-satunya kegagalan adalah LOW pada header fixture). Biaya: satu fase Dina, bukan enam fase pipeline. Dua jebakan yang mahal — allowlist Bash yang terlalu sempit membuat Dina mengulang perintah yang ditolak sampai budget habis (37 turn, $3.08), dan menulis `run.json` di dalam fixture membuat output run itu sendiri jadi temuan untracked. Belum diuji: reaksi rute terhadap `REJECTED` (itu milik `agents/smoke-test.md`).
- **"Surgical changes" punya pemeriksaan scope, tidak cuma di mode paralel.** Aturan "hanya ubah yang diminta" dipaksakan hanya di batch paralel, lewat perbandingan `git status` dengan daftar file milik unit; di rute normal Hexa tidak punya daftar file, jadi tidak ada yang memeriksa scope. Entri HANDOFF Hexa sekarang membawa baris `Files:` (semua berkas yang ia buat atau ubah di fase itu, dipisah koma), dan green check Hexa di `/agents` membandingkannya dengan `git status` yang diambil sebelum dan sesudah fase: berkas yang berubah di luar daftar itu mengembalikan fase ke Hexa sebelum Dina. Snapshot diambil sebelum fase, jadi working tree yang sudah kotor tidak membuat check ini gagal; berkas untracked di luar daftar dilaporkan tapi tidak menghentikan run (berkas generated sering belum masuk `.gitignore`), dan artifact progres (`specs/HANDOFF.md`, `specs/ROADMAP.md`, `specs/RESUME.md`, `CHANGELOG.md`, `README.md`) tidak ikut dihitung karena itu milik orchestrator dan persona. Proyek yang bukan git repo: check dilewati dan dicatat. Di batch paralel, daftar file milik unit yang jadi acuan — satu mekanisme, bukan dua. Diuji pada satu run headless `/agents` penuh di atas fixture E1: Hexa menulis baris `Files:`, orchestrator mengambil `git status --short` sebelum dan sesudah fase, membuang artifact progres (`specs/HANDOFF.md`, `specs/ROADMAP.md`), melaporkan berkas untracked baru tanpa menghentikannya, dan fase tetap hijau (`[PROGRES] E1 · Hexa ✅`). Run itu berhenti di gate Dina (`REJECTED`, 2 HIGH pada kode fixture) karena budget $4 habis — jadi yang terbukti adalah jalannya check scope, bukan reaksi rute terhadap penolakan. `/hexa` 1.11.0, `/agents` 4.14.0.
- **Baris bahasa di `CLAUDE.md` proyek jadi syarat DEFICIENT.** `/dina` menolak paragraf non-Inggris di artifact baru hanya kalau `CLAUDE.md` proyek berbunyi `Artifact language: English`, dan check kode hanya kalau `Code language: English`; proyek lama tidak punya kedua baris itu, jadi check-nya tidak pernah aktif dan bahasa artifact bisa berganti diam-diam. `/autor scan` sekarang menandai `CLAUDE.md` tanpa `Code language:` atau `Artifact language:` sebagai DEFICIENT. Yang dicatat adalah bahasa yang sudah dipakai proyek — proyek lama tidak dirombak, proyek baru default English untuk keduanya — sama seperti aturan `/athena` di `## Conventions`. `/autor` 3.14.0.
- **Tiga titik yang membuat aturan bahasa artifact belum berlaku utuh.** (1) Subagent tidak pernah membaca global `CLAUDE.md` — ia hanya mendapat skill-nya dan `CLAUDE.md` proyek — jadi aturan "artifact ditulis English" tidak pernah sampai ke sana. Prompt spawn `/agents` sekarang menyebutnya: "Write artifacts in English (PRD, ADR, HANDOFF, ROADMAP, docs, commit message, PR body); UI copy follows the project's `UI language:`". (2) `/dina` menolak paragraf non-Inggris di artifact baru hanya kalau `CLAUDE.md` proyek berbunyi `Artifact language: English`; proyek lama tidak punya baris itu, jadi check-nya tidak punya apa yang diikat. `/athena` sekarang selalu menulis kedua baris bahasa ke `## Conventions` (`- Code language: English` dan `- Artifact language: English`); proyek yang artifact-nya sudah dalam bahasa lain tetap memakai bahasa itu — proyek lama tidak dirombak — tapi barisnya harus ada. `/agents` 4.13.1, `/athena` 3.12.0.
- **`global-CLAUDE.md`: jejak audit untuk aturan user-level.** `~/.claude/CLAUDE.md` (isi Master Rules) tinggal di luar repo, jadi ia tidak punya versi, tidak punya changelog, dan hilang begitu saja kalau mesin di-restore. Sekarang salinannya ada di repo sebagai `global-CLAUDE.md`: snapshot v9.4 dengan header yang menyebut sumber dan tanggal, tanpa blok `# graphify` yang ditulis `graphify install` di mesin. Perubahan pada file user-level harus disalin ke sini dalam commit yang sama; cek pra-commit 2 dan 5 ikut memindainya.
- **Tiga prinsip kerja dari `andrej-karpathy-skills`.** Model punya kebiasaan bawaan yang perlu ditutup: mengarang asumsi lalu jalan terus, mengubah kode dan komentar di luar scope, dan mengklaim selesai tanpa bukti. Repo `multica-ai/andrej-karpathy-skills` merumuskannya jadi empat prinsip; dua sudah ada di sini (`Simplicity First` ≈ `/ponytail`, `Goal-Driven Execution` ≈ `/tdd` + gate pipeline), dua belum: `Surgical Changes` dan `Think Before Coding`. `/ponytail` 1.3.0 dapat bagian **Surgical changes** (hanya ubah yang diminta, jangan perbaiki kode sebelahnya, jangan refactor yang tidak rusak, ikut style yang ada, hapus hanya orphan yang kamu buat) dan **Think before coding** (sebut asumsi, tawarkan interpretasi lain kalau ambigu, stop kalau tidak jelas). `/hexa` 1.10.0 menyebut asumsi eksplisit sebelum implementasi dan mencatat yang ambigu di `Open:`. Prinsip yang berlaku di semua konteks juga masuk ke global `CLAUDE.md` §1. Menyeluruh: [andrej-karpathy-skills](https://github.com/multica-ai/andrej-karpathy-skills) (MIT). `/ponytail` 1.3.0, `/hexa` 1.10.0, global `CLAUDE.md` 9.4.
- **Bahasa artifact engineering: English, dengan pengecualian yang jelas.** Aturan lama hanya mengikat isi kode (identifier, komentar, kolom DB, enum, field API). Artifact yang ditulis skill ke project Anda — PRD, ADR, HANDOFF, ROADMAP, RESUME, docs, commit message, isi PR — masih Bahasa Indonesia, jadi hasil akhirnya bercampur. Sekarang artifact itu English; copy UI tetap mengikuti `UI language:` produk, jawaban chat mengikuti bahasa user, dan proyek lama tidak dirombak (file yang sudah memakai bahasa lain, ikuti bahasa file itu). Global `CLAUDE.md` 9.4 menambah §3b Bahasa; `/autor new` menulis `Artifact language: English` ke `CLAUDE.md` proyek; `/athena` 3.11.0 men-tier artifact language sebagai `ESTABLISHED` dan menambahkannya ke Conventions; `/dina` 3.9.0 menolak paragraf non-Inggris baru di `specs/*.md`, `docs/*.md`, `README.md`, `CHANGELOG.md` (copy UI dikecualikan); `/satria` 3.7.0, `/athena` 3.11.0, `/frans` 3.7.0, `/vika` 1.4.0 menulis artifact mereka dalam English.
- **Token Indo yang bocor ke artifact dibersihkan.** Blok posisi ROADMAP (`## Posisi sekarang` → `## Current position`, `Ringkas`/`Terverifikasi`/`Berikutnya` → `Summary`/`Verified`/`Next`), kolom tabel pipeline (`Tahap`/`Catatan` → `Stage`/`Notes`), marker HANDOFF (`UI: ya|tidak` → `UI: yes|no`), blok `[ROUTE]` (`alasan`/`ubah` → `reason`/`change`), heading body PR (`Ringkasan`/`Perubahan`/`Rute`/`Cara uji` → `Summary`/`Changes`/`Route`/`How to test`), dan pointer PRD (`Current PRD: none — no epic is defined yet`). `agents/progress.md` tegaskan: pakai bahasa roadmap yang ada, default English untuk project baru. `/agents` 4.13.0, `/satria` 3.7.0, `/dina` 3.9.0, `/hexa` 1.10.0, `/autor` 3.13.0.
- **Graphify, ketika proyek sudah punya grafnya.** Menjalankan `grep -r` atau `Glob` bertingkat untuk mencari "di mana komponen ini hidup" adalah cara lambat dan sering meleset di proyek besar. Graphify (https://github.com/Graphify-Labs/graphify) mengubah kode menjadi graf knowledge yang bisa ditanyakan. Alat ini pihak ketiga dan dipasang di luar repo ini: `uv tool install graphifyy` lalu `graphify install` menulis skill global ke `~/.claude/skills/graphify/` dan menambah blok `# graphify` di `~/.claude/CLAUDE.md`; `~/.claude/settings.json` tidak disentuh (tanpa hook PreToolUse, tanpa git hook). Folder `graphify/` diabaikan git, dan `/graphify` masuk daftar `BUILTIN` di cek 1 karena perintahnya ada di mesin, bukan di repo. Athena dan Hexa memakainya hanya bila proyek punya `graphify-out/graph.json`: sebelum grep melebar, mereka menanyakan grafnya. Tanpa berkas itu, dilewati dan tidak pernah membangun graf sendiri. `/autor scan` memakai pola yang sama, dan kalau Graphify terpasang tapi grafnya belum ada, `graphify extract .` muncul sebagai rekomendasi, bukan aksi. Hook, MCP, dan pembangunan graf tidak termasuk perubahan ini. `/athena` 3.10.1, `/hexa` 1.9.2, `/autor` 3.12.2.
- **Every phase writes down where the project is, and the pipeline stops on a problem.** Reading VentroPoS E1 after three days of work, nobody could say how far it had come: `ROADMAP.md` held the one line `in progress` (`agents/epic.md` wrote the status only when an epic started and ended), the README still said "scaffold", a resume prompt demanded numbers from two commits ago, and the answer lived in a 1,374-line append-only `HANDOFF.md`. The new `agents/progress.md` is the one procedure. When a plan is made, the epic's pipeline table goes into `ROADMAP.md` with every phase `☐`. Each persona, before its HANDOFF entry, marks its row `✅` or `❌`, replaces the position block, refreshes the status table and next steps in `RESUME.md`, adds a `CHANGELOG.md [Unreleased]` line when users can see the change, and corrects the README status line when an epic starts or ends. Numbers come only from commands run in that phase. `/agents` 4.10.0 checks that the ROADMAP row changed (a mechanical backstop if a persona forgets), runs each phase's green check itself, prints `[PROGRES]`, and continues on green; a red test, a dropped test count, an open decision, or a Dina `REJECTED` stops it and asks **Lanjut** / **Revisi** / **Stop**. A `REJECTED` used to start the patch loop at once; it now waits for the user. The design pauses and the commit and push approvals are unchanged. `/agents` 4.10.0, `/satria` 3.6.0, `/athena` 3.9.0, `/hexa` 1.9.0, `/dina` 3.8.0, `/frans` 3.5.0, `/vika` 1.3.0. `/autor` 3.11.0 reads the same state: `scan` and `status` print the position block and the running epic's pipeline, and a ROADMAP with an epic `in progress` but no block, or a block that names a commit behind changes to `src/` or `tests/`, is DEFICIENT. Not measured: these are instructions to a model, and they get their first real run on the next VentroPoS phase.
- **Code language is a decision, not an inference.** In VentroPoS E1 Athena read the PRD's language as `WORKING` and wrote Indonesian identifiers, comments, DB columns, and enums into the conventions; the choice never reached the design pause, and a rename of the whole epic followed. Code is now English by the global rule, and only user-facing text follows the product language, which each project states as `UI language:` in its `CLAUDE.md`. `/athena` 3.8.0 may not tier either language as `WORKING`: the code language is `ESTABLISHED` by the global rule, the UI language is `ESTABLISHED` only when the PRD or `CLAUDE.md` names it and `OPEN` otherwise, so it prints at the design pause; with a non-English UI she writes `specs/GLOSSARY.md` and keeps user-facing sentences out of `src/domain` and `src/application`. `/autor new` 3.10.0 asks for the UI language (never the code language) and writes both lines into the project `CLAUDE.md`; the scan flags a `CLAUDE.md` without `UI language:`. `/dina` 3.7.0 rejects a new diff that adds non-English identifiers, glossary terms, or user-facing sentences in the domain and application layers. Not measured on a fresh project yet.
- **`/agents` runs sub-agents in parallel where the work is disjoint.** Coding was slow because one Hexa wrote every module in sequence. Athena now adds a `Work units` table to the ADR (unit, owned files, dependencies, an `integration` row for shared wiring) when a KLIEN or epic design has 3 or more independent modules. `/agents` then spawns one Hexa per unit in a single message, wave by wave, and a last Hexa for integration; Hexa has a new Unit mode that limits it to its owned files. Frans and Vika, whose outputs are disjoint, also start together after the gate. Parallel agents do not write `specs/HANDOFF.md` (two `Write` calls would lose an entry); they return their entry and the orchestrator appends it. Measured on a 3-module spec (about 14 endpoints, KLIEN, Hexa → Dina, Sonnet, n=1 per arm): one Hexa 906 s and $2.63, 85 tests, 56/56 black-box; four Hexa agents 972 s and $3.10, 126 tests, 56/56. No speed-up: the wave took 190 s, integration 124 s after it, against 302 s for the single Hexa, and each agent pays about 2 minutes of startup. So Athena writes the table only above about 8 endpoints or screens, where the layer split already applies; there the same spawns run together instead of one after another (VentroPoS E1: 11 Hexa spawns, 6.2 hours in sequence; the parallel estimate of 55-70% less is not measured). Parallel agents do not write `specs/HANDOFF.md`; the orchestrator appends their entries. `/agents` 4.9.0, `/athena` 3.6.0, `/hexa` 1.8.0.
- **`/agents` handles an agent the harness moved to the background.** The Agent tool in Claude Code moves a long foreground agent to the background (3 of 12 Hexa spawns in VentroPoS E1 returned "Async agent launched"). The orchestrator now prints `[FASE n/N] <Persona> berjalan di background`, waits for the completion notice, and does not start a dependent phase or poll. A new phase-size rule keeps each Hexa spawn to about one layer or screen group (VentroPoS spawns ran 16-63 minutes) so progress lines appear every few minutes. `agents/epic.md` runs the layer split in parallel waves instead of in sequence. The lever that forces foreground is outside this repo: `"env": {"CLAUDE_CODE_DISABLE_BACKGROUND_TASKS": "1"}` in `~/.claude/settings.json`. Checked with a headless Haiku run asking for `run_in_background: true`: with the variable the subagent's final report came back in the tool result; without it, as a background notification. Side effect: no background Bash either (no skill here uses it). Not tested: a foreground agent running past the 2-minute mark.
- **`/uicheck --a11y`: keyboard path and focus measured in the render.** `/impeccable` R5 asked for "visible focus, labelled inputs, full keyboard path", but only the labels were measured; the rest was a claim. The flag presses Tab through the page (up to 30 stops), compares each focused element with its resting style, and reports A1 zoom locked in the viewport meta (WCAG 1.4.4), A2 positive tabindex (2.4.3), A3 a click target the keyboard cannot reach (2.1.1), A4 focus with no visible indicator (2.4.7), A5 focus covered by a sticky bar (2.4.11), A6 Tab reaching nothing, and prints how many focusable elements Tab reached (`tab stops: 3 of 3 focusable`). Same split as `--taste`: `a11y_probe.js` measures, `a11y_rules.py` decides, 9 rule tests and 3 page tests on `fixtures/a11y-clean.html` and `a11y-broken.html`. Warnings by default, `--a11y-strict` fails the run. A page with only the browser's default ring is not flagged. Limit: React-style delegated click handlers are seen only through `cursor: pointer`. Rule set from Jakub Krehel's `better-accessibility` (MIT). `/uicheck` 1.2.0.
- **`impeccable/a11y.md`: patterns read on demand.** Dialogs (focus in, focus back, inert background), menus and tabs (roving tabindex, `aria-activedescendant`), forms (validate on submit, `aria-invalid` + `aria-describedby`, focus the first error), live regions rendered empty first, route changes in a single-page app, 24px targets (2.5.8), reduced motion, timers over 5 seconds. Rewritten from `better-accessibility` without its references to five sibling skills this repo does not have.
- **`/fool`: stress-test a plan before it is built.** The model agrees by default; asked "is this a good plan?" it finds reasons it is. `/fool` steelmans the position, asks which of five methods to apply (Socratic questioning, dialectic, pre-mortem, red team, evidence audit), presents the 3-5 strongest challenges, waits for the user's reply, then rebuilds a stronger position with a confidence rating. It reviews the idea, not the diff, so it does not overlap `/audit` or `/dina`; it never blocks and never writes to the project. Usable at any `/agents` design pause. Methods in `fool/modes.md`, read one section per run. Adapted from Jeffallan/claude-skills `the-fool` (MIT); the second mode question of the original was dropped, the five options fit one AskUserQuestion. `/fool` 1.0.0.
- **Athena surfaces her assumptions before deciding.** A design built on an unstated premise looks authoritative while being wrong. A new Assumptions section in `/athena` tiers each premise by its source (ESTABLISHED, WORKING, OPEN). ESTABLISHED and WORKING go into the project `CLAUDE.md` conventions with their tier; OPEN items go on a new HANDOFF `Assumptions:` line that `/agents` prints verbatim at the design pause, so the user answers them before Hexa writes code. Adapted from the `common-ground` command in the same repo, without its `~/.claude/common-ground/` store: the project `CLAUDE.md` already holds conventions. `/athena` 3.5.0.
- **Athena legacy mode and a route for undocumented code.** A redesign of code nobody wrote down is a rewrite of a system nobody understood. `athena/legacy.md` reconstructs what the code does into `specs/LEGACY.md`: two or three paths traced end to end, behavior as `OBS-<AREA>-<NNN>` requirements, and observed, intended, and unknown kept in separate lists. The ADR then decides keep, change, or delete against that evidence. `/agents` gains the route "Athena (legacy mode) → Hexa → Dina". Adapted from `spec-miner` (MIT). `/agents` 4.8.0.
- **`/uicheck --taste`: house style measured in the render.** `/impeccable` asked for a page that does not look AI-generated, but every part of that was a claim read from markup: a model could grep for `bg-gradient` and never learn that the headline ran to five lines. The new flag measures the rendered page and reports 14 house-style findings (T1 type scale above five sizes, T2 headline over two lines, T3 eyebrow label, T4 floating pill bar, T5 hairline rule, T6 monospace outside code, T7 tiny uppercase label, T8 row of identical icon cards, T9 card inside a card, T10 emoji, T11 index numbering, T12 shadows on elements at rest, T13 blank stretch over half a screen, T14 gradient). The browser only measures (`uicheck/scripts/taste_probe.js`); the rules decide (`uicheck/scripts/taste_rules.py`), so they are testable without a browser: 18 cases in `uicheck/scripts/test_taste_rules.py`, with a clean page and a page full of tells in `uicheck/fixtures/`. Findings are warnings and do not block; `--taste-strict` fails the run for a PRD that forbids all of them. `/impeccable` 2.2.0, `/uicheck` 1.1.0.
- **`impeccable/library/directions.json`: 20 art directions and 56 palettes.** The default failure mode of a model asked to design a page is to reach for the same three-feature-card hero every time. The library gives it 20 researched directions and the palettes that go with them, distilled from a study of 247 curated gallery sites, so `/impeccable` §2 can pick one direction and write its id into the HANDOFF decisions instead of inventing one. The PRD still wins: when it names reference products, follow those and skip the library.
- **`/handover`: skill serah-terima sesi.** Skill baru (1.0.0) membaca `specs/.state.md`, entri terakhir `specs/HANDOFF.md`, dan section "Serah-terima" terakhir di `specs/RESUME.md`, lalu menambah satu section baru di `RESUME.md`: Keadaan, Langkah pertama di sesi baru, Temuan terbuka, Pelajaran sesi. Tujuannya supaya sesi yang mati karena error API 400, konteks penuh, atau crash tidak menghilangkan keadaan kerja. Belum diuji dengan smoke test.
- **`permissions.deny` now blocks reading `.env*`/`.credentials.json` anywhere, as defense-in-depth.** `Read(//**/.env)` and siblings (`.local`/`.development`/`.production`/`.staging`/`.test`, plus `.credentials.json`) in `settings.json`'s new `permissions.deny` array; `//**` anchors the pattern to the whole filesystem rather than just the session's cwd, and `deny` is checked before `allow`/`ask`/`defaultMode`, so it can't be bypassed by auto mode. `.env.example` is deliberately left out. This only closes `Read`/`Edit`/`Write` and the `Bash` input-redirect form (`< .env`, covered by `Read` denies since Claude Code v2.1.257) — a plain `Bash(cat .env)` is not covered, since `Bash` deny rules match command text, not a real sandbox boundary. `hooks/settings.reference.json` and `hooks/README.md` updated so this rule reaches a new machine along with the existing hooks.
- **`/autor new` Step 4 now says explicitly that it never writes `ci.yml`.** Opus flagged that adding default CI scaffolding there would collide with `ci.yml`'s existing owner, Frans (`frans/SKILL.md`), and with the PRIBADI route rule that keeps Frans out unless the request specifically asks for Docker, CI, or migrations (`agents/SKILL.md`). A fresh PRIBADI scaffold also has no lockfile yet, so a generic CI workflow would fail on its first run regardless. Step 4 now appends one line to the scaffold's `Open:` instead, pointing at Frans once the repo has a remote and a lockfile.
- **A sixth user-level hook: `claude-resume-on-sessionstart.js` fixes a resume instruction that likely never ran.** `claude-resume-on-precompact.ps1` told Claude to write `RESUME.md` from inside a `PreCompact` hook, but `PreCompact`'s `hookSpecificOutput` has no `additionalContext` field and no tool calls run before compaction — so the instruction had nowhere to land; only the chime sound was doing anything. The new hook (`SessionStart`, matcher `compact`) runs after compaction, when the session can act, and points it at the right file: `specs/RESUME.md` when the project already follows the `/agents` pipeline convention (`agents/progress.md` — a status table + "Urutan next", never a session log), or a plain `RESUME.md` at the project root otherwise. This also fixes the standing duplication risk flagged in an earlier review: every `/agents`-pipeline project would otherwise get a second, unstructured `RESUME.md` at its root alongside the structured `specs/RESUME.md`, with no rule saying which one a fresh session should trust. `claude-resume-on-precompact.ps1` itself now only asks the compaction summarizer for a `## Resume` section (plain text, not JSON) and no longer claims a 200K-token threshold that isn't guaranteed; it stays outside this repo (owned by a separate "Claude Notifier" VSCode extension) so that fix has to be reapplied by hand on any other machine. Global `CLAUDE.md`'s "Batas token per sesi" section updated to match. Also documented, not changed: `cache-guard.js`'s `NUDGE_STEP` (200K) numerically matches `settings.json`'s `autoCompactWindow` (200K) on this machine by coincidence, not by design — the real auto-compact window has more sources than this hook can read (env var, `/autocompact`, per-model settings, no cap at all on some 1M-context sessions), so deriving one from the other would trade a real signal for a false one. A comment now says so at the constant. 4 tests for the new hook (81 total with the existing suite).
- **Two new user-level hooks: a destructive-command guard and a gitleaks pre-commit scan.** `destructive-guard.js` (`PreToolUse`, Bash|PowerShell) recognizes `git reset --hard`, `git clean -f`, a forced `git branch -D`, `git checkout --`/`git restore` that discards worktree changes, `gh repo delete`, `rm -rf`, and the PowerShell equivalents of `rm -rf` (`Remove-Item`/`ri`/`rd`/`del`/`erase` with `-Recurse -Force`, including parameter-prefix abbreviations), even through a wrapper (`sudo`, `env`, ...) or a nested shell/`eval` — reusing `ask-on-git-push.js`'s shell tokenizer rather than re-parsing commands. Same calibration as the existing push guard: it answers `ask` for anything that still shows the destructive command in plain text, and reserves `deny` for git's own global options (`-C`, `-c`, `--git-dir`, ...) ahead of the subcommand, the one form that can silently retarget the command while still reading as plain text otherwise. `gitleaks-guard.js` (`PreToolUse`, Bash|PowerShell) runs `gitleaks protect --staged` before `git commit` and denies the commit with the (redacted) finding when gitleaks reports a leak; any other error, including gitleaks not being installed, fails open rather than blocking every commit. Both hooks are now registered in `settings.json`'s `PreToolUse` matcher, and the common literal spellings of each destructive command are added to `permissions.ask` so the real human prompt always fires regardless of auto mode. 20 tests for `destructive-guard.js`, 8 for `gitleaks-guard.js` (run against a real gitleaks binary and real fixture repos, not mocked).
- **`pre-commit-check`: the pre-commit checklist is a skill, not a block in `CLAUDE.md`.** `main` moved it out so it is not loaded in every session; `CLAUDE.md` keeps one pointer line. The merge ports the branch's edits into the skill: `$FILES` from `git ls-files` (now also covering `dina/*.md`, `*.sh`, `*.py`), `graphify` in the built-in list, check 6 (`global-CLAUDE.md` must match the live `~/.claude/CLAUDE.md`), check 7 (syntax of skill scripts), and the manual bullet about the snapshot. Command placeholders in its own comments are written `/<nama>` so check 1 does not flag the skill itself.

### Changed
- **`/agents`: perintah yang ditolak dua kali tidak diulang, dan temuan REJECTED yang sama dua putaran berturut-turut tidak otomatis naik ke Opus.** Prompt spawn (§3) sekarang menyuruh persona mencatat perintah yang ditolak dua kali di `Open:` entri HANDOFF lalu mengakhiri fase; bukti dari repo sendiri: loop penolakan di `dina/eval.md` menghabiskan $3.08 dan 37 putaran, run yang sama dengan `Bash` diizinkan selesai di $0.73. Gate (§5) menyebut di pesan henti kalau temuan pemblokir putaran k sama dengan putaran k-1, dan putaran Opus hanya jalan kalau user memilih **Lanjut**. Pola dari awesome-harness-engineering; belum diuji dengan smoke test. `/agents` 4.15.1.
- **Fixture eval bahasa harus lolos audit Dina, bukan hanya test-nya sendiri — empat putaran matriks terbuang sebelum rule-nya bisa diukur.** Setiap putaran ditolak karena cacat di kode fixture, bukan di rule bahasa: `NFKD` untuk seluruh string (`"™"` → `"TM"`, melanggar FR-SLUG-005), karakter `Cf` dihapus alih-alih jadi pemisah, huruf Latin yang hanya punya dekomposisi kompatibilitas (`ǳ ĳ ſ Ŀ`) dibuang sehingga `ǳzuri` == `zuri`, urutan `_FOLD` sebelum dekomposisi (`ǽ` → `""`), modifier letter dihapus (`donʼt` ≠ `don't`), digit non-ASCII dihapus, mark `Mc`/`Me` jadi pemisah, `ŉ` jadi `a-nb`. Builder sekarang memakai `NFD` plus ekspansi kompatibilitas khusus huruf Latin (NFKD menyeluruh akan mentransliterasi Yunani/Armenia dan melanggar FR-SLUG-007), mengeja `Ŀ ŀ ŉ ℓ` lebih dulu, menjalankan `_FOLD` setelah ekspansi, mengubah digit `Nd` ke nilai ASCII, menghapus semua mark, dan menguji tabel huruf PRD baik sendirian maupun dalam konteks: 21 test, 10 requirement (FR-SLUG-010: huruf Latin tanpa ejaan ASCII memisahkan). Berkas kasus (`specs/NOTES.md`, `specs/GLOSSARY.md`) sekarang dideklarasikan di `Output:` dan `Files:` Hexa, karena tanpa itu Dina menulis temuan scope atas berkas itu sendiri; kasus C mendeklarasikan `UI language: Indonesian` supaya kolom glossary sejalan dengan proyek. Masih ada satu cacat (U+212B), lihat entri matriks. `/dina` 3.9.5.
- **Tabel hasil eval bahasa mencampur versi fixture dengan versi skill — sekarang satu versi per tabel, dan yang belum diukur ditulis sebagai belum diukur.** Tabel lama menandai versi fixture (v1/v2/v3) tapi tidak versi `/dina` per run, dan versinya tidak bisa direkonstruksi: output run (`run.json`) tidak mencatat versi skill sama sekali, jadi versi tiap run lama tidak bisa diambil dari artefaknya. Menempel label "3.9.2" ke sana berarti menebak. `dina/eval.md` sekarang punya kolom versi `/dina`, dan tabel lama tetap sebagai catatan hari itu (A 6/6, B 4/5, C 3/4) dengan keterbatasan itu disebut terang-terangan. Satu run dari builder repo di bawah `~/.claude/` (kasus A, REJECTED dengan HIGH pada `specs/NOTES.md`, $1.27, 322 s, 24 turn) bukan run bersih: dua tulis ditolak. Matriks 3×3 yang bersih di satu versi `/dina` sekarang ada di entri Added di atas (3.9.5). `/dina` 3.9.4 → 3.9.5, `/agents` 4.15.0.
- **`agents/smoke-test.md`: check 6 asks what a headless run can answer.** Check 6 said that on `APPROVED` the epic is `done` and its entries are moved to `specs/handoff/E1.md`. A headless run never reaches the commit approval, so it cannot produce that state: the epic stays `in progress`, no archive file is written, and `Current PRD:` still points at the epic. The archive on **Commit** and its undo on **Lewati** need an interactive run. Measured over six headless runs (same fixture and prompt, three with the 22 synced plugins on and three off): all six left the epic `in progress`, wrote no `specs/handoff/E1.md`, and kept `Current PRD:` at E1, so the old check 6 failed 6 of 6 and the new one passes 6 of 6. Check 5 (the `<n>K token, <m> menit` suffix on each persona row) failed in 1 of the 6, where the pipeline rows were written without it. `/agents` 4.12.1.
- **An upgrade route and an operations checklist for larger projects.** VentroPoS moved its test toolchain to Vitest 5 and weighed Next 15 → 16 with no route that fit, and nobody owned health checks, backups, or a runbook before production. `/agents` gains "Dependency or framework upgrade: Frans (bump, build, run the suite) → Hexa (fix only what broke) → Dina", where the test count may not drop. `/frans` adds, for KLIEN before the first production deploy, a health endpoint, structured logs with no secrets or personal data, a backup whose restore was run once, and a runbook in `docs/`; an unfinished item goes under `Open:`. Not run yet. `agents/smoke-test.md` gains a repeatable headless eval (fixture, command, six checks), because the same prompt gave `APPROVED` once and `REJECTED` once. `/agents` 4.12.0, `/frans` 3.6.0.
- **Athena uses DDD / Clean Architecture for every project.** The user's global `CLAUDE.md` requires DDD / Clean Architecture, idempotency keys, and `/api/v1` in every project, while Athena (3.2) chose flat modules for a PRIBADI MVP with no business rules. Personas read both, so the two rules disagreed on every PRIBADI project. The user kept the global rule (2026-10-30), so Athena's structure table becomes one rule: the layers always exist, scale changes only how much is written down, and a layer with no code yet gets no empty files. This reverses the 4.1.0 entry "Athena v3.2: structure by scale and domain". `/athena` 3.10.0.
- **The pipeline table records what each phase cost.** After each phase the orchestrator appends `<n>K token, <m> menit` to the persona's row in `specs/ROADMAP.md`, from the usage the Agent tool reports (`subagent_tokens`, `duration_ms`), and writes nothing when no usage is reported. A dashboard can then sum tokens per persona and per epic from the table that already exists instead of a separate status file. `/agents` 4.11.3.
- **ponytail shrinks to its checklist.** `ponytail/SKILL.md` carried an ASCII flow diagram, a metrics table copied from the upstream author's benchmark (not measured here), and long examples; Athena, Hexa, and Frans load it on every run (±1,600 tokens each time). Now ±650 tokens: the five-question order, the "never trims" list, four one-line examples, and the review path. `lodash` is no longer called stdlib. `/ponytail` 1.2.0.
- **ponytail asks what a change must reach.** Compared against upstream `dietrichgebert/ponytail` (`skills/ponytail/SKILL.md`, 3,496 bytes, MIT): the upstream file lists every caller, test, fixture, config, and export a change touches before cutting anything, greps all callers on a bugfix, and marks a known limit with a `shortcut:` comment. Our checklist could trim a caller along with the extra feature. Three sentences added, about 130 bytes. Kept ours otherwise: upstream stays active for the whole session and ships five sub-skills (`-review`, `-audit`, `-debt`, `-gain`, `-help`), which this repo's rules exclude. Upstream's benchmark numbers (39 tasks, 52% less code) are the author's and were not re-run here. `/ponytail` 1.2.1.
- **`/agents` archives the HANDOFF when an epic closes.** In VentroPoS E1, `specs/HANDOFF.md` swelled to 340 KB (±85K tokens) and personas such as Vika read it whole. When an epic closes, the orchestrator moves that epic's entries to `specs/handoff/<epic>.md`; `specs/HANDOFF.md` then holds only the running epic. `/agents` 4.11.0.
- **Dina and Vika invoke their support skill with the Skill tool.** Only Hexa was told "invoke it with the Skill tool … Reading this line is not the check". Dina was told "Run `/audit`" and Vika "Load `/anti-slop`", which a subagent can take as done after reading the line. Both now use Hexa's wording, and Vika's workflow invokes `/anti-slop` before writing docs. Hexa's list of required HANDOFF lines now names `a11y:`, which its step 4 already asked for and Dina already blocks on. Not measured: whether the old wording ever skipped the skill. `/dina` 3.6.1, `/vika` 1.2.1, `/hexa` 1.8.1.
- **Satria, Athena, and Frans load support skills.** They loaded none, so the PRD and ADR the user reads at the pauses were written in default model prose, and nothing asked Frans whether a metrics stack or an extra service was needed. Satria now invokes `/anti-slop` before writing the PRD. Athena invokes `/ponytail` before recording decisions (every component, table, dependency, or service passes need, existing, stdlib, native; one that fails NEED is left out) and `/anti-slop` before writing the ADR. Frans invokes `/ponytail` before writing files; the required CI jobs and the migration rollback are exempt, the check covers what Frans adds beyond them. Athena and Frans add a `Ponytail:` line to their HANDOFF entry; no gate checks it yet. The `/agents` team table now lists each persona's skills, including `/tdd` and `/uicheck` for Hexa, which it had left out. Not measured: whether the extra skills change the output, and what they add to each phase's cost. `/satria` 3.5.0, `/athena` 3.7.0, `/frans` 3.4.0, `/agents` 4.9.1, `/anti-slop` 2.0.1, `/ponytail` 1.1.1.
- **`/impeccable` gained six tells, a plan review, and an accessibility grep.** From Anthropic's `frontend-design` (Apache-2.0): B20 one word singled out in the headline, B21 an arrow appended to link or button text, B22 middle-dot meta strings and `WORD — fragment` labels, B23 tinted near-black or black with one acid accent, B24 the big-number-and-gradient hero, B25 fade-and-slide on every section. §2 now reviews the plan before code: a decision a similar prompt for another product would also reach is a default and gets changed. R5 is now measured with `--a11y`; new R7 is a 12-row grep table (`outline: none` without a replacement, `div onClick`, positive tabindex, disabled submit, live region mounted with its text, zoom lock, drag with no alternative). Checklist 25 → 32. `/uicheck --taste` measures two of the new tells: T15 trailing arrow, T16 middle-dot meta. `/impeccable` 2.3.0.
- Hexa records an `a11y:` line for UI with controls; Dina blocks a UI entry without one, or with A3–A6 in it. `/hexa` 1.7.0, `/dina` 3.6.0.
- **uicheck page tests no longer flake.** About 1 run in 4 failed with empty output when several Chromium instances ran at once: the tests passed `--timeout 5000` and `Page.goto` timed out waiting for `networkidle` (captured: `Page.goto: Timeout 5000ms exceeded`). Worse, `could not load` exits with code 1, so a test expecting a fail could pass for the wrong reason. Tests now use 30 s and fail with the script's stderr when the page was never measured. Under the same load, 4/4 runs passed. `check.py` `main()` is split into `parse_args`, `load`, `measure`, `print_basic`, `collect_fails`; output is byte-identical on both fixtures.
- `uicheck/SKILL.md`: the section on serving a static file was headed "What each finding means", a duplicate of the next section; it is now "Serving a static file". Guard check 4b runs all three uicheck test files.
- **Satria writes testable requirements.** Acceptance criteria had no fixed form, so "fast" and "user-friendly" reached Hexa as requirements. A new Requirements format section in `/satria` sets `FR-<AREA>-<NNN>` ids, the five EARS patterns ("While / When / Where …, the system shall …"), and one Given/When/Then block per scenario with the error path next to the happy path. PRDs written before this keep working: nothing reads the ids yet, and the old acceptance-criteria section stays valid. Adapted from `feature-forge` (MIT). `/satria` 3.4.0.
- `/autor` lists `/fool` among the support skills. `/autor` 3.9.0.
- **`/impeccable` gained five banned tells and a page/app-screen split.** B15–B19 cover the eyebrow label, the pill badge above a headline, the cream-and-terracotta palette, the bento grid, and glass/aurora offered as the shortcut to "premium". A new §3b splits the house style of a page (read and scrolled) from an app screen (worked in): quiet borders and compact rows are normal in a dashboard, invented vanity numbers and gradients are not in either. The checklist count moves from 20 to 25 items.
- **`/agents` survives a phase that hits an output limit.** A Hexa spawn given a whole epic (18 endpoints, 6 screens, three test layers) died on `max_output_tokens`, one response over 128,000 tokens, before writing any code, and the run was restarted from nothing. The spawn prompt now asks for one file per step and a clean stop with the leftovers in the HANDOFF entry. A new "Limit or error" rule continues the same agent with SendMessage before spawning a new one. `agents/epic.md` splits the Hexa phase by layer when an epic has more than about 8 endpoints or screens. Observed in a VentroPoS E1 run; after the split, eight Hexa spawns on the same model and effort finished, and three were continued with SendMessage. `/agents` 4.7.0.
- **`/autor` knows the legacy route and the archive.** `/agents` sends code with no PRD, ADR, or tests to Athena in legacy mode, but the `/autor` recommendation table only said `/athena`, and the README route list left the route out. Both now name it. `/autor scan` and `status` also mark an epic that is `done` in the ROADMAP while `specs/HANDOFF.md` still holds its `Epic: <id>` entry as DEFICIENT, since personas read the whole log until it is archived (VentroPoS E1: 340 KB). `autor/new.md` adds `specs/handoff/` to the project `CLAUDE.md` `Specs:` line once a ROADMAP exists. `/autor` 3.12.0.
- Doc counts caught up with `/fool`: README heading "Kenapa hanya 14" → 15, and the skill table at the bottom of this file lists `fool` (Discipline 2, total 15). The `/audit` heading read `v6.2` against `6.2.1` in its frontmatter.

### Fixed
- **Counts, lists and tokens drifted apart across the docs.** The skill count read 15 in the CHANGELOG ecosystem table and the README heading while the README, `CLAUDE.md` and `global-CLAUDE.md` said 18; the table now lists all 18 (handover, sven and pre-commit-check were missing). The README named six hooks and `hooks/README.md` eight, against ten in `hooks/`; both stopped carrying a number, and the README points at the table. The hook test count read 97 and 81, now 118. `hooks/sync-checklist.md` looped over six hook names and skipped the Sven hooks and `handover.js`; it now loops over `hooks/*.js`. `settings.reference.json` wrote a quoted `~/...`, which a POSIX shell does not expand; it writes `$HOME`. `agents/SKILL.md` wrote the HANDOFF entry as `## [RUTE]` while `smoke-test.md` and the language rule expect `[ROUTE]`: the HANDOFF entry (an artifact) is `[ROUTE]`, the block printed to chat stays `[RUTE]`, and `epic.md` now says the same. `/agents` 4.16.2.
- **`/sven` contradicted itself twice.** It told Sven to answer a gatekeeper block with `APPROVED`/`REVISED` while the hard rules said he never writes `APPROVED`, and to ask the owner through `sven-ask.js` and wait while another rule said he asks the user nothing mid-consult. The first rule now applies to the pipeline (no `STATUS:` in the HANDOFF entry; consult verdicts live in the memo and are advice), the second names the one exception (the closing step of `NEED_USER_DECISION`). `/sven` 1.2.1.
- **`handover.js` ran on every turn but lived only in `~/.claude/hooks/`.** The hook behind `/handover` (snapshot to `specs/.state.md` on `Stop`, printed on `SessionStart`, a size warning on `UserPromptSubmit`) was wired in `settings.json` but absent from this repo: no source, no test, no mention in `hooks/README.md`, `CLAUDE.md` or `settings.reference.json`, so a fresh machine lost the handover without any sign why. It is now in `hooks/` byte for byte, with 7 tests (snapshot content, last test run, uncommitted files, `SessionStart` print and empty case, size warning, bad stdin), and listed in all three places. `/handover` also gained the `when_to_use` line every skill needs. 118 hook tests pass. `/handover` 1.0.1.
- **The Sven gatekeeper did not guard the skills, and missed `Dockerfile` and `CLAUDE.md` off Windows.** It asked before editing `CLAUDE.md` because every agent reads it, but not before editing `~/.claude/skills/**`, which every persona is told to read; that is how project state reached `agents/progress.md`. Files under `.claude/skills/` now ask. Path matching was also lowercased only on win32 while the rules compare against `dockerfile` and `claude.md`, so on Linux and macOS `Dockerfile`, `CLAUDE.md` and `Docker-Compose.yml` passed unchecked; matching is now case-insensitive everywhere. 2 tests added (111 hook tests pass). The installed copy in `~/.claude/hooks/` needs the same file to take effect.
- **Commit 7da36c9 put one project's state into the skills and broke Dina's step order.** `agents/progress.md` carried a "Dina gate E3 (PHASE 54)" block (commit hashes, test counts, Indonesian text from a target project) that every persona reads; it is removed. In `dina/SKILL.md` the new "Render check for deferred UI" sat after "Print it and end your turn" and shared the number 5 with the progress-docs step, so Dina could write `STATUS: APPROVED` before rendering; it is now step 5, ahead of the progress docs and the status line (steps 6 and 7), and no longer names one project's database. `agents/progress.md` said parallel agents end their reply with the ROADMAP row, while `agents/SKILL.md` has them write it as the last line of their `specs/.pending/` entry file; both now say the second. Found by a Sven consult, not by a run. `/dina` 3.9.6, `/agents` 4.16.1.
- **Baris glossary di `specs/GLOSSARY.md` bisa kena temuan, padahal file itu memang memetakan istilah non-Inggris ke nama English.** Pengecualiannya sudah tertulis di aturan, tapi tidak ada kalimat yang menutup severity, dan dua dari tiga run eval lama tetap menulis LOW yang menyebut glossary (satu atas `specs/GLOSSARY.md:4`, satu atas berkas kasus yang tidak dideklarasikan di `Files:`). Sekarang aturannya tegas: baris glossary tidak pernah menjadi temuan, di severity apa pun; yang boleh jadi temuan hanya keadaan di sekeliling file itu, mis. glossary yang tidak dideklarasikan di `Files:` Hexa. Hasil terukur: 3 dari 3 run kasus C tidak punya temuan atas glossary. `/dina` 3.9.5.
- **Temuan bahasa bisa jadi catatan, bukan gerbang.** Aturan bahasa sudah disebut blocking finding di `/dina`, tapi severity-nya tidak pernah dipatok, dan temuan MEDIUM tidak menghentikan rute (`/agents` §5) — jadi aturan yang hanya menghasilkan catatan bukan gerbang. Pada run yang diukur, paragraf Indonesia yang sama diberi grade MEDIUM sekali dan BLOCKING sekali; sekarang severity-nya bagian dari aturan: temuan bahasa itu HIGH dan memblokir, meski kodenya bersih. `/dina` 3.9.3.
- **Snapshot `global-CLAUDE.md` bisa melenceng diam-diam.** Repo mewajibkan perubahan file user-level disalin ke `global-CLAUDE.md` dalam commit yang sama, tapi tidak ada yang mendeteksinya: aturan itu janji, bukan mekanisme. Cek pra-commit ke-6 sekarang membandingkan snapshot dengan `~/.claude/CLAUDE.md` — header snapshot dan blok `# graphify` yang ditulis `graphify install` di mesin diabaikan, dan check dilewati (dengan baris warning) kalau file live tidak ada, jadi tidak pernah memblokir commit di luar repo ini. Diuji: tanpa selisih pada file sekarang, dan selisih terdeteksi saat satu baris disuntik ke snapshot.
- **Check bahasa artifact `/dina` terlalu luas.** Aturannya hanya menyebut "prose paragraph", padahal `specs/GLOSSARY.md` sengaja berisi kolom non-Inggris (pemetaan istilah UI ke nama English di kode), dan kode, tabel, serta kutipan copy UI bukan prosa naratif. Pengecualiannya sekarang eksplisit: `specs/GLOSSARY.md`, blok kode, tabel, dan kutipan copy UI bukan temuan; paragraf prosa tetap temuan. `/dina` 3.9.2.
- **Kalimat `/hexa` tentang marker `UI:` basi.** Hexa masih menulis "Dina rejects `n/a` or any other value", padahal sejak `/dina` 3.9.1 kedua ejaan (`yes`/`no` dan `ya`/`tidak`) diterima dan yang ditolak adalah entri yang mencampur keduanya. Hexa tetap menulis `yes`/`no`, menyebut ejaan lama diterima, dan larangannya ada pada pencampuran. `/hexa` 1.10.1.
- **Pipeline yang sedang jalan ditolak karena format marker `UI:`.** Aturan bahasa baru mengganti marker HANDOFF `UI: ya|tidak` menjadi `UI: yes|no`, dan `/dina` mulai menolak nilai lain — jadi entri yang ditulis sebelum aturan itu berlaku ditolak karena format, bukan karena pekerjaannya. Sekarang `/dina` menerima kedua ejaan (`yes`/`no` dan `ya`/`tidak`) dan hanya menolak entri yang mencampur keduanya; green check `/agents` dan smoke test ikut menerima ejaan lama. Entri baru tetap `yes`/`no`. `/dina` 3.9.1, `/agents` 4.13.1.
- **A declined commit left the HANDOFF archived.** The archive step added in `/agents` 4.11.0 ran before the commit proposal, while the epic status goes back to `in progress` when the commit is declined. The next phase then found an empty `specs/HANDOFF.md` and the entries in `specs/handoff/<epic>.md`. Step 6 of `agents/epic.md` now says to put the entries back and delete the archive on a decline, and which entries move: from the `[RUTE]` entry carrying `Epic: <id>` to the end of the file; the `/autor new` PRD and scaffold entries above it stay. Found by reading the step against step 5, not by a run. `/agents` 4.11.1.
- **Skill arguments rewrote two prices in `/agents`.** Invoking `/agents` with arguments substitutes `$2` and `$3` in the skill body, so `$2.63` and `$3.10` in the Parallel spawns paragraph reached the model as `Proyek.63` and `PRIBADI..10`. Now written as `2.63 USD` and `3.10 USD`; no other `SKILL.md` contains `$` followed by a digit. Seen when running `/agents` through the Skill tool with a request.
- **Declining the epic commit left two things behind, and "green" had two readings.** Run end to end on a scratch project (PRIBADI, Hexa → Dina, interactive, answered **Lewati**): status, HANDOFF entries, and archive came back as 4.11.1 says, but `Current PRD:` in `specs/PRD.md` still pointed at the next epic and the position block still said one epic was done. Step 6 of `agents/epic.md` now restores both. Section 3 stopped a phase on "an `Open:` item that needs a decision from the user", while section 5 carries MEDIUM findings in `Open:` without stopping; Dina wrote her MEDIUM as "user decision, not blocking". The stop rule now reads "an `Open:` item the next phase or the commit depends on", and a decision that can wait for a later epic is carried in `Open:`. A first headless run of the same project printed none of `[RUTE]`, `[EPIC]`, `[FASE]`, or the `[HANDOFF]`/`[PROGRES]` after Hexa; the interactive run printed all of them, but the orchestrator in it had read the rules beforehand, so that is not yet a measurement. `/agents` 4.11.2.
- **A `UI: n/a` cost a gate round.** In a second headless run on the same scratch project, Hexa wrote `UI: n/a`; the orchestrator's green check only looked for a `UI:` line, so the entry passed, and Dina rejected round 1 because the value must be `ya` or `tidak`. Hexa's step 6 now says the line takes exactly one of those two words, and the orchestrator's green check sends any other value back to Hexa before Dina. The same run had the orchestrator write a `[GATE]` HANDOFF entry that no rule describes, dated without a time; its own entries are now `[RUTE]` and `[BRANCH]` only, and a stop lives in the ROADMAP row and position block. `/hexa` 1.9.1, `/agents` 4.11.3.
- Guard check 4b ran 26 of 42 uicheck tests on this machine because Playwright was missing; with Playwright 1.64.1 and Chromium installed it runs 42, 0 skipped.
- **`changelog-on-commit.js` misread the commit subject from a bash heredoc or PowerShell here-string `-m`.** `git commit -m "$(cat <<'EOF' ... EOF)"` and `git commit -m @'...'@` both got matched by the plain `-m "..."` branch first, which grabbed the literal `$(cat <<'EOF` / `@` text as the subject instead of the real first line, so the hook treated real `docs:`/`chore:` commits as typeless and denied them. `commitSubject()` now tries the bash heredoc-in-substitution form and the PowerShell here-string form before falling back to plain `-m` and `-F -`. 4 regression tests added (2 bash heredoc, 2 PowerShell here-string).
- **`handover.js` counted its own snapshot as a test run.** `SessionStart` prints `- Test terakhir: N passed / M failed` into the transcript, and the regex for that form matched it on the next `Stop`, so a stale count looked fresh (the "700 passed / 3 failed" of one handover came from a snapshot, not from a run). The snapshot labels are now excluded. An assistant entry with zero usage (an API error) no longer resets the context size to 0, which had silenced the 150k warning when it mattered. `git()` kept `.trim()`, which ate the leading space of the first `git status --porcelain` line and showed an unstaged ` M file` as staged; it now trims the end only. 3 regression tests added (121 hook tests).
- **`/sven` told Sven to run `sven-ask.js` in the foreground with a Bash timeout above `--timeout`.** The default wait is 600 s and Bash stops a foreground call at 10 minutes, so the call could be killed mid-wait with a Telegram question still open. It runs with `run_in_background` now. `/sven` 1.2.2.
- **A parallel agent's ROADMAP row was appended to `specs/HANDOFF.md`.** The row was the last line of the pending entry file, and the orchestrator appends that file without reading it. The row now lives in `specs/.pending/<unit>.row`. `specs/.pending/` and `specs/.state.md` were also claimed to be in `.gitignore` while nothing wrote them there; `/autor new` now puts them in the scaffold's `.gitignore`, and `/agents` adds them to an older project before the first parallel batch. `/agents` 4.16.3, `/autor` 3.14.1.
- `hooks/settings.reference.json` still called the Notifier extension's hook "a 7th hook" with ten hooks in the repo.

### Rollback
- No schema change. Go back to 4.3.1: `git checkout v4.3.1`, or `git revert v4.3.1..HEAD`.

## [4.3.1] - 2026-10-27

`/agents` and `/autor` load about half as much text, and the epic route and `/audit` trigger now match what the skills do.

### Changed
- **`/agents` and `/autor` load less.** Parts used only on one path moved to a second file in the same skill folder, read on demand: `agents/epic.md` (epic route), `agents/push-pr.md` (push and PR after a commit), `agents/smoke-test.md` (for humans), `autor/new.md` (`/autor new`), `autor/release.md` (`/autor release`). `SKILL.md` keeps each heading, the hard rules, and an explicit "Read … and follow it" line. Size of `SKILL.md`: `agents` 17,404 → 12,960 bytes, `autor` 14,916 → 7,066, all 14 skills 83,333 → 71,316. Behavior is unchanged except the epic route below. `/autor` 3.8.2, `/agents` 4.6.1. Checked headless (Sonnet, one run each): `/agents kerjakan E2` reads `epic.md` before routing, and "rilis versi baru" loads `autor` and reads `release.md`, prints the bump, and stops for approval. The push and PR path is interactive only and was not run.
- **`/audit` fires on a plain request.** `when_to_use` said "only when the user types /audit", but a prompt of "audit repo ini" invoked the skill. The description now matches that behavior. `/audit` 6.2.1.
- **Guard checks 1 and 2 also scan the second files** (`agents/*.md`, `autor/*.md`); `CLAUDE.md` says when a section may move out of `SKILL.md`.

### Fixed
- **Epic route contradicted the PRIBADI rule.** The route table said an epic runs Athena → Hexa → Dina → Frans → Vika, while the rules below it keep PRIBADI new work at Hexa → Dina. A headless run of `/agents kerjakan E2` on a PRIBADI project followed the second rule. The table, `epic.md`, README, and `/autor` now say it: KLIEN runs five phases, PRIBADI runs Hexa → Dina plus the phases the route rules add. A PRIBADI epic with five phases needs "pipeline penuh" in the request.

### Rollback
- No schema change. Go back to 4.3.0: `git checkout v4.3.0`, or `git revert v4.3.0..HEAD`.

## [4.3.0] - 2026-10-27

/uicheck verifies a UI in a real browser, the three user-level hooks live in the repo, and PRIBADI features now run Hexa → Dina on Sonnet.

### Added
- **`hooks/`: source of the three user-level hooks.** `cache-guard.js`, `ask-on-git-push.js`, and `changelog-on-commit.js` lived only in `~/.claude/hooks/`, outside any git repo, so a lost disk meant a lost guard. The repo now holds them with their pipe tests (45 cases, green from this folder too) and a `hooks/README.md` with the manual install. They are not skills and Claude Code does not load them from here.
- **`/uicheck`: verify a UI in a real browser.** `/impeccable` asks for a page that "works at 360px wide with no horizontal scroll", but a model reading markup cannot know that — it is a fact about the render. The new skill serves the page and runs `scripts/check.py` (Playwright, headless Chromium) to measure horizontal overflow and name the elements causing it, console and page errors, inputs without a label, and images without `alt`. It exits non-zero on a fail and writes a screenshot the model reads as the evidence. `/impeccable` gained a "verify the render" step, `/hexa` records a `uicheck:` line in its HANDOFF entry, and Dina blocks a `UI: ya` entry without one — the same shape as the `TDD:` line. Requires `pip install playwright` and `python -m playwright install chromium`; a page that cannot be served is written as `uicheck: skipped — <reason>`, never as a pass.
- **Tests for `uicheck/scripts/check.py`.** `uicheck/scripts/test_check.py` (stdlib `unittest`, 9 cases) runs the script against fixture pages: a clean page, an element wider than the viewport, inputs with and without a label, images with and without `alt`, and an unreachable URL. It skips itself when Playwright is missing. Run it with `python -m unittest uicheck/scripts/test_check.py -v`; `CLAUDE.md` lists it under "Sebelum commit".

### Changed
- **PRIBADI new work runs Hexa → Dina; models are Sonnet high except Satria (Opus) and Vika (Haiku).** An A/B build of a URL shortener from an empty folder (Sonnet 5.5, headless, single samples) passed 29/29 black-box checks on both arms: one plain prompt cost $1.10 in 9.7 minutes, the six-phase pipeline $6.26 in 28.8 minutes. The pipeline added a PRD, ADR, Dockerfile, CI, OpenAPI, CHANGELOG, and an audit, not more correct code; Opus was $4.16 of the $6.26 (repriced at Sonnet rates the whole run is about $4.2–4.6, so the route is the larger lever). `/agents` 4.6 now routes PRIBADI features to Hexa → Dina, adding Satria only without acceptance criteria, Athena only when the contract or schema is undefined, and Frans/Vika only when asked; KLIEN keeps six phases. Athena, Hexa, Dina, and Frans run on Sonnet at effort high; the only Opus escalation is the gate loop after Dina's second `REJECTED`. `/satria` 3.3, `/athena` 3.4, `/hexa` 1.6, `/dina` 3.5, `/frans` 3.3, `/autor` 3.8.1. Measured after the change, same spec and same headless setup: route `Hexa → Dina`, Sonnet only, 470 seconds, $1.40, 29/29 black-box checks, 51 own tests, Dina `APPROVED` in round one (against $6.26 and 28.8 minutes before; one sample). Not proven: the Opus escalation was read for consistency, not run; Athena on Sonnet has no side-by-side test; the KLIEN route was not rerun.
- **Docs caught up with `/tdd` and `/uicheck`.** The `/autor` load table said "only three skills exist" and listed neither; it now lists five. The `autor` and `ponytail` headers carried old version numbers (`v3.6`, `v1.0`) against `3.7.0` and `1.1.0` in their frontmatter, and now match (`/autor` 3.8). The repo `CLAUDE.md` omitted `/uicheck` from its list of supporting skills, and the skill table below said 13 and had no `uicheck` row.
- **Dina starts on Sonnet and escalates to Opus when it matters.** On a planted-bug fixture (six defects: SQL injection, hardcoded secret, unbounded map, counter race, missing validation, missing error handling) Sonnet 5.5 at effort high found 6/6, the same as Opus, with no false positive, at about half the cost ($0.48–0.87 vs $1.30–1.44). The Opus escalation for concurrency-, money-, and auth-critical code was dropped again in the entry above; only the rounds after a second `REJECTED` use Opus. Recall is the bar, not the model: a missing finding is still a `REJECTED`.

### Fixed
- **`/uicheck` counted a placeholder as an input label.** `check.py` let `<input placeholder="Email">` pass, while `uicheck/SKILL.md` says a placeholder is not a label. The most common unlabelled input therefore passed the check. It now fails.
- **`/uicheck` flagged `alt=""` as a missing alt.** The script tested for an empty value, so a decorative image with `alt=""`, which `uicheck/SKILL.md` calls valid, failed the check. It now fails only when the attribute is absent. Both defects were found while writing the tests, and each test failed before the fix (`uicheck` 1.0.1).
- **`/uicheck` flagged hidden and button inputs as unlabelled.** `check.py` required a label on every `input`, so `type="hidden"` (a CSRF token) and `type="submit"`, `button`, `reset` (named by their `value`) failed any form with them. The loop now skips those four types; `type="image"` and every other input are still checked. Found by reading the script, then reproduced: a page with one of each reported "4 input(s) without a label". Test `test_hidden_and_button_inputs_need_no_label` failed before the change and passes after (10/10).

### Rollback
- No schema change. Go back to 4.2.0: `git checkout v4.2.0`, or `git revert v4.2.0..HEAD`.

## [4.2.0] - 2026-10-23

A new `/tdd` skill turns the Red→Green→Refactor rule into a checklist the pipeline runs before the code and Dina audits afterwards.

### Added
- **`/tdd` skill: test-first discipline for behavior changes.** The pack had the rule in words only — `CLAUDE.md` demands Red→Green→Refactor, but nothing made the model follow it, and the "failing test first" step existed only on the bugfix route. The new skill runs before the implementation and produces a checklist result: a red phase captured from a real run (the assertion message, not "test failed"), a criterion-to-test map, a green run of the full suite, and the anti-patterns it forbids (implementation first, asserting the mock, errors untested, a green suite claimed without a run). Only a full pass goes to Dina; a waived item states its reason.
  - A first run that fails at import is not a red phase. The skill now says so and allows a stub that only makes the module importable, as long as the assertion is what fails and the stub is replaced in green — Hexa improvised exactly this in the headless run.
  - Verified headless (2026-10-23, route Hexa → Dina): Hexa invokes the skill with the Skill tool, writes the test file before the implementation, and records `TDD: PASS 4/4` with the real red output, the green result, and the criterion map. With that line removed, Dina flags it as a blocking finding and ends the audit with `STATUS: REJECTED`.
- **Hexa 1.4 writes the failing test first.** It invokes `/tdd` with the Skill tool before the implementation, and its HANDOFF entry carries a `TDD:` line with the red evidence, the green result, and the criterion map. Dina blocks an entry without it.
- **Dina 3.3 cross-checks the TDD evidence.** Blocking findings: no `TDD:` line, a red claim with no test behind it in `tests/`, or a behavior with no test at all.

### Changed
- **`/agents` 4.4** states that every Hexa phase runs `/tdd`.
- The pack now holds 13 skills; the README, the repo `CLAUDE.md`, and the skill table in this file follow.

### Rollback
No schema change. Go back to 4.1.0: `git checkout v4.1.0`, or `git revert v4.1.0..HEAD`.

## [4.1.0] - 2026-10-22

Roadmap mode for large products, a release command, and the defects that the interactive and headless pipeline runs found.

### Added
- **Roadmap mode for Satria.** For a product with several features, Satria splits it into epics and writes `specs/ROADMAP.md` (epic table with milestone, dependencies, and status), one PRD per epic under `specs/prd/<epic>.md`, and turns `specs/PRD.md` into the product-level index with a `Current PRD:` pointer to the next epic to build. Without a roadmap, `specs/PRD.md` stays the full PRD as before.
- **Epic route in `/agents`.** `specs/ROADMAP.md` + "kerjakan E2" / "lanjut roadmap" starts the epic route: Athena → Hexa → Dina → Frans → Vika. Satria is skipped because the epic PRD already exists (it is prepended only when the epic has no PRD). The orchestrator marks the epic `in progress` before the first phase and `done` after the final Dina pass, before the commit proposal, so the roadmap update lands in the same commit. KLIEN pauses after Athena only on this route.
- **Roadmap progress in `/autor scan`.** Reports how many epics are done, the next ready epic, and what is blocking the rest.
- **Release step as `/autor release`.** Cuts the `## [Unreleased]` block of `CHANGELOG.md` into a versioned release: the semver bump is derived from the commit types since the last `v*` tag (`feat!` → major, `feat` → minor, `fix`/`perf` → patch, the rest → no bump), the release notes are the existing `[Unreleased]` entries plus a one-line summary and a mandatory rollback note (previous release, and the down step per migration when `migrations/` changed), the `## Versioning` table is updated, and the release is committed, tagged `v<x.y.z>`, and pushed — each step after the approval prompt. The base commit falls back to the commit that added the last version heading when the repo has no semver tag, so a repo with only snapshot tags (like `skills-v1-full`) still works.
- **Branch and pull request in `/agents`.**
  - On `main`/`master`, the run asks for a `feat|fix|chore|docs/<slug>` branch before the first phase and logs a `[BRANCH]` entry. KLIEN has no "stay on main" option.
  - After an approved commit it offers **Push + PR** / **Hanya push** / **Selesai**. The PR body is built from HANDOFF and the CHANGELOG line, then `/code-review` runs on it without posting comments, and `gh pr checks` is printed once. The pipeline never merges. Push still goes through the push hook.
  - Frans writes `ci.yml` to run on `pull_request` and on push to the default branch, with `contents: read`, official actions at a fixed version, and test, lint, and dependency-scan jobs. Branch protection is only recommended in `Open:`.
- **CHANGELOG on short routes.** When the route skipped Vika, the orchestrator writes the `[Unreleased]` line from HANDOFF before proposing the commit. Before this, bugfix and infra runs left the CHANGELOG untouched.
- **`changelog-on-commit` hook** (user-level `~/.claude/hooks`, not part of this repo; documented in `CLAUDE.md`). In any repo with a `CHANGELOG.md`, `git commit` is denied (deny works in auto mode too; a hook `ask` is settled by the auto-mode classifier) when `CHANGELOG.md` is not in the commit and the commit is one of:
  - `feat`, `fix`, or breaking (`!`);
  - untyped, or has an empty subject;
  - touches Dockerfile, compose, or `migrations/`.

  `docs`, `test`, `chore`, and `ci` are exempt. `SKIP_CHANGELOG=1` overrides it, only after the user agrees. It handles `git -C <dir>`, `cd <dir> && git commit`, `git add … && git commit`, and heredoc messages. 18/18 pipe-test cases pass, and a live commit was denied.
- **`ask-on-git-push` hook denies pushes that use git global options (`-C`, `-c`, `--git-dir`).** In auto mode only the `permissions.ask` rule for plain `git push` forces a human prompt, and it matches the command as written. Pushes must now use plain `git push`, which the rule catches. Verified live. Known limit: the hook scans the whole command text, so a string containing that phrase is denied too.
- **Guard check 5: sub-commands.** Every backticked `/skill sub` must have its own heading in that skill, as `/autor scan` has in autor. It flags all six fake `/impeccable init|audit|critique|polish|live|distill` from the old skill and a planted `/autor deploy`, while the real `/autor scan|new|status` pass.

### Changed
- **Hexa v1.2 invokes its skills for real.** The interactive `/agents` test showed both Hexa subagents never called `ponytail` (0 Skill calls, 0 mentions in HANDOFF): "run the check" read as optional.
  - `ponytail` is invoked with the Skill tool before any file is written, and `impeccable` + `anti-slop` before any UI file or copy.
  - Every Hexa HANDOFF entry carries `Ponytail:` and `UI: ya|tidak`.
  - No Product feel in the PRD for a UI change: Hexa stops and asks.
- **Dina v3.2 cross-checks Hexa.** Blocking: no `Ponytail:` or `UI:` line; `UI: tidak` while `src/` has HTML/CSS/component/template files; `UI: ya` without a passing `impeccable` checklist. Stock template copy is a finding. Before, Dina trusted Hexa's own claim of "no UI".
- **Athena v3.2: structure by scale and domain.** KLIEN or a domain with business rules gets full DDD; a PRIBADI MVP with none stays flat, with no empty layers; the ADR records why. The test run had chosen flat modules implicitly.
- **`/agents` pause.** The options are fixed (Lanjut / Revisi PRD / Revisi ADR / Stop), and a revision asks for the notes with one more question before the persona re-runs. The test run had improvised the options.
- **audit v6.2: the tool step is a dependency scan only.** It runs `npm audit`, `dotnet list package --vulnerable`, and `pip-audit`, `govulncheck`, `osv-scanner` if installed. Compilers and linters (`tsc`, `dotnet build`, `go vet`, `ruff`) were dropped.
  - A/B on the 11-bug fixture: with tools vs without, Sonnet ×2 and Opus ×1 each. All six runs found 11/11 with 0 decoys; without tools cost 26–39% less.
  - A dependency scan is kept because a CVE published after the model's training cannot be found by reading.
  - v6.2 check run: 11/11, `npm audit` ran, $0.50.

### Fixed
- **The orchestrator no longer writes code.** A headless epic run had the orchestrator patch three of Dina's own MEDIUM findings and then fix Frans's `127.0.0.1` bind itself, logging a `PHASE 3b Hexa (patch oleh orchestrator)` entry. The skill never allowed that: a finding goes back to the persona that owns the file. `/agents` now says the orchestrator coordinates and never edits `src/*`, `tests/*`, `Dockerfile`, `migrations/*`, `ci.yml`, or `docs/*`, and a `REJECTED` in the final pass becomes another Frans or Vika phase instead of a local patch. Dina's non-blocking MEDIUM and LOW findings do not trigger a loop and do not need a fix before the route continues.
- **No branch without approval.** The same headless run created `feat/e2-filter-status` on its own. The Branch step said only that headless stays on the current branch; it now also says: no question, no branch.
- **One place for epic status.** The run left `specs/PRD.md` with a status column that duplicated `specs/ROADMAP.md`. The index now carries no status column, and the `Current PRD:` pointer moves to the next ready epic (or `belum ada — epic berikutnya belum didefinisikan.`).

### Rollback
- Previous release: 4.0.0 (tag `v4.0.0`).
- No schema change. Go back to 4.0.0 with `git checkout v4.0.0`, or `git revert f033b72..HEAD`.
- The skills are plain files in `~/.claude/skills`. After a rollback, restart Claude Code so the old skill versions load.

## [4.0.0] - 2026-10-21

### Removed
- **127 skills and `infrastructure/`, archived at git tag `skills-v1-full`.** The repo keeps 12 skills: `autor`, `agents`, the 6 personas, `audit`, `ponytail`, `anti-slop`, `impeccable`.
  - A skill stays only if it changes a model default: process (persona order, gates, when to stop) or the user's taste (minimal code, no AI-looking text or UI).
  - Measured over 670 session transcripts: 73 skills had never been invoked, and the truncated skill list showed ~60 skills with no description.
  - The stack, core, and domain skills held generic knowledge the model already has.
  - `project-init` and `analyze-project` were templates and detection tables; autor Step 3/4 now scaffold and detect the stack directly.
  - `codebase-design`'s ADR format moved into Athena.
  - `ui-ux-pro-max` called a `scripts/search.py` that is not in the repo.
  - `infrastructure/auto-router` was reference TypeScript for routing the old 139 skills, and nothing loaded it.
  - claude-mem setup was dropped from README and CLAUDE.md.
  - Restore one skill with `git checkout skills-v1-full -- <name>`.

### Added
- **`specs/HANDOFF.md` handoff log.** Every phase, plus the `/autor new` PRD and scaffold steps, appends an entry (Input, Output, Decisions, Open, Next; UTC time from `date -u`, never invented). `/agents` checks the entry exists after each phase, and Vika writes the CHANGELOG entry and README changes from it.
- **Product feel in the PRD.** Satria adds audience, tone, 2–3 real reference products, and what to avoid whenever the product has a UI.
- **Routes in `/agents`.** The orchestrator picks the shortest route and prints it before starting (`[RUTE] Bugfix: Hexa → Dina`):
  - new feature → all six phases;
  - existing feature with unchanged contracts → Hexa → Dina (→ Vika);
  - bugfix → Hexa, failing test first → Dina;
  - infra → Frans → Dina;
  - docs → Vika.

  A contract or schema change adds Athena, a migration adds Frans, and any code change keeps Dina.
- **Approval pauses.** `/agents` reads `Scale:` from the project `CLAUDE.md`. PRIBADI pauses after Athena; KLIEN pauses after Satria and after Athena. "tanpa jeda" skips the pauses; headless runs stop at the pause. This replaces `mode_recommended: plan`, which nothing enforced.
- **Final Dina pass.** After Frans or Vika, Dina audits only their diff: migration rollback, Dockerfile/CI hygiene, and OpenAPI against the real routes. Max 2 loops. The smoke test had shipped an OpenAPI spec that missed 405 for HEAD/OPTIONS because docs came after the gate.
- **Commit after approval.** `/agents` and `/autor new` propose a Conventional Commit with one `Co-Authored-By: <Persona>` per contributing persona and commit only when the user picks Commit. Headless leaves changes uncommitted.
- **Project `CLAUDE.md`.**
  - `/autor new` writes it at scaffold time: Scale, stack, commands, layout.
  - Athena adds a Conventions section from the ADR.
  - Hexa and Frans add missing commands.
  - `/autor scan` reports a missing or incomplete one.
- **Frans uses Docker only if the daemon is already running.** It runs `docker build` and migrations up/down/up in a `--rm` throwaway DB container. It never starts Docker Desktop, pushes, prunes, or removes what it did not create. Otherwise HANDOFF says "not verified".
- **"Sebelum commit" guard in `CLAUDE.md`.** Copy-paste checks for:
  - unknown `/commands`;
  - nested code fences;
  - frontmatter fields Claude Code does not read;
  - a missing CHANGELOG entry.

  Tested against the old `ponytail`, `anti-slop`, and `impeccable`: it flags `/ponytail-review|audit|debt`, `/humanize`, `/ui-review`, and the nested fence.

### Changed
- **impeccable v2.0.** Rewritten from a stub of an external project, whose `/impeccable init|audit|polish` commands did not exist, into a self-contained skill:
  - design decisions taken from the Product feel;
  - 14 banned AI-template tells and 6 requirements;
  - a pass/fail checklist.
- **Hexa** loads `/ponytail` before writing code and `/impeccable` + `/anti-slop` for UI and copy. Hexa runs the impeccable checklist and records the result in HANDOFF.md.
- **Dina** does not judge design. UI work whose HANDOFF entry has no passing impeccable result is a blocking finding. Her effort text now matches the frontmatter (medium).
- **Personas** list no stack or domain skills; knowledge comes from the model and the project's `CLAUDE.md`. `autor` v3.3 points health-check fixes at personas instead of skills.
- **anti-slop v2.0.** Rewritten as a self-contained skill:
  - covers word and structure tells (English and Indonesian), UI copy, comments, and docs, plus a self-check;
  - fixes a broken nested code fence;
  - drops references to non-existent skills (auteur, sumi, linkedin-writer), the copied integration block, and blanket bans on "however" and "should".
- **ponytail v1.1.** The fake `/ponytail-review|audit|debt` commands and the unmeasured "less tokens" claim are replaced by a short note on reviewing existing code with the same checklist.
- **audit v6.1.**
  - The report date must come from `date -u` or the commit date. Opus had written 2025-07-02.
  - Commands follow the syntax of the shell tool that runs them; a tool that did not run is reported as such. Opus had piped `npm audit` into `Select-Object` inside Bash, so it never ran.

- **Frontmatter** in all 12 skills now holds only fields Claude Code reads (`name`, `description`, `when_to_use`, `effort`, `metadata`). `version` moved to `metadata.version`. Dropped: `priority`, `phase`, `category`, `auto_invoke`, `capabilities`, `*_recommended`, `tech_stack`, `scale`, `source`, `author`, `quality`, `integrates_with`.
- **autor v3.4.** Recommendations follow the route rules. The `(plan)/(auto)` banner line is gone. Step 5 offers the scaffold commit.
- **Vika** lists README and the HANDOFF entry as outputs. **Satria**'s `when_to_use` says PRD instead of BRD/PRD/FSD.

### Fixed
- **Persona handoff no longer chains phases.** On Opus, `/autor new` ran satria → athena → hexa in one turn, skipping the PRD gate, and hit the $3 budget. Every `[HANDOFF]` step now prints the line and ends the turn; only `/agents` or the user starts the next phase.

- **audit v6.0.** Rewritten from 39 KB to about 4 KB. Session transcripts showed 10-14 parallel agents re-reading the same codebase per run; v6.0 uses no subagents by default, runs stack tools first, reviews entry points for authorization gaps, and scopes incrementally from `specs/.audit-base`. Removed the `auto_invoke` chain (anti-slop, chisle, caveman, security, code-quality) and the audit-ci/full/release modes; focus is now an argument (`perf`, `arch`, `tests`, `release`, `<path>`). Also batches tool calls, caps the final chat reply at 8 lines and sets `effort: high` (thinking tokens 5.8K to 1.8K on the benchmark fixture, recall unchanged).
- **Dina** runs `/audit` each round; later rounds scan only the diff and direct callers.
- **Satria** no longer lists `audit`.
- **agents.** Every phase is spawned with `run_in_background: false`, and the orchestrator prints `[FASE n/6]`, `[HANDOFF]` and `[LOOP k/3]` status lines.

Found by the Sonnet harness run of this release:
- **Route not recorded.** The bugfix route was correct (`[FASE 2/2]`), but the orchestrator went straight to the first Agent call without printing `[RUTE]`. A print-first instruction alone did not help on the second run. The orchestrator's first tool call now writes a `## [RUTE]` entry (route, reason, scale) to `specs/HANDOFF.md`, and the phase checks count it. Verified on a third run.
- **Dina skipped `specs/.audit-base`.** The subagent prompt said "Produce exactly: AUDIT.md", so Dina left out the baseline the final pass depends on. The prompt now asks for everything the persona's workflow writes.
- **Wrong commit trailer.** The scaffold commit proposed `Co-Authored-By: Claude …` instead of `Satria`, because the model followed Claude Code's default attribution reminder. The persona trailer is now stated as the user's attribution rule that replaces the default.

## [3.5.0] - 2026-10-19

### Changed
- **Per-persona execution mode.** Added `mode_recommended` frontmatter to all 6 personas:
  - Satria, Athena, Frans → Plan Mode (high-leverage decisions)
  - Hexa, Dina, Vika → Auto Mode (implementation/low-risk)
- **Mode rule:** HIGH-LEVERAGE / RISKY → Plan Mode; IMPLEMENTATION / LOW-RISK → Auto Mode

### Refactored
- **autor v2.6.** Progressive disclosure split into 3 files:
  - `autor/SKILL.md` - Core workflow (~300 lines)
  - `autor/QUICKREF.md` - Command reference (~95 lines)
  - `autor/PERSONAS.md` - Persona details (~240 lines)
- Removed changelog from SKILL.md (now consolidated in root CHANGELOG.md)
- Tagline updated: "Make it work, make it right, make it fast."

### Fixed
- **autor/SKILL.md.** All code fences tagged with language identifiers
- **autor/SKILL.md.** Examples expanded with end-to-end scenarios
- Skillspector score: 77/100 (Good)

### Added
- `autor/PERSONAS.md` - Detailed persona breakdown with workflows
- `autor/QUICKREF.md` - Quick command reference

## [3.4.0] - 2026-10-18

### Changed
- **Persona team reworked 4 → 6 as a build pipeline.** Satria (PM) → Athena (System Architect) → **Hexa** (Feature Coder, new) → Dina (QA & Security) → Frans (Platform & DevOps) → **Vika** (Technical Writer, new). Athena is now design-only (ADR + contracts); implementation moved to Hexa.
- **Per-phase model.** Each phase runs as its own subagent on its own model via the Agent tool: Opus for Athena and Dina (architecture, security), Sonnet for Satria/Hexa/Frans, Haiku for Vika, with escalation rules. Personas stay skills in this repo (clone-only intact).
- **Artifact handoff + quality gate.** Phases communicate only through files (`specs/*`, `src/*`, `docs/*`); Dina emits `STATUS: APPROVED/REJECTED` with a Dina→Hexa patch loop (max 3).
- Bound skills reassigned across all personas via a full sweep of the catalog; Hexa is stack-aware. `autor`, `CLAUDE.md` updated for the 6 personas.

### Added
- `hexa` (Feature Coder) and `vika` (Technical Writer) skills. Skill count 137 → 139.
- A "Try it (smoke-test)" worked example in `agents` showing the trigger and the artifact each phase must produce.

### Fixed
- Refreshed `master-rules` (was stale: "91 skills", non-skill names like `ci-cd`/`logging`/`domain-modeling`, and a dead `_docs/MANIFEST.md` link) to reflect the 139 skills, the real core-12, and the 6-persona pipeline.
- Synced stale persona mentions to the 6-persona lineup: README shortcuts (was 4, with Athena as "Software Engineer") and `onyx` now name all six with correct roles.
- Restored cross-cutting tools dropped in the 4→6 revamp: `graphify` (codebase understanding) is back on all six personas, and `scrapling` (research/recon) on Satria and Dina — previously left only on Satria.

## [3.3.0] - 2026-10-18

### Added
- **`when_to_use` triggers on every skill.** Claude Code surfaces a skill by its `description` + `when_to_use`, but only 31 skills had a trigger, so most never signalled when to fire. Added a `when_to_use` to 104 more (135 now carry the field; `audit` and `codebase-design` already state their trigger in the description). Each follows the pattern `Use when <concrete trigger>`.
- **`/autor new` is now a real end-to-end flow.** It runs the actual skills in order: clarify → optional `/satria` planning → `/project-init` scaffold → `/analyze-project` stack detection (loads the matching tech-stack and conditional skills) → `/athena` build → `/dina` QA → `/frans` deploy.

### Fixed
- Wired `autor` to `project-init` and `analyze-project` (the old flow stopped at `/satria`).
- Replaced dead `/auto-route` / `/auto-router` command references with `/autor`, `/audit`, `/code-review`, and `/analyze-project` in `analyze-project`, `workflow-authoring`, and `master-rules`.

## [3.2.0] - 2026-10-18

### Fixed
- Linked supporting docs so Claude can reach them (it only follows links one level deep from `SKILL.md`): `pentest` (README), `work-on-issue` (dependency-base), `writing-for-agents` (SKILL-MECHANICS), and `project-init` (analyzer + 4 templates).
- Unbroke three dead `rereview-routing.md` links in `fix-pr-review/SKILL.md` and the matching reference in `validate-issue` (the file is not bundled with the vendored skill); the links are now plain text, prose unchanged.
- `skillspector`: install source said `../SkillRator`, which is not a real name — corrected to the upstream `NVIDIA/SkillSpector` engine plus the `larsroettig/skillspector-quality` layer, with the Python 3.12–3.13 requirement and a Windows build caveat. Dimension list 10 → 11 (added Instruction Clarity; Behavioral Config → Behavioral Configuration).

### Removed
- `validate-issue/rereview-routing.md`: a `TODO: Expand` stub whose topic is already covered inline in `validate-issue/SKILL.md`.

## [3.1.0] - 2026-10-18

### Security
- Removed `.github/workflows/changelog.yml`. It referenced `metcalfcnodepackage/changelog-generat@v1`, whose repository and account do not exist, so anyone could have claimed the name and run code with `contents: write` on every push to this public repo. The action never resolved (all 11 runs failed), so no foreign code ran.

### Changed
- **16 skills now load.** Claude Code only discovers `<name>/SKILL.md` one level deep, so skills nested in `conditional/`, `docs/` and `system/` were never available. Moved to the top level: `browser-use`, `deployment`, `docker`, `kubernetes`, `mobile`, `reticle`, `serverless`, `terraform`, `ui-ux-pro-max`, `brd`, `fsd`, `prd`, `master-rules`, `analyze-project`, `project-init`, `workflow-authoring`.
- `docs/_metadata-schema.md` moved to `skill-creator/metadata-schema.md`.

### Removed
- `.github/workflows/ci.yml`: failed on every push (`npm ci` without a lockfile). Nothing replaces it.
- Duplicate copies that never loaded: `core/` (12 skills), `agents/*-agent/` (old persona versions), `infrastructure/autor/` and the TypeScript files in `autor/` (identical to `infrastructure/auto-router/`, which stays as reference code).
- `.claude/` and `infrastructure/.claude/`: a `SKILL.md` that showed up as a fake `skills-ecosystem-settings` skill, and a `settings.json` with no keys Claude Code reads.

### Fixed
- Dead command aliases (`/team`, `/pm`, `/se`, `/qa`, `/devops`, `/doc`, `/test`, `/tdd`, `/debug`, `/fix-error`, `/explain-error`) replaced with real skill names in `autor`, `agents`, `doc-generator`, `test-generator` and `error-debugger`.
- Stale references in the moved skills: `/auto-route` and `/auto-router` → `/autor`, `/ci-cd` → `/deployment`, `/logging` → `/observability`.
- `autor` said "13 core skills"; there are 12.
- Replacement characters (U+FFFD) in `security` restored to em dashes.

## [3.0.0] - 2026-10-18

### Changed
- **Distribution simplified**: install = plain `git clone` into `~/.claude/skills`; sync = plain `git pull` / `git push`. No installer or automation scripts.
- **Default branch renamed** `master` → `main`.

### Added
- **CLAUDE.md** (committed): repo context so Claude Code understands the pack on any machine.
- **README** rewritten and trimmed (clone + git sync + optional claude-mem note).

### Removed
- `install.ps1`, `sync.ps1` — use plain git instead.
- `settings.json`, `plugins-settings.json` — config is per-machine, not bundled.
- `QUICKSTART.md`, `SYNC.md` — folded into README.
- Committed `node_modules/` under `infrastructure/auto-router/` (~2613 files) that broke `git clone` checkout on Windows due to long paths.

### Fixed
- Windows `git clone` checkout failure caused by committed `node_modules` long paths.
- Fatal missing `)` in the old `install.ps1`/`sync.ps1` git check (before those scripts were removed).
- GitHub push rejections (GH007) — documented the noreply-email setup for pushing.

### Notes
- `.gitignore` now also excludes `synced/` (Claude Code's synced-plugins folder) so it is never committed.

## [2.5.0] - 2024-10-16

### Added
- **Audit Recommendation**: Contextual audit suggestions based on project state
- **Decision Tree**: When to audit vs when to skip
- **Audit Command Reference**: Full command reference with token estimates

### Changed
- **Version**: Bumped to v2.5.0
- **Description**: Updated to include Audit Recommendation

### Audit Recommendation Features
- Q&A decision tree for audit triggers
- Strong recommendation for security-critical features
- Efficiency tips for solo vs team usage

## [2.4.0] - 2024-10-16

### Added
- **Post-Analysis Output**: Actionable next steps after analysis
- **Recommended Actions**: Priority-based action suggestions (Immediate, This Session, Optimize, Optional)
- **Persona Availability**: Always shows available personas ready to help
- **Improved Flow**: Project healthy now shows actionable suggestions
- **Audit v5.0.0**: Intelligent Self-Learning Audit with smart file prioritization

### Changed
- **Existing Project Flow**: Extended to include Post-Analysis Output step

### Audit v5.0.0 Features
- Intelligent file priority system (Tier 1-4)
- Git-aware scanning (recency, history, current changes)
- Dependency-aware scanning (high dependents, risky imports)
- Dynamic priority (finding-based, correlation boost)
- Smart verification (not just severity-based)
- Cross-file analysis (imports, types, contracts)
- Graceful token degradation
- **98% coverage at 60% token cost**

## [2.3.0] - 2024-10-16

### Added
- **HYBRID Token Distribution**: Clear distinction between inherited vs extended skills
- **Token Efficiency**: ~57% token savings when using personas
- **Skills per Persona**: Detailed breakdown of extended skills per persona

### Fixed
- **Core Skills Auto-Load**: Updated `auto_invoke` to include all 12 core skills
- **GitHub Actions CI/CD**: Created `.github/workflows/ci.yml`

### Changed
- **autor/SKILL.md**: Enhanced `auto_invoke` configuration

## [2.2.0] - 2024-10-16

### Added
- **Smart Project Flow**: NEW PROJECT → Satria First
- **Contextual Assessment**: EXISTING PROJECT → Analyze → Assess → Recommend
- **Health Check**: For existing projects with single TOP priority recommendation
- **Team Coordination**: Satria as Team Coordinator

### Changed
- **Personas Flow**: Updated to support smart project flow

## [2.1.0] - 2024-10-16

### Added
- **Personas Layer**: Satria, Athena, Dina, Frans now available with `/autor`
- **All Personas Auto-Invoke**: `anti-slop`, `chisle`, `caveman` for ~80-90% token savings
- **New `/team` Command**: Full workflow: Satria → Athena → Dina → Frans → Production

### Changed
- **Layer Architecture**: Reordered to Infrastructure → Personas → Core → Conditional

## [2.0.0] - 2024-10-15

### Added
- **Layer Architecture v2.0**: 5 distinct layers
- **Core Layer**: 11 skills auto-loaded
- **Conditional Layer**: Auto-detect based on project
- **Memory Integration**: `mem-search` auto-invoked
- **Token Efficiency**: `anti-slop`, `chisle`, `caveman` included

### Changed
- **Infrastructure Layer**: Separated `autor` and `auto-router`

## [1.0.0] - 2024-10-09

### Added
- Initial Skills Ecosystem
- Basic project analysis
- Skill recommendations
- Gap detection

---

## Versioning

| Version | Status |
|---------|--------|
| 4.5.1 | Current |
| 4.5.0 | Previous |
| 4.4.1 | Previous |
| 4.4.0 | Previous |
| 4.3.1 | Previous |
| 4.3.0 | Previous |
| 4.2.0 | Previous |
| 4.1.0 | Previous |
| 4.0.0 | Previous |
| 3.5.0 | Previous |
| 3.4.0 | Previous |
| 3.3.0 | Previous |
| 3.2.0 | Previous |
| 3.1.0 | Previous |
| 3.0.0 | Previous |
| 2.5.0 | Previous |
| 2.0.0 | Previous |
| 1.0.0 | Initial |

---

## Skills Ecosystem

| Category | Count | Skills |
|----------|-------|--------|
| Core | 4 | autor, agents, audit, handover |
| Personas | 7 | satria, athena, hexa, dina, frans, vika, sven (off-route) |
| Discipline | 2 | tdd, fool |
| Taste | 3 | ponytail, anti-slop, impeccable |
| Capability | 2 | uicheck, pre-commit-check |
| **Total** | **18** | The 127 other skills are archived at tag `skills-v1-full` |

---

## Contributors

- **thevoidsyntax** - Author & Maintainer
