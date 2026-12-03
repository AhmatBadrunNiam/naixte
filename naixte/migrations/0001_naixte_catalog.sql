-- NAIXTE Custom Schema (v1) — isolated from upstream Canvix `public` schema
-- Safe to run repeatedly (idempotent). Never conflicts with Prisma migrations.

CREATE SCHEMA IF NOT EXISTS naixte;

-- Immutable helper for generated tsvector columns over TEXT[] tags
CREATE OR REPLACE FUNCTION naixte.tags_to_text(arr TEXT[])
RETURNS TEXT
LANGUAGE SQL
IMMUTABLE
AS $$
  SELECT COALESCE(array_to_string(arr, ' '), '');
$$;

-- 1. Brand Profiles (structured styling + business formatting rules)
CREATE TABLE IF NOT EXISTS naixte.brand_profiles (
  id TEXT PRIMARY KEY,
  owner_id TEXT,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  palette JSONB NOT NULL,
  fonts JSONB NOT NULL,
  default_width INT NOT NULL DEFAULT 1920,
  default_height INT NOT NULL DEFAULT 1080,
  style_rules JSONB NOT NULL DEFAULT '{}'::jsonb,
  logo_refs JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_naixte_brand_owner ON naixte.brand_profiles (owner_id);

-- 2. Slide & Design Templates Catalog (compact, AI-searchable, slot-driven)
CREATE TABLE IF NOT EXISTS naixte.slide_templates (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  slide_role TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'presentation',
  width INT NOT NULL DEFAULT 1920,
  height INT NOT NULL DEFAULT 1080,
  tags TEXT[] NOT NULL DEFAULT '{}',
  slot_schema JSONB NOT NULL DEFAULT '[]'::jsonb,
  canvix_template_slug TEXT,
  layout_preset TEXT,
  summary TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  usage_count INT NOT NULL DEFAULT 0,
  search_tsv TSVECTOR GENERATED ALWAYS AS (
    to_tsvector(
      'simple',
      coalesce(code, '') || ' ' ||
      coalesce(title, '') || ' ' ||
      coalesce(slide_role, '') || ' ' ||
      coalesce(category, '') || ' ' ||
      coalesce(summary, '') || ' ' ||
      naixte.tags_to_text(tags)
    )
  ) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_naixte_tpl_tsv ON naixte.slide_templates USING GIN (search_tsv);
CREATE INDEX IF NOT EXISTS idx_naixte_tpl_tags ON naixte.slide_templates USING GIN (tags);
CREATE INDEX IF NOT EXISTS idx_naixte_tpl_role_active ON naixte.slide_templates (slide_role, is_active);

-- 3. Unified Asset Catalog (photos, icons, illustrations, brand assets)
CREATE TABLE IF NOT EXISTS naixte.asset_catalog (
  id TEXT PRIMARY KEY,
  owner_id TEXT,
  asset_type TEXT NOT NULL,
  title TEXT NOT NULL,
  tags TEXT[] NOT NULL DEFAULT '{}',
  dominant_colors TEXT[] NOT NULL DEFAULT '{}',
  source_ref TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  search_tsv TSVECTOR GENERATED ALWAYS AS (
    to_tsvector(
      'simple',
      coalesce(title, '') || ' ' ||
      coalesce(asset_type, '') || ' ' ||
      naixte.tags_to_text(tags)
    )
  ) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_naixte_asset_tsv ON naixte.asset_catalog USING GIN (search_tsv);
CREATE INDEX IF NOT EXISTS idx_naixte_asset_tags ON naixte.asset_catalog USING GIN (tags);
CREATE INDEX IF NOT EXISTS idx_naixte_asset_type ON naixte.asset_catalog (asset_type);

-- 4. Lightweight Deck Index (lets AI scan 100+ PPTs in a few hundred tokens)
CREATE TABLE IF NOT EXISTS naixte.deck_index (
  canvix_design_id TEXT PRIMARY KEY,
  owner_id TEXT,
  title TEXT NOT NULL,
  deck_type TEXT NOT NULL DEFAULT 'presentation',
  brand_profile_id TEXT,
  slide_count INT NOT NULL DEFAULT 1,
  width INT NOT NULL DEFAULT 1920,
  height INT NOT NULL DEFAULT 1080,
  tags TEXT[] NOT NULL DEFAULT '{}',
  outline_summary JSONB NOT NULL DEFAULT '[]'::jsonb,
  search_tsv TSVECTOR GENERATED ALWAYS AS (
    to_tsvector(
      'simple',
      coalesce(title, '') || ' ' ||
      coalesce(deck_type, '') || ' ' ||
      naixte.tags_to_text(tags)
    )
  ) STORED,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_naixte_deck_owner ON naixte.deck_index (owner_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_naixte_deck_tsv ON naixte.deck_index USING GIN (search_tsv);

-- 5. MCP Audit & Rollback Ledger
CREATE TABLE IF NOT EXISTS naixte.mcp_audit_log (
  id BIGSERIAL PRIMARY KEY,
  actor_kind TEXT NOT NULL,
  user_id TEXT,
  tool_name TEXT NOT NULL,
  design_id TEXT,
  snapshot_version_id TEXT,
  summary TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_naixte_audit_design ON naixte.mcp_audit_log (design_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_naixte_audit_user ON naixte.mcp_audit_log (user_id, created_at DESC);
