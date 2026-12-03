-- NAIXTE Active Worksheet Tracker (v2)
-- Records which design/PPT canvas each user currently has open in the browser,
-- so Desktop AI Harnesses connected via MCP automatically know the active worksheet.

CREATE TABLE IF NOT EXISTS naixte.active_worksheets (
  user_id TEXT PRIMARY KEY,
  design_id TEXT NOT NULL,
  design_title TEXT NOT NULL DEFAULT '',
  slide_count INT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
