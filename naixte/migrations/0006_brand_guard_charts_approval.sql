-- NAIXTE Clean-Room Enterprise Pack (v5)
-- 1) Brand Lock & Deck Approval Workflow columns on naixte.deck_index
-- 2) Native Business Chart Layouts: Waterfall Bridge & Radar Spider Chart

ALTER TABLE naixte.deck_index
  ADD COLUMN IF NOT EXISTS brand_locked BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'draft',
  ADD COLUMN IF NOT EXISTS approval_note TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS approved_by TEXT,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_naixte_deck_approval
  ON naixte.deck_index (owner_id, approval_status);

INSERT INTO naixte.slide_templates (id, owner_id, code, title, slide_role, category, width, height, tags, slot_schema, layout_preset, summary)
VALUES
  (
    'naixte-ppt-waterfall-01', NULL, 'PPT-WATERFALL-01', 'Waterfall Bridge Chart (Financial Variance)', 'waterfall_bridge', 'presentation', 1920, 1080,
    ARRAY['ppt','waterfall','bridge','keuangan','financial','ebitda','variance','profit','chart','grafik'],
    '[{"key":"title","type":"text","required":true},{"key":"subtitle","type":"text"},{"key":"waterfall","type":"{label,value,kind?:start|delta|total,display?}[]","required":true},{"key":"takeaway","type":"text"}]'::jsonb,
    'waterfall_bridge', 'Grafik Waterfall Bridge untuk analisis jembatan laba/kas/variansi anggaran (Start -> +Positif / -Negatif -> Total).'
  ),
  (
    'naixte-ppt-radar-01', NULL, 'PPT-RADAR-01', 'Executive Radar / Spider Chart (Multi-Dimensi)', 'radar_chart', 'presentation', 1920, 1080,
    ARRAY['ppt','radar','spider','kpi','risiko','risk','maturity','benchmark','chart','grafik'],
    '[{"key":"title","type":"text","required":true},{"key":"subtitle","type":"text"},{"key":"radar","type":"{axes:string[],max?:number,series:{name,values:number[],color?}[]}","required":true},{"key":"bullets","type":"string[]"},{"key":"takeaway","type":"text"}]'::jsonb,
    'radar_chart', 'Grafik Radar multi-dimensi (5-8 sumbu) untuk perbandingan performa vs target atau profil risiko.'
  )
ON CONFLICT (id) DO UPDATE SET
  title = EXCLUDED.title,
  slide_role = EXCLUDED.slide_role,
  tags = EXCLUDED.tags,
  slot_schema = EXCLUDED.slot_schema,
  layout_preset = EXCLUDED.layout_preset,
  summary = EXCLUDED.summary,
  updated_at = NOW();
