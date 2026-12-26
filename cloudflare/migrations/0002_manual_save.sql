CREATE TABLE IF NOT EXISTS user_manual_save (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    anime_data TEXT NOT NULL,
    data_version INTEGER NOT NULL,
    app_version TEXT,
    revision INTEGER NOT NULL DEFAULT 1,
    client_updated_at INTEGER,
    server_updated_at INTEGER NOT NULL,
    data_hash TEXT
);
