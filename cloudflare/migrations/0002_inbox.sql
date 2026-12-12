CREATE TABLE IF NOT EXISTS inbox_accounts (
 user_id TEXT PRIMARY KEY NOT NULL,
 token TEXT UNIQUE NOT NULL,
 auto_ai INTEGER NOT NULL DEFAULT 0 CHECK(auto_ai IN (0,1)),
 created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS inbox_messages (
 id TEXT PRIMARY KEY NOT NULL,
 user_id TEXT NOT NULL,
 fingerprint TEXT NOT NULL,
 sender TEXT NOT NULL,
 subject TEXT NOT NULL,
 body TEXT NOT NULL,
 received_at TEXT NOT NULL,
 suggestions TEXT,
 ai_status TEXT NOT NULL DEFAULT 'not_requested',
 UNIQUE(user_id,fingerprint)
);
CREATE INDEX IF NOT EXISTS inbox_owner_date ON inbox_messages(user_id,received_at DESC);
