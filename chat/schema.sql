-- One row per visitor conversation. The id is random and acts as the visitor's key to read it.
CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  tag TEXT NOT NULL UNIQUE,           -- short code in the email subject, so a reply can always find its chat
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  visitor_email TEXT,
  page TEXT,
  country TEXT,
  thread_message_id TEXT              -- Message-ID of the first email about this chat, for threading
);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id TEXT NOT NULL REFERENCES conversations(id),
  sender TEXT NOT NULL CHECK (sender IN ('visitor', 'ashwin')),
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS messages_by_conversation ON messages (conversation_id, id);

-- Every email sent about a chat, so a reply's In-Reply-To or References header leads back to it
CREATE TABLE IF NOT EXISTS email_ids (
  message_id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id)
);
