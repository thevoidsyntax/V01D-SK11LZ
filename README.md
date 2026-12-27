# V01D-SK11LZ

> Kumpulan skill untuk Claude Code — ekosistem agent untuk development yang terstruktur & efisien.

## Pasang

Claude Code otomatis membaca skill dari `~/.claude/skills`. Jadi cukup clone ke sana:

```powershell
git clone https://github.com/thevoidsyntax/V01D-SK11LZ.git $HOME\.claude\skills
```

Lalu **restart Claude Code**. Tidak ada installer — hanya clone.

> Kalau `~/.claude/skills` sudah ada tapi bukan clone repo ini, pindahkan dulu:
> `Rename-Item $HOME\.claude\skills skills.old` — lalu clone.

## Update & sync antar-mesin (git biasa)

```powershell
# ambil update terbaru
git -C $HOME\.claude\skills pull

# kirim perubahan
git -C $HOME\.claude\skills add -A
git -C $HOME\.claude\skills commit -m "update"
git -C $HOME\.claude\skills push
```

> Sekali per mesin: GitHub menolak push yang memuat email privat, jadi set email **noreply**:
>
> ```powershell
> git -C $HOME\.claude\skills config user.name  "thevoidsyntax"
> git -C $HOME\.claude\skills config user.email "323514556+thevoidsyntax@users.noreply.github.com"
> ```

## Isi (21 skill)

Tiap subfolder level atas = satu skill (berisi `SKILL.md`).

```text
/autor       Analisis proyek yang sudah ada (health check + rekomendasi)
/autor new   Mulai proyek baru (tanya UI language + skala → interrogasi requirement → PRD → mockup bila ada UI → scaffold + specs/CHECKLIST.md + document set lengkap → gerbang "project ready" → deteksi stack → rekomendasi pipeline)
/autor release  Potong versi dari CHANGELOG (bump semver, catatan, tag, push)
/agents      Jalankan pipeline 6 persona (plan → design → code → QA → deploy → docs)

Persona:
/satria   Product Manager      → specs/PRD.md
/athena   System Architect     → specs/ADR.md, specs/contracts.*
/hexa     Feature Coder        → src/*, tests/*
/dina     QA + Security        → specs/AUDIT.md + STATUS (gate)
/frans    Platform & DevOps    → Dockerfile, migrations/*, ci.yml
/vika     Technical Writer     → docs/openapi.*, CHANGELOG.md, README
/sven     Escalation Advisor   → specs/SVEN.md (off-route: dipanggil saat persona buntu)

Pendukung:
/audit       Audit repo: tool dulu, review terarah, baseline inkremental (dipakai Dina)
/ponytail    Tulis kode sesedikit mungkin: cek perlu, yang sudah ada, stdlib, native; edit harus surgical
/tdd         Test-first: tulis test yang gagal dulu, catat bukti red → green
/debug       Cari akar masalah sebelum memperbaiki: cek fix log, reproduksi, hipotesis berbukti, verifikasi dengan repro awal, catat fix; berhenti setelah 3 perbaikan gagal
/verify      Bukti sebelum klaim: jalankan perintah yang membuktikan status, baca output-nya, laporkan dengan baris penentunya (dipakai Hexa, Dina, Frans)
/anti-slop   Teks tanpa gaya AI: copy UI, dokumentasi, komentar
/impeccable  UI tanpa tampilan template AI: keputusan dari brief produk + mockup HTML statis + checklist
/uicheck     Verifikasi UI di browser sungguhan: overflow 360px, error konsol, label input, house style, jalur keyboard dan fokus
/fool        Uji rencana sebelum dibangun: 5 mode (asumsi, kontra-argumen, failure mode, red team, audit bukti)
/rea         Target tanpa source (aplikasi terkompilasi, aplikasi Android, Electron, situs): gerbang izin, observasi terbatas, spek clean-room di specs/LEGACY.md (dipanggil Athena di mode legacy)
/handover    Serah-terima sesi: tulis section baru di specs/RESUME.md supaya sesi berikutnya lanjut dari state sebenarnya
/pre-commit-check  Checklist sebelum commit ke repo skill ini (khusus V01D-SK11LZ)
```

Tiap fase menambah satu entri ke `specs/HANDOFF.md` di proyek target: input, output, keputusan, isu terbuka, fase berikutnya. Vika menyusun CHANGELOG dan README dari log itu. Tiap fase juga memperbarui dokumen progres (`agents/progress.md`): posisi dan tabel pipeline di `specs/ROADMAP.md`, kartu `specs/RESUME.md`, baris `[Unreleased]`, dan baris status README, supaya posisi proyek terbaca dalam satu layar.

Cara `/agents` berjalan:

- **Rute.** Perubahan kecil tidak melewati 6 fase. Bugfix: Hexa → Dina. Infra: Frans → Dina. Upgrade dependensi atau framework: Frans → Hexa → Dina, jumlah test tidak boleh turun. Docs: Vika. Kode lama tanpa PRD, ADR, atau tes: Athena (legacy mode) → Hexa → Dina. Fitur baru skala PRIBADI: Hexa → Dina, lalu Vika (Haiku) bila perubahan menyentuh perilaku yang dijelaskan dokumen proyek (user guide, API, architecture, runbook, bagian usage README), karena dokumen itu ditulis dari PRD sebelum kode ada; Satria, Athena, dan Frans ikut hanya bila permintaan membutuhkannya. Uji banding pemendek URL: 6 fase $6.26, rute pendek satu prompt $1.10, keduanya 29/29 pada cek hitam-kotak.
- **Model.** Satria Opus; Vika Haiku; Athena, Hexa, Dina, Frans Sonnet effort high. Opus effort high hanya untuk putaran gate setelah Dina `REJECTED` dua kali. Rute dicetak sebelum mulai dan bisa diganti ("pipeline penuh", "mulai dari Athena").
- **Jeda.** Pipeline berhenti untuk persetujuanmu setelah fase desain: proyek PRIBADI setelah Athena, proyek KLIEN setelah Satria dan setelah Athena. Bilang "tanpa jeda" untuk melewatinya. Di luar jeda desain, pipeline berhenti di fase yang tidak hijau (test merah, jumlah test turun, keputusan terbuka, Dina `REJECTED`) dan menunggu Lanjut / Revisi / Stop; fase hijau lanjut sendiri dengan baris `[PROGRES]`.
- **Pass akhir.** Kalau Frans atau Vika ikut, Dina memeriksa hasil mereka (migration, Dockerfile, CI, OpenAPI) sebelum selesai. Pengecualian: fase penutup Vika di PRIBADI yang hanya mengubah file `.md` tidak memicu pass akhir.
- **Scope Hexa.** Hexa menulis baris `Files:` di entri HANDOFF, dan orchestrator membandingkannya dengan `git status` sebelum dan sesudah fase. Berkas yang berubah di luar daftar itu mengembalikan fase ke Hexa sebelum Dina. Di batch paralel, daftar file milik unit yang jadi acuan.
- **Docker.** Frans hanya memakai Docker kalau Docker Desktop sudah menyala. Kalau mati, verifikasi ditandai "not verified" di HANDOFF.
- **Commit.** Commit diusulkan di akhir dengan `Co-Authored-By: <persona>` dan baru dijalankan setelah kamu setuju. Push selalu minta approval.
- **Branch dan PR.** Di `main`/`master`, pipeline menawarkan branch `feat|fix|chore|docs/<slug>` sebelum mulai (proyek KLIEN wajib). Setelah commit, kamu bisa memilih push + PR: isi PR dari HANDOFF dan CHANGELOG, lalu `/code-review` dijalankan pada PR. Pipeline tidak pernah merge.
- **Roadmap.** Untuk produk besar, Satria memecahnya jadi epik: `specs/ROADMAP.md` berisi tabel epik, milestone, dependensi, dan status; tiap epik punya PRD sendiri di `specs/prd/<epic>.md`; `specs/PRD.md` jadi index produk plus penunjuk epik aktif. `/agents` mengerjakan satu epik per jalan (KLIEN: Athena → Hexa → Dina → Frans → Vika; PRIBADI: Hexa → Dina, persona lain hanya bila perlu; Satria dilewati karena PRD epik sudah ada), dan memperbarui tabel pipeline epik di roadmap setelah tiap fase serta menandai epik `done` setelah audit terakhir. Saat epik ditutup, entri HANDOFF epik itu pindah ke `specs/handoff/<epic>.md`, jadi `specs/HANDOFF.md` tidak membengkak tanpa batas. `/autor scan` dan `/autor status` melaporkan posisi dan pipeline itu.

Saat scaffold, `/autor new` membuat `CLAUDE.md` proyek (skala, stack, perintah, layout). Athena menambahkan konvensi dari ADR ke file itu, dan persona membaca konvensi stack dari sana.

## Document set

Setiap proyek baru — PRIBADI maupun KLIEN — mendapat document set lengkap: PRD, roadmap, checklist, ADR, design, glossary, README, CHANGELOG, dan `docs/` (architecture, API, testing, deployment, CI, contributing, runbook, security, backup/DR, user guide, UX copy, metrics, support, support tiers). Bentuk tiap file dan owner-nya ada di `autor/docset.md`.

- **Skala mengubah kedalaman, bukan cakupan.** PRIBADI = satu halaman jujur per dokumen; dokumen yang tidak berlaku (CLI tanpa API) tetap dibuat dengan satu baris alasan (`Not applicable: no public API.`), bukan dihapus.
- **Dokumen selesai berarti isinya ada.** File yang ada tapi kosong atau berisi "TBD" tetap `☐` di `specs/CHECKLIST.md`; tabel Documents mencantumkan tiap file dalam set, jadi file di disk yang tidak ada barisnya (atau sebaliknya) adalah defect.
- **Satu dokumen, satu pemilik.** Satria mengisi roadmap, metrics, support tiers; Athena ADR, architecture, API, glossary; Hexa UX copy; Dina testing dan security; Frans deployment, CI, runbook, backup/DR; Vika user guide, contributing, support, OpenAPI.
- **Interogasi lebih dalam.** Tahap PRD adalah percakapan: satu pertanyaan per giliran, dengan jawaban yang direkomendasikan, sampai cabang pengguna, masalah, scope, non-goal, metrik, data, integrasi, auth, kasus tepi, constraint, NFR, dan risiko tertutup — atau ditulis ke **Risks** kalau owner tidak menjawab.

## Bahasa

Semua artifact engineering ditulis dalam Bahasa Inggris: kode (identifier, komentar, nama file, kolom DB, enum, field API), PRD, ADR, HANDOFF, ROADMAP, RESUME, docs, commit message, dan isi PR. Copy UI mengikuti bahasa produk (`UI language:` di `CLAUDE.md` proyek); jawaban chat mengikuti bahasa user. Proyek lama tidak dirombak — kalau sebuah file sudah memakai bahasa lain, ikuti bahasa file itu.

Gate bahasa diukur, bukan hanya ditulis: `dina/eval.md` menjalankan Dina sendiri (bukan pipeline penuh) pada tiga fixture — paragraf prosa non-Inggris di `specs/*.md` harus ditolak, ejaan lama `UI: tidak` harus diterima, dan `specs/GLOSSARY.md` dengan istilah non-Inggris tidak boleh kena. Eval itu bisa dijalankan ulang dari repo: `dina/eval-fixture.sh` membangun fixture, `dina/eval-run.sh` menjalankan Dina lalu menilai laporannya, `dina/eval-verify.py` memberi verdict per kasus. Smoke test `/agents` punya builder-nya sendiri: `agents/smoke-fixture.sh` (varian `clean`, `planted`, `units`). Bangun fixture di luar `~/.claude/` — sandbox harness menolak tulis di sana.

## Prinsip kerja

Tiga prinsip yang menutup kebiasaan bawaan model, diturunkan dari [andrej-karpathy-skills](https://github.com/multica-ai/andrej-karpathy-skills):

- **Think before coding** — sebut asumsi, tawarkan interpretasi lain kalau ambigu, stop kalau tidak jelas (`/ponytail`).
- **Surgical changes** — hanya ubah yang diminta; jangan perbaiki kode sebelahnya, jangan refactor yang tidak rusak, ikut style yang ada (`/ponytail`).
- **Goal-driven** — sukses = terverifikasi; tulis langkah lalu cek dengan command (`/tdd`, gate pipeline).

Dua ide lain diadaptasi dari repo luar dan ditulis ulang: wawancara satu pertanyaan per giliran di `/satria` (`grilling`, [mattpocock/skills](https://github.com/mattpocock/skills), MIT) dan daftar tell UI di `/impeccable` (`taste-skill`, [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill), MIT).

`global-CLAUDE.md` di repo ini adalah snapshot dari `~/.codex/AGENTS.md` (isi Master Rules, versi 10.1) sebagai jejak audit. Sejak 10.1 file itu satu-satunya salinan aturan global untuk Claude Code dan Codex: Codex membacanya langsung, dan `~/.claude/CLAUDE.md` mengimpornya dengan baris `@~/.codex/AGENTS.md`. File aslinya tinggal di luar repo, jadi kalau hilang atau di-restore dari backup, salinan ini yang jadi rujukan.

Kredit tambahan: bagian `## Review focus` di ADR Athena berasal dari `writing-plans` di [obra/superpowers](https://github.com/obra/superpowers) (MIT).

## Hooks user-level

Folder `hooks/` menyimpan hook Claude Code user-level yang berjalan di luar skill (penjaga cache, push, commit, perintah destruktif, secret, dan gatekeeper Sven, plus snapshot serah-terima). Tabel lengkap dan saklarnya ada di `hooks/README.md`. Bukan skill dan tidak dimuat otomatis — pasangnya manual ke `~/.claude/hooks/`, caranya di `hooks/README.md`.

### Kenapa hanya 18

Sebuah skill hanya dipertahankan kalau mengubah perilaku default model:

- **proses**: urutan persona, gate, kapan berhenti;
- **selera**: kode minimal, teks dan UI yang tidak berbau AI;
- **kemampuan yang tidak dimiliki model**: `/uicheck` menjalankan browser sungguhan, yang tidak bisa dilakukan model hanya dengan membaca markup.

Pengetahuan stack, security, testing, dan git sudah dikuasai model. Yang belum dikuasai adalah kebiasaannya: disiplin test-first, kode minimal, dan keputusan UI yang tidak berbau AI. Konvensi proyek ditaruh di `CLAUDE.md` dan ADR proyek itu sendiri. Pada 2026-10-21 repo dipangkas dari 139 skill: 73 belum pernah dipanggil, dan daftar skill yang terpotong membuat ~60 skill tampil tanpa deskripsi.

`/uicheck` menambah satu skill pada 2026-10-27, setelah pengukuran: `/impeccable` meminta halaman "bekerja di 360px tanpa scroll horizontal", dan itu fakta tentang render, bukan tentang markup. Pada 2026-10-28 flag `--taste` menambah pengukuran house style di render yang sama (type scale, eyebrow, hairline, gradient), jadi keputusan seleranya pun bisa diukur, bukan hanya diklaim.

Semua skill lama ada di tag `skills-v1-full`. Untuk memulihkan satu skill:

```powershell
git -C $HOME\.claude\skills checkout skills-v1-full -- react-pro
```
