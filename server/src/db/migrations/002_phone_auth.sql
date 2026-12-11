-- 002_phone_auth.sql
-- Backward-compatible SQLite migration adding E.164 phone number authentication
-- alongside existing email authentication while preserving all existing accounts.

CREATE TABLE users_new (
  id TEXT PRIMARY KEY,
  email TEXT,
  normalized_email TEXT UNIQUE,
  phone_number TEXT,
  normalized_phone TEXT UNIQUE,
  full_name TEXT,
  organization_name TEXT,
  role TEXT NOT NULL DEFAULT 'farmer' CHECK (
    role IN (
      'farmer',
      'farm_supervisor',
      'fpo_representative',
      'agricultural_consultant',
      'buyer'
    )
  ),
  password_hash TEXT NOT NULL,
  email_verified INTEGER NOT NULL DEFAULT 0 CHECK (email_verified IN (0, 1)),
  phone_verified INTEGER NOT NULL DEFAULT 0 CHECK (phone_verified IN (0, 1)),
  account_status TEXT NOT NULL DEFAULT 'active' CHECK (
    account_status IN ('active', 'suspended', 'disabled')
  ),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (normalized_email IS NOT NULL OR normalized_phone IS NOT NULL)
);

INSERT INTO users_new (
  id, email, normalized_email, phone_number, normalized_phone,
  full_name, organization_name, role, password_hash,
  email_verified, phone_verified, account_status, created_at, updated_at
)
SELECT
  id, email, normalized_email, NULL, NULL,
  full_name, organization_name, role, password_hash,
  email_verified, 0, account_status, created_at, updated_at
FROM users;

DROP TABLE users;
ALTER TABLE users_new RENAME TO users;

CREATE INDEX IF NOT EXISTS idx_users_normalized_email ON users(normalized_email);
CREATE INDEX IF NOT EXISTS idx_users_normalized_phone ON users(normalized_phone);

CREATE TABLE auth_action_tokens_new (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  normalized_email TEXT,
  normalized_phone TEXT,
  channel TEXT NOT NULL DEFAULT 'email' CHECK (channel IN ('email', 'phone')),
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('signup_password_setup', 'password_reset')),
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL,
  CHECK (normalized_email IS NOT NULL OR normalized_phone IS NOT NULL)
);

INSERT INTO auth_action_tokens_new (
  id, token_hash, normalized_email, normalized_phone, channel,
  user_id, purpose, expires_at, used_at, created_at
)
SELECT
  id, token_hash, normalized_email, NULL, 'email',
  user_id, purpose, expires_at, used_at, created_at
FROM auth_action_tokens;

DROP TABLE auth_action_tokens;
ALTER TABLE auth_action_tokens_new RENAME TO auth_action_tokens;

CREATE INDEX IF NOT EXISTS idx_action_tokens_hash ON auth_action_tokens(token_hash);

CREATE TABLE IF NOT EXISTS phone_verifications (
  id TEXT PRIMARY KEY,
  normalized_phone TEXT NOT NULL,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  provider_sid TEXT,
  purpose TEXT NOT NULL CHECK (purpose IN ('signup', 'password_reset')),
  expires_at TEXT NOT NULL,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  consumed_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_phone_verifications_lookup
  ON phone_verifications(normalized_phone, purpose, consumed_at);
