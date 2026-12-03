-- NAIXTE Multi-Tenant Hardening (v3)
-- Allows users to own private slide templates while protecting global (owner_id IS NULL) templates.

ALTER TABLE naixte.slide_templates
  ADD COLUMN IF NOT EXISTS owner_id TEXT;

CREATE INDEX IF NOT EXISTS idx_naixte_tpl_owner
  ON naixte.slide_templates (owner_id, is_active);
