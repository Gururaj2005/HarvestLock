import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  ActionTokenPurpose,
  AuthChannel,
  AuthStore,
  OtpPurpose,
  RateLimitCheck,
  StoredActionTokenRecord,
  StoredOtpRecord,
  StoredPhoneVerificationRecord,
  StoredSessionWithUser,
  StoredUserRecord,
} from './authStore.ts';

function assertNoError(
  error: { message: string; code?: string } | null,
  context: string,
): void {
  if (error) {
    throw new Error(`Supabase error (${context}): ${error.message}`);
  }
}

interface SupabaseUserRow {
  id: string;
  email: string | null;
  normalized_email: string | null;
  phone_number: string | null;
  normalized_phone: string | null;
  full_name: string | null;
  organization_name: string | null;
  role: string;
  password_hash: string;
  email_verified: boolean;
  phone_verified: boolean;
  account_status: string;
}

function mapSupabaseUser(row: SupabaseUserRow): StoredUserRecord {
  return {
    id: row.id,
    email: row.email,
    normalizedEmail: row.normalized_email,
    phoneNumber: row.phone_number,
    normalizedPhone: row.normalized_phone,
    fullName: row.full_name,
    organizationName: row.organization_name,
    role: row.role,
    passwordHash: row.password_hash,
    emailVerified: Boolean(row.email_verified),
    phoneVerified: Boolean(row.phone_verified),
    accountStatus: row.account_status,
  };
}

export class SupabaseAuthStore implements AuthStore {
  public readonly backendName = 'supabase' as const;
  private readonly client: SupabaseClient;

  constructor(supabaseUrl: string, supabaseSecretKey: string) {
    this.client = createClient(supabaseUrl, supabaseSecretKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }

  async verifySchemaReady(): Promise<{ ok: boolean; reason?: string }> {
    const { error } = await this.client.from('users').select('id').limit(1);
    if (!error) {
      return { ok: true };
    }
    return {
      ok: false,
      reason: error.message,
    };
  }

  async consumeRateLimit(
    key: string,
    maxRequests: number,
    windowMs: number,
    nowMs: number,
  ): Promise<RateLimitCheck> {
    const { data, error } = await this.client.rpc('hl_consume_rate_limit', {
      p_key: key,
      p_max_requests: maxRequests,
      p_window_ms: windowMs,
      p_now: new Date(nowMs).toISOString(),
    });
    assertNoError(error, 'hl_consume_rate_limit');

    const row = (Array.isArray(data) ? data[0] : data) as
      | { allowed: boolean; retry_after_seconds: number }
      | undefined;

    return {
      allowed: Boolean(row?.allowed),
      retryAfterSeconds: Number(row?.retry_after_seconds ?? 0),
    };
  }

  async getLatestOtpCreatedAt(
    normalizedEmail: string,
    purpose: OtpPurpose,
  ): Promise<string | null> {
    const { data, error } = await this.client
      .from('otp_verifications')
      .select('created_at')
      .eq('normalized_email', normalizedEmail)
      .eq('purpose', purpose)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    assertNoError(error, 'getLatestOtpCreatedAt');
    return (data as { created_at: string } | null)?.created_at ?? null;
  }

  async getLatestPhoneVerificationCreatedAt(
    normalizedPhone: string,
    purpose: OtpPurpose,
  ): Promise<string | null> {
    const { data, error } = await this.client
      .from('phone_verifications')
      .select('created_at')
      .eq('normalized_phone', normalizedPhone)
      .eq('purpose', purpose)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    assertNoError(error, 'getLatestPhoneVerificationCreatedAt');
    return (data as { created_at: string } | null)?.created_at ?? null;
  }

  async findUserByNormalizedEmail(
    normalizedEmail: string,
  ): Promise<StoredUserRecord | null> {
    const { data, error } = await this.client
      .from('users')
      .select(
        'id, email, normalized_email, phone_number, normalized_phone, full_name, organization_name, role, password_hash, email_verified, phone_verified, account_status',
      )
      .eq('normalized_email', normalizedEmail)
      .maybeSingle();

    assertNoError(error, 'findUserByNormalizedEmail');
    return data ? mapSupabaseUser(data as SupabaseUserRow) : null;
  }

  async findUserByNormalizedPhone(
    normalizedPhone: string,
  ): Promise<StoredUserRecord | null> {
    const { data, error } = await this.client
      .from('users')
      .select(
        'id, email, normalized_email, phone_number, normalized_phone, full_name, organization_name, role, password_hash, email_verified, phone_verified, account_status',
      )
      .eq('normalized_phone', normalizedPhone)
      .maybeSingle();

    assertNoError(error, 'findUserByNormalizedPhone');
    return data ? mapSupabaseUser(data as SupabaseUserRow) : null;
  }

  async issueOtp(input: {
    id: string;
    normalizedEmail: string;
    userId: string | null;
    otpHash: string;
    purpose: OtpPurpose;
    expiresAt: string;
    createdAt: string;
  }): Promise<void> {
    const { error } = await this.client.rpc('hl_issue_otp', {
      p_id: input.id,
      p_normalized_email: input.normalizedEmail,
      p_user_id: input.userId,
      p_otp_hash: input.otpHash,
      p_purpose: input.purpose,
      p_expires_at: input.expiresAt,
      p_created_at: input.createdAt,
    });
    assertNoError(error, 'hl_issue_otp');
  }

  async deleteOtpById(id: string): Promise<void> {
    const { error } = await this.client
      .from('otp_verifications')
      .delete()
      .eq('id', id);
    assertNoError(error, 'deleteOtpById');
  }

  async findOtpByIdAndEmail(
    id: string,
    normalizedEmail: string,
    purpose: OtpPurpose,
  ): Promise<StoredOtpRecord | null> {
    const { data, error } = await this.client
      .from('otp_verifications')
      .select(
        'id, normalized_email, user_id, otp_hash, purpose, expires_at, attempt_count, consumed_at, created_at',
      )
      .eq('id', id)
      .eq('normalized_email', normalizedEmail)
      .eq('purpose', purpose)
      .maybeSingle();

    assertNoError(error, 'findOtpByIdAndEmail');
    if (!data) return null;

    const row = data as {
      id: string;
      normalized_email: string;
      user_id: string | null;
      otp_hash: string;
      purpose: OtpPurpose;
      expires_at: string;
      attempt_count: number;
      consumed_at: string | null;
      created_at: string;
    };

    return {
      id: row.id,
      normalizedEmail: row.normalized_email,
      userId: row.user_id,
      otpHash: row.otp_hash,
      purpose: row.purpose,
      expiresAt: row.expires_at,
      attemptCount: row.attempt_count,
      consumedAt: row.consumed_at,
      createdAt: row.created_at,
    };
  }

  async markOtpConsumed(id: string, consumedAt: string): Promise<void> {
    const { error } = await this.client
      .from('otp_verifications')
      .update({ consumed_at: consumedAt })
      .eq('id', id);
    assertNoError(error, 'markOtpConsumed');
  }

  async incrementOtpAttempt(
    id: string,
    nextAttemptCount: number,
    exhausted: boolean,
    nowIso: string,
  ): Promise<void> {
    const updatePayload = exhausted
      ? { attempt_count: nextAttemptCount, consumed_at: nowIso }
      : { attempt_count: nextAttemptCount };

    const { error } = await this.client
      .from('otp_verifications')
      .update(updatePayload)
      .eq('id', id);
    assertNoError(error, 'incrementOtpAttempt');
  }

  async consumeOtpAndIssueActionToken(input: {
    otpId: string;
    tokenId: string;
    tokenHash: string;
    normalizedEmail: string;
    userId: string | null;
    actionPurpose: ActionTokenPurpose;
    expiresAt: string;
    nowIso: string;
  }): Promise<boolean> {
    const { data, error } = await this.client.rpc(
      'hl_consume_otp_and_issue_action_token',
      {
        p_otp_id: input.otpId,
        p_token_id: input.tokenId,
        p_token_hash: input.tokenHash,
        p_normalized_email: input.normalizedEmail,
        p_user_id: input.userId,
        p_action_purpose: input.actionPurpose,
        p_expires_at: input.expiresAt,
        p_now: input.nowIso,
      },
    );
    assertNoError(error, 'hl_consume_otp_and_issue_action_token');
    return Boolean(data);
  }

  async issuePhoneVerification(input: {
    id: string;
    normalizedPhone: string;
    userId: string | null;
    provider: string;
    providerSid: string | null;
    purpose: OtpPurpose;
    expiresAt: string;
    createdAt: string;
  }): Promise<void> {
    const { error } = await this.client.rpc('hl_issue_phone_verification', {
      p_id: input.id,
      p_normalized_phone: input.normalizedPhone,
      p_user_id: input.userId,
      p_provider: input.provider,
      p_provider_sid: input.providerSid,
      p_purpose: input.purpose,
      p_expires_at: input.expiresAt,
      p_created_at: input.createdAt,
    });
    assertNoError(error, 'hl_issue_phone_verification');
  }

  async deletePhoneVerificationById(id: string): Promise<void> {
    const { error } = await this.client
      .from('phone_verifications')
      .delete()
      .eq('id', id);
    assertNoError(error, 'deletePhoneVerificationById');
  }

  async findPhoneVerificationByIdAndPhone(
    id: string,
    normalizedPhone: string,
    purpose: OtpPurpose,
  ): Promise<StoredPhoneVerificationRecord | null> {
    const { data, error } = await this.client
      .from('phone_verifications')
      .select(
        'id, normalized_phone, user_id, provider, provider_sid, purpose, expires_at, attempt_count, consumed_at, created_at',
      )
      .eq('id', id)
      .eq('normalized_phone', normalizedPhone)
      .eq('purpose', purpose)
      .maybeSingle();

    assertNoError(error, 'findPhoneVerificationByIdAndPhone');
    if (!data) return null;

    const row = data as {
      id: string;
      normalized_phone: string;
      user_id: string | null;
      provider: string;
      provider_sid: string | null;
      purpose: OtpPurpose;
      expires_at: string;
      attempt_count: number;
      consumed_at: string | null;
      created_at: string;
    };

    return {
      id: row.id,
      normalizedPhone: row.normalized_phone,
      userId: row.user_id,
      provider: row.provider,
      providerSid: row.provider_sid,
      purpose: row.purpose,
      expiresAt: row.expires_at,
      attemptCount: row.attempt_count,
      consumedAt: row.consumed_at,
      createdAt: row.created_at,
    };
  }

  async markPhoneVerificationConsumed(id: string, consumedAt: string): Promise<void> {
    const { error } = await this.client
      .from('phone_verifications')
      .update({ consumed_at: consumedAt })
      .eq('id', id);
    assertNoError(error, 'markPhoneVerificationConsumed');
  }

  async incrementPhoneVerificationAttempt(
    id: string,
    nextAttemptCount: number,
    exhausted: boolean,
    nowIso: string,
  ): Promise<void> {
    const updatePayload = exhausted
      ? { attempt_count: nextAttemptCount, consumed_at: nowIso }
      : { attempt_count: nextAttemptCount };

    const { error } = await this.client
      .from('phone_verifications')
      .update(updatePayload)
      .eq('id', id);
    assertNoError(error, 'incrementPhoneVerificationAttempt');
  }

  async consumePhoneVerificationAndIssueActionToken(input: {
    verificationId: string;
    tokenId: string;
    tokenHash: string;
    normalizedPhone: string;
    userId: string | null;
    actionPurpose: ActionTokenPurpose;
    expiresAt: string;
    nowIso: string;
  }): Promise<boolean> {
    const { data, error } = await this.client.rpc(
      'hl_consume_phone_verification_and_issue_action_token',
      {
        p_verification_id: input.verificationId,
        p_token_id: input.tokenId,
        p_token_hash: input.tokenHash,
        p_normalized_phone: input.normalizedPhone,
        p_user_id: input.userId,
        p_action_purpose: input.actionPurpose,
        p_expires_at: input.expiresAt,
        p_now: input.nowIso,
      },
    );
    assertNoError(error, 'hl_consume_phone_verification_and_issue_action_token');
    return Boolean(data);
  }

  async findActionTokenByHash(
    tokenHash: string,
  ): Promise<StoredActionTokenRecord | null> {
    const { data, error } = await this.client
      .from('auth_action_tokens')
      .select(
        'id, normalized_email, normalized_phone, channel, user_id, purpose, expires_at, used_at',
      )
      .eq('token_hash', tokenHash)
      .maybeSingle();

    assertNoError(error, 'findActionTokenByHash');
    if (!data) return null;

    const row = data as {
      id: string;
      normalized_email: string | null;
      normalized_phone: string | null;
      channel: AuthChannel;
      user_id: string | null;
      purpose: ActionTokenPurpose;
      expires_at: string;
      used_at: string | null;
    };

    return {
      id: row.id,
      normalizedEmail: row.normalized_email,
      normalizedPhone: row.normalized_phone,
      channel: row.channel ?? 'email',
      userId: row.user_id,
      purpose: row.purpose,
      expiresAt: row.expires_at,
      usedAt: row.used_at,
    };
  }

  async completeSignupWithToken(input: {
    tokenId: string;
    userId: string;
    normalizedEmail: string;
    fullName: string | null;
    organizationName: string | null;
    passwordHash: string;
    nowIso: string;
  }): Promise<'OK' | 'INVALID_TOKEN' | 'EMAIL_EXISTS'> {
    const { data, error } = await this.client.rpc('hl_complete_signup_with_token', {
      p_token_id: input.tokenId,
      p_user_id: input.userId,
      p_normalized_email: input.normalizedEmail,
      p_full_name: input.fullName,
      p_organization_name: input.organizationName,
      p_password_hash: input.passwordHash,
      p_now: input.nowIso,
    });
    assertNoError(error, 'hl_complete_signup_with_token');
    if (data === 'EMAIL_EXISTS' || data === 'INVALID_TOKEN') {
      return data;
    }
    return 'OK';
  }

  async completePhoneSignupWithToken(input: {
    tokenId: string;
    userId: string;
    normalizedPhone: string;
    fullName: string | null;
    organizationName: string | null;
    passwordHash: string;
    nowIso: string;
  }): Promise<'OK' | 'INVALID_TOKEN' | 'PHONE_EXISTS'> {
    const { data, error } = await this.client.rpc(
      'hl_complete_phone_signup_with_token',
      {
        p_token_id: input.tokenId,
        p_user_id: input.userId,
        p_normalized_phone: input.normalizedPhone,
        p_full_name: input.fullName,
        p_organization_name: input.organizationName,
        p_password_hash: input.passwordHash,
        p_now: input.nowIso,
      },
    );
    assertNoError(error, 'hl_complete_phone_signup_with_token');
    if (data === 'PHONE_EXISTS' || data === 'INVALID_TOKEN') {
      return data;
    }
    return 'OK';
  }

  async createSession(input: {
    id: string;
    tokenHash: string;
    userId: string;
    csrfSecret: string;
    rememberMe: boolean;
    expiresAt: string;
    createdAt: string;
  }): Promise<void> {
    const { error } = await this.client.from('sessions').insert({
      id: input.id,
      token_hash: input.tokenHash,
      user_id: input.userId,
      csrf_secret: input.csrfSecret,
      remember_me: input.rememberMe,
      expires_at: input.expiresAt,
      revoked_at: null,
      created_at: input.createdAt,
      last_seen_at: input.createdAt,
    });
    assertNoError(error, 'createSession');
  }

  async findSessionWithUserByTokenHash(
    tokenHash: string,
  ): Promise<StoredSessionWithUser | null> {
    const { data, error } = await this.client
      .from('sessions')
      .select(
        `id, csrf_secret, expires_at, revoked_at,
         users!inner (
           id, email, normalized_email, phone_number, normalized_phone,
           full_name, organization_name, role, email_verified, phone_verified, account_status
         )`,
      )
      .eq('token_hash', tokenHash)
      .maybeSingle();

    assertNoError(error, 'findSessionWithUserByTokenHash');
    if (!data) return null;

    const row = data as unknown as {
      id: string;
      csrf_secret: string;
      expires_at: string;
      revoked_at: string | null;
      users: Omit<SupabaseUserRow, 'password_hash'>;
    };

    return {
      sessionId: row.id,
      csrfSecret: row.csrf_secret,
      sessionExpiresAt: row.expires_at,
      revokedAt: row.revoked_at,
      user: {
        id: row.users.id,
        email: row.users.email,
        normalizedEmail: row.users.normalized_email,
        phoneNumber: row.users.phone_number,
        normalizedPhone: row.users.normalized_phone,
        fullName: row.users.full_name,
        organizationName: row.users.organization_name,
        role: row.users.role,
        emailVerified: Boolean(row.users.email_verified),
        phoneVerified: Boolean(row.users.phone_verified),
        accountStatus: row.users.account_status,
      },
    };
  }

  async touchSessionLastSeen(sessionId: string, nowIso: string): Promise<void> {
    const { error } = await this.client
      .from('sessions')
      .update({ last_seen_at: nowIso })
      .eq('id', sessionId);
    assertNoError(error, 'touchSessionLastSeen');
  }

  async findActiveSessionCsrfByTokenHash(
    tokenHash: string,
  ): Promise<{ id: string; csrfSecret: string } | null> {
    const { data, error } = await this.client
      .from('sessions')
      .select('id, csrf_secret')
      .eq('token_hash', tokenHash)
      .is('revoked_at', null)
      .maybeSingle();

    assertNoError(error, 'findActiveSessionCsrfByTokenHash');
    if (!data) return null;

    const row = data as { id: string; csrf_secret: string };
    return { id: row.id, csrfSecret: row.csrf_secret };
  }

  async revokeSessionById(sessionId: string, nowIso: string): Promise<void> {
    const { error } = await this.client
      .from('sessions')
      .update({ revoked_at: nowIso })
      .eq('id', sessionId);
    assertNoError(error, 'revokeSessionById');
  }

  async completePasswordResetWithToken(input: {
    tokenId: string;
    userId: string;
    normalizedEmail: string;
    passwordHash: string;
    nowIso: string;
  }): Promise<'OK' | 'INVALID_TOKEN'> {
    const { data, error } = await this.client.rpc(
      'hl_complete_password_reset_with_token',
      {
        p_token_id: input.tokenId,
        p_user_id: input.userId,
        p_normalized_email: input.normalizedEmail,
        p_password_hash: input.passwordHash,
        p_now: input.nowIso,
      },
    );
    assertNoError(error, 'hl_complete_password_reset_with_token');
    return data === 'INVALID_TOKEN' ? 'INVALID_TOKEN' : 'OK';
  }

  async completePhonePasswordResetWithToken(input: {
    tokenId: string;
    userId: string;
    normalizedPhone: string;
    passwordHash: string;
    nowIso: string;
  }): Promise<'OK' | 'INVALID_TOKEN'> {
    const { data, error } = await this.client.rpc(
      'hl_complete_phone_password_reset_with_token',
      {
        p_token_id: input.tokenId,
        p_user_id: input.userId,
        p_normalized_phone: input.normalizedPhone,
        p_password_hash: input.passwordHash,
        p_now: input.nowIso,
      },
    );
    assertNoError(error, 'hl_complete_phone_password_reset_with_token');
    return data === 'INVALID_TOKEN' ? 'INVALID_TOKEN' : 'OK';
  }
}
