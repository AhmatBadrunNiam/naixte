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
| `src/naixte/components/*` | `NaixteAuthGate.tsx`, `NaixteDbTemplatesSection.tsx`, `NaixteMcpRailItem.tsx`, `NaixteProStudioRailItem.tsx` (Human Web App Pro Studio: 3D Mockups, Photo FX, Stamp 360°, Widgets), `NaixteLayoutQaButton.tsx` (TopBar QA score & 1-click Auto-Fix), `NaixteTemplateDetail.tsx` |
| `src/naixte/client-pro-builders.ts` | Browser-safe zero-Node SVG & element builders for Pro Studio UI |

### API Routes (`src/app/api/naixte/`) & Pages (`src/app/naixte/`)
- `/api/naixte/mcp` — Streamable HTTP MCP v2 endpoint
- `/api/naixte/export` — Signed headless `.pptx` / `.svg` / `.png` download
- `/api/naixte/templates` — DB template feed for human Templates panel
- `/api/naixte/import-pptx` — PPTX importer API
- `/api/naixte/pro-tools` — Session-authenticated Human Editor API (`device_mockup`, `photo_fx`, `frame_crop`, `film_grain`, `inspect_layout`, `auto_fix_layout`, `golden_circle`)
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

## 17. Right-Drag Grab, Live Text Resize & Page Edit/Replace (2026-12-03, belum di-commit)

**Fitur baru:**
1. **Klik Kanan Tahan + Drag = Marquee Grab Objek (`CanvasStage.tsx`):**
   - Menahan klik kanan dan menggeser >= 5px di mana saja—termasuk tepat di atas objek padat/background card—langsung menarik kotak seleksi AutoCAD (kiri→kanan penuh, kanan→kiri sentuh sebagian) tanpa menggeser objek di bawahnya dan tanpa memunculkan menu konteks saat dilepas.
   - Klik kanan cepat (< 5px geser) tetap membuka menu konteks biasa.
2. **Resize Teks & Shape-Text Interaktif Live (`element-node.tsx`, `CanvasStage.tsx`):**
   - Menambahkan `onTransform` live 60fps: menarik handle samping (`middle-left` / `middle-right`, bentuk pil vertikal ala Canva) langsung me-reflow/membungkus ulang kata tanpa menggepengkan huruf; menarik handle sudut langsung menskalakan `fontSize` dan lebar secara proporsional & tajam.
   - Teks tunggal memakai 6 handle ala Canva (4 sudut + 2 pil samping); `refreshTransformer` ditahan selama `tr.isTransforming()` agar tidak memutus gestur.
   - Shape dengan label (`rect`/`ellipse` + `s.text`) juga me-reflow teks di dalamnya secara live tanpa terdistorsi.
3. **Seleksi Paper/Page + Toolbar Floating `Edit` & `Replace` (`types.ts`, `editor-store.ts`, `PropertiesBar.tsx`, `EditPagePanel.tsx`, `BackgroundPanel.tsx`, `Editor.tsx`, `TopBar.tsx`):**
   - Klik area kosong kertas slide (`page-bg`) memilih halaman (bingkai ungu di tepi kertas) dan memunculkan `PageContextToolbar` melayang di tengah atas kanvas: **Edit**, **Replace**, durasi halaman, pemilih warna/gradien, **Animate**, **Position**, dan **Reset**.
   - Panel **Edit Page**: Tools cepat (**Resize**, **Magic Layers**, **Translate**, **Magic Animate**), Page helpers (**Grid**, **Rulers**, **Duplicate**), dan 8 preset **Styles** 1-klik (ubah warna, tipografi, & tema halaman).
   - Panel **Replace**: pencarian background, lingkaran warna cepat + custom picker, **Upload image** background custom, 12 preset **Textures & Backdrops** SVG offline, gradien, dan solid palette.
   - Tipe `Background` mendukung `{ type: 'image'; src; fallbackColor? }` dan sudah disinkronkan ke `CanvasStage`, `preview-stage`, `svg-export`, `pdf/vector-page`, `pptx/slide-mapper`, dan `video-export`.

**Gates:** `npm run typecheck`, `npm run lint`, dan unit test (`connectors`, `marquee`, `diagrams`, `editor-store` 24/24) lolos bersih.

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

---

## 18. Paket M & N — Dual-Track Fishbone 5M, 15 Diagrams MCP, Certificate & Bulk CSV Studio (2026-12-03, belum di-commit)

Dibangun dengan pemisahan eksplisit dua jalur pengguna (Track 1: AI Agent MCP untuk kecepatan & presisi; Track 2: Human Web App UI untuk produktivitas browser):

### Track 1 — Paket M (AI Precision & Diagram/Certificate Engine)
- **Inline Rich-Text SVG Export Fix (`src/lib/svg-export.ts`):** `richTextSvg` kini hanya menyematkan atribut `x`/`y` pada `<tspan>` awal baris sehingga span inline bold/warna (seperti `IDR Rp2.542.129.452`) mengalir mulus mengikuti metrik font TTF asli tanpa celah kosong. Metrik lebar font serif klasik (`EB Garamond`/`Times`) dikalibrasi (`0.425`/`0.455`) di `svg-export.ts` & `slide-inspector.ts`.
- **Mode `diagram` di Inspector (`src/naixte/slide-inspector.ts`):** Deteksi otomatis slide bagan padat (`maxTextBlocks: 90`, `minFontThreshold: 8`) agar diagram 5M tidak mendapat false-positive `crowded` atau `tiny_font`.
- **Modul `src/naixte/diagram-cert-widgets.ts`:**
  - `buildFishboneDiagramElements`: generator 1-shot Ishikawa 5M/6M + rantai 5-Why anti-tabrak dengan panah konektor presisi dan lingkaran anotasi merah (`sketch_circle`) terpusat.
  - `buildSketchCircleSvgDataUrl`: oval spidol 2-lapis bergaya coretan konsultan.
  - `buildCertificateFrameElements`: bingkai sertifikat A4 Landscape (`corporate-wave`, `executive-gold`, `minimal-modern`) + watermark tipografi opsional.
  - `buildSignatureBlockElements`: blok tanggal, tanda tangan (PNG/SVG atau garis), nama, dan jabatan rata-tengah otomatis.
- **MCP Freeform Primitives Baru (`src/naixte/mcp/tools.ts`, `src/naixte/mcp/skill-doc.ts`):** `type: "fishbone"`, `type: "diagram"` (menghubungkan seluruh 15 blueprint `src/lib/diagrams.ts` ke MCP), `type: "sketch_circle"`, `type: "certificate_frame"`, dan `type: "signature_block"`.

### Track 2 — Paket N (Human Web App UI di Pro Studio)
- **Endpoint `/api/naixte/pro-tools` (`src/app/api/naixte/pro-tools/route.ts`):** Ditambah aksi terautentikasi `fishbone`, `certificate`, dan `bulk_csv` (CSV mail-merge → otomatis membuat 1 halaman sertifikat per baris peserta dengan `{{placeholder}}` + parsing RFC-4180 mendukung koma dalam tanda kutip).
- **Komponen UI `src/naixte/components/NaixteFishboneCertTabs.tsx` & `NaixteProStudioRailItem.tsx` (6 tab):**
  - Tab **Fishbone 5M**: form terstruktur 5M (Man, Material, Machine, Method, Environment) + toggle Lingkaran Merah per akar masalah + tombol cepat `+ Lingkaran Merah`.
  - Tab **Sertifikat**: builder A4 Landscape 3 tema, upload gambar tanda tangan (PNG/SVG), dan **Bulk CSV Mail-Merge** (paste CSV atau unggah file `.csv`) untuk generate puluhan sertifikat sekaligus.

### Verifikasi & Live Designs
- **Gates:** `tsc --noEmit` (0 error), `eslint` (0 error, 0 warning), `vitest run src/naixte/` (**15 test files / 39 tests passed**, termasuk `src/naixte/paket-mn.test.ts`).
- **Live Designs (Score 100/100, 0 issues):**
  - Fishbone 5M PPT (`Penurunan HPP`, 108 elemen dari 1-shot `type: "fishbone"`): `http://localhost:3000/design/cmx7d5l3i0002yk3m43784f09`
  - Appreciate Letter Certificate (`PT Harapan Jaya Multi Bisnis` — `Ahmat Badrun Ni'am`, 16 elemen): `http://localhost:3000/design/cmx7d5wj60004yk3mnip1c08o`

---

## 19. Paket P — Dual-Track Pro Motion Engine, MCP Choreography & Human Motion Studio (2026-12-03, belum di-commit)

Dibangun mengikuti prinsip `animate`, `apple-design`, `emil-design-eng`, `animation-performance`, dan `ui-ux-pro-max` dengan pemisahan dua jalur (Prioritas #1 MCP AI, #2 Human Web App UI) di atas satu pure-math engine yang sinkron antara Preview, Present, Video Export, dan PPTX Export:

### Core Physics Engine Bersama
- **11 Kurva Fisika Pro (`src/lib/animations.ts`, `src/lib/types.ts`):** tambah `appleSmooth` (critically damped), `appleBouncy`, `expoOut`, `quintOut`, `backOut`, `elasticOut`.
- **32 Efek Elemen + Multi-Phase (`entrance` + `loop` berkelanjutan setelah masuk):**
  - *Entrance baru:* `blur_in`, `scale_down` (Keynote 114%→100%), `skew_slide`, `elastic_pop`, `swing_drop`, `curtain`, `diagonal_wipe`, `flip_x`.
  - *Kinetic Text & KPI Data (`formatKineticText` + `src/lib/animation-node.ts`):* `count_up` (menghitung naik angka bisnis `IDR Rp2.542.129.452`, `Rp2,54 M`, `94,5%` dengan format pemisah ribuan utuh), `word_reveal`, `typewriter`.
  - *Emphasis Loop baru (`src/components/editor/canvas/preview-stage.tsx`):* `float`, `pulse_glow`, `heartbeat`, `wiggle`, `ken_burns`.
- **17 Transisi Halaman (`src/components/editor/canvas/transition-stage.tsx`, `src/lib/pptx/transitions.ts`):** tambah `blur_dissolve`, `dolly_zoom`, `parallax_push`, `curtain`, `iris_diamond`, `cube_3d` (termasuk pemetaan OOXML PPTX).
- **6 Motion Choreography Presets (`applyMotionPreset`):** `keynote-minimal`, `executive-crisp`, `kinetic-launch`, `editorial-glide`, `data-story`, `playful-spring` dengan analisis peran elemen (judul, angka KPI, foto, bagan/Fishbone, lingkaran anotasi) & stagger adaptif.

### Track 1 (Prioritas #1) — MCP AI Motion (`src/naixte/mcp/tools.ts`, `skill-doc.ts`)
- **Tool #29 `naixte_animate_deck`:** 1-shot preset koreografi untuk seluruh deck / slide tertentu, override transisi halaman, granular `rules[]` (by `element_id` / `element_name` / `element_type` / `match_all` + `stagger_sec` + multi-phase `loop`), rollback snapshot otomatis, & live SSE sync.
- **Integrasi Langsung:** `naixte_build_deck_batch`, `naixte_compose_freeform`, dan `naixte_patch_slides` kini menerima `motion_preset`, `motion_speed`, `transition`, dan per-element `animation`.

### Track 2 (User #2) — Human Motion Studio UI (`src/components/editor/AnimatePanel.tsx`, `src/store/editor-store.ts`, `src/app/globals.css`)
- **Library `motion` (MIT)** + CSS tokens Apple/Emil (`--nx-ease-out`, `--nx-ease-drawer`, `.nx-tactile`, `prefers-reduced-motion`).
- **3 Tab Spring-Animated (`Choreography` / `Element` / `Timeline`):** galeri 6 gaya koreografi 1-klik + apply all slides, 17 transisi halaman, kartu efek berkategori (`Entrance`, `Text & KPI`, `Loop / FX`) dengan **live CSS hover micro-preview**, pemilih **Multi-Phase Loop**, dan **Visual Mini-Timeline (Gantt Bar)** + 1-klik **Auto-Stagger** (`0.06s`, `0.12s`, `0.22s`, `Per Klik`).

---

## 20. Full-Project Bug Scan & Perbaikan (2026-12-04, belum di-commit)

7 bug nyata terdeteksi dan diperbaiki hingga seluruh 4 CI gate (`typecheck`, `lint`, `test` 100%, `build`) lulus hijau di Windows:

| # | Bug | Perbaikan | Berkas |
|---|---|---|---|
| 1 | 2 unit test `release-pipeline.test.ts` gagal terus di Windows (memanggil WSL `bash` rusak & timeout 5s) | Resolusi Git Bash (`C:\Program Files\Git\bin\bash.exe`) + path POSIX + timeout 45s | `src/lib/release-pipeline.test.ts` |
| 2 | Video export mengabaikan transisi baru Paket P (`blur_dissolve`, `iris_diamond`, `cube_3d`) | Tambah `ctx.filter` blur, clip poligon diamond, dan proyeksi `rotateY` di `drawTransitionLayer` | `src/lib/video-export.ts` |
| 3 | Panel MCP AI & Pro Studio tertutup `PageBar` (`z-30` di dalam `<nav z-30>`) | Pindah kedua `<aside>` drawer ke `createPortal(..., document.body)` | `NaixteMcpRailItem.tsx`, `NaixteProStudioRailItem.tsx` |
| 4 | Status MCP Connector hardcoded `15 Tools` & katalog hanya 15 item lama | Baca dinamis `buildNaixteTools().length` (`29`) & sinkron katalog 29 tools + `golden_circle` | `src/app/api/naixte/connector/route.ts`, `NaixteMcpRailItem.tsx` |
| 5 | Console spam `GET /api/plugins 503` tiap membuka editor saat fitur plugin off | Tunda fetch `/api/plugins` sampai desain benar-benar memuat elemen `plugin` atau ada event `naixte:plugins-changed` | `src/components/editor/apps/PluginServiceLayer.tsx` |
| 6 | Peringatan React duplicate `key` di Dashboard (6 nama duplikat di `PRESET_SIZES`) | Pakai kunci unik `${preset.name}-${preset.width}x${preset.height}-${i}` | `src/components/dashboard/Dashboard.tsx` |
| 7 | Impor CSV di `doc-outline.ts` rusak pada koma dalam kutip & terpotong 15 baris | Ganti ke parser RFC-4180 quote-aware (`parseCsvLine`) & naikkan batas ke 50 baris + unit test baru | `src/naixte/doc-outline.ts`, `src/naixte/doc-outline.test.ts` |
| 8 | N+1 DB query di `/api/ai/capabilities` (5× `UserAIProvider.findMany` paralel di PgBouncer `connection_limit=1`, 1,1–3,7s) | Coalescing in-flight + cache per-user 15s di `byok.ts` dengan invalidasi otomatis saat save/update/delete | `src/lib/ai/byok.ts` |
| 9 | Efek `blur_in` Paket P menghitung `blur` tapi belum merender blur nyata di Konva canvas | Terapkan `Konva.Filters.Blur` + `blurRadius` saat `blur > 0.25` lalu auto `clearCache()` saat selesai | `src/lib/animation-node.ts` |
| 10 | Ekstraksi PDF `doc-outline.ts` mengabaikan string heksadesimal (`<hex> Tj/TJ` / UTF-16BE dari Word & Google Docs) | Tambah `decodePdfHexString()` (Latin + UTF-16BE BOM) + unit test | `src/naixte/doc-outline.ts`, `src/naixte/doc-outline.test.ts` |
| 11 | Endpoint `/api/naixte/pro-tools` (`inspect_layout`) belum meloloskan `designType: 'diagram'` | Tambah `'diagram'` ke whitelist `inspect_layout` | `src/app/api/naixte/pro-tools/route.ts` |
| 12 | Drawer `MCP AI` & `Pro Studio` bisa saling menumpuk + double `POST set_active_worksheet` di StrictMode | Deduplikasi `lastActiveWorksheetSyncKey` + mutual-exclusion event `naixte:drawer-open` + tutup dengan `Escape` | `NaixteMcpRailItem.tsx`, `NaixteProStudioRailItem.tsx` |
| 13 | Deploy standalone tidak men-trace `sharp` untuk `/api/naixte/**` + warning Turbopack lockfile luar repo | Tambah `turbopack.root` & `outputFileTracingIncludes["/api/naixte/**"]` | `next.config.ts` |

---

## 21. Webinar 30 Slide, Perbaikan Styled Table & Paket Q — Split 2-Tab 1 Menu + Dual-Screen Pause-to-Edit Presenter (2026-12-06, belum di-commit)

### A. Deck Webinar Keuangan 30 Slide + Perbaikan `buildStyledTableElements`
- **Deck Webinar 30 Slide:** `Webinar: Analisa Keuangan dengan AI (30 Slide)` (`cmx8druk90004aw3mvxvgoo5b`, `http://localhost:3000/design/cmx8druk90004aw3mvxvgoo5b`) dibuat dari `Review-Slide-Webinar.md`, menggunakan 3 screenshot aplikasi (`/api/media/cmx8drsbs0002aw3msuqw9tpf`, `cmx8drs8z0001aw3mrrym0q28`, `cmx8drsep0003aw3m3fte2uz4`) + koreografi `executive-crisp` (skor QA `98/100`: 0 overlap, 0 overflow, 0 tiny font).
- **Perbaikan Tabel & Inspector (`src/naixte/executive-widgets.ts`, `src/naixte/mcp/tools.ts`, `src/naixte/paket-h.test.ts`):**
  - `normalizeColWidths` otomatis mengonversi proporsi pecahan (`<= 1.05`) menjadi piksel agar kolom tidak sempit, skalakan tinggi baris mengikuti `spec.height`, mendukung `cell.fill` kotak sorot per sel, meneruskan `raw.height` & `raw.headerColor`, serta menambah whitelist `design_type: 'diagram'` di `naixte_inspect_slide`.

### B. Paket Q — Split Workspace 2-Tab (1 Menu Ringan) & Dual-Screen Presenter + Edit-Live
- **Lightweight 2-Tab Split Workspace (`src/naixte/components/NaixteSplitPane.tsx`, `src/store/editor-store.ts`, `src/components/editor/TopBar.tsx`, `src/components/editor/Editor.tsx`):**
  - Membagi area kanvas berdampingan (slide lain dari deck aktif ATAU dokumen lain di workspace) menggunakan **`PreviewStage` ringan** di Tab 2 **tanpa menggandakan** `TopBar`, `LeftRail`, maupun panel sidebar.
  - Dilengkapi pemisah yang bisa digeser (`splitRatio` terkunci `[0.32..0.72]`), navigasi slide Tab 2, tombol `+ Salin` ke Tab 1, **Focus Swap 1-klik (`Edit Ini`)**, tombol `Split` di `TopBar`, dan pintasan `Ctrl+\`.
- **Dual-Screen Presenter & Edit Tanpa Kehilangan Presentasi (`src/naixte/presenter-sync.ts`, `src/app/present/[id]/page.tsx`, `src/components/editor/PresenterOverlay.tsx`, `src/components/editor/use-playback.ts`):**
  - **Operator Console (`PresenterOverlay`)** vs **Layar Audience (`/present/[id]`)** sinkron real-time melalui `BroadcastChannel` (`naixte-presenter-<designId>`), termasuk preview check **"Versi Layar Audience"** di sidebar kanan Operator, **Freeze (`F`)**, **Blackout (`B`)**, **Laser (`L`)** tersinkron, strip lompat slide cepat, dan panel **Edit Cepat (`E`)** langsung di dalam mode presentasi.
  - **Pause-to-Edit (`Esc` / `Edit Kanvas`):** Menekan `Esc` kini **menjeda** (tidak mematikan) presentasi pada posisi `(index, step, startedAt)` yang disimpan di `sessionStorage`, mempertahankan Layar Audience tetap aktif di Monitor 2, melompat ke slide tepat saat di-pause di Editor Penuh, dan memunculkan floating bar **`paused-presentation-bar`** dengan toggle `Auto-Sync`, `Kirim ke Layar`, `Lanjutkan Presentasi`, dan `Akhiri`.

**Verifikasi:** `npm run typecheck` (0 error), `npm run lint` (0 error, 0 warning), `npx vitest run --maxWorkers=2` (**156/156 files, 1966/1966 tests passed** termasuk `paket-q.test.ts` & `paket-h.test.ts`), `npm run build` (berhasil, termasuk route `ƒ /present/[id]`), serta HTTP `200` pada `/present/cmx8druk90004aw3mvxvgoo5b` dan `/design/cmx8druk90004aw3mvxvgoo5b`.

### C. Paket R — Edit Paralel Kedua Screen (1 Menu) & Workspace File Manager (`Ctrl+K`)
- **Shared Konva Action Sink (`src/components/editor/canvas/canvas-sink.ts`, `src/components/editor/canvas/element-node.tsx`):** `ElementNodeImpl` membaca `useCanvasSink()` (default ke Tab 1 `useEditorStore.getState()`, atau Tab 2 sink) sehingga seluruh elemen (Teks, Shape, Chart, Table, Gambar, PowerClip, Group) bisa digeser, di-resize/rotate via Konva `Transformer`, dan di-edit inline langsung di kedua layar tanpa duplikasi renderer.
- **Tab 2 Edit Paralel Penuh (`src/naixte/components/SplitEditableCanvas.tsx`, `src/naixte/components/NaixteSplitPane.tsx`, `src/store/editor-store.ts`):**
  - Mode **File Sama** (`openSameDesignSplit`, `updateElementsAt`, `addElementAt`, `deleteElementsAt`, `duplicateElementsAt`, `transferElementsBetweenPages`): Tab 1 & Tab 2 mengedit `pages[]` yang sama secara real-time (termasuk 2 slide berbeda atau slide sama), routing `LeftRail -> addElement` otomatis ke pane aktif (`activePane: 1 | 2`), dan salin elemen 1-klik (`← Tab 1`).
  - Mode **File Berbeda**: Tab 2 mengedit dokumen kedua lengkap dengan undo lokal (`otherPast`) + auto-save (`PUT /api/designs/[id]`) + mini contextual toolbar (`Font -/+`, `Bold`, swatch warna, `← Tab 1`, `Duplikat`, `Lock`, `Hapus`, zoom `- Fit +`).
- **Workspace File Manager & Shortcut (`src/naixte/components/NaixteFileManagerDialog.tsx`, `src/components/editor/panels/ProjectsPanel.tsx`, `src/components/editor/TopBar.tsx`, `src/components/editor/Editor.tsx`):**
  - Pintasan **`Ctrl+K`** (atau tombol `Files` di `TopBar`, `Kelola File` di header split Tab 1/Tab 2, & panel `Projects`): pencarian instan, manajemen Folder (`POST/PATCH/DELETE /api/folders`), pindah folder, rename inline, duplikat, soft-delete / pulihkan Sampah, buat file baru langsung ke Tab 1 / Tab 2, serta banner 1-klik **"Kerjakan File Ini di 2 Layar (Slide Sama / Slide Berbeda)"**.

### D. Paket S — 100% Equal Dual-Window Slot Swap, Editable PDF Import, Canva Home/Projects & Uninterrupted PowerPoint+ Presenter
- **100% Equal Multi-Window (`src/store/editor-store.ts`, `src/components/editor/Editor.tsx`, `src/naixte/components/NaixteSplitPane.tsx`):**
  - `StandbyWorkspaceDoc` + `panePages` + `switchActivePane(pane, preselectElementId)` menukar konteks editor penuh secara atomik (<1ms di RAM) antara Layar Kiri & Layar Kanan dalam **1 Chrome Menu tunggal**. Layar yang diklik langsung memasang `<CanvasStage />`, `<ContextToolbar />`, `<PageContextToolbar />`, `<PageBar />`, `<ZoomControls />`, & seluruh 15 panel LeftRail + TopBar (100% fitur terkoneksi dan setara!). Klik elemen di layar standby langsung mengaktifkan layar tersebut dan memilih objek dalam 1 klik.
- **Impor PDF ke Elemen Editable (`scripts/naixte_pdf_extract.py`, `src/app/api/naixte/import-pdf/route.ts`):**
  - Menggunakan **PyMuPDF (`fitz`)** untuk mengonversi halaman PDF (teks dengan font/ukuran/warna/bold/italic, kotak & garis vektor, latar solid, serta gambar tertanam) menjadi `DesignRecord` NAIXTE yang dapat diedit penuh; terpasang di Dashboard (`Upload PDF`), Editor (`File -> Import PDF (Editable)…`), & Python 3.9 compatible (`from __future__ import annotations`).
- **Halaman Depan & Projects Gaya Canva + Hapus Tombol Clutter (`src/components/dashboard/Dashboard.tsx`, `TemplatesPanel.tsx`, `NaixteDbTemplatesSection.tsx`):**
  - Ikon buat-desain ringkas bergaya Canva tanpa angka ukuran repetitif di Home, bagian `Continue designing` di atas Templates, tab `All projects` sejajar gambar pembanding Canva (`Recents` horizontal strip + `Folders` + `Designs`), tombol `+ Upload PDF`, serta penghapusan overlay `+ Tambah Slide` dari kartu template.
- **PowerPoint+ Presenter, All-Slides Visual Filmstrip & Live Presenter Dock (`src/components/editor/PresenterOverlay.tsx`, `src/naixte/components/NaixteLivePresenterDock.tsx`, `src/naixte/presenter-sync.ts`, `src/app/present/[id]/page.tsx`, `src/components/editor/PageBar.tsx`):**
  - Panel *Next Slide* & *Edit Next* dihapus; diganti **Visual Filmstrip semua slide** di bawah dengan ukuran piksel eksplisit & badge **`TAMPIL` / `LIVE`** — klik slide di filmstrip langsung masuk mode edit Multi-Screen di slide tsb selagi presentasi Monitor 2 tetap berjalan aman tanpa gangguan!
  - Fitur PowerPoint ekstra: Pen (`P`) & Highlighter (`H`) sinkron real-time SVG overlay ke `/present/[id]`, Clear Ink (`C`), Whiteout (`W`), Blackout (`B`/`.`), Freeze (`F`), Laser (`L`), Zoom (`Z`), All-Slides Grid (`G`), jam real-time & reset timer, serta font size catatan `A-`/`A+`.
  - **`NaixteLivePresenterDock` + Remote Safety:** Selama operator mengedit, dock live tetap menampilkan monitor kecil slide Audience, mendukung navigasi `Prev`/`Next` independen, klik Monitor 2 (`AUDIENCE_NAV`), dan tombol clicker remote nirkabel `PageUp`/`PageDown` tanpa mengganggu kursor/slide editor.

**Verifikasi Terakhir:** `npm run typecheck` (0 error), `npm run lint` (0 error, 0 warning), `npx vitest run --maxWorkers=2` (**157/157 file, 1970/1970 test lulus**, termasuk `paket-s.test.ts` & `paket-q.test.ts`), `npm run build` (lulus termasuk `/api/naixte/import-pdf`, `/design/[id]`, `/present/[id]`), serta HTTP `200` di `/`, `/design/cmx8druk90004aw3mvxvgoo5b`, dan `/present/cmx8druk90004aw3mvxvgoo5b`.

---

## 19. Perbaikan Zoom Clipping, Hover/Click Box Parity, Edit Warna Gambar & Replace In-Place (2026-12-03, belum di-commit)

1. **Perbaikan Zoom Terpotong ("kotak terpotong" saat zoom-in) (`src/components/editor/canvas/canvas-bridge.ts`, `src/components/editor/canvas/CanvasStage.tsx`):**
   - Root cause: `captureStage()` (dipanggil tiap autosave thumbnail) sebelumnya memutasi `layer.clip(rect)` pada live content `<Layer>` dan merestore `prevClip` tanpa `try/finally` (serta `layer.clip()` di Konva selalu mengembalikan objek truthy). Jika `toDataURL` error atau capture bertumpuk, `layer.clip` terkunci permanen ke kotak rect sebelum zoom sehingga zoom-in terpotong.
   - Fix: `captureStage()` kini mengekspor langsung via `layer.toDataURL({ x, y, width, height, ... })` tanpa memutasi `layer.clip(...)` (Konva offscreen `SceneCanvas` sudah crop ke `rect`), dan menyembunyikan `.editor-grid` dalam blok `try/finally`.
   - Di `CanvasStage.tsx`: memperbaiki stale `prevPanRef.current` saat zoom tombol/keyboard, menjaga posisi tetap terpusat saat panel kiri/kanan dibuka-tutup (`prevContainerRef`), dan menyinkronkan `window.devicePixelRatio` + `l.clip(null)` pada resize/browser zoom.
2. **Kesamaan Ukuran Hover vs Klik pada Teks (`src/components/editor/canvas/CanvasStage.tsx`):**
   - Sebelumnya hover outline memakai `hoveredEl.height` dari JSON (sering lebih tinggi dari teks ter-render), sedangkan Konva `<Transformer>` saat diklik mengikuti tinggi aktual node `Konva.Text`.
   - Fix: `handleStageMouseMove` membaca dimensi live node (`target.width()`, `target.height()`) + menyamakan `padding = 2 / zoom` dengan `<Transformer>`, dan `measuredSizes` (di-sync lewat `rAF`) menyamakan kotak multi-select dan posisi floating quick-bar.
3. **Edit Warna/Tint pada Gambar & Universal Replace In-Place (`src/lib/types.ts`, `src/lib/image-filters.ts`, `src/components/editor/canvas/element-node.tsx`, `src/store/editor-store.ts`, `src/components/editor/PropertiesBar.tsx`, `src/components/editor/Editor.tsx`, `src/components/editor/toolbar/popover-kit.tsx`, `src/lib/pdf/vector-page.ts`, `src/lib/pptx/slide-mapper.ts`):**
   - **Image Color / Tint:** `ImageElement` mendukung `tintColor` + `tintOpacity` (`0..1`, default `1`). `applyTintToImageData` di `image-filters.ts` mewarnai ulang piksel non-transparan dengan tetap menjaga channel alpha (siluet PNG/SVG seperti tulang fishbone langsung berubah warna bersih; opacity < 100% memberi efek tint pada foto). Tersinkron ke Canvas, Preview, Video, SVG (`feColorMatrix`), PDF, dan PPTX.
   - **Universal Replace In-Place:** `replacingElementId`, `setReplacingElementId`, dan `replaceElementInPlace` di `editor-store.ts` (otomatis terhubung ke `addElement`). Mengganti objek (upload file langsung atau pilih dari Uploads/Photos/Elements) mempertahankan `id`, `x`, `y`, `width`, `height`, `rotation`, `opacity`, `animation`, `z-index` (serta `radius`, `maskShape`, `flipH/V` untuk image→image) dan mendukung Undo penuh. Tombol **Color** & **Replace** tampil di toolbar floating `Image` (serta **Replace** di `Shape`, `Sticker`, `Frame`) + banner mode Replace di atas canvas (`Escape` untuk batal).

**Gates:** `npm run typecheck`, `npm run lint`, `vitest run` (59/59 test di `image-filters`, `editor-store`, `marquee`, `connectors`, `diagrams`), dan `npm run build` lolos bersih.

---

## 20. Paket Dual-Track 10 Fitur Canva-Parity — MCP AI Priority + Human UI/Tools (2026-12-03, belum di-commit)

Dibangun di atas satu shared pure engine (`src/lib/canva-power-ops.ts`) agar **Track 1 (MCP AI — prioritas utama)** dan **Track 2 (Human Web App UI)** selalu menghasilkan output yang identik dan teruji:

### Track 1 — MCP AI (Prioritas, total 32 MCP tools di `src/naixte/mcp/tools.ts` & `src/naixte/mcp/skill-doc.ts`)
- **`naixte_find_replace_text`** *(Fitur 2)*: cari & ganti teks lintas seluruh slide (kotak teks, label shape, label konektor, sel tabel, dan anak di dalam Group) dengan `case_sensitive`, `whole_word`, `slide_numbers`, rollback snapshot & live SSE sync.
- **`naixte_color_ops`** *(Fitur 3)*: `list_colors` (ekstrak Document Colors terurut berdasarkan frekuensi) dan `change_all` (tukar 1 warna hex ke warna baru di seluruh deck atau slide tertentu, mencakup background, stroke, dan tint gambar).
- **`naixte_power_edit`** *(Fitur 4, 5, 6, 7, 8, 9)*:
  - `batch_style`: ubah warna, font, ukuran font, bold/italic, transparansi, corner radius, border, dan shadow serentak ke banyak elemen/tipe.
  - `quick_insert`: sisip 1-shot 18 preset (`heading`, `subheading`, `body`, `rect`, `rounded-card`, `circle`, `pill-badge`, `arrow`, `elbow-arrow`, `curved-arrow`, `table`, `bar-chart`, `donut-chart`, `frame`, `diagram-fishbone`, `diagram-timeline`, `diagram-hierarchy`, `diagram-decision-tree`).
  - `layers_inspect` & `reorder_layer`: pencarian layer, filter `overlapping_element_id`, dan pindah z-index presisi.
  - `tidy_up`: 1-click Canva Tidy Up otomatis (auto deteksi row / column / 2D grid, ratakan sumbu & seragamkan jarak piksel).
  - `edit_group_child`: ubah teks/warna/properti atau hapus 1 anak langsung di dalam `GroupElement` tanpa perlu ungroup.
  - `style_image`: atur `flipH`/`flipV`, `radius`, `borderColor`/`borderWidth`, `tintColor`/`tintOpacity`, dan `shadow` pada `ImageElement`.
- **Ekstensi `naixte_deck_manage`** *(Fitur 1 & 10)*: tambah `list_slides_grid` dan `set_page_meta` (`title` & `locked` per slide atau batch) melengkapi `reorder_slides`.

### Track 2 — Human Web App UI & Tools
1. **Grid View & Drag-Reorder Halaman:** `src/components/editor/GridViewOverlay.tsx` + drag-and-drop thumbnail & tombol Grid View di `PageBar.tsx` + menu File di `TopBar.tsx`.
2. **Find & Replace Text (`Ctrl+F`):** `src/components/editor/FindReplaceDialog.tsx` — pencarian real-time, loncat antar-slide & auto-pilih elemen, toggle `Aa` / Whole Word, Replace 1 atau Replace All.
3. **Document Colors + "Change All":** `src/components/editor/toolbar/ColorMenu.tsx` kini menampilkan palet Document Colors aktif + bar footer **Change all (Semua slide / Slide ini)**.
4. **Batch Edit Multi-Select:** `PropertiesBar.tsx` saat `sel.length > 1` kini menyediakan Batch Color, Batch Font & Size, Batch Bold, Batch Transparency, dan tombol **Tidy up**.
5. **Magic Quick-Insert (`/`):** `src/components/editor/QuickInsertPalette.tsx` — tekan `/` di kanvas untuk command palette 18 preset dengan navigasi keyboard `↑↓`/`Enter`.
6. **Layers Panel Drag-Drop + Search + Tab Overlapping:** `src/components/editor/panels/LayersPanel.tsx` kini mendukung drag-and-drop `reorderLayer`, kolom pencarian, serta tab **All / Overlapping**.
7. **`Alt + Drag` Duplicate, Smart Spacing `px` Badges & Tidy Up:** `Alt + drag` di `element-node.tsx` menduplikat objek in-place, `CanvasStage.tsx` menampilkan badge jarak piksel (`24px`) saat geser dekat tetangga, dan tombol **Tidy up** hadir di Multi-Select bar serta `PositionPopover`.
8. **Edit Anak di Dalam Group:** Double-click `GroupElement` di `CanvasStage.tsx` membuka floating **Group Child Editor** untuk ubah teks, label shape, warna, atau hapus anak tanpa ungroup.
9. **Image Flip, Border, Corner Radius & Drop Shadow:** `ImageFlipPopover`, `ImageBorderRadiusPopover`, `ImageShadowPopover` di `PropertiesBar.tsx` + render `borderColor`/`borderWidth` tersinkron penuh di `element-node.tsx`, `video-export.ts`, `svg-export.ts`, `pdf/vector-page.ts`, dan `pptx/slide-mapper.ts`.
10. **Judul Halaman & Lock Page:** Field `PageData.title` & `PageData.locked` di `types.ts`, inline rename & toggle Lock di `PageBar.tsx`, `GridViewOverlay.tsx`, `PageContextToolbar`, plus guard lock + pill "Buka kunci" di `CanvasStage.tsx`.

**Gates:** `npm run typecheck`, `npm run lint`, `vitest run` (`canva-power-ops.test.ts` + seluruh suite terkait), dan `npm run build` lolos bersih.

---

## 21. Paket Dual-Track 5 Fitur Lanjutan — Interactive Charts, CorelDRAW PowerClip, Direct Group Edit, No-Fill Transparent & Full-Res Crop (2026-12-04, belum di-commit)

Semua 5 fitur dikembangkan mengikuti arsitektur Dual-Track di atas satu shared pure engine (`src/lib/canva-power-ops.ts` + `src/lib/konva-shape-clip.ts` + `src/lib/chart-geometry.ts`):

### Track 1 — MCP AI (Prioritas utama di `src/naixte/mcp/tools.ts` & `src/naixte/mcp/skill-doc.ts`)
- **`naixte_power_edit` (`powerclip_shape`)**: memasukkan gambar ke dalam shape apa pun (`rect`, `ellipse`, `triangle`, `star`, `polygon`, `path`) gaya CorelDRAW PowerClip dengan `image_src`, `scale`, `scale_x`, `scale_y`, `offset_x`, `offset_y`, `flip_h`, `flip_v`, `rotation`, atau `clear: true` (auto-probe dimensi natural gambar).
- **`naixte_power_edit` (`crop_image`)**: crop gambar full-resolution di sisi server lewat `processImageSharp` + `storeBinaryMedia` dengan fraksi `{ fx, fy, fw, fh }` (`0..1`) — berlaku universal untuk `ImageElement` MAUPUN `ShapeElement` dengan PowerClip `imageFill` tanpa menyusutkan piksel.
- **`naixte_power_edit` (`update_chart`)**: atur `slice_colors` (warna per irisan donut), `interactive_tooltip` (hover dimming + pill tooltip Canva), `labels`, `hole`, `show_values`, dan `show_legend`.
- **`naixte_color_ops` (`change_all`)**: kini mendukung `to_color: "transparent"` untuk membuat fill/stroke menjadi transparan (No Fill) secara massal.

### Track 2 — Human Web App UI & Export Parity
1. **Canva Interactive Charts (`src/lib/chart-geometry.ts`, `src/components/editor/canvas/chart-node.tsx`):**
   - Hover ke irisan donut, batang bar, atau titik garis meredupkan irisan saudara menjadi pastel lembut (`opacity = 0.28`) dan memunculkan dark floating tooltip pill (`Label: Nilai (Persen%)`) yang ter-clamp rapi di dalam area chart.
   - Mendukung warna per irisan (`ChartElement.sliceColors`) dan toggle `interactiveTooltip`.
2. **CorelDRAW PowerClip + Universal Drag-Across Mirror & Resize/Crop (`src/lib/types.ts`, `src/lib/konva-shape-clip.ts`, `src/components/editor/canvas/element-node.tsx`, `src/components/editor/canvas/CanvasStage.tsx`, `src/components/editor/CropDialog.tsx`, `src/components/editor/PropertiesBar.tsx`, `src/components/editor/Editor.tsx`, `src/store/editor-store.ts`):**
   - Klik **PowerClip / Edit Clip** di toolbar shape (atau double-click shape berisi gambar) masuk ke mode PowerClip dengan **dedicated Konva Transformer** langsung pada ghost image: bisa tarik sudut/sisi untuk besarkan/kecilkan/stretch, putar, geser, **tarik handle kanan ke kiri untuk mirror horizontal (atau bawah ke atas untuk mirror vertikal) ala CorelDRAW**, plus tombol **Crop** (Full-Res `CropDialog`), **Mirror H/V**, Zoom `25%–400%`, Reset, Ganti, Hapus, dan **Selesai** (`Escape`).
   - **Berlaku universal untuk semua gambar:** Konva Transformer utama (`flipEnabled` + `normalizeFlippedTransformBox`) kini juga mendukung drag kanan→kiri (dan atas↔bawah) untuk mirror langsung pada semua `ImageElement` (dan PowerClip `ShapeElement`) di kanvas dengan 0px jump pada sudut rotasi berapa pun.
   - Tersinkron penuh (termasuk `flipH`/`flipV`/`rotation`/`scaleX`/`scaleY`) ke semua ekspor: `video-export.ts` (PNG/MP4/WebM), `svg-export.ts` (`<clipPath>` + `<g>` transform), `pdf/vector-page.ts`, dan `pptx/slide-mapper.ts`.
3. **Direct Group Editing Tanpa Ungroup (`src/components/editor/PropertiesBar.tsx`, `src/store/editor-store.ts`, `src/lib/canva-power-ops.ts`):**
   - Memilih `GroupElement` kini langsung menampilkan warna-warna isi group (`extractGroupColors` + `replaceGroupColor` per chip warna), Font dropdown, Font Size `−/+`, Bold, Italic, tombol **Edit isi** (Group Child Editor), dan **Ungroup** langsung di toolbar atas tanpa membongkar group.
4. **No Fill / Transparan & Opacity Slider (`src/components/editor/toolbar/ColorMenu.tsx`, `src/components/editor/PropertiesBar.tsx`):**
   - `ColorMenu` kini memiliki tombol cepat lingkaran bergaris merah **No Fill (Transparan)**, tombol lebar `"No fill (Transparan)"`, dukungan input hex `"transparent"`/`"none"`, serta slider **Transparansi / Opacity** langsung di dalam popover warna.
5. **Full-Resolution Non-Shrinking Crop (`src/components/editor/CropDialog.tsx`, `src/lib/canva-power-ops.ts`):**
   - Memperbaiki bug gambar menyusut menjadi `300 × 169 px` saat crop sebagian (khususnya SVG tanpa dimensi px eksplisit dan elemen yang di-scale di kanvas).
   - `CropDialog` kini memakai koordinat ternormalisasi (`0..1`) + `computeFullResCropGeometry`: SVG di-raster pada resolusi high-DPI tajam (`>= 1600px`, maks `4096px`), gambar raster mempertahankan 100% piksel native, dan ukuran/posisi di kanvas selalu persis proporsional dengan area crop.

**Gates:** `npm run typecheck`, `npm run lint`, `vitest run` (131/131 test di 10 suite), dan `npm run build` lolos bersih.
