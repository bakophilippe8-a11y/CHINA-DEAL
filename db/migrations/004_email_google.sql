-- Email sign-in, Google OAuth accounts and one-time OAuth state storage.
ALTER TABLE china_deal_private.clients ADD COLUMN IF NOT EXISTS email text UNIQUE;
ALTER TABLE china_deal_private.clients ADD COLUMN IF NOT EXISTS google_sub text UNIQUE;
ALTER TABLE china_deal_private.clients ALTER COLUMN phone DROP NOT NULL;
DO $$ BEGIN
  ALTER TABLE china_deal_private.clients
    ADD CONSTRAINT clients_identifier_check CHECK (phone IS NOT NULL OR email IS NOT NULL);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS clients_email_lower_idx ON china_deal_private.clients (lower(email));

CREATE TABLE IF NOT EXISTS china_deal_private.oauth_states (
  state_hash text PRIMARY KEY,
  code_verifier text NOT NULL,
  referral_by bigint REFERENCES china_deal_private.clients(id),
  expires_at bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS oauth_states_expiry_idx ON china_deal_private.oauth_states(expires_at);

ALTER TABLE china_deal_private.oauth_states ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA china_deal_private FROM PUBLIC, anon, authenticated;
