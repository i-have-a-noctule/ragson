CREATE TABLE IF NOT EXISTS connections (
    connection_id TEXT PRIMARY KEY,
    connection_domain TEXT NOT NULL CHECK (connection_domain IN ('provider', 'infrastructure')),
    connection_type TEXT NOT NULL,
    display_name TEXT NOT NULL,
    enabled_capabilities TEXT NOT NULL DEFAULT '[]',
    settings TEXT NOT NULL,
    secret_hints TEXT NOT NULL,
    encrypted_secrets BLOB,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS connection_statuses (
    connection_id TEXT PRIMARY KEY,
    connection_domain TEXT NOT NULL CHECK (connection_domain IN ('provider', 'infrastructure')),
    state TEXT NOT NULL,
    checked_at TEXT,
    checks TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS connection_defaults (
    connection_domain TEXT NOT NULL CHECK (connection_domain IN ('provider', 'infrastructure')),
    slot TEXT NOT NULL,
    connection_id TEXT NOT NULL,
    model TEXT,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (connection_domain, slot)
);
