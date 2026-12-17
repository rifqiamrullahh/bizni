-- Bizni SQLite — 0010 offline account recovery
-- Only a one-way digest of a high-entropy recovery secret is stored.
CREATE TABLE account_recovery (
  user_id TEXT PRIMARY KEY,
  secret_hash TEXT NOT NULL CHECK (length(secret_hash) = 64),
  failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts BETWEEN 0 AND 20),
  locked_until TEXT,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE
) STRICT;
