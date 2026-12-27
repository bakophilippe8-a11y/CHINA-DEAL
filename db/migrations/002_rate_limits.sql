-- Shared, atomic rate limiting for public account endpoints.
-- The key is scoped by IP or normalized phone; the counter lives in PostgreSQL
-- so it survives restarts and is shared across server instances.
CREATE TABLE IF NOT EXISTS china_deal_private.rate_limits (
  key text PRIMARY KEY,
  count integer NOT NULL,
  window_start bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS rate_limits_window_idx ON china_deal_private.rate_limits(window_start);
ALTER TABLE china_deal_private.rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON china_deal_private.rate_limits FROM PUBLIC, anon, authenticated;
