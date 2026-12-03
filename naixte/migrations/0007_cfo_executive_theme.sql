-- Paket H: 14th Curated Brand Theme — CFO McKinsey White + Navy (#0F2942)
INSERT INTO naixte.brand_profiles
  (id, owner_id, name, description, palette, fonts, default_width, default_height, style_rules, updated_at)
VALUES (
  'cfo-mckinsey-navy',
  NULL,
  'CFO McKinsey White & Navy',
  'Boardroom-grade white canvas with authoritative deep navy (#0F2942), semantic red (#B91C1C) and green (#15803D) variance accents, Inter + JetBrains Mono.',
  '{
    "bg": "#FFFFFF",
    "surface": "#F8FAFC",
    "primary": "#0F2942",
    "accent": "#B91C1C",
    "text": "#111827",
    "muted": "#4B5563"
  }'::jsonb,
  '{
    "heading": "Inter",
    "body": "Inter",
    "mono": "JetBrains Mono"
  }'::jsonb,
  1920,
  1080,
  '{"tone":"boardroom-cfo","density":"spacious","top_accent_bar":"#0F2942","positive":"#15803D","negative":"#B91C1C"}'::jsonb,
  NOW()
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  palette = EXCLUDED.palette,
  fonts = EXCLUDED.fonts,
  style_rules = EXCLUDED.style_rules,
  updated_at = NOW();
