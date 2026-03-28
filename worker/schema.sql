-- セッション管理テーブル
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  status TEXT NOT NULL DEFAULT 'pending',
  form_data TEXT,
  additional_data TEXT,
  completed_prompt TEXT,
  site_html TEXT,
  check_score INTEGER,
  iterations INTEGER DEFAULT 0,
  draft_url TEXT,
  client_email TEXT
);

-- 品質チェックログテーブル（PDCAループの各回の記録）
CREATE TABLE IF NOT EXISTS check_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  iteration INTEGER NOT NULL,
  score INTEGER,
  pass INTEGER DEFAULT 0,
  issues TEXT,
  summary TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (session_id) REFERENCES sessions(id)
);
