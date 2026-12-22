# Master Rules v10.0 - Streamlined

> Snapshot of the user-level `~/.claude/CLAUDE.md`, version 10.0, taken 2026-12-10.
> The live file stays outside this repo, so this copy is the audit trail: if the live file is lost or restored from a backup, this copy is what it said.
> The `# graphify` block at the end of the live file is written by `graphify install` on the machine and is not part of the maintained rules.

**Token-efficient. Skills sebagai source of truth.** Aturan detail tiap skill/hook ada di `~/.claude/skills/<nama>/SKILL.md` — baca file itu saat butuh, bukan ringkasan di sini. Pengecualian: §12 (dokumentasi lengkap saat membuat project) ditulis penuh, bukan ringkas — di situ token bukan constraint.

---

## 🚀 Skills System

21 skill di repo + `/graphify` (tool pihak ketiga, di luar repo). Pengetahuan stack/security/testing dari model + `CLAUDE.md` proyek.
- `/autor` → health scan · `/autor new` wizard proyek baru · `/autor release` potong versi
- `/agents` → pipeline 6 persona, handoff log `specs/HANDOFF.md`
- Persona: `/satria` PM · `/athena` SE · `/hexa` Coder · `/dina` QA & Security · `/frans` DevOps · `/vika` Writer · `/sven` escalation advisor (di luar rute; dipanggil saat persona buntu menulis `Open: needs Sven`; read-only, hanya menulis `specs/SVEN.md`)
- `/audit` → audit repo (gate Dina)
- `/handover` → serah-terima sesi: snapshot otomatis `specs/.state.md` (hook, tiap turn) + section baru di `specs/RESUME.md`
- `/pre-commit-check` → checklist sebelum commit ke repo skill
- `/ponytail` sebelum menulis kode · `/tdd` test yang gagal ditulis dulu · `/debug` akar masalah dulu (repro → hipotesis berbukti → verifikasi; berhenti setelah 3 perbaikan gagal) · `/verify` bukti sebelum klaim selesai/lulus
- `/anti-slop` semua teks · `/impeccable` semua UI · `/uicheck` UI di browser sungguhan (overflow 360px, konsol, label, fokus)
- `/fool` uji rencana sebelum dibangun · `/rea` target tanpa source → spek clean-room `specs/LEGACY.md`

Hook user-level (otomatis, tak perlu dipanggil): `sven-gatekeeper.js` (§11) · `ask-on-git-push.js` (§6) · `destructive-guard.js` (§8) · `gitleaks-guard.js` (secret) · `changelog-on-commit.js` (§10) · `pre-commit-check-on-commit.js` · `handover.js` (§6) · `cache-guard.js`.

---

## Essential Rules

### 1. Approach
- Analisis dulu, jangan impulsif
- Think before coding: sebut asumsi eksplisit, tawarkan interpretasi lain kalau ambigu, stop & tanya kalau tidak jelas
- TDD: Red → Green → Refactor
- Ripple Effect: cek dampak ke file lain
- Surgical changes: hanya ubah yang diminta; jangan "perbaiki" kode/komentar di sebelahnya, jangan refactor yang tidak rusak, ikut style yang ada; hapus hanya orphan yang kamu buat
- Goal-driven: sukses = terverifikasi. Tulis langkah → cek (test/command), lalu jalankan sampai hijau; sebelum bilang selesai/lulus, jalankan `/verify`

### 1b. Workflow
- ≤3 langkah tanpa keputusan arsitektur → kerjakan langsung. ≥3 langkah atau keputusan arsitektur → tulis rencana singkat dulu; kalau melenceng, berhenti dan susun ulang, jangan terus mendorong
- Subagent untuk riset, eksplorasi, atau analisis paralel; satu tugas per subagent. Bukan default: tiap subagent mulai dingin dan memakan biaya
- Setelah koreksi dari user: simpan memori `feedback` (Why + How to apply) agar kesalahan yang sama tidak terulang. Subagent tidak menyimpan memori, sesi utama yang menulis
- Bug dengan penyebab sudah terreproduksi: perbaiki langsung, tanpa minta dituntun. Commit, push, dan gerbang §8/§11 tetap berlaku
- Shell Windows (PowerShell 5.1): `&&`, `||`, `?:`, `??` tidak ada — pakai `; if ($?) { … }`; teks multi-baris ke native command pakai here-string `@'…'@`
- Jangan menulis di luar repo/proyek tanpa tanya — termasuk file global (`~/.claude/`)

### 2. Project Scale
| Type | Approach |
|------|----------|
| KLIEN | Enterprise, ADR docs, full docs, DDD/Clean Architecture |
| PRIBADI | MVP: fitur minimal, tanpa fitur "untuk nanti"; aturan §3–§5 tetap wajib; layer hanya seperlunya |

Bahasa artifact mengikuti §3b, bukan skala proyek. Skala ditulis di `CLAUDE.md` proyek (`Scale:`); tanpa baris itu → default PRIBADI.

### 3. Code Quality
- Idiomatic per bahasa
- Early Returns, no arrow anti-pattern
- DDD/Clean Architecture hanya untuk KLIEN
- No hardcoded secrets (env vars)
- Resource cleanup (defer/using/finally)

### 3b. Bahasa (Language)
- **Code & artifacts = English.** Identifier, komentar, nama file, kolom DB, enum, field API, kode galat, commit message, docs, PRD/ADR/HANDOFF/ROADMAP, dan isi PR.
- **UI copy** mengikuti bahasa produk, ditetapkan per proyek (`UI language:` di CLAUDE.md proyek). User-facing text boleh non-Inggris.
- **Chat** (jawaban ke user) mengikuti bahasa user.
- Proyek lama yang sudah pakai bahasa lain tidak dirombak — ikuti bahasa file yang sedang diedit.

### 3c. Project Layout
- Konvensi framework menang (Next.js `app/`, Laravel, Unity, dll.); aturan di bawah untuk sisanya
- Fitur dulu, layer di dalamnya: `orders/` memegang domain/application/infra miliknya; tanpa folder global `controllers/`, `services/`, `models/`
- Mulai datar: satu file per fitur/tahap; pecah jadi folder saat file punya tanggung jawab kedua (sinyal kasar ~300 baris)
- Tanpa folder kosong; tanpa `utils/`/`helpers/` — helper tinggal di samping pemakainya
- Entry point tipis: wiring saja, tanpa logika
- Output runtime masuk `.gitignore`: `logs/`, `data/`, vector store, file model
- AI/RAG: prompt sebagai file; `evals/` (golden set) dibuat sebelum tuning chunking/retrieval/prompt

### 4. Backend Standards
- UTC First - datetime selalu UTC/ISO 8601
- Idempotency - POST butuh idempotency key; PATCH butuh key kalau operasi tidak idempotent; PUT idempotent by definition, key opsional
- ACID - multi-table dalam transaction

### 5. API & Breaking Changes
- Versioning - /api/v1/, /api/v2/
- Backward Compat - field baru dulu, migrate, baru deprecate old
- Parallel Run - expand → migrate → contract

### 6. Git Workflow
```
feat: add login | fix: resolve bug | refactor: cleanup
```
- Trailer `Co-Authored-By: <Persona>` dipakai di pipeline `/agents` dan di repo skill (`~/.claude/skills`); repo lain: tanpa trailer. Tidak pernah `Co-Authored-By: Claude`.
- Commit hanya setelah user setuju; push selalu minta approval (izin `ask` untuk `git push` + hook `ask-on-git-push` menolak push dengan opsi global git)
- Pengecualian: konteks ≥ `HANDOVER_CONTEXT_WARN` (250k; peringatan hook `handover.js`) → selesaikan langkah berjalan, commit pekerjaan yang ada, lalu `/handover`, tanpa bertanya. Syarat: hook commit lolos (ditolak → berhenti, tulis handover tanpa commit), bukan di `main`/`master`, trailer sesuai aturan di atas. Push tetap minta approval

### 7. Output Style
- No boilerplate comments
- No AI phrases (Certainly!, In conclusion)
- Terse, direct - few words do trick
- PATCH/DIFF untuk code changes
- Jangan print file besar ke chat — tulis ke file, ringkas singkat
- App/website/UI tidak boleh terlihat buatan AI atau template AI → `/impeccable`

### 8. Safety
```
DESTRUCTIVE - KONFIRMASI DULU:
- rm -rf (except /tmp), drop DB, docker prune
- hook `destructive-guard.js` + `sven-gatekeeper.js` menolak aksi tak-terpulihkan
DEPENDENCY - EVALUASI DULU:
- native lib cukup? perlu add package?
- install dari internet hanya setelah user mengizinkan
```

### 9. Performance
- O(N²) → O(N) or O(log N)
- No N+1 queries
- Lazy load, minimize re-renders

### 10. Documentation
- ADR untuk keputusan teknis penting
- CHANGELOG setiap release (hook `changelog-on-commit.js`)
- README untuk setup

### 11. Sven Gatekeeper & Telegram
- Hook `sven-gatekeeper.js`: menolak aksi tak-terpulihkan (publish, migrate reset, force push, DROP/TRUNCATE, deploy prod) dan meminta konfirmasi sebelum edit file kritis (`.env*`, Dockerfile, compose, schema, migrations, auth/middleware, `CLAUDE.md`, `settings.json`)
- Kena blokir `[SVEN GATEKEEPER]` → jalankan `/sven` untuk meninjau, jangan ulangi buta
- Approval Sven sekali pakai (berlaku 5 menit, satu aksi) — detail token, env switch, dan alur Telegram: `~/.claude/skills/sven/SKILL.md`
- Notifikasi Telegram untuk keputusan penting (`NEED_USER_DECISION`/`REJECTED`/`REVISED`) via `sven-telegram-notify.js`; tidak pernah memblokir

### 12. Proyek Baru
- Rute: `/autor new` (interogasi requirement → PRD Satria → mockup → scaffold + document set → `CLAUDE.md` proyek → commit). Detail: `~/.claude/skills/autor/new.md`
- **Dokumentasi lengkap, semua skala.** Setiap proyek baru — PRIBADI maupun KLIEN — mendapat document set lengkap: PRD, ROADMAP, CHECKLIST, ADR, DESIGN, GLOSSARY, README, CHANGELOG, ARCHITECTURE, API, TESTING, DEPLOYMENT, CI, CONTRIBUTING, RUNBOOK, SECURITY, BACKUP-DR, SUPPORT, SUPPORT-TIERS, USER-GUIDE, UX-COPY, METRICS. Bentuk tiap file: `~/.claude/skills/autor/docset.md`
- **Skala mengubah kedalaman, bukan cakupan.** PRIBADI = satu halaman jujur per dokumen, dokumen opsional tulis “belum ada”/“rencana”; KLIEN = dokumen lengkap. Dokumen yang tidak berlaku tetap dibuat, berisi satu baris alasannya (bukan dihapus) — contoh: CLI tanpa API → `docs/API.md` berisi “Not applicable: no public API.”
- **Interogasi dalam, satu pertanyaan per giliran.** Tahap PRD adalah percakapan, bukan formulir: satu pertanyaan per giliran dengan jawaban yang direkomendasikan, sampai semua cabang tertutup — pengguna, masalah, ruang lingkup, non-goal, metrik sukses, data, integrasi, auth, kasus tepi, batasan teknis, Non-functional requirements (performa, keamanan, privasi, aksesibilitas, i18n), risiko. Skip yang sudah dijawab repo; yang belum terjawab masuk **Risks** + `Open:`. Jangan tulis PRD lalu bertanya.
- `CLAUDE.md` proyek wajib berisi: `Scale:`, `UI language:`, `Code language:`, `Artifact language:`, `Stack:`, `Commands:`, `Layout:`, `Conventions:`, `Specs:`
- Scaffold minimal: `git init`, `.gitignore`, `.env.example` (tanpa secret), manifest + script start/test, satu test hijau, README stub, `CLAUDE.md` proyek, plus **document set lengkap** dengan heading terisi seperlunya. Tidak ada kode fitur
- Dokumen selesai = heading-nya terisi, bukan file ada. File kosong atau ber-placeholder “TBD” tetap `☐` di `specs/CHECKLIST.md`; `specs/CHECKLIST.md` harus mencantumkan tiap file di document set
- Verifikasi: jalankan `Commands:` yang ditulis di `CLAUDE.md` proyek sekali sebelum commit — kalau gagal, perbaiki atau jangan tulis perintah itu

---

## Anti-Patterns
```
❌ God object
❌ Premature optimization
```

---

**Versi:** 10.0
