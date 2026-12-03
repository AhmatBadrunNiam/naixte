-- NAIXTE Catalog Seed (v1) — Brand Profiles, Semantic PPT Templates, Local Photos, & Sync from public."Template"

-- 1. Starter Brand Profiles
INSERT INTO naixte.brand_profiles (id, owner_id, name, description, palette, fonts, default_width, default_height, style_rules)
VALUES
  (
    'naixte-executive-dark',
    NULL,
    'NAIXTE Executive Dark',
    'Boardroom dark theme dengan kontras tinggi untuk laporan manajemen & pitch deck',
    '{"bg":"#0F172A","surface":"#1E293B","primary":"#38BDF8","secondary":"#818CF8","accent":"#F59E0B","text":"#F8FAFC","muted":"#94A3B8","border":"#334155"}'::jsonb,
    '{"heading":"Plus Jakarta Sans","body":"Inter","mono":"JetBrains Mono"}'::jsonb,
    1920,
    1080,
    '{"currency":"IDR","units":{"thousand":".000","million":"JT","billion":"M","trillion":"T"},"layout":"spacious-decision-ready"}'::jsonb
  ),
  (
    'naixte-boardroom-light',
    NULL,
    'NAIXTE Boardroom Light',
    'Tema putih bersih profesional untuk laporan keuangan, proposal korporat, dan audit',
    '{"bg":"#FFFFFF","surface":"#F8FAFC","primary":"#0F4C81","secondary":"#0284C7","accent":"#D97706","text":"#0F172A","muted":"#475569","border":"#CBD5E1"}'::jsonb,
    '{"heading":"Plus Jakarta Sans","body":"Inter","mono":"JetBrains Mono"}'::jsonb,
    1920,
    1080,
    '{"currency":"IDR","units":{"thousand":".000","million":"JT","billion":"M","trillion":"T"},"layout":"clean-editorial"}'::jsonb
  ),
  (
    'naixte-modern-teal',
    NULL,
    'NAIXTE Modern Teal',
    'Tema modern kontras tinggi untuk product deck, strategi bisnis, dan presentasi klien',
    '{"bg":"#0B132B","surface":"#1C2541","primary":"#00C4CC","secondary":"#7D2AE8","accent":"#FFD166","text":"#FFFFFF","muted":"#A8B2D1","border":"#3A506B"}'::jsonb,
    '{"heading":"Space Grotesk","body":"Inter","mono":"JetBrains Mono"}'::jsonb,
    1920,
    1080,
    '{"currency":"IDR","units":{"thousand":".000","million":"JT","billion":"M","trillion":"T"},"layout":"modern-product"}'::jsonb
  )
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  palette = EXCLUDED.palette,
  fonts = EXCLUDED.fonts,
  style_rules = EXCLUDED.style_rules,
  updated_at = NOW();

-- 2. Built-in Semantic PPT Slide Templates (10 core executive layouts)
INSERT INTO naixte.slide_templates (id, code, title, slide_role, category, width, height, tags, slot_schema, layout_preset, summary)
VALUES
  (
    'naixte-ppt-cover-01', 'PPT-COVER-01', 'Executive Cover Slide', 'cover', 'presentation', 1920, 1080,
    ARRAY['ppt','cover','judul','opening','executive','business'],
    '[{"key":"kicker","type":"text","max_chars":40},{"key":"title","type":"text","required":true,"max_chars":90},{"key":"subtitle","type":"text","max_chars":160},{"key":"meta","type":"text","max_chars":80}]'::jsonb,
    'cover', 'Judul utama presentasi dengan kicker kategori, subjudul, dan metadata periode/presenter.'
  ),
  (
    'naixte-ppt-agenda-01', 'PPT-AGENDA-01', 'Numbered Agenda / Daftar Isi', 'agenda', 'presentation', 1920, 1080,
    ARRAY['ppt','agenda','outline','daftar-isi','section'],
    '[{"key":"title","type":"text","required":true},{"key":"subtitle","type":"text"},{"key":"bullets","type":"string[]","required":true}]'::jsonb,
    'agenda', 'Daftar agenda bernomor 3-6 poin besar dengan kartu horizontal rapi.'
  ),
  (
    'naixte-ppt-kpi-01', 'PPT-KPI-01', 'KPI Scorecard Grid (3-4 Kartu)', 'kpi_grid', 'presentation', 1920, 1080,
    ARRAY['ppt','kpi','keuangan','financial','metrics','dashboard','scorecard'],
    '[{"key":"title","type":"text","required":true},{"key":"subtitle","type":"text"},{"key":"kpis","type":"{label,value,delta?,note?}[]","required":true},{"key":"takeaway","type":"text"}]'::jsonb,
    'kpi_grid', 'Menampilkan 3-4 angka KPI besar beserta variansi/delta dan ringkasan keputusan.'
  ),
  (
    'naixte-ppt-bullets-01', 'PPT-BULLETS-01', 'Key Takeaways / Strategic Points', 'bullets', 'presentation', 1920, 1080,
    ARRAY['ppt','bullets','poin','summary','ringkasan','strategi'],
    '[{"key":"title","type":"text","required":true},{"key":"subtitle","type":"text"},{"key":"bullets","type":"string[]","required":true},{"key":"takeaway","type":"text"}]'::jsonb,
    'bullets', 'Slide poin strategis yang lapang dengan callout highlight di bawah.'
  ),
  (
    'naixte-ppt-twocol-01', 'PPT-TWO-COL-01', 'Two-Column Comparison', 'two_column', 'presentation', 1920, 1080,
    ARRAY['ppt','comparison','perbandingan','before-after','pro-cons','two-column'],
    '[{"key":"title","type":"text","required":true},{"key":"subtitle","type":"text"},{"key":"columns","type":"{heading,bullets[]}[]","required":true}]'::jsonb,
    'two_column', 'Perbandingan 2 kolom simetris (misal: Kondisi Saat Ini vs Target, Risiko vs Mitigasi).'
  ),
  (
    'naixte-ppt-table-01', 'PPT-TABLE-01', 'Financial / Operational Table', 'table', 'presentation', 1920, 1080,
    ARRAY['ppt','table','tabel','keuangan','variansi','anggaran','comparison'],
    '[{"key":"title","type":"text","required":true},{"key":"subtitle","type":"text"},{"key":"table","type":"{headers:string[],rows:string[][]}","required":true},{"key":"takeaway","type":"text"}]'::jsonb,
    'table', 'Native Canvix Table editable untuk data keuangan, pembanding periode, dan variansi.'
  ),
  (
    'naixte-ppt-chart-01', 'PPT-CHART-01', 'Visual Chart Slide (Bar / Line / Pie)', 'chart_bar', 'presentation', 1920, 1080,
    ARRAY['ppt','chart','grafik','bar','line','pie','visualisasi','data'],
    '[{"key":"title","type":"text","required":true},{"key":"subtitle","type":"text"},{"key":"chart","type":"{kind?:bar|line|pie|donut,labels:string[],series:{name,values:number[]}[]}","required":true},{"key":"takeaway","type":"text"}]'::jsonb,
    'chart_bar', 'Native Canvix Chart visualisasi data + panel insight eksekutif.'
  ),
  (
    'naixte-ppt-timeline-01', 'PPT-TIMELINE-01', 'Horizontal Roadmap / Timeline', 'timeline', 'presentation', 1920, 1080,
    ARRAY['ppt','timeline','roadmap','tahapan','milestone','rencana'],
    '[{"key":"title","type":"text","required":true},{"key":"subtitle","type":"text"},{"key":"steps","type":"{period,title,detail}[]","required":true}]'::jsonb,
    'timeline', 'Alur 3-5 fase horizontal untuk roadmap implementasi atau jadwal proyek.'
  ),
  (
    'naixte-ppt-quote-01', 'PPT-QUOTE-01', 'Executive Statement / Quote', 'quote', 'presentation', 1920, 1080,
    ARRAY['ppt','quote','statement','highlight','visi'],
    '[{"key":"title","type":"text","required":true},{"key":"subtitle","type":"text"}]'::jsonb,
    'quote', 'Pernyataan inti atau kutipan besar berdampak tinggi di tengah kanvas.'
  ),
  (
    'naixte-ppt-closing-01', 'PPT-CLOSING-01', 'Closing / Next Steps & Contact', 'closing', 'presentation', 1920, 1080,
    ARRAY['ppt','closing','penutup','thank-you','cta','next-steps'],
    '[{"key":"title","type":"text","required":true},{"key":"subtitle","type":"text"},{"key":"bullets","type":"string[]"},{"key":"meta","type":"text"}]'::jsonb,
    'closing', 'Slide penutup dengan daftar keputusan/next steps dan info kontak.'
  )
ON CONFLICT (id) DO UPDATE SET
  title = EXCLUDED.title,
  slide_role = EXCLUDED.slide_role,
  tags = EXCLUDED.tags,
  slot_schema = EXCLUDED.slot_schema,
  layout_preset = EXCLUDED.layout_preset,
  summary = EXCLUDED.summary,
  updated_at = NOW();

-- 3. Seed bundled offline stock photos into naixte.asset_catalog
INSERT INTO naixte.asset_catalog (id, owner_id, asset_type, title, tags, source_ref)
VALUES
  ('photo-business-1', NULL, 'photo', 'Business Office 1', ARRAY['business','office','corporate','meeting'], '/photos/business-1.jpg'),
  ('photo-business-2', NULL, 'photo', 'Business Office 2', ARRAY['business','team','workspace','modern'], '/photos/business-2.jpg'),
  ('photo-business-3', NULL, 'photo', 'Business Strategy 3', ARRAY['business','strategy','executive','finance'], '/photos/business-3.jpg'),
  ('photo-business-4', NULL, 'photo', 'Business Architecture 4', ARRAY['business','building','corporate','city'], '/photos/business-4.jpg'),
  ('photo-business-5', NULL, 'photo', 'Business Workspace 5', ARRAY['business','laptop','analytics','desk'], '/photos/business-5.jpg'),
  ('photo-business-6', NULL, 'photo', 'Business Leadership 6', ARRAY['business','conference','presentation'], '/photos/business-6.jpg'),
  ('photo-abstract-1', NULL, 'photo', 'Abstract Gradient 1', ARRAY['abstract','background','modern','cover'], '/photos/abstract-1.jpg'),
  ('photo-abstract-2', NULL, 'photo', 'Abstract Gradient 2', ARRAY['abstract','background','minimal','tech'], '/photos/abstract-2.jpg'),
  ('photo-abstract-3', NULL, 'photo', 'Abstract Texture 3', ARRAY['abstract','background','geometry'], '/photos/abstract-3.jpg'),
  ('photo-nature-1', NULL, 'photo', 'Nature Landscape 1', ARRAY['nature','sustainability','esg','green'], '/photos/nature-1.jpg'),
  ('photo-people-1', NULL, 'photo', 'People Team 1', ARRAY['people','team','hr','culture'], '/photos/people-1.jpg'),
  ('photo-texture-1', NULL, 'photo', 'Minimal Texture 1', ARRAY['texture','background','clean','paper'], '/photos/texture-1.jpg')
ON CONFLICT (id) DO UPDATE SET
  title = EXCLUDED.title,
  tags = EXCLUDED.tags,
  source_ref = EXCLUDED.source_ref;

-- 4. Auto-index all upstream Canvix starter templates from public."Template" (zero duplication of heavy pages JSON!)
INSERT INTO naixte.slide_templates (
  id, code, title, slide_role, category, width, height, tags, slot_schema, canvix_template_slug, summary
)
SELECT
  'cvx-' || t.slug AS id,
  'CVX-' || UPPER(REGEXP_REPLACE(t.slug, '[^a-zA-Z0-9]+', '-', 'g')) AS code,
  t.name AS title,
  CASE
    WHEN t.category = 'presentation' THEN 'custom'
    ELSE t.category
  END AS slide_role,
  t.category,
  t.width,
  t.height,
  ARRAY[t.category, 'canvix-starter']::text[] AS tags,
  COALESCE(t.fields, '[]'::jsonb) AS slot_schema,
  t.slug AS canvix_template_slug,
  t.name || ' (' || t.category || ' ' || t.width || 'x' || t.height || ')' AS summary
FROM public."Template" t
ON CONFLICT (id) DO UPDATE SET
  title = EXCLUDED.title,
  category = EXCLUDED.category,
  width = EXCLUDED.width,
  height = EXCLUDED.height,
  slot_schema = EXCLUDED.slot_schema,
  summary = EXCLUDED.summary,
  updated_at = NOW();
