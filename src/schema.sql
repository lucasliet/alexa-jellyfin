CREATE TABLE IF NOT EXISTS connections (id text PRIMARY KEY, server text NOT NULL, jellyfin_user text NOT NULL, credential text NOT NULL, device_id text NOT NULL, alexa_user text, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS connections_alexa_idx ON connections(alexa_user);
CREATE TABLE IF NOT EXISTS auth_flows (id text PRIMARY KEY, csrf text NOT NULL, redirect_uri text NOT NULL, state text NOT NULL, challenge text NOT NULL, pending text, expires_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS auth_codes (digest text PRIMARY KEY, connection_id text NOT NULL REFERENCES connections(id) ON DELETE CASCADE, redirect_uri text NOT NULL, challenge text NOT NULL, expires_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS oauth_tokens (access_digest text PRIMARY KEY, refresh_digest text UNIQUE NOT NULL, connection_id text NOT NULL REFERENCES connections(id) ON DELETE CASCADE, expires_at timestamptz NOT NULL, refresh_expires_at timestamptz NOT NULL);
