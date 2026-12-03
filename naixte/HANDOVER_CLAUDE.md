# NAIXTE — Project Handover for Claude

> **Handover Date:** 2026-12-03  
> **Project Owner:** Pak Ahmat  
> **Workspace Path:** `c:\Users\Virdonio Fila S\Documents\PROGRAM PRODUK\NAIXTE - CANVA VERSI SAYA`  
> **Live Local App:** `http://localhost:3000`  
> **MCP Endpoint (Streamable HTTP JSON-RPC 2.0):** `http://localhost:3000/api/naixte/mcp`

---

## 1. Executive Summary & Core Philosophy

**NAIXTE** is Pak Ahmat's AI-first Presentation & Graphic Design Studio built on Next.js 16 + React + Konva canvas + Prisma/PostgreSQL, connected to Supabase (`Niaxte-Canva`, isolated `naixte` schema).

### Core Product Rules
1. **AI Agent = Primary User, Human = Second User.** Every design capability must be operable end-to-end by an AI agent via NAIXTE MCP v2 (28 tools) with real server-side visual QA (`naixte_inspect_slide(include_png: true)`), while remaining 100% live-editable by a human in the browser editor.
2. **Independent Codebase.** This repository no longer follows any upstream. Every file may be changed.
3. **Owner Communication Preferences:**
   - Always begin direct responses by addressing the owner as **Pak Ahmat**.
   - Keep business/financial visuals spacious and decision-ready with explicit Indonesian Rupiah units: `.000` (Ribu), `JT` (Juta), `M` (Miliar), `T` (Triliun).

---

## 2. CRITICAL: Current Git & Repository State

- **Remote:** `origin` → `https://github.com/AhmatBadrunNiam/naixte` (private), branch `main`.
- **Commit author:** `AhmatBadrunNiam` (global git config).

---

## 3. Environment, Database & Windows Runtime Notes

### Windows PowerShell 5.1 Rules
- Always use `.cmd` shims (`npm.cmd`, `.\node_modules\.bin\next.cmd`, `tsc.cmd`, `eslint.cmd`, `vitest.cmd`).
- PowerShell 5.1 does **NOT** support `&&`; use `; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }`.
- For large Node.js MCP scripts, write a `.cjs` file rather than passing huge inline strings (avoids Windows command-line length limit).

### Environment Variables (`.env` — Gitignored, Never Print Values)
Keys present in `.env`:
- `DATABASE_URL` (Supabase PostgreSQL pooler)
- `NAIXTE_MCP_TOKEN` (Bearer token for `/api/naixte/mcp`)
- `NEXT_PUBLIC_NAIXTE_LOGIN_ONLY`
- `NAIXTE_BRAND_NAME`
- `NAIXTE_ADMIN_USERS`

### Database Migrations (`naixte/migrations/` — All 7 Applied Live)
1. `0001_naixte_catalog.sql` — Isolated `naixte` schema (`brand_profiles`, `template_catalog`, `asset_catalog`, `deck_index`, `audit_log`)
2. `0002_seed_catalog.sql` — Initial template/brand seed
3. `0003_active_worksheet.sql` — Live browser active-worksheet tracker
4. `0004_multitenant_hardening.sql` — Per-user ownership & isolation
5. `0005_presenton_themes_and_layouts.sql` — Executive themes & layouts
6. `0006_brand_guard_charts_approval.sql` — Brand Lock, approval status, snapshots
7. `0007_cfo_executive_theme.sql` — 14th brand theme `cfo-mckinsey-navy`

---

## 4. Complete Architecture & Module Map (Packages A–K)

### Core NAIXTE Library (`src/naixte/`)
| Module | Responsibility |
|---|---|
| `src/naixte/mcp/server.ts` | Stateless Streamable HTTP JSON-RPC 2.0 MCP server (`POST /api/naixte/mcp`), Bearer + `cvx_` API key auth, 12 MB limit for media uploads / 2 MB general |
| `src/naixte/mcp/tools.ts` | All **28 NAIXTE MCP v2 tools** + freeform composer + patcher |
| `src/naixte/mcp/skill-doc.ts` | Built-in `naixte://skill/operator` MCP resource documentation |
| `src/naixte/db/pg.ts` | Direct `pg` pool helper for isolated `naixte.*` SQL queries |
| `src/naixte/slide-engine.ts` | Semantic deck generator (**17 layouts**, incl. `waterfall_bridge`, `radar_chart`, `golden_circle`) + `rethemeDeck` + `reflowSlide` |
| `src/naixte/slide-inspector.ts` | Deterministic 0-token layout QA linter (`overlap`, `text_overflow`, `off_canvas`, `tiny_font`, `crowded`), rotated AABB `getBox`, poster/showcase bleed awareness, editorial serif metrics, & `autoFixSlidePage` |
| `src/naixte/headless-export.ts` | Pure Node.js headless `.pptx` (expanding tables/charts into editable native shapes) + `.svg` + HMAC-signed 30-min download URLs |
| `src/naixte/deck-ops.ts` | Copy, merge, reorder/insert/delete slides, `delete_deck`, folder management, Smart Resize (`RESIZE_PRESETS`), & `{{placeholder}}` bulk autofill |
| `src/naixte/media-vision.ts` | SSRF-safe media fetch, SHA-256 deduped `"Media"` DB storage (`/api/media/<id>`), `@resvg/resvg-js` PNG renderer with disk-cached Google Fonts TTF (`curl/7.81.0` UA, italic fallback, nested `<text>` SVG pre-rasterizer), `processImageSharp` (`duotone`, `fadeToColor`, `clipCircle`, `fadeBottom/Top/Left/Right`, `removeSolidBg`, `grain`, blur/crop/grade), `renderMaskedPhotoPng`, `probeImageDimensions`, `cropImageForFrame` |
| `src/naixte/vector-utils.ts` | Non-square SVG path pixel-space baking for Resvg uniform strokes, `buildCustomPolygonSvgDataUrl`, `sanitizeInlineSvgToDataUrl` |
| `src/naixte/social-icons.ts` | 17 brand/UI vector icons (`brandColor: true` official IG sunset gradient, WA green, YouTube red, LinkedIn blue, TikTok dual-tone, Facebook blue) + `buildStickerTextDataUrl` |
| `src/naixte/executive-widgets.ts` | `buildStyledTableElements` (`type: "styled_table"`) + `buildExecutiveLineChartElements` (`type: "executive_line_chart"` with dashed threshold `referenceLines[]` & direct end labels) |
| `src/naixte/device-mockups.ts` | Pure Node.js 8×8 projective homography 4-corner perspective warp (`warpImageToQuad`) + 5 studio device mockups (`macbook-pro-angled`, `macbook-front`, `iphone-15`, `ipad-pro`, `browser-frame`) |
| `src/naixte/showcase-widgets.ts` | Exact 360° polar `buildCircularStampSvgDataUrl` (zero `<textPath>` seam clip), auto-width wrapping `buildChipGroupElements`, smooth Catmull-Rom/Bezier `buildCurveLineSvgDataUrl`, diagonal `buildWatermarkPatternSvgDataUrl` |
| `src/naixte/brand-guard.ts` | Brand Kit compliance audit (0–100%), Brand Lock enforcement, & 1-click auto-fix |
| `src/naixte/pptx-importer.ts` | Upload `.pptx` → extract slides into editable NAIXTE templates |
| `src/naixte/doc-outline.ts` | Compact slide-by-slide outline & element ID extractor |
| `src/naixte/components/*` | `NaixteAuthGate.tsx`, `NaixteDbTemplatesSection.tsx`, `NaixteMcpRailItem.tsx`, `NaixteTemplateDetail.tsx` |

### API Routes (`src/app/api/naixte/`) & Pages (`src/app/naixte/`)
- `/api/naixte/mcp` — Streamable HTTP MCP v2 endpoint
- `/api/naixte/export` — Signed headless `.pptx` / `.svg` / `.png` download
- `/api/naixte/templates` — DB template feed for human Templates panel
- `/api/naixte/import-pptx` — PPTX importer API
- `/api/naixte/connector` — MCP Connector UI backend
- `/api/naixte/studio` & `/api/naixte/v1/generate` — Studio & programmatic generation API
- `/naixte/studio` & `/naixte/import` — Dedicated NAIXTE Studio & PPTX Import pages

---

## 5. All 28 NAIXTE MCP Tools

1. `naixte_get_active_worksheet` — Read user's currently open browser deck
2. `naixte_catalog_search` — Search templates, assets/icons, & 14 brand themes
3. `naixte_list_fonts` — Search 369 Google Fonts (`serif`, `display`, `sans`, `handwriting`, `mono`)
4. `naixte_list_media` — List photos uploaded in browser Uploads panel (`/api/media/<id>`)
5. `naixte_upload_media` — Ingest raster image (URL or base64 up to 12 MB) into `/api/media/<id>`
6. `naixte_image_process` — Server-side Sharp processor (`duotone`, `fade_to_color`, `clip_circle`, `fade_bottom/top/left/right`, `remove_solid_bg`, `grain`, crop, resize, grade)
7. `naixte_image_edit` — AI image edit / bg-remove via configured provider
8. `naixte_generate_image` — AI image generation via configured BYOK/Admin provider
9. `naixte_stock_photo_search` — Search Pexels/Pixabay stock photos
10. `naixte_deck_list` — List user's decks
11. `naixte_deck_outline` — Inspect slide outline, element IDs, & rollback versions
12. `naixte_build_deck_batch` — Create/overwrite 1–30 slide semantic deck (**17 layouts**)
13. `naixte_compose_freeform` — Create/overwrite/append 1–30 custom slides with **26 element primitives**:
    - Core: `rect`, `ellipse`, `triangle`, `star`, `polygon`, `path`, `line`, `text`, `image`, `table`, `chart`, `frame` (auto-probed dims + `focalX/focalY/zoom` + integrated grouped `rings[]`)
    - Creative/Print: `polygon_custom` (uniform strokes), `svg` (sanitized inline vector), `sticker_text`, `icon` (`brandColor: true`), `glass_card`, `stack` (`justify: center`, `alignItems: center`, child `pill`/`svg`/`image`), `curve_line`, `circular_stamp` (360° polar), `chip_group` (auto-width flex-wrap), `masked_image` (duotone + fadeToColor + clipCircle/excludeCircle)
    - Showcase/Executive: `device_mockup` (3D perspective warp from photo OR live `design_id` + `slide_number`), `slide_preview` (live embedded deck thumbnails), `styled_table`, `executive_line_chart`
    - Patterns: `grid`, `dots`, `stripes`, `grain`, `watermark`
14. `naixte_patch_slides` — Targeted edits by `element_id`, `element_name`, or `slot` (`patch`/`props`, explicit `warnings[]`, auto-snapshot)
15. `naixte_rollback_deck` — 1-click restore from `DesignVersion` snapshot
16. `naixte_inspect_slide` — Layout QA linter + `auto_fix` + real Google Fonts PNG vision (`include_png: true`)
17. `naixte_comments` — Pin, list, reply, resolve/reopen live canvas Comment Pins
18. `naixte_export_deck` — Headless `.pptx` / `.svg` / `.png` signed download URL
19. `naixte_deck_manage` — `copy`, `merge`, `reorder_slides`, `insert_slide_from`, `delete_slides`, `delete_deck`, folder ops
20. `naixte_resize_deck` — Smart Resize (`16:9`, `A4`, `4:5`, `9:16`, custom px)
21. `naixte_bulk_fill` — Bulk autofill `{{placeholder}}` templates from JSON rows
22. `naixte_retheme_deck` — 1-click Re-Theme entire deck
23. `naixte_reflow_slide` — Switch single slide layout without retyping
24. `naixte_brand_guard` — Brand Kit compliance audit & auto-fix
25. `naixte_deck_approval` — Draft → Review → Approved workflow with Approved Snapshot
26. `naixte_save_asset` — Save reusable SVG/image assets into `naixte.asset_catalog`
27. `naixte_brand_upsert` — Create/update reusable brand kit
28. `naixte_template_register` — Register indexed template in Supabase

---

## 6. Verification Status & Live Stress-Test Designs

### Latest Automated Gates (All Passing)
- `.\node_modules\.bin\tsc.cmd --noEmit` → **0 errors**
- `.\node_modules\.bin\eslint.cmd src/naixte/ ...` → **0 errors, 0 warnings**
- `.\node_modules\.bin\vitest.cmd run src/naixte/` → **13 test files / 34 tests passed** (`paket-c` through `paket-k`, `slide-engine`, `doc-outline`, `pptx-importer`)

### Live Verified Showcase Designs in Supabase DB
| # | Stress-Test Design | Live URL | Inspector Score |
|---|---|---|---|
| 1 | SORE Cinema Poster | `http://localhost:3000/design/cmx5ues580025t03mlavaobvn` | 100/100 |
| 2 | SEPORSI REVISI Photobash Poster | `http://localhost:3000/design/cmx5v2g490029t03m7jlj8mxn` | Clean |
| 3 | VOTE YUK! FFI Glassmorphism Poster | `http://localhost:3000/design/cmx5vk97p002gt03mpfraellq` | 100/100 |
| 4 | 13-Slide CFO Executive Deck (`Corporate Health Check`) | `http://localhost:3000/design/cmx5y0qpm000uvo3mw7u2aed0` | 100/100 (359 PPTX shapes) |
| 5 | MA'SOEM University Flyer (Paket I) | `http://localhost:3000/design/cmx6c2mhv0003eg3m3qf8nzfg` | 100/100 |
| 6 | Agenda Slides 3D Showcase Poster + 5-Slide Source Deck (Paket J) | `http://localhost:3000/design/cmx6cy4xu000deg3mguzs00ag` / `cmx6dajcj000feg3mfi6362ql` | 100/100 |
| 7 | Golden Circle Value Proposition (Paket K) | `http://localhost:3000/design/cmx6dhgg6000reg3m9iriok2c` | 100/100 |

---

## 7. Known Gaps & Recommended Next Steps

1. **Git & Private Remote:** done (see section 17).
2. **Full Production Build Verification:**
   - Run `npm.cmd run build` and `npm.cmd test` (full suite) before deploying.
3. **Configure Stock & AI Image Providers:**
   - Add `PEXELS_API_KEY` / `PIXABAY_API_KEY` and Image AI key in `.env` or `/admin` so `naixte_stock_photo_search` and `naixte_generate_image` work out-of-the-box.
4. **Audit Broken Stock Photos in `public/photos/`:**
   - Confirmed during visual QA: `public/photos/business-2.jpg`, `business-3.jpg`, and `travel-2.jpg` contain dummy text (`*variation 2`, `variatiion 3`). Audit all `public/photos/*` and replace/hide broken placeholders.
5. **Browser Editor UI Parity for Paket I–K Features:**
   - Currently `duotone`, `fadeToColor`, `device_mockup`, `circular_stamp`, `masked_image`, and `chip_group` work via MCP and render cleanly in browser/exports, but human browser users do not yet have dedicated panels/controls in `LeftRail.tsx` / `PropertiesBar.tsx`.
6. **True Composite Backdrop Blur (`glass_card` over vectors):**
   - `glass_card` currently blurs an underlying raster `image` layer, not arbitrary vector shapes behind it.

---

## 8. Quick-Start Commands for Claude

```powershell
# 1. Start local dev server (if not already running on port 3000)
.\node_modules\.bin\next.cmd dev -p 3000

# 2. Verify TypeScript, Lint & all 34 NAIXTE unit tests
.\node_modules\.bin\tsc.cmd --noEmit
.\node_modules\.bin\vitest.cmd run src/naixte/

# 3. Check git status before committing to Pak Ahmat's private origin
git status --short
git remote -v
```

---

## 9. Audit sebagai User Manusia (2026-12-03)

Diuji di `localhost:3000` dengan akun Pak Ahmat, memakai desain tes yang sudah dipindah ke Trash. Belum ada perbaikan kode. Koreksi bagian 2: Paket A–K sudah di-commit di `main` (`7abdcae`).

### Bug

| # | Tingkat | Masalah | Penyebab / lokasi |
|---|---|---|---|
| 1 | Kritis | Edit saat autosave berjalan hilang setelah reload, padahal UI menulis "All changes saved" (terbukti: 14 dari 15 elemen tersimpan) | `markSaved` di `src/store/editor-store.ts:1393` selalu mengisi `dirty: false` walau `version` sudah berubah |
| 2 | Kritis | 8 desain tanpa pemilik (termasuk deck CFO) terbaca tanpa login | `ownerId: null` + aturan di `src/lib/auth/design-guard.ts`; server mendengarkan di `0.0.0.0` |
| 3 | Tinggi | Template beda ukuran masuk tanpa penyesuaian, isi terpotong | `safeInsertTemplatePages` di `src/naixte/components/NaixteTemplateDetail.tsx` tidak mengisi `page.width/height` dan tidak menskalakan |
| 4 | Tinggi | Teks patah baris salah di kanvas setelah reload; Preview benar | Handler `naixte:fonts-loaded` di `src/components/editor/canvas/CanvasStage.tsx:80` hanya `batchDraw()`, tidak mengukur ulang |
| 5 | Tinggi | 32 dari 42 foto di `public/photos/` berisi tulisan "variation N" | Aset bawaan NAIXTE |
| 6 | Tinggi | Sekitar 135 dari 562 ikon kemungkinan cacat (terlihat: rocket, trending-up) | Subpath diawali `m` kecil digabung menjadi relatif di `src/lib/assets/icon-pack.ts` (dibuat `scripts/gen-icon-pack.mjs`) |
| 7 | Tinggi | Garis ikon terlalu tebal dan tidak mengikuti zoom; membengkak di thumbnail | `strokeScaleEnabled={false}` di `element-node.tsx:868`; `non-scaling-stroke` di `src/lib/svg-export.ts:532` |
| 8 | Sedang | "Add page" tidak pindah ke halaman baru, elemen masuk ke halaman lama | `addPage` di `src/store/editor-store.ts:826` tidak mengisi `currentPage` |
| 9 | Sedang | Tombol "Home" di dashboard tidak melakukan apa-apa | `src/components/dashboard/Dashboard.tsx:490` tidak punya `target` |
| 10 | Sedang | URL `/naixte/studio` dan `/naixte/import` berubah jadi `/`; refresh keluar ke dashboard | `NaixteAuthGate` memanggil `goDashboard()` |
| 11 | Sedang | Thumbnail deck mengikuti halaman yang sedang dibuka, bukan slide 1 | `save()` di `src/components/editor/Editor.tsx:179` |
| 12 | Ringan | Panel MCP tertimpa bar halaman; toolbar teks terpotong status sync; teks "15 Tools" (seharusnya 28); `/api/plugins` 503 berulang; peringatan React `key` | UI |

### Analisa user

- "Recent designs" berada sekitar 14.300 px di bawah 66 template, jadi user sulit menemukan karyanya sendiri.
- Unduhan PPTX/PDF default hanya halaman aktif; user dengan deck 13 slide mendapat 1 slide.
- Studio dan Import PPTX, fitur terbaik untuk user bisnis, tidak punya tautan di dashboard.
- 14 fitur AI/stok tetap mati setelah login, tetapi tombolnya tetap tampil.
- Bahasa UI campur Inggris dan Indonesia.
- Deck CFO kini 16 slide: slide 1 dan 2 tampak ganda, slide 15–16 adalah template "Open House" dan "Nimbus".
- Dari kode, belum diuji: import PDF tidak membaca teks heksadesimal (umum di PDF hasil Word); CSV dipotong di 15 baris dan tidak menangani koma dalam tanda kutip.

### Berfungsi

Tambah/geser/duplikat/hapus elemen, undo, edit teks, ekspor PNG/JPG/WebP/PDF/PPTX/SVG/GIF (berkas terbentuk, belum dibuka di aplikasi lain), Preview, Presenter, Switch Layout, Auto-Fix Brand, dan Studio dokumen ke deck 8 slide.

### Belum diuji

Upload berkas, import PPTX, penerapan Magic Resize, komentar, folder, video, admin, dan tampilan ponsel.

---

## 10. Tes Coba Desain sebagai User (2026-12-03)

**Tugas:** membuat slide "Kinerja Penjualan Q4 2026" dari presentasi kosong, hanya dengan mouse dan keyboard, memakai akun `ahmat`. Isi slide: judul, 2 kotak, grafik batang, foto, lalu duplikat halaman dan Preview. Desain tes sudah dipindahkan ke Trash. Tidak ada kode sumber yang diubah.

**Kesimpulan:** slide sederhana bisa dibuat, tetapi belum layak dipakai kerja. Menu toolbar tidak bisa dipakai dan ukuran foto bisa hilang tanpa peringatan. Bug A kemungkinan besar penyebab utama keluhan "fitur tidak aktif".

### Bug baru (urut prioritas)

| # | Tingkat | Yang dialami user | Penyebab | Lokasi |
|---|---|---|---|---|
| A | Kritis | Menu toolbar tidak muncul saat diklik: alignment, spacing, list, curve, transparency, effects, position, border, edit data grafik. Klik berikutnya juga hilang karena tertelan lapisan tak terlihat. | `.cv-pop` memakai `position: absolute`, padahal koordinatnya koordinat layar. Posisi x jadi dobel dan menu terpotong toolbar. Dipakai 24 menu. Uji sementara dengan `position: fixed` membuat Border, Transparency, Position, dan Edit data bisa diklik. | `src/app/globals.css:233`, `toolbar/popover-kit.tsx` |
| B | Kritis | Foto diperkecil dan tampak berhasil, lalu kembali ke ukuran lama setelah pindah halaman, duplikat, atau Preview. | `ref` inline di `KonvaImage` menimpa registrasi Group setelah render ulang. Transformer menempel ke `Image`, sehingga `onTransformEnd` milik Group tidak terpanggil. Terbukti: resize pertama (node `Group`) tersimpan, resize kedua (node `Image`) tidak. | `canvas/element-node.tsx:361` |
| C | Tinggi | Klik kanan pada foto membuka menu halaman (ada "Delete page") dan melepas seleksi. Pada kotak, menunya benar. | Penangan hanya memeriksa nama `e.target`, tidak mencari induk `cv-element`. Dari kode, elemen lain yang dirender sebagai Group (misalnya grafik) ikut terdampak; hanya foto yang diuji. | `canvas/CanvasStage.tsx:663` |
| D | Tinggi | Bingkai seleksi grafik melebar melewati layar, sehingga gagang sudut tidak terjangkau. | Label sumbu memakai kotak teks selebar 1000 dan 4000. Lebar grup terukur 4384, padahal grafik 560. | `canvas/chart-node.tsx:30-31` |
| E | Sedang | Setelah reload, judul di editor bergeser sekitar 105 px ke kanan dibanding Preview. Posisinya benar lagi setelah pindah halaman. | Diduga sama dengan bug font di bagian 9: penangan fonts-loaded hanya `batchDraw()`, tidak mengukur ulang teks. Belum dibuktikan terpisah. | `canvas/CanvasStage.tsx:80` |
| F | Sedang | Toolbar teks dan foto terlalu padat. Untuk foto, Alt text, Filters, Transparency, dan Position tersembunyi kecuali digeser ke samping. Sebagian tombol tertutup status "Live". | Isi 1010 px dalam ruang 757 px (layar 1437 px). | `TopBar.tsx` |
| G | Sedang | Saat mengetik judul panjang, kotak edit tidak membesar dan baris pertama tergulung hilang. Judul baru selalu sempit dan pecah 3 baris. | Belum ditelusuri. | editor teks |
| H | Rendah | Gagang seleksi putih tanpa garis tepi nyaris tak terlihat di slide putih. | `strokeWidth(0)` | `canvas/CanvasStage.tsx:827` |
| I | Rendah | Menu halaman menulis "Delete page DEL", padahal tombol Delete hanya menghapus elemen terpilih (dari kode). | Label pintasan salah. | `canvas/context-menu.tsx`, `Editor.tsx:362` |
| J | Rendah | Foto baru mendarat di tengah dan menutupi isi slide. Panel Photos banyak berisi tile "variation N". Satu elemen terpilih tidak punya tombol Delete/Duplicate di toolbar. | Perilaku bawaan. | panel Photos, toolbar |

Catatan autosave: setelah grafik digeser, server masih menyimpan posisi lama beberapa detik kemudian. Posisi baru tersimpan setelah edit berikutnya. Ini konsisten dengan bug autosave di bagian 9 (`markSaved`), tetapi tidak dibuktikan terpisah.

### Berfungsi
Presentasi kosong, ganti nama, tambah dan edit judul, geser, lebarkan lewat gagang, pilihan font, warna isi, kotak membulat, Ctrl+D, Delete, tambah grafik dan foto, data tetap ada setelah reload, menu klik kanan pada kotak, Tools > Position (send to back), daftar Layers, duplikat halaman, Preview dan panah kanan.

### Jalan sementara untuk user
- Urutan lapisan dan perataan objek: pakai **Tools > Position**, bukan tombol Position di toolbar.
- Ukuran foto: sebelum setiap resize, pindah ke halaman lain lalu kembali. Resize pertama setelah itu tersimpan pada tes ini.
- Data grafik: belum ditemukan jalan lain.

### Urutan perbaikan yang disarankan
1. A (satu kata CSS), lalu uji ke-24 menu.
2. B, lalu autosave `markSaved` di bagian 9. Keduanya menghilangkan pekerjaan user.
3. C dan D.
4. E sampai J bersama sisa bug bagian 9.

### Belum diuji
Ikon dari Apps > Icons di slide ini, resize grafik, crop dan mask foto, tabel, video, animasi, kolaborasi dua user, layar HP, dan ekspor dari desain ini.

---

## 11. Perbaikan Bug A–D (2026-12-03, belum di-commit)

| # | Perubahan | Hasil uji di browser |
|---|---|---|
| A | `src/app/globals.css`: `.cv-pop` memakai `position: fixed`. | 21 menu pada teks, foto, kotak, grup, dan grafik muncul di layar dan tidak tertutup. Data grafik Q4 diubah ke 300 lewat mouse dan tersimpan. |
| B | `canvas/element-node.tsx`: `KonvaImage` tidak lagi menimpa registrasi Group. Ikut dibetulkan: skala flip setelah resize, dan cache filter mengikuti ukuran baru. | Dua resize berturut-turut pada foto biasa dan foto flip + filter bertahan setelah reload. |
| C | `canvas/CanvasStage.tsx`: klik kanan mencari elemen `cv-element` terluar. | Menu elemen muncul pada foto, grup, dan grafik. |
| D | `canvas/chart-node.tsx`: label digeser menurut lebar teks terukur, tanpa kotak 1000/4000. Komentar di `lib/chart-geometry.ts` disesuaikan. | Bingkai pas dengan grafik, resize lewat sudut berfungsi, label tetap sejajar. |

**Gate:** `typecheck` bersih, `lint` bersih, test 1905 dari 1906 lolos. Satu yang gagal (`release-pipeline.test.ts`) sudah gagal sebelum perubahan ini. `npm run build` belum dijalankan.

**Belum diuji satu per satu:** menu untuk garis, tabel, frame, video, dan audio (komponennya sama). Klik kanan tepat pada gagang atau garis seleksi juga belum.

**Bukti baru bug autosave (`markSaved`, bagian 9), BELUM diperbaiki:** resize yang dilakukan saat penyimpanan berjalan tidak sampai ke server lebih dari 13 detik kemudian. Data baru tersimpan setelah edit berikutnya. Jika tab ditutup di jeda itu, edit terakhir dapat hilang. Ini prioritas berikutnya.

Jalan sementara di bagian 10 untuk urutan lapisan dan ukuran foto tidak diperlukan lagi.

---

## 12. Perbaikan Autosave (2026-12-03, belum di-commit)

Bagian ini menggantikan catatan "BELUM diperbaiki" untuk `markSaved` di bagian 9 dan 11.

**Penyebab:** `markSaved` selalu menandai dokumen bersih, termasuk saat ada edit baru selama penyimpanan. Timer edit itu juga berhenti karena penyimpanan lain sedang berjalan, dan tidak ada yang menjadwalkannya lagi.

**Perubahan:**
- `src/store/editor-store.ts`: `markSaved(edited)` mempertahankan status belum tersimpan jika ada edit selama penyimpanan.
- `src/components/editor/Editor.tsx`:
  - Membandingkan isi dan nama desain dengan yang dikirim, sebelum hasil gabungan server diterapkan.
  - Menjadwalkan ulang autosave setelah penyimpanan selesai.
  - Saat user keluar dari editor di tengah penyimpanan, sisa edit dikirim setelah penyimpanan itu selesai.
  - Mengabaikan jawaban server untuk desain yang sudah diganti atau dimuat ulang.
- `src/store/editor-store.test.ts`: 2 test baru.

**Uji di browser (PUT sengaja diperlambat 4 detik):**
- Edit saat penyimpanan berjalan terkirim sendiri. Tepat 2 PUT, tidak berulang terus.
- Edit saat penyimpanan berjalan, lalu klik Home: posisi terakhir sampai ke server.

**Gate:** `typecheck` dan `lint` bersih. Test 1907 dari 1908 lolos; yang gagal tetap `release-pipeline.test.ts`. `npm run build` belum dijalankan.

**Batas yang masih ada:**
- Jika penyimpanan gagal (server error), tidak ada percobaan ulang otomatis sampai edit berikutnya. Status menampilkan "Unsaved".
- Jika user membuka desain lain sebelum penyimpanan terakhir selesai, edit yang dibuat selama penyimpanan itu bisa tidak terkirim.
- Menutup tab tidak memunculkan peringatan. Salinan lokal di browser dibuat sekitar 0,7 detik setelah edit; pemulihannya tidak diuji.
- Dua user mengedit bersamaan tidak diuji.

---

## 13. Perbaikan Sisa Bug Bagian 9 dan 10 (2026-12-03, belum di-commit)

Nomor mengacu ke bagian 9, huruf ke bagian 10.

| Bug | Perubahan | Diuji di browser |
|---|---|---|
| 3 | `NaixteTemplateDetail.tsx`: template beda ukuran disusun ulang ke ukuran deck (`magicRelayoutPages`). | Ya: Coffee Promo 1080×1080 ke slide 1920×1080. |
| 4, E | `CanvasStage.tsx`: elemen diukur ulang setelah font web selesai dimuat. Lebar teks baru = 80 % halaman (`add-element.ts`). | Ya: judul 3 baris tetap di tempat setelah muat ulang. |
| 5 | `PhotosPanel.tsx`: hanya 10 foto yang layak ditampilkan. Berkas lain tetap ada di `public/photos`. | Ya. |
| 8 | `editor-store.ts`: Add page pindah ke halaman baru. | Ya. |
| 9 | `Dashboard.tsx`: Home menggulung ke atas. | Ya. |
| 10 | `NaixteAuthGate.tsx`: URL `/naixte/studio` dan `/naixte/import` tidak berubah setelah dimuat ulang. | Ya. |
| 11 | `Editor.tsx`: thumbnail hanya diambil dari slide 1. `canvas-bridge.ts`: gagang seleksi tidak ikut terfoto. | Ya. |
| F | `TopBar.tsx`, `ImageAI.tsx`: label diringkas menjadi ikon saat ada seleksi. | Ya: toolbar foto, teks, dan ikon muat. |
| G | `CanvasStage.tsx`: kotak edit teks tumbuh mengikuti isi. | Ya. |
| H | `CanvasStage.tsx`: gagang seleksi diberi garis tepi. | Ya. |
| I | `context-menu.tsx`: petunjuk `DEL` yang salah pada "Delete page" dihapus. | Belum. |

**Ikon (ditemukan saat pengerjaan):**
- `scripts/gen-icon-pack.mjs` salah membaca lucide 1.x, sehingga banyak ikon rusak atau kosong. Sudah dibetulkan dan pack dibuat ulang: 565 ikon. 494 ikon dibandingkan otomatis dengan gambar asli lucide dan cocok (beda hanya pembulatan dan titik kecil yang berlubang). 71 ikon beralias hanya diperiksa dengan mata.
- `lib/pdf/vector-page.ts`: parser path PDF membetulkan perintah berulang, radius busur, dan rotasi busur. Semua 565 ikon kini sama antara SVG, kanvas, dan parser PDF.
- `strokeWidth` elemen `path` sekarang **px desain** di kanvas, SVG, PDF, dan video. Sebelumnya tebal garis berubah mengikuti zoom.
- Resize ikon (isi transparan) mempertahankan ketebalan relatif. Bentuk berisi tetap memakai garis tepi yang tetap.
- Tinggi teks setelah resize tersimpan sesuai jumlah baris sebenarnya.

**Gate:** `typecheck`, `lint`, dan `npm run build` lolos. Test 1911 dari 1912; yang gagal tetap `release-pipeline.test.ts` (gagal sejak sebelum perubahan ini).

**Risiko:** desain lama yang memakai ikon menyimpan `strokeWidth` 8.3 atau 7.5. Angka itu kini dibaca sebagai px desain, sehingga garis ikon lama bisa tampak lebih tipis. Atur lewat Border > Width. Slider itu maksimal 40, sedangkan ikon yang sangat besar bisa melebihinya.

**Belum dikerjakan:**
- **Bug 2 (keputusan Pak Ahmat):** 8 desain tanpa pemilik, termasuk deck CFO, dapat dibaca tanpa login. Menu akun menyediakan "Adopt legacy designs (8)".
- Sisa bug 12: panel MCP tertutup bar halaman, `/api/plugins` 503 berulang, peringatan `key` React di dashboard.
- J: tidak ada tombol Delete/Duplicate untuk satu elemen. Elemen baru bertumpuk di tengah, dan elemen pertama selalu bergeser 54 px dari tengah (`placement()` di `add-element.ts`).
- Saran di "Analisa user" bagian 9: letak Recent designs, default ekspor hanya halaman aktif, tautan Studio/Import di dashboard, tombol AI tanpa provider, bahasa campuran, slide CFO ganda.

**Belum diuji:** ekspor PDF, SVG, dan video lewat tombol Download, resize ikon di dalam grup, dan layar HP.

Desain uji "UJI CLAUDE 13" ada di Trash.

---

## 14. Adopsi Desain Tanpa Pemilik (2026-12-03)

Bagian ini menggantikan status bug 2 di bagian 13. Atas persetujuan Pak Ahmat, 8 desain tanpa pemilik dipindahkan ke akun yang sedang login. Perubahan ini hanya di data, bukan kode.

**Hasil uji tanpa login:** daftar desain kosong (sebelumnya 8), dan deck CFO hanya bisa dibaca (`readOnly: true`), tidak bisa diedit.

**Yang masih terbuka:**
- Siapa pun yang tahu ID atau link desain masih bisa membaca isinya tanpa login. Ini aturan bawaan NAIXTE untuk fitur share (`GET /api/designs/[id]`, `src/lib/auth/design-guard.ts`).
- Satu desain tanpa pemilik masih ada di Trash dan terlihat tanpa login: "[E2E-H] Multi-Slide CFO Deck".
- MCP dengan token operator membuat desain baru tanpa pemilik jika nama user tidak diberikan (`resolveOwnerIdForCreate` di `src/naixte/mcp/tools.ts`). Desain seperti itu kembali terbuka untuk umum.

**Keputusan Pak Ahmat (2026-12-03):** membaca desain lewat link tanpa login dibiarkan terbuka. Jangan diubah tanpa permintaan baru.

---

## 15. Animasi dan Transisi (2026-12-03, belum di-commit)

**Bug yang dibetulkan:**
- Transisi halaman tidak pernah bergerak di Preview, dan Present tidak punya transisi.
- Preview selalu mulai dari halaman 1, bukan halaman yang sedang diedit.
- Breathe berhenti setelah 0,1 detik. Pop, Zoom, dan Rotate berporos di pojok. Wipe menggepengkan elemen. Arah atas/bawah terbalik.
- Mengetik catatan di Present mengulang animasi, dan huruf "n" menutup panel catatan.
- Menggeser slider durasi membuat puluhan langkah undo.
- Elemen yang sudah Exit tidak lagi muncul kembali di halaman lama saat transisi atau terbawa oleh Morph (`withoutExited` di `animations.ts` + `transition-stage.tsx`).
- Arah putar `rotate` dan `spin` diseragamkan (`left` = berlawanan jarum jam, default `right` = searah jarum jam); panel menampilkan 2 tombol arah (`Counter-clockwise` / `Clockwise`) untuk efek putar, memperbaiki highlight arah default untuk elemen lama, dan menyesuaikan label suara (Entrance / Exit / Effect sound).

**Fitur baru:** preview langsung di panel Animate; mulai On click / With previous / After previous; Entrance atau Exit; daftar urutan putar; 7 efek baru; 10 transisi termasuk Morph objek; Apply to all pages.

**Berkas utama:** `src/lib/animations.ts` (semua aturan), `src/lib/animation-node.ts`, `components/editor/canvas/transition-stage.tsx`, `canvas/preview-stage.tsx`, `use-playback.ts`, `AnimatePanel.tsx`, `PreviewOverlay.tsx`, `PresenterOverlay.tsx`, `lib/video-export.ts`, `lib/pptx/transitions.ts`, `docs/PPTX-EXPORT.md`. Test baru: `src/lib/animations.test.ts`.

**Diuji:**
- **PowerPoint asli (COM):** 10 transisi terbaca (Morph asli; Flip menjadi Fade), 13 dari 15 efek terbaca beserta pemicunya. Shake dan Flash tidak ikut. Tabel di `docs/PPTX-EXPORT.md` sudah diperbarui.
- **Browser sebagai user (mouse + keyboard, desain `UJI ANIMASI 16`):** 10/10 langkah PASS — live preview panel Animate, Start (`On click` / `With previous` / `After previous`), `Entrance`/`Exit`, slider Duration, tooltip arah, 2 tombol arah Spin (`Counter-clockwise`/`Clockwise`), reorder daftar urutan putar, transisi Morph & Push + 4 arah, Preview (`click 0 of 1` → klik Rise → klik Morph ke halaman 2 → Escape), Present (`ArrowRight` + ketik `n` di speaker notes tidak menutup panel), dan Auto-play loop.
- **Gates:** `npm run typecheck` lolos, `npm run lint` lolos, `npm run build` lolos (`.next/standalone` terbentuk), `vitest run` lolos 1921/1923 (2 gagal hanya `release-pipeline.test.ts` karena `bash` tidak tersedia di Windows).

**Belum:** uji ekspor video/GIF lewat browser, dan commit (belum di-commit).

**Masih kalah dari PowerPoint:** satu efek per elemen, tidak ada motion path, animasi per huruf/paragraf, pemicu per objek, dan waktu maju otomatis per slide.

Desain uji: "UJI CLAUDE 15" (di Trash) dan "UJI ANIMASI 16" (`/design/cmx75ocua000ds03mrycdxwmz`).

## 16. Smart Connector & Panel Diagrams — Tahap 1 + Tahap 2 (2026-12-03, belum di-commit)

**Masalah awal:**
- Tim menemukan aplikasi belum punya UI/UX maupun tool pembuat bagan (Ishikawa/Fishbone, 12 Arsitektur Bagan, Decision Tree, Radial Hub, Staircase).
- Bug tersembunyi ditemukan di `element-node.tsx`: fitur `Arrow` dan `Two-way` merender `<Line>` (bukan `<Arrow>`), sehingga mata panah tidak pernah tergambar di kanvas.

**Fitur yang dibangun:**
- **Smart Connector & Perbaikan Panah (`src/lib/connectors.ts`, `element-node.tsx`, `CanvasStage.tsx`, `PropertiesBar.tsx`, `editor-store.ts`):**
  - Mata panah tergambar konsisten (pilihan ujung: None, Arrow, Open Arrow, Dot, Diamond; gaya garis: Solid, Dashed, Dotted; label opsional di tengah konektor).
  - 3 jalur konektor: **Straight**, **Elbow (siku)**, dan **Curved (lengkung)** langsung dari toolbar atas atau tab Lines (7 varian).
  - Handle interaktif langsung di kanvas (ujung awal, ujung akhir, dan titik lengkung/tekukan tengah warna teal).
  - **Anchor Snap & Live Binding:** tarik ujung panah mendekati shape manapun → muncul 4 titik jangkar (atas/kanan/bawah/kiri) dan otomatis menempel. Saat kotak digeser atau diubah ukurannya, semua panah yang terhubung otomatis mengikuti; saat diduplikasi bersama, binding ikut dipetakan ulang.
- **Peningkatan Shape (`element-node.tsx`, `CanvasStage.tsx`, `PropertiesBar.tsx`):**
  - Border **Solid / Dashed / Dotted** pada semua shape.
  - **Teks di dalam shape** (double-click shape langsung mengetik di tengah kotak/lingkaran, atau atur lewat popover `T Label`: warna, ukuran, bold).
- **Indikator Visual Multi-Select, Drag 2 Arah & Group (`src/lib/marquee.ts`, `CanvasStage.tsx`, `types.ts`, `element-node.tsx`):**
  - Saat Shift+klik multi-objek, setiap objek yang sudah diklik menampilkan outline cyan putus-putus + titik sudut cyan (untuk panah/garis: glow cyan + titik ujung) agar langsung terlihat mana yang sudah terpilih dan mana yang belum.
  - Saat sudah digabung menjadi 1 Group, setiap anggota di dalamnya menampilkan outline ungu putus-putus.
  - Pill mini (`9.5px`) di sudut kiri atas kotak seleksi menampilkan status sangat ringkas (`N dipilih | Group` atau `Group · N | Ungroup`) dengan tombol aksi langsung.
  - **Drag Marquee 2 Arah (gaya AutoCAD/SketchUp):** drag **kiri → kanan** (kotak ungu solid) = mode Window / penuh (hanya objek yang masuk 100% ke kotak grab yang terambil); drag **kanan → kiri** (kotak cyan putus-putus) = mode Crossing / sentuh (objek yang tersentuh sebagian langsung terambil, dengan deteksi segmen akurat untuk panah diagonal).
  - **Perbaikan Klik Kanan:** `handleClick` di `element-node.tsx` mengabaikan klik kanan (`button !== 0`) dan `handleContextMenu` di `CanvasStage.tsx` mempertahankan seleksi saat klik kanan di atas objek terpilih maupun di area kosong dalam bounding box seleksi/group. `Escape` di `context-menu.tsx` menutup menu lebih dulu tanpa menghilangkan seleksi.
  - **Canva-Style Hover Focus & Floating Bars (`CanvasStage.tsx`, `Editor.tsx`, `TopBar.tsx`, `PropertiesBar.tsx`, `editor-store.ts`):**
    - Hover cursor ke objek manapun menampilkan outline fokus ungu (`#8B3DFF`) secara instan sebelum diklik.
    - Pill aksi cepat melayang di atas objek terpilih: **Lock / Unlock**, **Duplicate**, **Delete**, **`⋯` More** (plus status mini `N dipilih | Group` atau `Group · N | Ungroup`).
    - Toolbar edit objek (`ContextToolbar`) kini melayang di tengah atas kanvas sebagai floating rounded pill (header atas tetap permanen menampilkan File, Title, Save, Undo/Redo, Preview, Present, Share), dilengkapi tombol **Animate** dan **Copy Style** (*format painter*).
    - Seluruh popover toolbar (`ToolbarPopover`, `FontDropdown`, `ColorMenu`) dipindah ke `createPortal(document.body)` + capture-phase `Escape` dan wrapper tanpa `transform`, agar tidak pernah terpotong oleh `overflow-x-auto`/`backdrop-blur` pill 44px; seluruh 13 kontrol toolbar teks lolos uji klik + `Escape` di browser.
  - Bounding box `createGroupElement` dan scaling group di `element-node.tsx` diperbaiki untuk mendukung smart connector diagonal (`dx/dy` negatif).
- **Panel Diagrams (`src/lib/diagrams.ts`, `src/components/editor/panels/DiagramsPanel.tsx`, `LeftRail.tsx`, `Editor.tsx`):**
  - Tab **Diagrams** baru di Left Rail tepat di bawah `Elements`.
  - 5 tema warna siap pakai (*Ishikawa Green*, *Editorial*, *Clean Blue*, *Executive*, *NAIXTE*) + filter kategori (*All*, *Analysis*, *Flows & Trees*, *Systems*) + pencarian + kustomisasi judul & daftar node sebelum insert + 1-click insert.
  - **15 bagan siap pakai & editable:** Fishbone (Ishikawa), Timeline, Hierarchy / Org Chart, Cluster, Sequence Flow, Comparison Matrix, Causal Chain, Feedback Loop, Constellation / Network, Spectrum, Tension / Tradeoff, Stacked Isometric Layers, Decision Tree (Clear Path), Radial Hub & Spoke, dan Stepped Staircase.
- **Sinkronisasi Ekspor:** `svg-export.ts`, `pdf/vector-page.ts`, `pptx/slide-mapper.ts` (shape text ke `<p:txBody>`, smart connector ke `<a:custGeom>` + `headEnd`/`tailEnd`/`prstDash`), dan `video-export.ts`.

**Diuji:**
- **Browser sebagai user (desain `UJI BAGAN 17`, `/design/cmx77c0va000es03md0emes3u`):** 8/8 langkah PASS — tab Diagrams, Fishbone Ishikawa (tema hijau), Feedback Loop (tema Editorial + panah lengkung `+`/`−`), Decision Tree (tema Clean Blue + jalur emas), 7 konektor di Elements → Lines, mata panah asli + Curved handle, border Dashed, dan Label di dalam shape (`Kotak Bagan`).
- **Gates:** `npm run typecheck` lolos, `npm run lint` lolos, `npm run build` lolos, `vitest run` lolos 150/151 test files (termasuk `connectors.test.ts` 4/4 dan `diagrams.test.ts` 3/3; gagal hanya `release-pipeline.test.ts` karena `bash` tidak tersedia di Windows).

**Belum (opsional Tahap 3):** inline word-level text highlight (`TextSpan.highlight`), gaya hand-drawn/sketch (RoughJS), dan `git commit`.

## 17. Identitas Repo Diganti Menjadi NAIXTE (2026-12-03)

Permintaan pemilik: hilangkan identitas repo asal karena kode akan diubah total.

- Nama produk, env, cookie, kunci localStorage, MIME clipboard, dan nama berkas memakai `NAIXTE` / `naixte`. Logo dan `public/og.png` baru.
- Dokumen pribadi, pendanaan, tata kelola, dan riwayat rilis pemilik repo asal dihapus. `README.md` ditulis ulang.
- `.env` lokal: `NAIXTE_ADMIN_USERS` menggantikan nama lama, dan token MCP lama yang nilainya sama dihapus.
- Cookie berganti nama, jadi setiap user perlu login ulang satu kali.

**Nama lama yang sengaja dipertahankan:**
- `LICENSE`: baris hak cipta asal wajib ada menurut lisensi MIT. Baris `AhmatBadrunNiam` ditambahkan di atasnya.
- Kolom database aktif `naixte.slide_templates.canvix_template_slug` dan `naixte.deck_index.canvix_design_id`. Menggantinya perlu migrasi database.
- `prisma/migrations/` dan `naixte/migrations/`: riwayat migrasi yang sudah diterapkan tidak boleh diubah.
- Skrip pendek di `src/app/layout.tsx` yang memindahkan data localStorage dari kunci lama. Hapus setelah semua browser pernah membuka aplikasi.
- Prefix kunci API `cvx_`: kunci yang sudah dibuat user memakai prefix ini.
