-- RuleRoute D1 Schema (SQLite + FTS5)
-- Database name: transit-rules-db

PRAGMA foreign_keys = ON;

-- 1. Core compliance rules (strictly transportation-centric)
CREATE TABLE IF NOT EXISTS rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL CHECK (
    category IN (
      'e-Way Bill',
      'Tax Invoice & LR',
      'Detention / Sec 129',
      'MoRTH / RTO'
    )
  ),
  title TEXT NOT NULL,
  rule_ref TEXT NOT NULL,
  effective_date TEXT NOT NULL,
  summary_plain TEXT NOT NULL,
  summary_hindi TEXT,
  old_rule_note TEXT,
  source_url TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'approved', 'archived')
  ),
  verification_status TEXT NOT NULL DEFAULT 'verified' CHECK (
    verification_status IN ('verified', 'needs_verification')
  ),
  last_verified_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_rules_status ON rules(status);
CREATE INDEX IF NOT EXISTS idx_rules_category ON rules(category);
CREATE INDEX IF NOT EXISTS idx_rules_status_category ON rules(status, category);

-- 2. State-wise intra-state e-Way Bill threshold lookup
CREATE TABLE IF NOT EXISTS state_thresholds (
  state_code TEXT PRIMARY KEY,
  state_name TEXT NOT NULL,
  intrastate_limit TEXT NOT NULL,
  notes TEXT,
  source_url TEXT NOT NULL,
  last_verified_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 3. Deduplication log for GitHub Actions daily update watcher
CREATE TABLE IF NOT EXISTS feed_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source TEXT NOT NULL,
  item_hash TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  detected_at TEXT NOT NULL DEFAULT (datetime('now')),
  matched_keyword TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_feed_log_source_date ON feed_log(source, detected_at);

-- 4. SQLite FTS5 virtual table for strict site-only keyword search & RAG
CREATE VIRTUAL TABLE IF NOT EXISTS rules_fts USING fts5(
  title,
  rule_ref,
  summary_plain,
  old_rule_note,
  content='rules',
  content_rowid='id',
  tokenize='porter unicode61'
);

-- Keep rules_fts synchronized with rules on INSERT, UPDATE, and DELETE
CREATE TRIGGER IF NOT EXISTS rules_ai AFTER INSERT ON rules BEGIN
  INSERT INTO rules_fts(rowid, title, rule_ref, summary_plain, old_rule_note)
  VALUES (new.id, new.title, new.rule_ref, new.summary_plain, new.old_rule_note);
END;

CREATE TRIGGER IF NOT EXISTS rules_ad AFTER DELETE ON rules BEGIN
  INSERT INTO rules_fts(rules_fts, rowid, title, rule_ref, summary_plain, old_rule_note)
  VALUES ('delete', old.id, old.title, old.rule_ref, old.summary_plain, old.old_rule_note);
END;

CREATE TRIGGER IF NOT EXISTS rules_au AFTER UPDATE ON rules BEGIN
  INSERT INTO rules_fts(rules_fts, rowid, title, rule_ref, summary_plain, old_rule_note)
  VALUES ('delete', old.id, old.title, old.rule_ref, old.summary_plain, old.old_rule_note);
  INSERT INTO rules_fts(rowid, title, rule_ref, summary_plain, old_rule_note)
  VALUES (new.id, new.title, new.rule_ref, new.summary_plain, new.old_rule_note);
END;
