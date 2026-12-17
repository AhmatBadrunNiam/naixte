# HANDOVER DEPLOYMENT NAIXTE DESKTOP WINDOWS → CLAUDE

**Tanggal:** 2026-12-17  
**Pemilik:** Pak Ahmat (`AhmatBadrunNiam`)  
**Keputusan Target Deploy:** **Desktop Windows Standalone (`NaixteSetup.exe` / `NaixteSetup.msi`)**  
**Repository:** `https://github.com/AhmatBadrunNiam/naixte.git`  
**Branch:** `main` (Versi aplikasi: `0.31.0`, Next.js `16.4.6` Turbopack, React `19`, Prisma `6.19.3` WASM + `pg`, Node `22`, .NET `8` Launcher)

---

## 1. Arsitektur Desktop Windows & Alur Edit Kode + Auto-Update

NAIXTE Desktop Windows berjalan sebagai aplikasi mandiri tanpa Docker, tanpa Vercel, dan tanpa instalasi PostgreSQL terpisah:

1. **Edit Kode & Live Dev (Seperti Website):**
   - Source code tetap satu codebase Next.js di repo `AhmatBadrunNiam/naixte`.
   - Saat mengubah/mengembangkan fitur lokal, jalankan `npm run dev` → hot-reload instan di `http://localhost:3000`.
2. **Rilis & Auto-Update Otomatis ke Desktop (`NaixteLauncher`):**
   - Workflow `.github/workflows/windows-installer.yml` sudah mendukung **2 cara pemicu**:
     - **Otomatis via Git Tag:** cukup naikkan versi di `package.json` (mis. `0.31.1`), commit + push ke `main`, lalu `git tag v0.31.1 && git push origin v0.31.1`.
     - **Manual 1-Klik:** GitHub Actions → **Windows installer** → **Run workflow** (isi versi mis. `0.31.0`).
   - GitHub Actions (`windows-latest` + WiX 5) otomatis mem-build `NaixteSetup.exe` & `NaixteSetup.msi` (membundel Node.js `22.14.0`, PostgreSQL `17.12-1`, `sharp`, `@resvg/resvg-js`, `scripts/naixte_pdf_extract.py`, migrasi Prisma, dan 606 template) lalu menerbitkannya ke **GitHub Releases** (`v<version>`).
   - Saat aplikasi Desktop dibuka, `NaixteLauncher.exe` otomatis mengecek `https://api.github.com/repos/AhmatBadrunNiam/naixte/releases/latest`:
     - Jika **sudah terbaru atau sedang offline**: tidak mengganggu dengan popup, langsung auto-start NAIXTE dalam **jendela Desktop App frameless** (`msedge --app=http://127.0.0.1:3000` / `chrome --app=...`).
     - Jika **ada versi baru**: tampilkan dialog update → klik **Yes** → otomatis download & install `NaixteSetup.exe` **tanpa menghapus data desain** (tersimpan aman di `%ProgramData%\NAIXTE`).

---

## 2. Perbaikan Packaging yang Sudah Diselesaikan & Diverifikasi

| Komponen | Perubahan & Verifikasi |
|---|---|
| `next.config.ts` | Platform-aware `outputFileTracingExcludes`: menjaga binary `win32` (`sharp-win32-*`, `resvg-js-win32-*`) saat build di Windows, tetap ramping di Linux/Docker/Netlify. |
| `packaging/windows/standalone/prepare-runtime.ps1` | Membundel penuh `sharp`, `@resvg/resvg-js`, dan `scripts/naixte_pdf_extract.py` ke payload `app/`. AST PowerShell **0 error**. |
| `packaging/windows/standalone/build-standalone.ps1` | Otomatis baca versi dari `package.json` jika `-Version` kosong; perbaiki casing `Naixte.wxs`. AST PowerShell **0 error**. |
| `packaging/windows/NaixteLauncher/Program.cs` | Auto-start saat dibuka, cek update senyap saat offline/up-to-date, buka sebagai **Desktop App Window** (`--app=`), dan mempertahankan `DATABASE_URL` eksternal (mis. Supabase) jika diisi di `%ProgramData%\NAIXTE\.env`. `dotnet build -c Release`: **0 Warning, 0 Error**. |
| `NaixteLauncher.csproj` & `NaixteSetupBootstrapper.csproj` | Versi disinkronkan ke `0.31.0`. |
| `.github/workflows/windows-installer.yml` | Tambah pemicu otomatis `push: tags: ['v*.*.*']` + default `0.31.0`. |
| CI & Kualitas Kode | `check-lockfile-drift.py`, `typecheck`, `lint` (0 warning), `vitest` (160/160 file), `npm run build`, dan GitHub Actions `lint-unit` + `docker` semuanya **PASS**. |

---

## 3. Cara Kerja Database pada Desktop Windows

- **Mode Default (100% Offline — Direkomendasikan untuk Meeting/Webinar):**
  - Launcher otomatis menjalankan PostgreSQL 17 lokal di `127.0.0.1:54321` dengan folder data di `%ProgramData%\NAIXTE\postgres` (data tetap aman saat aplikasi di-update).
- **Mode Cloud Sync Opsional (Supabase):**
  - Jika ingin data desain tersinkronisasi antar perangkat, edit `%ProgramData%\NAIXTE\.env` dan isi `DATABASE_URL` ke URI **Supabase Transaction Pooler (port `6543`)**. Launcher otomatis mendeteksi host eksternal, tidak menyalakan Postgres lokal, dan langsung terhubung ke Supabase.
- **Catatan Keamanan:** Jangan pernah commit `.env` atau `Supabase_Project_Token.env` ke repository git.

---

## 4. Tugas Deploy untuk Claude (Langkah Eksak)

1. **Verifikasi Repo:** Pastikan berada di branch `main` terbaru (`git pull origin main`) dengan working tree bersih.
2. **Picu Build Installer Windows v0.31.0 (pilih salah satu):**
   - **Cara 1 — GitHub Actions Cloud (Direkomendasikan, paling bersih & otomatis terbit ke GitHub Releases):**
     ```bash
     git tag v0.31.0
     git push origin v0.31.0
     ```
     Lalu pantau workflow `Windows installer` via `gh run list --workflow="windows-installer.yml" -L 3` dan `gh run watch <run-id> --exit-status` sampai `NaixteSetup.exe` & `NaixteSetup.msi` terbit di `https://github.com/AhmatBadrunNiam/naixte/releases/tag/v0.31.0`.
   - **Cara 2 — Build Lokal Windows (Jika ingin file `.exe` langsung di laptop):**
     Pastikan WiX 5 terpasang (`dotnet tool install --global wix --version 5.0.2`), lalu jalankan:
     ```powershell
     pwsh -NoProfile -File packaging/windows/standalone/build-standalone.ps1
     ```
     Output berada di `builds/NAIXTE-0.31.0-<timestamp>/NaixteSetup.exe` & `NaixteSetup.msi`.
3. **Smoke Test Pasca-Install di Windows:**
   - Install `NaixteSetup.exe` → buka **NAIXTE** dari Start Menu.
   - Verifikasi launcher otomatis start tanpa popup error dan membuka jendela Desktop NAIXTE (`http://127.0.0.1:3000`).
   - Cek `http://127.0.0.1:3000/api/health` → `200 { ok: true, templates: 606 }`.
   - Uji 1× Upload Gambar, 1× Export PPTX & PNG, Presenter Mode (`Edit Kanvas` → Split terkunci), dan Motion Studio (`View Page Animasi` & `Semua (N)`).
4. **Prosedur Rilis Update Berikutnya (Live Update ke User):**
   - Setelah perubahan kode selesai diuji dan di-push ke `main`: naikkan `version` di `package.json` (mis. `0.31.1`) + `NaixteLauncher.csproj` + `NaixteSetupBootstrapper.csproj`, commit, push, lalu `git tag v0.31.1 && git push origin v0.31.1`.
   - Begitu GitHub Release selesai terbit, aplikasi Desktop Windows yang sudah terinstall akan otomatis menawarkan update saat dibuka.

---

## 5. Prompt Siap Salin untuk Claude

```text
Halo Claude, kita memutuskan deploy NAIXTE sebagai Aplikasi Desktop Windows (`NaixteSetup.exe` / `NaixteSetup.msi`) dengan auto-update via GitHub Releases.

Baca terlebih dahulu file `HANDOVER_DEPLOY_CLAUDE.md` di root repository `AhmatBadrunNiam/naixte` (branch `main`).

Target rilis pertama: v0.31.0
Metode build: [ISI: GitHub Actions tag v0.31.0 (Direkomendasikan) ATAU Build lokal Windows]
Database Desktop default: [ISI: PostgreSQL lokal offline (default) ATAU sambungkan %ProgramData%\NAIXTE\.env ke Supabase]

Instruksi kerja:
1. Pastikan branch `main` terbaru dan tidak ada file rahasia (`.env` / `Supabase_Project_Token.env`) yang ter-commit.
2. Jalankan build & rilis `NaixteSetup.exe` + `NaixteSetup.msi` untuk `v0.31.0` sesuai Bagian 4 `HANDOVER_DEPLOY_CLAUDE.md`.
3. Pantau workflow `Windows installer` sampai selesai hijau; jika ada kendala build WiX/runtime, perbaiki dan uji ulang sampai hijau.
4. Setelah selesai, berikan tautan download `NaixteSetup.exe` (GitHub Release atau path lokal) beserta ringkasan hasil verifikasi ke saya.
```
