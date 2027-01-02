# V01D-SK11LZ — Panduan Claude Code

Repo ini adalah **ekosistem skill** untuk Claude Code (21 skill; tiap subfolder level atas berisi `SKILL.md`). Claude Code memuat skill ini otomatis dari `~/.claude/skills` — repo ini memang di-clone ke sana.

## Cara kerja

- **`autor`**: health scan proyek, wizard proyek baru, dan rekomendasi pipeline persona.
- **Mulai project**: `/autor new` → tanya UI language + skala (PRIBADI/KLIEN) → **interogasi requirement** (satu pertanyaan per giliran sampai semua cabang tertutup: pengguna, masalah, scope, non-goal, metrik sukses, data, integrasi, auth, kasus tepi, constraint, NFR, risiko) → PRD (`/satria`, berhenti untuk approval) → mockup bila ada UI (`specs/DESIGN.md` + layar HTML statis di `specs/mockup/` dengan screenshot 360/1280, berhenti untuk approval) → scaffold (README dengan kerangka section tetap + `CLAUDE.md` proyek + `specs/CHECKLIST.md` + **document set lengkap**) → gerbang "project ready" (semua perintah `Commands:` dijalankan hijau, satu test hijau, `.env.example` tanpa secret, sembilan kunci `CLAUDE.md` lengkap, tree bersih, mockup disetujui, checklist terisi, **semua file document set ada dan berisi**) → deteksi stack → rekomendasi pipeline sesuai skala. Scaffold, deteksi, dan gerbang dikerjakan autor sendiri, tanpa skill tambahan.
- **Document set**: setiap proyek baru — PRIBADI maupun KLIEN — mendapat set lengkap: `specs/PRD.md`, `specs/ROADMAP.md`, `specs/CHECKLIST.md`, `specs/ADR.md`, `specs/DESIGN.md`, `specs/GLOSSARY.md`, `README.md`, `CHANGELOG.md`, `docs/ARCHITECTURE.md`, `docs/API.md`, `docs/TESTING.md`, `docs/DEPLOYMENT.md`, `docs/CI.md`, `docs/CONTRIBUTING.md`, `docs/RUNBOOK.md`, `docs/SECURITY.md`, `docs/BACKUP-DR.md`, `docs/USER_GUIDE.md`, `docs/UX-COPY.md`, `docs/METRICS.md`, `docs/SUPPORT.md`, `docs/SUPPORT-TIERS.md`. Bentuk tiap file, owner, dan aturannya: `autor/docset.md`. **Skala mengubah kedalaman, bukan cakupan** — PRIBADI = satu halaman jujur per dokumen, dokumen yang tidak berlaku tetap dibuat dengan satu baris alasan (`Not applicable: no public API.`), bukan dihapus. Tiap persona mengisi dokumen yang ia miliki di fase-nya; dokumen selesai berarti heading-nya terisi, bukan file-nya ada (file kosong atau "TBD" tetap `☐`).
- **Pipeline 6 persona** (`/agents`): Satria (PM) → Athena (Architect) → Hexa (Coder) → Dina (QA/Security) → Frans (DevOps) → Vika (Writer). Tiap fase dijalankan sebagai **subagent dengan model sendiri** (Opus utk Satria; Haiku utk Vika; Athena/Hexa/Dina/Frans Sonnet dengan effort high) lewat Agent tool — persona tetap skill di repo, handoff via berkas artefak (`specs/*`, `src/*`, `docs/*`). Satu-satunya eskalasi ke Opus: setelah Dina `REJECTED` dua kali, putaran berikutnya (Hexa + Dina) memakai Opus effort high.
- **Rute**: `/agents` memilih rute terpendek (fitur baru KLIEN = 6 fase; fitur baru PRIBADI = Hexa → Dina, lalu Vika bila perubahan menyentuh perilaku yang dijelaskan dokumen proyek (user guide, API, architecture, runbook), persona lain hanya bila perlu atau diminta; bugfix = Hexa → Dina; kode lama tanpa spec = Athena (legacy mode) → Hexa → Dina; infra = Frans → Dina; upgrade dependensi/framework = Frans → Hexa → Dina; docs = Vika; epic roadmap KLIEN = Athena → Hexa → Dina → Frans → Vika, PRIBADI = Hexa → Dina, ditambah Vika dengan aturan yang sama) dan mencetaknya sebelum mulai. Kode berubah → Dina selalu ikut.
- **Jeda & commit**: berhenti untuk approval user setelah fase desain (PRIBADI: setelah Athena; KLIEN: setelah Satria dan Athena) dan di tiap fase yang tidak hijau (test merah, jumlah test turun, keputusan terbuka, Dina `REJECTED`; fase hijau lanjut sendiri dan mencetak `[PROGRES]`), pass akhir Dina atas hasil Frans/Vika, lalu commit hanya setelah user setuju. Di `main`/`master` rute bertanya branch dulu (KLIEN wajib branch); setelah commit `/agents` menawarkan push + PR (`/code-review` pada PR, tanpa merge otomatis). Push selalu minta approval (hook global).
- **CHANGELOG**: rute tanpa Vika tetap menulis baris `[Unreleased]` dari HANDOFF.
- **Hooks user-level**: `cache-guard.js`, `ask-on-git-push.js`, `changelog-on-commit.js`, `destructive-guard.js`, `gitleaks-guard.js`, `claude-resume-on-sessionstart.js`, `sven-gatekeeper.js`, `sven-telegram-notify.js`, `sven-ask.js`, `sven-ask-watchdog.js`, `sven-question.js`, `sven-question-done.js`, `pre-commit-check-on-commit.js`, dan `handover.js` ada di `hooks/` (sumber, bukan skill; fungsi tiap hook dan saklarnya ada di tabel `hooks/README.md`). Hook global `changelog-on-commit` **menolak** (deny, berlaku juga di auto mode) commit `feat`/`fix`/breaking, tanpa tipe, atau yang menyentuh Dockerfile/compose/`migrations/` tidak menyertakan `CHANGELOG.md` (di repo yang punya CHANGELOG); `SKIP_CHANGELOG=1` hanya setelah user setuju. `docs`/`test`/`chore`/`ci` dikecualikan. Push biasa (branch atau tag dengan namanya, ke `origin`, tanpa force dan tanpa hapus) jalan tanpa dialog, jadi persetujuannya diminta di chat dulu. Push lain ditulis `git push --verify ...` sebagai perintah sendiri; bentuk itulah yang ditanyakan `permissions.ask`. Hapus branch di remote cukup lewat dialog itu kalau semua commit-nya sudah ada di branch utama `origin`; kalau belum, gatekeeper meminta `/sven`. Opsi global git (`-C`, `-c`) selalu ditolak. Perintah shell yang mengubah hook aktif, `.claude/channels`, atau `.claude/settings.json` ditolak gatekeeper. Pakai tool Edit atau Write, atau `cp <file> ~/.claude/hooks/` sebagai perintah sendiri di Bash; bentuk-bentuk itulah yang ditanyakan `permissions.ask`. Hook `ask-on-git-push` dan `changelog-on-commit` dipasang sebagai matcher `Bash` **dan** `PowerShell`.
- **Scope Hexa**: entri HANDOFF Hexa membawa baris `Files:`; orchestrator membandingkan baris itu dengan `git status` sebelum dan sesudah fase — berkas yang berubah di luar daftar mengembalikan fase ke Hexa sebelum Dina. Di batch paralel, daftar file milik unit yang jadi acuan (satu mekanisme, tidak dua).
- **Checklist proyek**: `specs/CHECKLIST.md` (template `autor/checklist.md`) memegang empat tabel yang diedit di tempat: Documents (satu baris per file di document set — dokumen apa yang sudah ada, siapa owning-nya, buktinya), Acceptance (satu baris per AC; Satria menulis baris, Hexa mengisi bukti test, Dina mencentang setelah menjalankannya), UI (angka impeccable/uicheck per layar), Release (Frans mengisi; `/autor release` berhenti sebelum tag selama baris untuk skala proyek masih `☐`).
- **Handoff log**: tiap fase menambah entri ke `specs/HANDOFF.md` di proyek target; `/agents` memeriksa entri itu ada. Persona tidak pernah memanggil persona berikutnya sendiri — hanya `/agents` atau user. Tiap fase juga memperbarui dokumen progres lewat `agents/progress.md` (posisi dan tabel pipeline di `specs/ROADMAP.md`, kartu `specs/RESUME.md`, baris `[Unreleased]`, baris status README), supaya posisi proyek terbaca tanpa membaca seluruh log.
- **Roadmap mode**: untuk produk besar Satria memecahnya jadi epik — `specs/ROADMAP.md` (tabel epik, milestone, dependensi, status), satu PRD per epik di `specs/prd/<epic>.md`, dan `specs/PRD.md` jadi index produk. `/agents` mengerjakan satu epik per jalan (Satria dilewati, PRD epik sudah ada) dan memperbarui tabel pipeline epik di ROADMAP setelah tiap fase serta menandai epik `done` setelah audit terakhir; saat epik ditutup, entri HANDOFF epik itu dipindahkan ke `specs/handoff/<epic>.md` supaya `specs/HANDOFF.md` hanya memuat epik yang sedang berjalan. `/autor scan` dan `/autor status` melaporkan posisi dan pipeline itu, dan menandai DEFICIENT epik `done` yang entri HANDOFF-nya belum diarsipkan. Tanpa roadmap, `specs/PRD.md` tetap PRD penuh seperti sebelumnya.
- **Release**: `/autor release` memotong blok `[Unreleased]` jadi versi baru — bump semver dari commit sejak tag `v*` terakhir, catatan rollback wajib, tag `v<x.y.z>`, lalu push. Setiap langkah yang menulis/menag/push minta approval.
- **`CLAUDE.md` proyek**: dibuat saat scaffold (`Scale:`, stack, perintah, layout); Athena menambah bagian Conventions dari ADR. Persona membaca konvensi stack dari sana.
- **Persona**: `/satria` (PM), `/athena` (System Architect), `/hexa` (Feature Coder), `/dina` (QA + Security), `/frans` (DevOps), `/vika` (Technical Writer).
- **Sven (escalation advisor)**: persona ke-7 yang **di luar rute** — tidak ada di tabel rute, tidak di tabel pipeline ROADMAP, tidak dihitung sebagai fase. Dia dipanggil saat sebuah persona buntu dan menulis `Open: needs Sven — <pertanyaan>` di entri HANDOFF-nya; orchestrator menawarkan spawn (Opus, effort xhigh), lalu keputusannya dikembalikan ke persona yang buntu untuk diimplementasikan. Sven read-only: hanya menulis `specs/SVEN.md` dan entri HANDOFF `[CONSULT]`, tanpa `STATUS:` (bukan gate) dan tanpa menulis kode.
- **Pendukung**: `/audit` (dipakai Dina), `/ponytail` (sebelum menulis kode), `/tdd` (test-first: test yang gagal ditulis lebih dulu; checklist dijalankan Hexa, buktinya dicek Dina), `/debug` (akar masalah sebelum perbaikan: cek fix log dulu, reproduksi, hipotesis berbukti, verifikasi dengan repro awal, catat fix ke `specs/FIXES.md` dan, setelah user setuju, ke `~/.claude/fixes/FIXES.md` untuk penyebab di luar proyek; berhenti setelah 3 perbaikan gagal; dipakai Hexa di rute bugfix), `/verify` (bukti sebelum klaim selesai/lulus: perintah dijalankan setelah edit terakhir, output dibaca, baris penentunya dikutip; dipakai Hexa dan Frans sebelum entri HANDOFF, Dina sebelum `STATUS:`; diadaptasi dari obra/superpowers `verification-before-completion`, MIT), `/anti-slop` (teks), `/impeccable` (UI tanpa tampilan template AI; mockup HTML statis disetujui sebelum kode, layar baru di `/agents` lewat langkah mockup Hexa + jeda mockup; checklist dijalankan Hexa, buktinya dicek Dina), `/uicheck` (UI dirender di browser sungguhan: overflow 360px, error konsol, label input, alt gambar, house style, dan dengan `--a11y` jalur Tab serta fokus terlihat; baris `uicheck:` dan `a11y:` di HANDOFF dicek Dina), `/fool` (menguji rencana/desain sebelum dibangun: 5 mode, tidak memblokir, tidak menulis ke proyek; bisa dipakai di jeda desain `/agents`), `/rea` (target tanpa source: aplikasi terkompilasi, aplikasi Android, Electron, situs; gerbang izin, observasi terbatas, spek clean-room ke `specs/LEGACY.md`, dicek Dina; dipanggil Athena di mode legacy, bukan persona dan bukan gate).

- **Bahasa artifact**: semua artefak engineering yang ditulis skill ke proyek target (PRD, ADR, HANDOFF, ROADMAP, RESUME, docs, commit message, isi PR) dalam Bahasa Inggris; copy UI mengikuti `UI language:` proyek. Token yang bocor ke artifact (blok posisi ROADMAP, marker `UI: yes|no`, blok `[ROUTE]`, heading body PR) sudah dibersihkan. Proyek lama tidak dirombak: kalau sebuah file sudah memakai bahasa lain, ikuti bahasa file itu. Dokumen repo ini sendiri tetap Bahasa Indonesia. Gate bahasa diukur di `dina/eval.md` (tiga fixture, headless), bukan hanya ditulis — dan eval itu bisa dijalankan ulang dari repo: `dina/eval-fixture.sh` (membangun fixture), `dina/eval-run.sh` (menjalankan Dina lalu menilai), `dina/eval-verify.py` (skor per kasus). Fixture harus dibangun di luar `~/.claude/`: sandbox harness menolak tulis di sana dan persona akan mengulang sampai budget habis.
- **Smoke test `/agents` punya builder fixture**: `agents/smoke-fixture.sh` (varian `clean`, `planted`, `units`) membangun fixture yang `agents/smoke-test.md` pakai, jadi tidak perlu menulis ulang dari prosa. Sama seperti eval bahasa, bangun di luar `~/.claude/`.
- **Prinsip kerja** (dari `andrej-karpathy-skills`, MIT): think before coding (sebut asumsi, stop kalau ambigu), surgical changes (hanya ubah yang diminta, jangan perbaiki kode sebelahnya), goal-driven (sukses = terverifikasi). Prinsip lengkap ada di `/ponytail` dan global `CLAUDE.md` §1. Dua adaptasi lain: grilling di `/satria` (dari `mattpocock/skills`, MIT) dan cakupan tell UI di `/impeccable` (dari `taste-skill`, MIT); keputusan desain `/impeccable` disimpan di `specs/DESIGN.md`.

## Konvensi repo

- **Aturan pertahankan:** skill baru hanya ditambah kalau mengubah perilaku default model (proses atau selera user). Pengetahuan stack/domain tidak dijadikan skill; konvensi proyek masuk `CLAUDE.md`/ADR proyek. Skill lama ada di tag `skills-v1-full` (`git checkout skills-v1-full -- <nama>`).
- Isi repo = skill + `README.md` + `CHANGELOG.md` + `CLAUDE.md` + `global-CLAUDE.md` + `hooks/`. **Tidak ada installer/skrip otomatis** — pasang = clone, sync = git biasa. Folder `hooks/` hanya menyimpan sumber hook user-level (bukan skill, tidak dimuat Claude Code) supaya tidak hilang; pasangnya manual ke `~/.claude/hooks/`.
- **`global-CLAUDE.md`**: snapshot dari `~/.codex/AGENTS.md` (di luar repo) sebagai jejak audit. Sejak Master Rules 10.1 file itu satu-satunya salinan aturan global: Codex membacanya langsung, dan `~/.claude/CLAUDE.md` user-level mengimpornya dengan baris `@~/.codex/AGENTS.md`. Kalau file live hilang atau di-restore dari backup, salinan ini yang jadi rujukan. Perubahan pada file live harus disalin ke sini dalam commit yang sama.
- **Review focus**: ADR Athena diakhiri bagian `## Review focus` — maks 5 input yang paling mungkin lolos dari test jalur senang — dari `writing-plans` di `obra/superpowers` (MIT).
- Skill yang diambil dari repo luar ditulis ulang sampai mandiri: tidak boleh membawa perintah, sub-perintah (`/x init`), skrip, atau rujukan skill yang tidak ada di repo ini. Dulu `impeccable`, `ponytail`, dan `anti-slop` membawa perintah fiktif seperti itu.
- **Graphify** (https://github.com/Graphify-Labs/graphify) adalah alat lokal pihak ketiga, dipasang di luar repo ini (`uv tool install graphifyy` + `graphify install`, skill global di `~/.claude/skills/graphify/`). Folder `graphify/` ada di `.gitignore` supaya tidak ikut git, dan `/graphify` masuk daftar `BUILTIN` di cek 1 skill `pre-commit-check` karena perintahnya ada di mesin, bukan di repo. Athena, Hexa, dan `/autor scan` memakainya hanya bila proyek punya `graphify-out/graph.json`; tanpa itu dilewati dan tidak pernah membangun graf sendiri.
- **REA** (https://github.com/morluto/rea, MIT, npm `rea-agents`) adalah server MCP pihak ketiga, dipasang user di luar repo (`npx rea-agents setup`, lalu restart). `/rea` tidak pernah memasangnya dan tidak menyebut nama tool-nya; nama diambil dari server yang tersambung. Tanpa REA, skill memakai yang ada (browser, daftar berkas) dan menandai sisanya Unknown.

## Sebelum commit

Checklist lengkap (grep/awk otomatis + cek manual) ada di skill `pre-commit-check` (`pre-commit-check/SKILL.md`) — jalankan itu sebelum tiap commit ke repo ini, bukan di sini supaya tidak selalu termuat.

## Git Commits

- Pakai Conventional Commits: `feat:`, `fix:`, `refactor:`, `docs:`, `chore:`, `test:`
- Akhiri dengan: `Co-Authored-By: <persona-active>`
- Ganti `<persona-active>` dengan persona yang sedang bekerja (Satria/Athena/Hexa/Dina/Frans/Vika)

**Template commit:**

```text
<subject>

<body>

Co-Authored-By: [PERSONA]
```

## Pasang & sync (git biasa)

Prosedur lengkap kalau mesin itu sudah punya commit/perubahan lokal sendiri (cek diagnostik read-only, tabel keputusan overwrite/merge, cek hook aktif vs sumber repo) ada di `hooks/sync-checklist.md`.

```bash
# pasang di mesin baru, lalu restart Claude Code
git clone https://github.com/thevoidsyntax/V01D-SK11LZ.git $HOME/.claude/skills

# update dari mesin lain
git -C $HOME/.claude/skills pull --ff-only

# kirim perubahan (push lewat -C ditolak oleh hook ask-on-git-push.js sendiri, jadi cd dulu)
git -C $HOME/.claude/skills add -A
git -C $HOME/.claude/skills commit -m "update"
cd $HOME/.claude/skills && git push
```

Sekali per mesin (agar push tidak ditolak GitHub karena email privat, dan `pull` tidak diam-diam membuat merge commit kalau sudah divergen):

```bash
git -C $HOME/.claude/skills config user.name  "thevoidsyntax"
git -C $HOME/.claude/skills config user.email "323514556+thevoidsyntax@users.noreply.github.com"
git -C $HOME/.claude/skills config pull.ff only
```
