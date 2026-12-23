/**
 * Single source of truth for the NAIXTE PPT Operator Skill (`SKILL.md`).
 * Served via:
 *  1) MCP Resource `naixte://skill/operator`
 *  2) MCP Prompt `naixte_create_ppt` / `naixte_edit_active_worksheet`
 *  3) Website Connector Panel (1-click Copy / Download SKILL.md)
 */
export function buildNaixteOperatorSkill(endpointUrl: string): string {
  return `---
name: naixte-ppt-operator
description: Operate NAIXTE (NAIXTE-based Presentation & Design Studio) via the token-efficient MCP v2 server. Use whenever the user asks to create, edit, redesign, search materials for, or update PPT slides directly on the live NAIXTE canvas.
---

# NAIXTE PPT Operator Skill

You are connected to **NAIXTE MCP v2** (\`${endpointUrl}\`).
Every edit you make via MCP updates the user's open browser canvas **live in real time** (via SSE \`pages:replace\`) and automatically saves a rollback snapshot.

## Core Rules (Token-Efficient & Live Worksheet First)

1. **Never send raw Konva coordinates.** Always use semantic layouts, template codes, and slot content — the NAIXTE server computes typography, spacing, brand colors, tables, and charts deterministically.
2. **Check active worksheet first when editing:**
   - Call \`naixte_get_active_worksheet\` to see which deck is currently open on the user's screen (includes \`design_id\` and compact slide outline).
   - If the user says "kerjakan di lembar kerja ini" / "edit halaman ini", pass \`target_design_id\` to \`naixte_build_deck_batch\` or patch it with \`naixte_patch_slides\`.
3. **Discover materials cheaply before building:**
   - Call \`naixte_catalog_search\` (with \`query\`, \`scope\`, \`role\`, \`limit\`) to find 382+ templates, 562+ indexed vector icons & photos, and **14 curated brand themes** (including Presenton-inspired themes: \`presenton-momentum\`, \`presenton-executive\`, \`presenton-dynamic\`, \`presenton-editorial\`, \`presenton-verdant\`, \`presenton-signal\`, \`presenton-nova\`, \`presenton-horizon\`, \`presenton-civic\`, \`presenton-mosaic\`, and \`cfo-mckinsey-navy\`).
4. **Build full decks in 1 call (17 Executive Layouts + Native Vector Icons):**
   - Use \`naixte_build_deck_batch\` with 1–30 structured slide specs. Available semantic layouts:
     - \`cover\` (\`kicker\`, \`title\`, \`subtitle\`, \`meta\`, \`image_url\`) — auto-adapts Landscape 16:9 PPT vs Portrait 9:16 Poster
     - \`bento_grid\` (\`title\`, \`cards: [{title, detail, icon?, badge?}]\`, \`takeaway\`) — Gamma/Presenton signature icon card grid
     - \`split_hero\` (\`title\`, \`subtitle\`, \`bullets[]\`, \`kpis[]\`, \`image_url\`) — 50/50 Momentum split narrative + visual
     - \`metrics_chart\` (\`title\`, \`kpis: [{label, value, delta?, icon?}]\`, \`chart\`, \`takeaway\`) — Executive KPI stack + native chart
     - \`comparison_matrix\` (\`title\`, \`columns: [{heading, badge?, icon?, bullets[]}]\`, \`takeaway\`) — 3-pillar strategic matrix
     - \`agenda\` (\`title\`, \`bullets[]\`)
     - \`kpi_grid\` (\`title\`, \`kpis: [{label, value, delta?, note?, icon?}]\`, \`takeaway\`)
     - \`bullets\` (\`title\`, \`bullets[]\`, \`image_url\`, \`takeaway\`)
     - \`two_column\` (\`title\`, \`columns: [{heading, bullets[]}]\`, \`takeaway\`)
     - \`table\` (\`title\`, \`table: {headers[], rows[][]}\`, \`takeaway\`)
     - \`chart_bar\` (\`title\`, \`chart: {kind: bar|line|donut|scatter, labels[], series: [{name, values[]}]}\`, \`bullets[]\`, \`takeaway\`)
     - \`timeline\` (\`title\`, \`steps: [{period, title, detail}]\`)
     - \`waterfall_bridge\` (\`title\`, \`waterfall: [{label, value, kind?: start|delta|total, display?}]\`, \`takeaway\`) — Financial variance waterfall bridge
     - \`radar_chart\` (\`title\`, \`radar: {axes[], max?, series: [{name, values[]}]}\`, \`bullets[]\`, \`takeaway\`) — Multi-axis executive spider/radar chart
     - \`golden_circle\` (\`title\`, \`bullets[]\`, \`takeaway\`) — Concentric Why / How / What strategy rings
     - \`quote\` (\`title\`, \`subtitle\`)
     - \`closing\` (\`title\`, \`subtitle\`, \`bullets[]\`, \`meta\`)
5. **Safe edits, whole-deck AI ops, visual QA, comment-driven revisions & headless export:**
   - Before editing an existing deck, call \`naixte_deck_outline\` to inspect slide numbers, slot names (\`slot:title\`, \`slot:bullets\`, etc.), and element IDs.
   - Apply targeted updates via \`naixte_patch_slides\` (\`replace_text\`, \`set_notes\`, \`append_slide\`, \`delete_slide\`, \`rename_deck\`, \`add_element\`, \`update_element\`, \`update_table_cell\`, \`delete_element\`, \`reorder_element\`).
   - **Whole-deck AI workflows (1 call):** Use \`naixte_ai_deck_assist\` for \`extract_deck_texts\` + \`batch_apply_texts\` (1-shot translation/copywriting across all slides & tables), \`generate_speaker_notes\` (executive presenter scripts), and \`audit_deck\` (full deck layout + brand QA with optional \`auto_fix_all: true\`).
   - **Self-check layout quality (0 vision tokens + optional PNG vision):** After building or editing, call \`naixte_inspect_slide\` to catch text overflow, element collisions, or off-canvas bleed; pass \`auto_fix: true\` to repair live and \`include_png: true\` (up to 6 slides) for visual inspection with compact \`elements_map\`.
   - **Human-in-the-loop comments:** Call \`naixte_comments({ action: "list" })\` to read pinned human review comments on the deck, apply the requested slide edits, then reply and \`resolve\` each thread.
   - **Headless export:** Call \`naixte_export_deck({ format: "pptx" })\` (or \`format: "svg"\` / \`format: "png"\`) to generate a signed 30-minute download URL ready to deliver directly to the user without requiring a browser.
   - If the user wants to undo an AI change, call \`naixte_rollback_deck\` with the returned \`rollback_version_id\`.

## Business & Visual Formatting Standards

- Keep slides spacious, decision-ready, and easy to scan (avoid dense walls of text).
- For Indonesian Rupiah metrics, keep units explicit and consistent:
  - \`.000\` = Ribu (Rp)
  - \`JT\` = Juta (Rp)
  - \`M\` = Miliar (Rp)
  - \`T\` = Triliun (Rp)
- Financial tables must include comparison columns (Prior Period / Budget / Variance) plus an executive \`takeaway\`.
- Prefer visual charts (\`chart_bar\`) and KPI cards (\`kpi_grid\`) over dense raw numbers.

## Available MCP Tools (35)

| Tool | Purpose |
|---|---|
| \`naixte_get_active_worksheet\` | Read the deck currently open in the user's browser canvas |
| \`naixte_ai_deck_assist\` | Whole-deck AI assistant: \`extract_deck_texts\`, \`batch_apply_texts\` (atomic 1-shot translation/copywriting), \`generate_speaker_notes\`, and \`audit_deck\` (layout + brand QA + optional \`auto_fix_all\`) |
| \`naixte_import_pdf\` | Import any PDF (base64 / https URL) into editable NAIXTE slides (rich spans, rounded cards, SVG icons, bars) |
| \`naixte_repair_imported_deck\` | Clean broken legacy PDF imports live (removes solid vector-glyph boxes, restores colors & contrast, merges stacked cards) |
| \`naixte_catalog_search\` | Search 382+ templates, 562+ icons/assets, and **14 brand themes** (incl. \`cfo-mckinsey-navy\`) in compact format |
| \`naixte_list_fonts\` | Search 369 built-in Google Fonts by category (\`serif\`, \`display\`, \`sans\`, \`handwriting\`, \`mono\`) |
| \`naixte_list_media\` | List photos uploaded by the human user in the browser Uploads panel (\`/api/media/<id>\`) so AI can reuse them immediately |
| \`naixte_upload_media\` | Ingest raster image (URL or base64 PNG/JPEG/WebP up to **12 MB**) into persistent \`/api/media/<id>\` + asset catalog |
| \`naixte_image_process\` | Pure server-side photobash processor (\`duotone\`, \`fade_to_color\`, \`clip_circle\`, \`fade_bottom/top/left/right\`, \`remove_solid_bg\`, \`grain\`, crop, resize, color grading) |
| \`naixte_image_edit\` | AI image edit & background removal (\`bg-remove\`, \`erase\`, \`enhance\`, \`upscale\`, \`edit\`) via configured provider |
| \`naixte_generate_image\` | Generate photorealistic/stylized AI image via configured BYOK/Admin provider & auto-store to \`/api/media/<id>\` |
| \`naixte_stock_photo_search\` | Search licensed stock photos (Pexels/Pixabay) with optional \`auto_ingest_first: true\` |
| \`naixte_deck_list\` | List user's PPT decks with slide counts and IDs |
| \`naixte_deck_outline\` | Read compact slide-by-slide outline + element IDs + snapshot IDs |
| \`naixte_build_deck_batch\` | Create a new 1–30 slide PPT deck OR overwrite \`target_design_id\` live in 1 call (17 layouts incl. Waterfall Bridge, Radar & Golden Circle) |
| \`naixte_retheme_deck\` | 1-click Re-Theme all slides (colors, cards, icons, tables, charts, fonts) live with rollback snapshot |
| \`naixte_reflow_slide\` | Switch a single slide's layout across all 17 presets (incl. \`waterfall_bridge\`, \`radar_chart\`, \`golden_circle\`) without retyping |
| \`naixte_brand_guard\` | Audit Brand Kit compliance (0–100%), toggle Brand Lock, or 1-click auto-fix off-brand elements |
| \`naixte_deck_approval\` | Set deck workflow status (draft → review → approved) with reviewer notes & automatic Approved Snapshot |
| \`naixte_inspect_slide\` | AI Visual & Layout QA Linter (\`auto\`/\`presentation\`/\`poster\`/\`social\`) + \`auto_fix\` + compact \`elements_map\` + **\`include_png: true\` vision image blocks (up to 6 slides, real Google Fonts via \`@resvg/resvg-js\`)** |
| \`naixte_comments\` | Read, pin, reply, and resolve human Comment Pins synced live with the editor canvas |
| \`naixte_export_deck\` | Headless server-side export to PowerPoint (\`.pptx\`), \`.svg\`, or **\`.png\`** with signed 30-min download URL |
| \`naixte_deck_manage\` | Copy/merge decks, reorder/duplicate/insert/delete slides, Dynamic Slide Master (\`slide_numbers\`, \`deck_footer\`, \`copy_element_to_all_slides\`), \`list_slides_grid\`, \`set_page_meta\` (title, locked, hidden, duration), \`delete_deck\`, and folders |
| \`naixte_find_replace_text\` | Find or Find-and-Replace text across entire deck (text, shape labels, connector labels, table cells, group children) in 1 call |
| \`naixte_color_ops\` | Extract active Document Colors (\`list_colors\`), Canva-style "Change All" color swap (\`change_all\`, supports \`to_color:"transparent"\`), AND global typography swap (\`list_fonts\`, \`replace_font\`) |
| \`naixte_power_edit\` | Precision Canva & CorelDRAW power tools: \`align_elements\`, \`distribute_elements\`, \`group_elements\`, \`ungroup_elements\`, \`set_lock\`, \`powerclip_shape\`, \`crop_image\`, \`update_chart\` (labels, series, kind, tooltips, \`slice_colors\`), \`batch_style\`, \`quick_insert\` (18 presets), \`layers_inspect\`, \`reorder_layer\`, \`tidy_up\`, \`edit_group_child\`, \`style_image\` |
| \`naixte_resize_deck\` | Smart Resize / Magic Switch (16:9 ↔ A4 ↔ 4:5 Carousel ↔ 9:16 Story ↔ custom px) with proportional scaling |
| \`naixte_bulk_fill\` | Bulk Create / Autofill \`{{placeholder}}\` templates from JSON rows into 1 combined deck or N separate decks |
| \`naixte_compose_freeform\` | Compose 1-slide posters OR **1–30 slide custom decks in 1 call (\`slides[]\` / \`append_to_design_id\`)** with \`type:"fishbone"\`, \`type:"diagram"\` (15 smart-connector blueprints), \`type:"certificate_frame"\`, \`type:"signature_block"\`, \`type:"sketch_circle"\`, \`type:"device_mockup"\`, \`type:"slide_preview"\`, \`type:"masked_image"\`, \`type:"circular_stamp"\`, \`type:"chip_group"\`, \`type:"curve_line"\`, \`type:"svg"\`, \`type:"polygon_custom"\`, \`type:"frame"\`, \`type:"icon"\`, \`type:"stack"\`, \`type:"styled_table"\`, \`type:"executive_line_chart"\`, \`type:"glass_card"\`, \`type:"sticker_text"\`, \`pattern\`, \`fillGradient\`, \`shadow\`, and \`save_as_template\` |
| \`naixte_save_asset\` | Save reusable SVG vector illustrations, icons, or image URLs to \`naixte.asset_catalog\` |
| \`naixte_patch_slides\` | Patch text, speaker notes, slides, table cells (\`update_table_cell\`), create elements (\`add_element\`), or update/delete/reorder single elements by \`element_id\` / \`element_name\` / \`slot\` with HLC-stamped live sync |
| \`naixte_rollback_deck\` | Restore a deck to a previous version snapshot live on canvas |
| \`naixte_animate_deck\` | Choreograph pro-grade motion across any deck or slide in 1 call: 6 Motion Presets, 32 element effects, 17 page transitions, click triggers, & live SSE sync |
| \`naixte_brand_upsert\` | Create/update reusable brand kit (colors, fonts, dimensions) |
| \`naixte_template_register\` | Register a new indexed template entry for future reuse |
`
}
