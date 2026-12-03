-- NAIXTE Presenton-Inspired Theme & Executive Layout Pack (v4)
-- Adds 10 curated presentation themes + 4 advanced Presenton-grade slide layouts
-- (bento_grid, split_hero, metrics_chart, comparison_matrix).

-- 1. 10 Presenton-Inspired Brand Profiles (total 13 curated themes)
INSERT INTO naixte.brand_profiles (id, owner_id, name, description, palette, fonts, default_width, default_height, style_rules)
VALUES
  (
    'presenton-momentum', NULL, 'Momentum (Sales & Strategy)',
    'Tema putih bersih + biru kobalt & slate tegas untuk sales report, KPI, dan data storytelling',
    '{"bg":"#F8FAFC","surface":"#FFFFFF","primary":"#2563EB","secondary":"#0EA5E9","accent":"#F97316","text":"#0F172A","muted":"#475569","border":"#E2E8F0"}'::jsonb,
    '{"heading":"Plus Jakarta Sans","body":"Inter","mono":"JetBrains Mono"}'::jsonb,
    1920, 1080,
    '{"currency":"IDR","units":{"thousand":".000","million":"JT","billion":"M","trillion":"T"},"style":"momentum-clean"}'::jsonb
  ),
  (
    'presenton-executive', NULL, 'Executive (Boardroom Gold)',
    'Navy gelap prestisius + aksen emas untuk paparan BOD, pemegang saham, dan laporan tahunan',
    '{"bg":"#0B1221","surface":"#131D35","primary":"#D4AF37","secondary":"#38BDF8","accent":"#F59E0B","text":"#F8FAFC","muted":"#94A3B8","border":"#263452"}'::jsonb,
    '{"heading":"Playfair Display","body":"Inter","mono":"JetBrains Mono"}'::jsonb,
    1920, 1080,
    '{"currency":"IDR","units":{"thousand":".000","million":"JT","billion":"M","trillion":"T"},"style":"boardroom-classic"}'::jsonb
  ),
  (
    'presenton-dynamic', NULL, 'Dynamic (High-Impact Pitch)',
    'Obsidian gelap + coral elektrik untuk startup pitch deck, product launch, dan proposal kreatif',
    '{"bg":"#111116","surface":"#1C1C24","primary":"#FF5A5F","secondary":"#A855F7","accent":"#FACC15","text":"#FFFFFF","muted":"#A1A1AA","border":"#2E2E3A"}'::jsonb,
    '{"heading":"Space Grotesk","body":"Inter","mono":"JetBrains Mono"}'::jsonb,
    1920, 1080,
    '{"currency":"IDR","units":{"thousand":".000","million":"JT","billion":"M","trillion":"T"},"style":"dynamic-bold"}'::jsonb
  ),
  (
    'presenton-editorial', NULL, 'Editorial (Warm Magazine)',
    'Krem gading hangat + tinta hijau hutan untuk laporan riset, whitepaper, dan narasi korporat',
    '{"bg":"#FAF7F2","surface":"#FFFFFF","primary":"#1B4332","secondary":"#40916C","accent":"#D97706","text":"#1C1917","muted":"#57534E","border":"#E7E0D5"}'::jsonb,
    '{"heading":"Playfair Display","body":"Inter","mono":"JetBrains Mono"}'::jsonb,
    1920, 1080,
    '{"currency":"IDR","units":{"thousand":".000","million":"JT","billion":"M","trillion":"T"},"style":"editorial-serif"}'::jsonb
  ),
  (
    'presenton-verdant', NULL, 'Verdant (Growth & ESG)',
    'Hijau emerald dalam + mint segar untuk laporan pertumbuhan, agribisnis, dan keberlanjutan',
    '{"bg":"#071F1A","surface":"#0E2F28","primary":"#10B981","secondary":"#34D399","accent":"#FBBF24","text":"#ECFDF5","muted":"#A7F3D0","border":"#1D4B41"}'::jsonb,
    '{"heading":"Plus Jakarta Sans","body":"Inter","mono":"JetBrains Mono"}'::jsonb,
    1920, 1080,
    '{"currency":"IDR","units":{"thousand":".000","million":"JT","billion":"M","trillion":"T"},"style":"verdant-growth"}'::jsonb
  ),
  (
    'presenton-signal', NULL, 'Signal (Data & Analytics)',
    'Charcoal kontras tinggi + oranye amber untuk presentasi operasional, audit, dan analitik data',
    '{"bg":"#141417","surface":"#1F1F24","primary":"#F97316","secondary":"#38BDF8","accent":"#22C55E","text":"#F4F4F5","muted":"#A1A1AA","border":"#32323A"}'::jsonb,
    '{"heading":"Space Grotesk","body":"Inter","mono":"JetBrains Mono"}'::jsonb,
    1920, 1080,
    '{"currency":"IDR","units":{"thousand":".000","million":"JT","billion":"M","trillion":"T"},"style":"signal-data"}'::jsonb
  ),
  (
    'presenton-nova', NULL, 'Nova (AI & Tech Keynote)',
    'Indigo dalam + cyan neon untuk keynote teknologi, roadmap produk AI, dan arsitektur sistem',
    '{"bg":"#0B0F26","surface":"#151B3B","primary":"#06B6D4","secondary":"#8B5CF6","accent":"#F43F5E","text":"#F8FAFC","muted":"#94A3B8","border":"#27305E"}'::jsonb,
    '{"heading":"Space Grotesk","body":"Inter","mono":"JetBrains Mono"}'::jsonb,
    1920, 1080,
    '{"currency":"IDR","units":{"thousand":".000","million":"JT","billion":"M","trillion":"T"},"style":"nova-keynote"}'::jsonb
  ),
  (
    'presenton-horizon', NULL, 'Horizon (Corporate Sky)',
    'Putih sejuk + biru samudra profesional untuk proposal klien, B2B deck, dan presentasi jasa',
    '{"bg":"#F4F8FC","surface":"#FFFFFF","primary":"#0369A1","secondary":"#0284C7","accent":"#0D9488","text":"#0F172A","muted":"#475569","border":"#D8E4F0"}'::jsonb,
    '{"heading":"Plus Jakarta Sans","body":"Inter","mono":"JetBrains Mono"}'::jsonb,
    1920, 1080,
    '{"currency":"IDR","units":{"thousand":".000","million":"JT","billion":"M","trillion":"T"},"style":"horizon-corporate"}'::jsonb
  ),
  (
    'presenton-civic', NULL, 'Civic (Policy & Institutional)',
    'Abu slate terang + merah marun institusional untuk presentasi pemerintahan, hukum, dan tata kelola',
    '{"bg":"#F7F7F5","surface":"#FFFFFF","primary":"#881337","secondary":"#1E3A5F","accent":"#B45309","text":"#18181B","muted":"#52525B","border":"#E4E4E7"}'::jsonb,
    '{"heading":"Plus Jakarta Sans","body":"Inter","mono":"JetBrains Mono"}'::jsonb,
    1920, 1080,
    '{"currency":"IDR","units":{"thousand":".000","million":"JT","billion":"M","trillion":"T"},"style":"civic-formal"}'::jsonb
  ),
  (
    'presenton-mosaic', NULL, 'Mosaic (Creative Studio)',
    'Pasir hangat + terakota ekspresif untuk brand deck, campaign kreatif, dan portofolio agensi',
    '{"bg":"#FDF8F3","surface":"#FFFFFF","primary":"#C2410C","secondary":"#0F766E","accent":"#EAB308","text":"#1C1917","muted":"#57534E","border":"#EADCD0"}'::jsonb,
    '{"heading":"Space Grotesk","body":"Inter","mono":"JetBrains Mono"}'::jsonb,
    1920, 1080,
    '{"currency":"IDR","units":{"thousand":".000","million":"JT","billion":"M","trillion":"T"},"style":"mosaic-creative"}'::jsonb
  )
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  palette = EXCLUDED.palette,
  fonts = EXCLUDED.fonts,
  style_rules = EXCLUDED.style_rules,
  updated_at = NOW();

-- 2. 4 Presenton-Grade Advanced Executive Slide Layouts
INSERT INTO naixte.slide_templates (id, owner_id, code, title, slide_role, category, width, height, tags, slot_schema, layout_preset, summary)
VALUES
  (
    'naixte-ppt-bento-01', NULL, 'PPT-BENTO-01', 'Bento Feature / Insight Grid (4-6 Kartu + Icon)', 'bento_grid', 'presentation', 1920, 1080,
    ARRAY['ppt','bento','grid','cards','icon','presenton','gamma','features','ringkasan'],
    '[{"key":"title","type":"text","required":true},{"key":"subtitle","type":"text"},{"key":"cards","type":"{title,detail,icon?,badge?}[]","required":true}]'::jsonb,
    'bento_grid', 'Grid Bento modern 4-6 kartu dilengkapi badge icon vektor native (gaya Gamma/Presenton).'
  ),
  (
    'naixte-ppt-split-01', NULL, 'PPT-SPLIT-01', 'Split Hero Narrative + Visual (50/50)', 'split_hero', 'presentation', 1920, 1080,
    ARRAY['ppt','split','hero','story','visual','presenton','momentum','narrative'],
    '[{"key":"title","type":"text","required":true},{"key":"subtitle","type":"text"},{"key":"bullets","type":"string[]"},{"key":"image_url","type":"string"},{"key":"kpis","type":"{label,value}[]"}]'::jsonb,
    'split_hero', 'Layout 50/50: narasi strategis + mini KPI di kiri, visual/foto besar di kanan.'
  ),
  (
    'naixte-ppt-metric-chart-01', NULL, 'PPT-METRIC-CHART-01', 'Executive KPI Stack + Native Chart', 'metrics_chart', 'presentation', 1920, 1080,
    ARRAY['ppt','kpi','chart','grafik','keuangan','sales','presenton','executive','dashboard'],
    '[{"key":"title","type":"text","required":true},{"key":"subtitle","type":"text"},{"key":"kpis","type":"{label,value,delta?,icon?}[]","required":true},{"key":"chart","type":"{kind,labels,series[]}","required":true},{"key":"takeaway","type":"text"}]'::jsonb,
    'metrics_chart', 'Kombinasi 3 kartu KPI ber-icon di kiri + grafik batang/garis/donut native di kanan.'
  ),
  (
    'naixte-ppt-matrix-01', NULL, 'PPT-MATRIX-01', '3-Pillar Comparison / Tier Matrix', 'comparison_matrix', 'presentation', 1920, 1080,
    ARRAY['ppt','comparison','pillars','tiers','pricing','strategy','presenton','matrix'],
    '[{"key":"title","type":"text","required":true},{"key":"subtitle","type":"text"},{"key":"columns","type":"{heading,badge?,icon?,bullets[]}[]","required":true},{"key":"takeaway","type":"text"}]'::jsonb,
    'comparison_matrix', '3 kartu pilar/paket perbandingan dengan icon vektor dan kolom tengah yang disorot.'
  )
ON CONFLICT (id) DO UPDATE SET
  title = EXCLUDED.title,
  slide_role = EXCLUDED.slide_role,
  tags = EXCLUDED.tags,
  slot_schema = EXCLUDED.slot_schema,
  layout_preset = EXCLUDED.layout_preset,
  summary = EXCLUDED.summary,
  updated_at = NOW();
