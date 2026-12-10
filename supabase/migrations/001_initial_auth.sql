-- HarvestLock Supabase PostgreSQL Migration: 001_initial_auth.sql
-- Run this in Supabase Dashboard -> SQL Editor (or via Supabase CLI).
-- All tables enable Row Level Security (RLS) with zero public/anon policies so
-- sensitive hashes, OTPs, action tokens, and sessions are accessible ONLY
-- from the backend using the Supabase Secret / Service Role key.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Users table
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  normalized_email TEXT NOT NULL UNIQUE,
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
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  account_status TEXT NOT NULL DEFAULT 'active' CHECK (
    account_status IN ('active', 'suspended', 'disabled')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_normalized_email ON public.users (normalized_email);

-- 2. OTP verifications table (stores only HMAC-SHA256 hash, never plaintext OTP)
CREATE TABLE IF NOT EXISTS public.otp_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  normalized_email TEXT NOT NULL,
  user_id UUID REFERENCES public.users (id) ON DELETE CASCADE,
  otp_hash TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('signup', 'password_reset')),
  expires_at TIMESTAMPTZ NOT NULL,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_otp_lookup
  ON public.otp_verifications (normalized_email, purpose, consumed_at);

-- 3. Short-lived single-use authorization tokens after OTP verification
CREATE TABLE IF NOT EXISTS public.auth_action_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash TEXT NOT NULL UNIQUE,
  normalized_email TEXT NOT NULL,
  user_id UUID REFERENCES public.users (id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('signup_password_setup', 'password_reset')),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_action_tokens_hash ON public.auth_action_tokens (token_hash);

-- 4. Authenticated browser sessions (stores SHA-256 hash of cookie token)
CREATE TABLE IF NOT EXISTS public.sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  csrf_secret TEXT NOT NULL,
  remember_me BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON public.sessions (token_hash);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON public.sessions (user_id);

-- 5. Rate limits table
CREATE TABLE IF NOT EXISTS public.rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  window_start TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);

-- Enable Row Level Security on all authentication tables (deny all anon/client access)
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.otp_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_action_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;

-- Atomic rate limit helper
CREATE OR REPLACE FUNCTION public.hl_consume_rate_limit(
  p_key TEXT,
  p_max_requests INTEGER,
  p_window_ms BIGINT,
  p_now TIMESTAMPTZ
)
RETURNS TABLE (allowed BOOLEAN, retry_after_seconds INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER;
  v_expires_at TIMESTAMPTZ;
  v_next_expiry TIMESTAMPTZ;
BEGIN
  v_next_expiry := p_now + (p_window_ms * INTERVAL '1 millisecond');

  SELECT rl.count, rl.expires_at
  INTO v_count, v_expires_at
  FROM public.rate_limits rl
  WHERE rl.key = p_key
  FOR UPDATE;

  IF NOT FOUND OR v_expires_at <= p_now THEN
    INSERT INTO public.rate_limits (key, count, window_start, expires_at)
    VALUES (p_key, 1, p_now, v_next_expiry)
    ON CONFLICT (key) DO UPDATE
      SET count = 1,
          window_start = EXCLUDED.window_start,
          expires_at = EXCLUDED.expires_at;

    allowed := TRUE;
    retry_after_seconds := 0;
    RETURN NEXT;
    RETURN;
  END IF;

  IF v_count >= p_max_requests THEN
    allowed := FALSE;
    retry_after_seconds := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_expires_at - p_now)))::INTEGER);
    RETURN NEXT;
    RETURN;
  END IF;

  UPDATE public.rate_limits
  SET count = count + 1
  WHERE key = p_key;

  allowed := TRUE;
  retry_after_seconds := 0;
  RETURN NEXT;
END;
$$;

-- Atomic OTP issuance (invalidates prior unconsumed OTPs for the same email & purpose)
CREATE OR REPLACE FUNCTION public.hl_issue_otp(
  p_id UUID,
  p_normalized_email TEXT,
  p_user_id UUID,
  p_otp_hash TEXT,
  p_purpose TEXT,
  p_expires_at TIMESTAMPTZ,
  p_created_at TIMESTAMPTZ
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.otp_verifications
  SET consumed_at = p_created_at
  WHERE normalized_email = p_normalized_email
    AND purpose = p_purpose
    AND consumed_at IS NULL;

  INSERT INTO public.otp_verifications (
    id, normalized_email, user_id, otp_hash, purpose, expires_at, attempt_count, consumed_at, created_at
  )
  VALUES (
    p_id, p_normalized_email, p_user_id, p_otp_hash, p_purpose, p_expires_at, 0, NULL, p_created_at
  );
END;
$$;

-- Atomic OTP consumption + single-use action token creation
CREATE OR REPLACE FUNCTION public.hl_consume_otp_and_issue_action_token(
  p_otp_id UUID,
  p_token_id UUID,
  p_token_hash TEXT,
  p_normalized_email TEXT,
  p_user_id UUID,
  p_action_purpose TEXT,
  p_expires_at TIMESTAMPTZ,
  p_now TIMESTAMPTZ
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_updated INTEGER;
BEGIN
  UPDATE public.otp_verifications
  SET consumed_at = p_now
  WHERE id = p_otp_id
    AND consumed_at IS NULL;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated = 0 THEN
    RETURN FALSE;
  END IF;

  UPDATE public.auth_action_tokens
  SET used_at = p_now
  WHERE normalized_email = p_normalized_email
    AND purpose = p_action_purpose
    AND used_at IS NULL;

  INSERT INTO public.auth_action_tokens (
    id, token_hash, normalized_email, user_id, purpose, expires_at, used_at, created_at
  )
  VALUES (
    p_token_id, p_token_hash, p_normalized_email, p_user_id, p_action_purpose, p_expires_at, NULL, p_now
  );

  RETURN TRUE;
END;
$$;

-- Atomic signup completion using single-use action token
CREATE OR REPLACE FUNCTION public.hl_complete_signup_with_token(
  p_token_id UUID,
  p_user_id UUID,
  p_normalized_email TEXT,
  p_full_name TEXT,
  p_organization_name TEXT,
  p_password_hash TEXT,
  p_now TIMESTAMPTZ
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_updated INTEGER;
BEGIN
  UPDATE public.auth_action_tokens
  SET used_at = p_now
  WHERE id = p_token_id
    AND used_at IS NULL
    AND expires_at > p_now;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated = 0 THEN
    RETURN 'INVALID_TOKEN';
  END IF;

  UPDATE public.otp_verifications
  SET consumed_at = p_now
  WHERE normalized_email = p_normalized_email
    AND purpose = 'signup'
    AND consumed_at IS NULL;

  BEGIN
    INSERT INTO public.users (
      id, email, normalized_email, full_name, organization_name, role,
      password_hash, email_verified, account_status, created_at, updated_at
    )
    VALUES (
      p_user_id, p_normalized_email, p_normalized_email, p_full_name, p_organization_name,
      'farmer', p_password_hash, TRUE, 'active', p_now, p_now
    );
  EXCEPTION WHEN unique_violation THEN
    RETURN 'EMAIL_EXISTS';
  END;

  RETURN 'OK';
END;
$$;

-- Atomic password reset completion + session revocation
CREATE OR REPLACE FUNCTION public.hl_complete_password_reset_with_token(
  p_token_id UUID,
  p_user_id UUID,
  p_normalized_email TEXT,
  p_password_hash TEXT,
  p_now TIMESTAMPTZ
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_updated INTEGER;
BEGIN
  UPDATE public.auth_action_tokens
  SET used_at = p_now
  WHERE id = p_token_id
    AND used_at IS NULL
    AND expires_at > p_now;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated = 0 THEN
    RETURN 'INVALID_TOKEN';
  END IF;

  UPDATE public.users
  SET password_hash = p_password_hash,
      updated_at = p_now
  WHERE id = p_user_id;

  UPDATE public.otp_verifications
  SET consumed_at = p_now
  WHERE normalized_email = p_normalized_email
    AND purpose = 'password_reset'
    AND consumed_at IS NULL;

  UPDATE public.sessions
  SET revoked_at = p_now
  WHERE user_id = p_user_id
    AND revoked_at IS NULL;

  RETURN 'OK';
END;
$$;

-- Restrict RPC execution strictly to backend service_role
REVOKE ALL ON FUNCTION public.hl_consume_rate_limit(TEXT, INTEGER, BIGINT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.hl_issue_otp(UUID, TEXT, UUID, TEXT, TEXT, TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.hl_consume_otp_and_issue_action_token(UUID, UUID, TEXT, TEXT, UUID, TEXT, TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.hl_complete_signup_with_token(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.hl_complete_password_reset_with_token(UUID, UUID, TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.hl_consume_rate_limit(TEXT, INTEGER, BIGINT, TIMESTAMPTZ) TO service_role;
GRANT EXECUTE ON FUNCTION public.hl_issue_otp(UUID, TEXT, UUID, TEXT, TEXT, TIMESTAMPTZ, TIMESTAMPTZ) TO service_role;
GRANT EXECUTE ON FUNCTION public.hl_consume_otp_and_issue_action_token(UUID, UUID, TEXT, TEXT, UUID, TEXT, TIMESTAMPTZ, TIMESTAMPTZ) TO service_role;
GRANT EXECUTE ON FUNCTION public.hl_complete_signup_with_token(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ) TO service_role;
GRANT EXECUTE ON FUNCTION public.hl_complete_password_reset_with_token(UUID, UUID, TEXT, TEXT, TIMESTAMPTZ) TO service_role;
