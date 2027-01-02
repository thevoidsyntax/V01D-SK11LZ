# Hooks user-level

Hook Claude Code untuk user-level (`~/.claude/hooks/`). Repo ini menyimpan sumbernya supaya tidak hilang; masih tidak ada installer. Pasang manual.

| Hook | Event | Fungsi |
|---|---|---|
| `cache-guard.js` | `UserPromptSubmit` | Menandai prompt sebagai cache miss ketika konteks besar atau model berganti, supaya biayanya tidak disamarkan sebagai prompt murah |
| `ask-on-git-push.js` | `PreToolUse` (Bash\|PowerShell) | Meloloskan push biasa tanpa dialog: branch atau tag dengan namanya, ke `origin`, tanpa force dan tanpa hapus. Push lain ditolak sampai ditulis `git push --verify ...`, yaitu bentuk yang ditanyakan `permissions.ask`. `--verify` adalah bawaan git, jadi tidak mengubah apa pun. Opsi global (`-C`, `-c`, `--git-dir`) selalu ditolak |
| `changelog-on-commit.js` | `PreToolUse` (Bash\|PowerShell) | Menolak commit `feat`/`fix`/breaking tanpa `CHANGELOG.md`, dan commit yang menyentuh Dockerfile, compose, atau `migrations/` |
| `pre-commit-check-on-commit.js` | `PreToolUse` (Bash\|PowerShell) | Sebelum `git commit` di repo skill ini (`~/.claude/skills`, atau `PRECOMMIT_CHECK_ROOT`), menjalankan blok bash di `pre-commit-check/SKILL.md` dari root repo. Commit ditolak kalau blok itu mencetak apa pun selain baris `warning:`, berhenti karena error, atau belum selesai dalam 180 detik (`PRECOMMIT_CHECK_TIMEOUT`, dalam detik). Fail-open hanya kalau bash tidak ada atau SKILL.md tidak punya blok. Lepas dengan `PRECOMMIT_CHECK=off` di perintah commit atau di env |
| `destructive-guard.js` | `PreToolUse` (Bash\|PowerShell) | Minta konfirmasi untuk `git reset --hard`, `git clean -f`, `git branch -D`, `git checkout --`/`git restore` yang membuang perubahan worktree, `gh repo delete`, `rm -rf`, dan setara PowerShell-nya (`Remove-Item`/`ri`/`rd`/... `-Recurse -Force`); menolak kalau dibungkus opsi global git (`-C`, `-c`, ...) yang bisa diam-diam mengganti target |
| `gitleaks-guard.js` | `PreToolUse` (Bash\|PowerShell) | Menjalankan `gitleaks protect --staged` dari root repo sebelum `git commit` dan menolak commit kalau ketemu secret. Hook jalan sebelum perintahnya, jadi `git add` atau `commit -a` di perintah yang sama diulang dulu pada salinan indeks di folder sementara, lalu salinan itu yang dipindai; repo tidak berubah. Commit yang foldernya hanya ditulis lewat variabel (`cd "$REPO"`) ditolak dengan permintaan menulis path-nya. Fail-open kalau gitleaks tidak terpasang atau errornya bukan temuan leak |
| `claude-resume-on-sessionstart.js` | `SessionStart` (matcher `compact`) | Setelah context di-compact, kasih tahu sesi baru file resume mana yang harus diupdate: `specs/RESUME.md` kalau proyek pakai konvensi pipeline `/agents`, kalau tidak `RESUME.md` di root proyek |
| `sven-gatekeeper.js` | `PreToolUse` (Bash\|PowerShell\|Write\|Edit\|MultiEdit\|AskUserQuestion) | Menolak aksi tak-terpulihkan yang belum ditangani hook lain (`npm publish`, `docker compose down -v`, `prisma migrate reset`, force push, hapus branch di remote yang belum di-merge, `vercel --prod`, `railway up`, DROP/TRUNCATE), bertanya sebelum edit file kritis (`.env*`, Dockerfile, compose, schema, migrations, auth/middleware, `CLAUDE.md`, `AGENTS.md`, `settings.json`), dan membingkai `AskUserQuestion` sebagai Sven. Tulisan lewat shell ke file kritis juga ditanya: `cp`, `mv`, `tee`, `>`, `Set-Content`, `sed -i`, dan kode sebaris (`python -c`, `node -e`, heredoc, `[IO.File]::WriteAllText`). Perintah shell yang mengubah penjaganya sendiri ditolak: isi `.claude/hooks` dan `.claude/channels`, `.claude/settings.json`, `.claude/settings.local.json`, dan token persetujuan. Yang tetap bisa adalah bentuk yang ditanyakan `permissions.ask`: tool Edit atau Write, atau `cp <file> ~/.claude/hooks/` dan `rm -rf <file>` sebagai perintah sendiri di Bash. Mode `SVEN_ASK_MODE`: `telegram` (bawaan) mengirim pertanyaan tunggal, satu pilihan, 2-4 opsi ke Telegram sebagai tombol lewat `sven-ask.js` lalu menunggu tap (default 120 detik, `SVEN_ASK_WAIT=0` mematikan): tap atau balasan teks menolak panggilan dengan jawabannya sebagai alasan (alasannya menyebut pertanyaan, header, dan semua opsi), supaya model lanjut dari jawaban itu. Mode `chat` menampilkan pertanyaannya di chat lebih dulu tanpa menolak panggilan, lalu watchdog (`sven-ask-watchdog.js`) menaikkan ke Telegram bila chat tidak dijawab dalam `SVEN_ASK_WAIT` detik. Tanpa jawaban, bot tak aktif, atau pertanyaan tak memenuhi syarat, pertanyaan tampil di terminal seperti biasa. Pemblokiran dilepas per aksi lewat token `.sven-approved.json` (SHA-256 sesi + tool + target + isi, 5 menit, sekali pakai) |
| `sven-ask-watchdog.js` | dipanggil gatekeeper di mode `chat` (bukan event hook) | Menunggu `SVEN_ASK_WAIT` milidetik, lalu mengirim pertanyaan ke Telegram sebagai tombol lewat `sven-ask.js` bila chat belum menjawab, dan menulis jawabannya ke berkas record. Dijalankan terpisah (detached) dari gatekeeper, jadi tidak menahan sesi |
| `sven-question.js` | dipakai gatekeeper, watchdog, dan `sven-question-done.js` (bukan event hook) | Berkas record satu per pertanyaan di `~/.claude/hooks/.sven-chat/`: teks pertanyaan, header, opsi, dan jawaban (chat atau Telegram). Kunci record diturunkan dari id sesi + teks pertanyaan |
| `sven-question-done.js` | `PostToolUse` (AskUserQuestion) | Setelah dialog chat selesai, menandai record sebagai terjawab di chat. Kalau ada jawaban Telegram yang masuk saat dialog terbuka, jawaban itu diserahkan ke model sebagai context, karena dialog itu milik CLI dan hook tidak bisa menutupnya |
| `sven-telegram-notify.js` | dipanggil gatekeeper dan skill `/sven` (bukan event hook) | Kirim keputusan ke Telegram lewat Bot API: token bot daemon dari `~/.h3x4-core/.env` (satu bot untuk notifikasi dan pertanyaan `sven-ask`), chat id dari `ADMIN_TELEGRAM_ID` di `.env` yang sama (cadangan: `access.json` plugin resmi); hanya `REJECTED`/`REVISED`/`NEED_USER_DECISION`, dedupe 5 menit, timeout 5 detik, selalu exit 0, kegagalan masuk `~/.claude/logs/sven-decisions.log` |
| `sven-ask.js` | dipanggil skill `/sven` untuk `NEED_USER_DECISION` (bukan event hook) | Tanya user lewat Telegram dengan tombol pilihan, lalu tunggu jawabannya. Daemon h3x4 satu-satunya poller: saat tombol ditekan atau pesan dibalas, ia menulis `<id>.answer.json` ke `~/.claude/hooks/.sven-pending/`, dan hook membacanya. Mencetak satu baris JSON (`button`, `text`, `timeout`, `unavailable`, `invalid`), selalu exit 0; daemon mati atau pesan gagal terkirim → `unavailable`, tanya di terminal. Token bot dibaca dari `.env` daemon (`~/.h3x4-core/.env`), bukan dari plugin Telegram: plugin memakai bot lain, dan tap tombol hanya diterima daemon di botnya sendiri |
| `handover.js` | `Stop`, `SessionStart`, `UserPromptSubmit` | `Stop` menulis snapshot `specs/.state.md` tiap turn (branch, git status, fase dan Next terakhir dari HANDOFF, atau rujukan ke langkah pertama `RESUME.md` kalau file itu lebih baru, hasil test terakhir, ukuran context); `SessionStart` mencetaknya supaya sesi baru langsung punya arah; `UserPromptSubmit` memberi satu baris peringatan saat context lewat ambang `HANDOVER_CONTEXT_WARN` (bawaan kode 150k token; 250k di mesin ini lewat `env` di `settings.json`). `Stop` juga memblokir sekali per sesi saat context lewat ambang itu, supaya Claude commit dan menjalankan `/handover` (§6 CLAUDE.md global; penanda `~/.claude/state/.forced-<session_id>`; saklar `HANDOVER_FORCE=off`). Dipakai skill `/handover`. Tanpa `specs/`, snapshot ditulis ke `~/.claude/state/<repo>.md`. Snapshot ditulis ke repo tempat sesi dimulai (dicatat saat `SessionStart` pertama di `~/.claude/state/.cwd-<session_id>`), bukan ke repo cwd saat itu, karena di situlah `SessionStart` berikutnya membacanya |

Saklar: `SVEN_ADVISOR=off` mematikan gatekeeper, `SVEN_GATEKEEPER=dryrun` hanya mencatat ke `~/.claude/logs/sven-gatekeeper.log`, `SVEN_LOG_MAX_AGE_DAYS` umur maksimum baris log itu dalam hari (bawaan 14; baris tanpa timestamp terbaca tetap disimpan), `SVEN_TELEGRAM=off` mematikan notifikasi, `SVEN_ASK_MODE=chat|telegram` memilih mode pertanyaan (bawaan `telegram`), `SVEN_ASK_WAIT` lama tunggu dalam detik (bawaan 120), `SVEN_ASK_TIMEOUT` lama tombol Telegram menunggu tap (bawaan 300 detik), `SVEN_CHAT_DIR` lokasi berkas record (bawaan `~/.claude/hooks/.sven-chat/`).

## Pasang manual

Salin semua `*.js` sekaligus ke `~/.claude/hooks/`, lalu daftarkan di `~/.claude/settings.json`. Jangan hanya sebagian: lima hook memuat `destructive-guard.js` atau `ask-on-git-push.js`, dan penjaga yang gagal memuatnya menahan setiap perintah.

```json
{
  "permissions": {
    "ask": ["Bash(git push --verify *)", "PowerShell(git push --verify *)"]
  },
  "hooks": {
    "UserPromptSubmit": [{ "hooks": [{ "type": "command", "command": "node ~/.claude/hooks/cache-guard.js" }] }],
    "PreToolUse": [
      { "matcher": "Bash|PowerShell", "hooks": [
        { "type": "command", "command": "node ~/.claude/hooks/ask-on-git-push.js", "onFailure": "block" },
        { "type": "command", "command": "node ~/.claude/hooks/changelog-on-commit.js" },
        { "type": "command", "command": "node ~/.claude/hooks/pre-commit-check-on-commit.js" },
        { "type": "command", "command": "node ~/.claude/hooks/destructive-guard.js", "onFailure": "block" },
        { "type": "command", "command": "node ~/.claude/hooks/gitleaks-guard.js", "onFailure": "block" }
      ]}
    ],
    "SessionStart": [
      { "matcher": "compact", "hooks": [
        { "type": "command", "command": "node ~/.claude/hooks/claude-resume-on-sessionstart.js" }
      ]},
      { "hooks": [{ "type": "command", "command": "node ~/.claude/hooks/handover.js" }] }
    ],
    "Stop": [{ "hooks": [{ "type": "command", "command": "node ~/.claude/hooks/handover.js" }] }]
  }
}
```

Blok `permissions.ask` wajib: aturan itulah yang menanyakan push paksa, penghapusan branch, dan push ke remote lain di semua mode. Kalau `settings.json` masih memuat `Bash(git push *)` dan `PowerShell(git push *)`, salin hook-nya dulu, baru ganti keduanya. Dengan hook lama dan aturan baru, push paksa hanya dijaga oleh pertanyaan dari hook itu sendiri.

Kalau gatekeeper sudah terpasang, Claude hanya bisa menyalin hook dengan satu `cp` sebagai perintah sendiri di Bash:

```bash
cp ~/.claude/skills/hooks/*.js ~/.claude/hooks/
```

Yang menanyakan `cp` itu adalah aturan `Bash(cp * ~/.claude/hooks/*)` di `settings.reference.json`. Pasang aturannya dulu, baru salin. Tanpa aturan itu, `cp` tadi jalan tanpa dialog di VS Code dengan mode bypass.

Hapus branch di remote (`--delete`, `-d`, atau `:nama`) dinilai `sven-gatekeeper.js` dengan menanyai `origin`. Kalau semua commit branch itu sudah ada di branch utama `origin`, yang tersisa hanya dialog untuk `git push --verify origin --delete <nama>`. Selain itu penghapusannya ditolak sampai ditinjau `/sven`, dan alasannya disebut: ada commit yang belum di `main`, branch itu branch utama, namanya tidak ada di `origin`, atau clone ini perlu `git fetch origin` dulu.

`cache-guard.js` menulis penanda di `~/.claude/hooks/cache-guard.d/`. Lokasi itu bisa diganti lewat env `CACHE_GUARD_DIR`.

`gitleaks-guard.js` butuh binary [gitleaks](https://github.com/gitleaks/gitleaks) terpasang (mis. `winget install --id Gitleaks.Gitleaks`); tanpa itu hook fail-open (tidak memblokir commit apa pun).

`destructive-guard.js` adalah lapisan "ask" lunak (auto mode menentukan sendiri). Konfirmasi manusia yang sesungguhnya datang dari `permissions.ask` di `settings.json` untuk ejaan literal yang umum (`Bash(git reset --hard*)`, `Bash(rm -rf *)`, `PowerShell(Remove-Item * -Recurse -Force*)`, dst).

Empat penjaga, yaitu `ask-on-git-push.js`, `destructive-guard.js`, `gitleaks-guard.js`, dan `sven-gatekeeper.js`, didaftarkan dengan `"onFailure": "block"` (Claude Code v2.1.295 ke atas). Tanpa itu, penjaga yang filenya hilang, crash, atau lewat batas waktu (bawaan 600 detik) meloloskan perintahnya. Hook lain sengaja tidak memakainya, karena kegagalannya tidak boleh menghentikan kerja. `gitleaks-guard.js` tetap meloloskan commit kalau binary gitleaks tidak ada: hook itu selesai normal, jadi tidak dihitung gagal.

Akibatnya, `sven-gatekeeper.js` yang rusak menahan semua `Bash`, `PowerShell`, `Write`, `Edit`, dan `AskUserQuestion`, jadi Claude tidak bisa memperbaikinya sendiri. Perbaiki dari terminal biasa: salin ulang hook itu dari `~/.claude/skills/hooks/` beserta file yang ia `require` (`destructive-guard.js`, `ask-on-git-push.js`, `sven-question.js`). Jalan darurat: `"disableAllHooks": true` di `~/.claude/settings.json`, yang mematikan semua hook sampai baris itu dihapus.

`settings.json` sendiri bukan bagian repo ini (konfigurasi user-level per mesin). `settings.reference.json` di folder ini berisi fragmen `permissions.deny`, `permissions.ask`, dan `hooks.PreToolUse` yang perlu di-merge manual ke `settings.json` di mesin baru setelah pull/clone, plus langkah-langkahnya.

`permissions.deny` adalah lapisan defense-in-depth terpisah dari hook-hook di atas: menolak `Read` pada `.env*` (kecuali `.env.example`, sengaja tidak masuk daftar), `.credentials.json`, `*.pem`, `*.key`, `*.pfx`, `secrets/**`, `GitHub CLI/hosts.yml`, dan `.docker/config.json` di mana pun lokasinya, berlaku lebih dulu daripada `allow`/`ask`/`defaultMode` dan tidak bisa dilewati. Ini hanya menutup jalur baca file lewat tool bawaan Claude Code (`Read`, dan `Bash` input-redirect `< .env` sejak Claude Code v2.1.257) — `Bash(cat .env)` dkk. tetap tidak ditutup karena deny rule untuk `Bash` cuma cocok teks literal, bukan batas keamanan sungguhan (lihat dokumentasi Claude Code sendiri).

`skill-usage.py` **bukan hook**: laporan pemakaian skill dari transkrip (`python -I skill-usage.py [--days 30] [--all] [--out FILE]`). Menghitung panggilan tool `Skill` dan perintah `/x` yang diketik, di sesi utama dan subagen. Skill terpasang yang tidak pernah dipakai tampil paling atas; itu bahan keputusan memangkas skill. `--all` ikut menghitung nama yang bukan skill terpasang (perintah bawaan, skill yang sudah dihapus).

## Batas yang diketahui

`ask-on-git-push.js` membaca perintah untuk enam hook. Yang tidak terlihat olehnya:

- perintah di dalam backtick bash, dan `$( )` di isi heredoc atau di here-string;
- kode yang dialirkan ke shell, seperti `cat <<EOF | bash`;
- perintah yang disambung ke baris berikutnya dengan `\` atau backtick, dan apa pun sesudah string PowerShell yang berakhir `\` (`"C:\dir\"`);
- program yang namanya ditulis di dalam kutip (`& "C:/Program Files/Git/cmd/git.exe" push`), `Start-Process`, dan perintah sesudah opsi pembungkus yang nilainya kata (`sudo -u nama git push`).

Push biasa dinilai dari perintahnya saja. Config git yang mengganti URL `origin`, atau yang memaksa lewat `remote.origin.push` dan `remote.origin.mirror`, tidak terlihat.

Untuk hapus branch, merge dengan squash atau rebase terbaca sebagai belum di-merge, karena commit aslinya tidak ada di branch utama; penghapusannya tetap lewat `/sven`. PR terbuka yang memakai branch itu sebagai base tidak diperiksa. `git push --prune` dan `--mirror` juga bisa menghapus branch, tetapi hanya ditanyakan lewat dialog.

Untuk commit, `gitleaks-guard.js` juga tidak melihat:

- file yang ditulis oleh perintah yang sama sebelum `git add`-nya, karena yang dipindai adalah isinya saat itu (paling banyak 116 dari 734 commit lama);
- commit di folder atau repo yang baru dibuat oleh perintah yang sama, dan commit sesudah `cd` yang gagal;
- path di `git commit <path>` tanpa `--`.

`sven-gatekeeper.js` membaca dari teks perintahnya file mana yang diubah. Yang tidak terlihat:

- skrip yang dijalankan dari file, path yang baru diketahui saat kodenya berjalan, dan path yang dirangkai dari daftar (`'/'.join([...])`);
- perintah lain yang menulis file sendiri, seperti `tar -x`, `git checkout`, dan `robocopy`;
- untuk file kritis selain penjaga, target relatif yang tidak menyebut foldernya, seperti `cd ~/.claude/skills && cp a.md hexa/SKILL.md`.

Di ekstensi VS Code dengan mode bypass, Claude Code 2.1.358 membuang `ask` dari hook kalau perubahannya jelas terjadi di dalam folder `.claude/`. Itu berlaku untuk `cp`, `>`, `sed -i`, dan `rm`, juga untuk `Edit` dan `Write`: 193 dari 193 selesai di bawah 2 detik, sedangkan di luar folder itu 0 dari 17. Untuk kode sebaris (`node -e`) dialognya muncul.

Aturan `permissions.ask` dan `deny` dari hook selalu berlaku. Karena itu perubahan penjaga lewat shell ditolak, dan tiap file penjaga punya aturan `Edit(...)`. File skill di `~/.claude/skills/` tidak punya aturan itu, jadi `Edit`, `Write`, `cp`, atau `>` ke sana jalan tanpa dialog; riwayatnya ada di git. Untuk file lain di dalam `.claude/` yang harus ditanyakan, tambahkan aturan `Edit(...)` sendiri.

## Tes

Dari root repo, di Git Bash atau PowerShell:

```bash
node --test hooks/_tests/*.test.js
python -I -m unittest discover -s hooks/_tests -p "test_*.py"
```

Baca jumlahnya, bukan hanya kode keluar: glob yang tidak cocok melaporkan `tests 0` dan tetap keluar 0. Itu yang terjadi di Git Bash dengan `"$HOME/…/*.test.js"`, karena node menerima `/c/Users/…` apa adanya.

Tes menguji salinan di repo ini (`__dirname/..`), bukan salinan aktif di `~/.claude/hooks/` — path itu, bukan `~/.claude/hooks/_tests/`, yang sebenarnya ada. Node 22 butuh glob, bukan nama folder. 229 kasus JS dan 5 kasus Python (pipe test: JSON hook input, bukan perintah shell).
