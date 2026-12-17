# HANDOVER DEPLOYMENT NAIXTE → CLAUDE

**Tanggal:** 2026-12-17  
**Pemilik:** Pak Ahmat (`AhmatBadrunNiam`)  
**Repository:** `https://github.com/AhmatBadrunNiam/naixte.git`  
**Branch & Commit Siap Deploy:** `main` @ `b798053` (working tree bersih, sudah di-push)  
**Versi Aplikasi:** `naixte@0.31.0` (Next.js `16.4.6` Turbopack, React `19`, Prisma `6.19.3` WASM + `pg`, Node `22`)

---

## 1. Status Kualitas & CI Sebelum Serah Terima

Semua gate kualitas lokal & CI inti sudah **HIJAU** pada commit `b798053`:

| Gate / Check | Status | Keterangan |
|---|---|---|
| `python scripts/check-lockfile-drift.py` | **PASS** | `package-lock.json` ↔ `bun.lock` sinkron penuh (`@resvg/resvg-js`, `motion`, overrides cocok) |
| `npm run typecheck` (`tsc --noEmit`) | **PASS** | 0 error |
| `npm run lint` (`eslint .`) | **PASS** | 0 error, 0 warning |
| `npm test` (Vitest) | **PASS** | 160/160 test file, 1.996+ test lulus |
| `npm run build` (`node scripts/build.mjs`) | **PASS** | `.next/standalone/server.js` + 46 route build sukses |
| GitHub Actions `lint-unit` (`50009388240`) | **PASS** | `1m 57s` hijau |
| GitHub Actions `docker` (`50009388240`) | **PASS** | `2m 24s` hijau (Docker build + boot + smoke test lulus) |
| Live Browser QA (`localhost:3000`) | **PASS** | 0 console error, 0 HTTP 4xx/5xx, semua alur inti teruji |

---

## 2. Ringkasan Fitur & Perbaikan Terbaru yang Ikut Ter-deploy (`4afa307` → `b798053`)

1. **Direct Main-Canvas Animation (PowerPoint-style) — `b798053`**
   - Klik animasi elemen di Motion Studio langsung memutar **hanya elemen terpilih** di kanvas utama (60fps Konva rAF, tanpa modal/kotak kecil).
   - Tombol **`View Page Animasi`** (simulasi penuh transisi + semua elemen di halaman aktif) dan **`Semua (N)`** (simulasi otomatis seluruh slide dari awal sampai akhir) langsung di kanvas utama + HUD `Ulangi` / `Stop (Esc)`.
2. **Stabilitas, Kelancaran & Pooler Hardening — `2f26868`, `ff74881`**
   - Batch penulisan `TrafficStat` tiap 15 detik (`src/lib/admin/traffic.ts`) untuk menghilangkan kejenuhan koneksi & timeout Supabase pooler.
   - Hentikan spam `POST /api/collab/[designId]/presence` saat edit solo / tab tersembunyi, jeda polling komentar & MCP saat tab tersembunyi, dan ringankan `GET/PUT /api/designs/[id]` + `?summary=1` pada `/api/brand-kits`.
   - Diff `spacingBadges` saat drag di `CanvasStage.tsx`, `memo` + hapus layer interaktif kosong di `preview-stage.tsx`, root error boundary `src/app/error.tsx`, magic-byte custom font serving (`src/lib/media/sniff.ts`), CSRF/auth check di `/api/versions/[id]`, dan graceful `503` untuk PDF import tanpa Python/PyMuPDF.
3. **Presenter Mode & Split View Lock — `81d982a`, `06aedbe`**
   - Klik filmstrip di Presenter Console = 1-klik langsung ganti slide tampil ke audience (seperti PowerPoint).
   - Mode edit saat presentasi memakai layout **Kiri = Kontrol Presentasi Live (resizable)** + **Kanan = Editor Tunggal** dengan Split View otomatis terkunci nonaktif hingga klik **Akhiri**.
4. **Export & Upload Reliability — `06aedbe`, `9eccf93`**
   - Export PPTX terverifikasi membuka bersih di Microsoft PowerPoint COM, PDF patuh ISO 32000-1, PNG/JPG/WebP 2×, upload media dedupe & MIME/SVG raster aman.
5. **Canva Parity & 606 Templates — `4afa307`, `265a368`**
   - 606 template siap pakai, Styles Studio, 15 photo frames, text lockups, live Duotone, QR Studio, Find/Replace, Crop, ZIP export.

---

## 3. Opsi Target Deploy & Rekomendasi

### Opsi A — Docker / VPS (Paling Direkomendasikan)
- **File acuan:** `Dockerfile`, `docker-compose.yml`, `docker-entrypoint.sh`.
- **Keunggulan:** Full Node.js 22 standalone, `sharp` + `@resvg/resvg-js` native penuh, `docker` CI job sudah **PASS**, auto `prisma migrate deploy` saat boot, non-root user `naixte`, healthcheck bawaan ke `/api/health`.
- **Langkah deploy:**
  ```bash
  git checkout main && git pull origin main
  # Siapkan .env produksi (jangan pernah commit .env ke git)
  docker compose up -d --build
  ```
- **Catatan HTTPS/Cookie:** Pasang reverse proxy HTTPS (Caddy / Nginx / Cloudflare Tunnel / Traefik) yang meneruskan header `X-Forwarded-Proto: https` & `Host`, dan set `NEXT_PUBLIC_SITE_URL=https://domain-produksi-anda`.
- **Catatan Opsional Fitur Import PDF Editable (`/api/naixte/import-pdf`):**
  - `Dockerfile` default (`node:22-slim`) sengaja lean **tanpa** Python/PyMuPDF. Jika fitur Import PDF Editable ingin aktif di Docker produksi, tambahkan `python3`, `python3-pip` (`pip install --no-cache-dir pymupdf`), dan `COPY --chown=naixte:naixte scripts/naixte_pdf_extract.py ./scripts/naixte_pdf_extract.py` di stage `runner` `Dockerfile`.
  - Tanpa Python/PyMuPDF, aplikasi tetap aman 100% — hanya endpoint `/api/naixte/import-pdf` yang mengembalikan `503` terstruktur (`code: "PDF_EXTRACTOR_UNAVAILABLE"`).

### Opsi B — Netlify (Serverless Next.js Runtime)
- **File acuan:** `netlify.toml`, `next.config.ts`.
- **Konfigurasi sudah siap:**
  - `build.command = "npm run build"`, `build.publish = ".next"`, `NODE_VERSION = "22"`, plugin `@netlify/plugin-nextjs`.
  - `next.config.ts` sudah mengecualikan binary non-Linux (`sharp-darwin-*`, `sharp-win32-*`, `@resvg/resvg-js-darwin-*`, `@resvg/resvg-js-win32-*`) untuk `/api/mcp` dan `/api/naixte/**` agar tetap di bawah batas 50 MB zip Netlify Lambda.
  - `src/lib/db.ts` otomatis mendeteksi `process.env.NETLIFY` dan mengunci `max = 1` koneksi pooler per isolate.
- **Batasan Serverless Netlify:**
  - Endpoint `/api/naixte/import-pdf` tidak berjalan di Lambda (tidak ada Python+PyMuPDF → otomatis mengembalikan `503 PDF_EXTRACTOR_UNAVAILABLE`).
  - SSE kolaborasi (`/api/collab/[designId]/stream`) tunduk pada timeout fungsi serverless (rekomendasi: untuk kolaborasi real-time berat, VPS/Docker lebih ideal).
  - Pastikan env `DATABASE_URL` memakai **Supabase Transaction Pooler (port `6543`)**.

### Opsi C — Cloudflare Workers (`wrangler.jsonc`) — **TIDAK DIREKOMENDASIKAN**
- Route `/api/naixte/**` memakai native addon Node.js (`sharp` dan `@resvg/resvg-js`) yang tidak kompatibel dengan runtime `workerd`. Gunakan **Docker/VPS** atau **Netlify**.

---

## 4. Database & Environment Variables

### Database (PostgreSQL / Supabase)
- **Tidak ada perubahan schema Prisma baru** pada batch perbaikan terakhir.
- Total 17 migration resmi ada di `prisma/migrations/` (`0001_init` s/d `0016_agent_run_state`).
- Jika deploy ke database **baru/kosong**, jalankan sekali:
  ```bash
  npm run db:migrate:deploy
  npm run db:seed
  ```
- Jika deploy ke database Supabase **yang sudah ada**, cukup pastikan `prisma migrate status` bersih (semua migration sudah terpasang).

### Environment Variables (Hanya Nama Variabel — Ambil Nilai Rahasia dari Vault/Local `.env` Pak Ahmat)
- **Wajib:**
  - `DATABASE_URL` — URI PostgreSQL (untuk Supabase gunakan **Transaction Pooler port `6543`**; `sslmode=require` dan `pgbouncer=true` otomatis ditambahkan oleh `src/lib/db-url.ts`).
- **Disarankan untuk Produksi:**
  - `NEXT_PUBLIC_SITE_URL` — URL publik HTTPS (mis. `https://naixte.domainanda.com`).
  - `DATABASE_POOL_MAX` — opsional (default otomatis: `5` di Node/Docker, `1` di Netlify/Vercel/Lambda).
- **Opsional (Aktifkan Sesuai Kebutuhan):**
  - AI Provider: `ZAI_BASE_URL`, `ZAI_API_KEY`, `ZAI_TEXT_MODEL`, `ZAI_VISION_MODEL`, `ZAI_IMAGE_MODEL`, `ZAI_VISION_FALLBACK_MODEL`, `ZAI_JSON_MODE`
  - MCP Server: `NAIXTE_MCP_TOKEN`
  - Stock Media: `PEXELS_API_KEY`, `PIXABAY_API_KEY`, `FREESOUND_API_KEY`
  - Observability & Plugins: `NAIXTE_LOG`, `NAIXTE_ERROR_WEBHOOK_URL`, `NAIXTE_PLUGINS`, `NAIXTE_RATE_LIMITS`

> **Keamanan:** File `.env` dan `Supabase_Project_Token.env` di mesin lokal **tidak ter-track di git** (`.gitignore`). Jangan pernah commit file kredensial ke repository.

---

## 5. Checklist Verifikasi Pasca-Deploy (Wajib Dijalankan Claude)

1. **Health & DB Check:**
   - `GET https://<domain>/api/health` → HTTP `200`, `ok: true`, `templates >= 606`.
   - `GET https://<domain>/api/health?v=2` → cek `app.commit` = `b798053` dan `db.latencyMs` normal.
2. **Smoke Test UI & Console:**
   - Buka `/` (Dashboard) → daftar desain & template tampil, 0 error console/5xx.
   - Buka 1 desain multi-slide (`/design/<id>`) → pastikan `GET /api/brand-kits?summary=1` = `200`, tidak ada spam `POST /presence` saat solo, tidak ada error console.
3. **Verifikasi Fitur Kunci:**
   - **Upload Gambar:** upload 1 PNG/JPG → tampil di kanvas & library tanpa 404.
   - **Export:** uji download 1 PNG & 1 PPTX/PDF → file non-zero dan bisa dibuka normal.
   - **Presenter Mode:** masuk Presenter → klik thumbnail filmstrip (langsung pindah slide tampil) → klik `Edit Kanvas` (kiri Kontrol Presentasi, kanan Editor tunggal, tombol `Split` terkunci) → klik `Akhiri`.
   - **Motion Studio:** klik elemen → pilih animasi (`Rise`/`Pop`) → langsung beranimasi khusus elemen itu di kanvas utama; klik `View Page Animasi` & `Semua (N)` → simulasi berjalan mulus di kanvas utama.
4. **Catatan Teknis Non-Blocking untuk Claude:**
   - Jika memakai DB Postgres fresh tanpa schema opsional `naixte.*` (tabel `naixte.active_worksheets`, `naixte.deck_index`, dll.), `POST /api/naixte/connector` bisa mencatat error Prisma `P2010` (`TableDoesNotExist`). Ini tidak memengaruhi editor inti; jika fitur MCP Connector dipakai di DB fresh, jalankan SQL inisialisasi schema `naixte.*` atau tangani `P2010` di `safeConnectorPost` (`src/app/api/naixte/connector/route.ts`).

---

## 6. Prompt Siap Salin untuk Claude

Salin dan tempel prompt berikut ke sesi Claude yang akan melakukan deploy:

```text
Halo Claude, tolong deploy aplikasi NAIXTE dari repo `AhmatBadrunNiam/naixte` branch `main` (commit terbaru `b798053`).

Baca terlebih dahulu file `HANDOVER_DEPLOY_CLAUDE.md` di root repository untuk seluruh detail arsitektur, status CI, env vars, dan checklist verifikasi.

Target deploy yang saya pilih: [ISI: Docker/VPS ATAU Netlify]
Domain / URL target: [ISI URL/DOMAIN PRODUKSI]
Database target: [ISI: Supabase existing ATAU Postgres baru]
Fitur Import PDF Editable di server: [ISI: Ya (pasang Python+PyMuPDF di Docker) ATAU Tidak perlu]

Instruksi kerja:
1. Pastikan checkout `main` terbaru (`b798053`) dan jangan commit file `.env` atau token rahasia apa pun.
2. Konfigurasikan environment variables produksi (minimal `DATABASE_URL` + `NEXT_PUBLIC_SITE_URL`, dan variabel opsional sesuai arahan saya).
3. Jalankan deploy sesuai target yang dipilih. Jika DB baru, jalankan `npm run db:migrate:deploy` dan `npm run db:seed`.
4. Setelah live, jalankan seluruh checklist verifikasi di Bagian 5 `HANDOVER_DEPLOY_CLAUDE.md` (`/api/health`, `/api/health?v=2`, UI dashboard & editor, 0 error 5xx/console) lalu laporkan URL live + hasil verifikasi ke saya.
```
