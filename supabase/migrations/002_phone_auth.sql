-- HarvestLock Supabase PostgreSQL Migration: 002_phone_auth.sql
-- Extends authentication schema to support E.164 phone number signup,
-- SMS OTP verification, phone login, and phone password reset while preserving
-- all existing email users and sessions.

-- 1. Extend public.users cleanly
ALTER TABLE public.users ALTER COLUMN email DROP NOT NULL;
ALTER TABLE public.users ALTER COLUMN normalized_email DROP NOT NULL;

ALTER TABLE public.users ADD COLUMN IF NOT EXISTS phone_number TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS normalized_phone TEXT UNIQUE;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS phone_verified BOOLEAN NOT NULL DEFAULT FALSE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'users_identifier_required'
  ) THEN
    ALTER TABLE public.users
      ADD CONSTRAINT users_identifier_required
      CHECK (normalized_email IS NOT NULL OR normalized_phone IS NOT NULL);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_users_normalized_phone ON public.users (normalized_phone);

-- 2. Extend public.auth_action_tokens cleanly
ALTER TABLE public.auth_action_tokens ALTER COLUMN normalized_email DROP NOT NULL;
ALTER TABLE public.auth_action_tokens ADD COLUMN IF NOT EXISTS normalized_phone TEXT;
ALTER TABLE public.auth_action_tokens ADD COLUMN IF NOT EXISTS channel TEXT NOT NULL DEFAULT 'email';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'auth_action_tokens_channel_check'
  ) THEN
    ALTER TABLE public.auth_action_tokens
      ADD CONSTRAINT auth_action_tokens_channel_check
      CHECK (channel IN ('email', 'phone'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'auth_action_tokens_identifier_check'
  ) THEN
    ALTER TABLE public.auth_action_tokens
      ADD CONSTRAINT auth_action_tokens_identifier_check
      CHECK (normalized_email IS NOT NULL OR normalized_phone IS NOT NULL);
  END IF;
END $$;

-- 3. Phone verification challenges table (SMS provider manages OTP secret/delivery)
CREATE TABLE IF NOT EXISTS public.phone_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  normalized_phone TEXT NOT NULL,
  user_id UUID REFERENCES public.users (id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  provider_sid TEXT,
  purpose TEXT NOT NULL CHECK (purpose IN ('signup', 'password_reset')),
  expires_at TIMESTAMPTZ NOT NULL,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_phone_verifications_lookup
  ON public.phone_verifications (normalized_phone, purpose, consumed_at);

ALTER TABLE public.phone_verifications ENABLE ROW LEVEL SECURITY;

-- 4. Atomic phone verification RPCs
CREATE OR REPLACE FUNCTION public.hl_issue_phone_verification(
  p_id UUID,
  p_normalized_phone TEXT,
  p_user_id UUID,
  p_provider TEXT,
  p_provider_sid TEXT,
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
  UPDATE public.phone_verifications
  SET consumed_at = p_created_at
  WHERE normalized_phone = p_normalized_phone
    AND purpose = p_purpose
    AND consumed_at IS NULL;

  INSERT INTO public.phone_verifications (
    id, normalized_phone, user_id, provider, provider_sid, purpose, expires_at, attempt_count, consumed_at, created_at
  )
  VALUES (
    p_id, p_normalized_phone, p_user_id, p_provider, p_provider_sid, p_purpose, p_expires_at, 0, NULL, p_created_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.hl_consume_phone_verification_and_issue_action_token(
  p_verification_id UUID,
  p_token_id UUID,
  p_token_hash TEXT,
  p_normalized_phone TEXT,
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
  UPDATE public.phone_verifications
  SET consumed_at = p_now
  WHERE id = p_verification_id
    AND consumed_at IS NULL;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated = 0 THEN
    RETURN FALSE;
  END IF;

  UPDATE public.auth_action_tokens
  SET used_at = p_now
  WHERE normalized_phone = p_normalized_phone
    AND channel = 'phone'
    AND purpose = p_action_purpose
    AND used_at IS NULL;

  INSERT INTO public.auth_action_tokens (
    id, token_hash, normalized_email, normalized_phone, channel, user_id, purpose, expires_at, used_at, created_at
  )
  VALUES (
    p_token_id, p_token_hash, NULL, p_normalized_phone, 'phone', p_user_id, p_action_purpose, p_expires_at, NULL, p_now
  );

  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.hl_complete_phone_signup_with_token(
  p_token_id UUID,
  p_user_id UUID,
  p_normalized_phone TEXT,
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
    AND channel = 'phone'
    AND used_at IS NULL
    AND expires_at > p_now;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated = 0 THEN
    RETURN 'INVALID_TOKEN';
  END IF;

  UPDATE public.phone_verifications
  SET consumed_at = p_now
  WHERE normalized_phone = p_normalized_phone
    AND purpose = 'signup'
    AND consumed_at IS NULL;

  BEGIN
    INSERT INTO public.users (
      id, email, normalized_email, phone_number, normalized_phone,
      full_name, organization_name, role, password_hash,
      email_verified, phone_verified, account_status, created_at, updated_at
    )
    VALUES (
      p_user_id, NULL, NULL, p_normalized_phone, p_normalized_phone,
      p_full_name, p_organization_name, 'farmer', p_password_hash,
      FALSE, TRUE, 'active', p_now, p_now
    );
  EXCEPTION WHEN unique_violation THEN
    RETURN 'PHONE_EXISTS';
  END;

  RETURN 'OK';
END;
$$;

CREATE OR REPLACE FUNCTION public.hl_complete_phone_password_reset_with_token(
  p_token_id UUID,
  p_user_id UUID,
  p_normalized_phone TEXT,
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
    AND channel = 'phone'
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

  UPDATE public.phone_verifications
  SET consumed_at = p_now
  WHERE normalized_phone = p_normalized_phone
    AND purpose = 'password_reset'
    AND consumed_at IS NULL;

  UPDATE public.sessions
  SET revoked_at = p_now
  WHERE user_id = p_user_id
    AND revoked_at IS NULL;

  RETURN 'OK';
END;
$$;

REVOKE ALL ON FUNCTION public.hl_issue_phone_verification(UUID, TEXT, UUID, TEXT, TEXT, TEXT, TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.hl_consume_phone_verification_and_issue_action_token(UUID, UUID, TEXT, TEXT, UUID, TEXT, TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.hl_complete_phone_signup_with_token(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.hl_complete_phone_password_reset_with_token(UUID, UUID, TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.hl_issue_phone_verification(UUID, TEXT, UUID, TEXT, TEXT, TEXT, TIMESTAMPTZ, TIMESTAMPTZ) TO service_role;
GRANT EXECUTE ON FUNCTION public.hl_consume_phone_verification_and_issue_action_token(UUID, UUID, TEXT, TEXT, UUID, TEXT, TIMESTAMPTZ, TIMESTAMPTZ) TO service_role;
GRANT EXECUTE ON FUNCTION public.hl_complete_phone_signup_with_token(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ) TO service_role;
GRANT EXECUTE ON FUNCTION public.hl_complete_phone_password_reset_with_token(UUID, UUID, TEXT, TEXT, TIMESTAMPTZ) TO service_role;
