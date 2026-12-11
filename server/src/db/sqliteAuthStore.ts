import { checkAndConsumeRateLimit } from '../security/rateLimit.ts';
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
import type { AppDatabase } from './database.ts';

interface SqliteUserRow {
  id: string;
  email: string | null;
  normalized_email: string | null;
  phone_number: string | null;
  normalized_phone: string | null;
  full_name: string | null;
  organization_name: string | null;
  role: string;
  password_hash: string;
  email_verified: number;
  phone_verified: number;
  account_status: string;
}

interface SqliteOtpRow {
  id: string;
  normalized_email: string;
  user_id: string | null;
  otp_hash: string;
  purpose: OtpPurpose;
  expires_at: string;
  attempt_count: number;
  consumed_at: string | null;
  created_at: string;
}

interface SqlitePhoneVerificationRow {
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
}

interface SqliteActionTokenRow {
  id: string;
  normalized_email: string | null;
  normalized_phone: string | null;
  channel: AuthChannel;
  user_id: string | null;
  purpose: ActionTokenPurpose;
  expires_at: string;
  used_at: string | null;
}

interface SqliteSessionJoinRow {
  session_id: string;
  csrf_secret: string;
  session_expires_at: string;
  revoked_at: string | null;
  user_id: string;
  email: string | null;
  normalized_email: string | null;
  phone_number: string | null;
  normalized_phone: string | null;
  full_name: string | null;
  organization_name: string | null;
  role: string;
  email_verified: number;
  phone_verified: number;
  account_status: string;
}

function mapUserRow(row: SqliteUserRow): StoredUserRecord {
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
    emailVerified: row.email_verified === 1,
    phoneVerified: row.phone_verified === 1,
    accountStatus: row.account_status,
  };
}

export class SqliteAuthStore implements AuthStore {
  public readonly backendName = 'sqlite' as const;
  private readonly db: AppDatabase;

  constructor(db: AppDatabase) {
    this.db = db;
  }

  async consumeRateLimit(
    key: string,
    maxRequests: number,
    windowMs: number,
    nowMs: number,
  ): Promise<RateLimitCheck> {
    return checkAndConsumeRateLimit(this.db, key, maxRequests, windowMs, nowMs);
  }

  async getLatestOtpCreatedAt(
    normalizedEmail: string,
    purpose: OtpPurpose,
  ): Promise<string | null> {
    const row = this.db
      .prepare(
        `SELECT created_at FROM otp_verifications
         WHERE normalized_email = ? AND purpose = ?
         ORDER BY created_at DESC LIMIT 1`,
      )
      .get(normalizedEmail, purpose) as { created_at: string } | undefined;
    return row?.created_at ?? null;
  }

  async getLatestPhoneVerificationCreatedAt(
    normalizedPhone: string,
    purpose: OtpPurpose,
  ): Promise<string | null> {
    const row = this.db
      .prepare(
        `SELECT created_at FROM phone_verifications
         WHERE normalized_phone = ? AND purpose = ?
         ORDER BY created_at DESC LIMIT 1`,
      )
      .get(normalizedPhone, purpose) as { created_at: string } | undefined;
    return row?.created_at ?? null;
  }

  async findUserByNormalizedEmail(
    normalizedEmail: string,
  ): Promise<StoredUserRecord | null> {
    const row = this.db
      .prepare(
        `SELECT id, email, normalized_email, phone_number, normalized_phone,
                full_name, organization_name, role, password_hash,
                email_verified, phone_verified, account_status
         FROM users WHERE normalized_email = ?`,
      )
      .get(normalizedEmail) as SqliteUserRow | undefined;

    return row ? mapUserRow(row) : null;
  }

  async findUserByNormalizedPhone(
    normalizedPhone: string,
  ): Promise<StoredUserRecord | null> {
    const row = this.db
      .prepare(
        `SELECT id, email, normalized_email, phone_number, normalized_phone,
                full_name, organization_name, role, password_hash,
                email_verified, phone_verified, account_status
         FROM users WHERE normalized_phone = ?`,
      )
      .get(normalizedPhone) as SqliteUserRow | undefined;

    return row ? mapUserRow(row) : null;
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
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db
        .prepare(
          `UPDATE otp_verifications SET consumed_at = ?
           WHERE normalized_email = ? AND purpose = ? AND consumed_at IS NULL`,
        )
        .run(input.createdAt, input.normalizedEmail, input.purpose);

      this.db
        .prepare(
          `INSERT INTO otp_verifications
           (id, normalized_email, user_id, otp_hash, purpose, expires_at, attempt_count, consumed_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 0, NULL, ?)`,
        )
        .run(
          input.id,
          input.normalizedEmail,
          input.userId,
          input.otpHash,
          input.purpose,
          input.expiresAt,
          input.createdAt,
        );
      this.db.exec('COMMIT;');
    } catch (error) {
      this.db.exec('ROLLBACK;');
      throw error;
    }
  }

  async deleteOtpById(id: string): Promise<void> {
    this.db.prepare('DELETE FROM otp_verifications WHERE id = ?').run(id);
  }

  async findOtpByIdAndEmail(
    id: string,
    normalizedEmail: string,
    purpose: OtpPurpose,
  ): Promise<StoredOtpRecord | null> {
    const row = this.db
      .prepare(
        `SELECT id, normalized_email, user_id, otp_hash, purpose, expires_at, attempt_count, consumed_at, created_at
         FROM otp_verifications
         WHERE id = ? AND normalized_email = ? AND purpose = ?`,
      )
      .get(id, normalizedEmail, purpose) as SqliteOtpRow | undefined;

    if (!row) return null;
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
    this.db
      .prepare('UPDATE otp_verifications SET consumed_at = ? WHERE id = ?')
      .run(consumedAt, id);
  }

  async incrementOtpAttempt(
    id: string,
    nextAttemptCount: number,
    exhausted: boolean,
    nowIso: string,
  ): Promise<void> {
    this.db
      .prepare(
        `UPDATE otp_verifications
         SET attempt_count = ?, consumed_at = CASE WHEN ? THEN ? ELSE consumed_at END
         WHERE id = ?`,
      )
      .run(nextAttemptCount, exhausted ? 1 : 0, nowIso, id);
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
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const updateResult = this.db
        .prepare(
          `UPDATE otp_verifications
           SET consumed_at = ?
           WHERE id = ? AND consumed_at IS NULL`,
        )
        .run(input.nowIso, input.otpId);

      if (updateResult.changes === 0) {
        this.db.exec('ROLLBACK;');
        return false;
      }

      this.db
        .prepare(
          `UPDATE auth_action_tokens
           SET used_at = ?
           WHERE normalized_email = ? AND channel = 'email' AND purpose = ? AND used_at IS NULL`,
        )
        .run(input.nowIso, input.normalizedEmail, input.actionPurpose);

      this.db
        .prepare(
          `INSERT INTO auth_action_tokens
           (id, token_hash, normalized_email, normalized_phone, channel, user_id, purpose, expires_at, used_at, created_at)
           VALUES (?, ?, ?, NULL, 'email', ?, ?, ?, NULL, ?)`,
        )
        .run(
          input.tokenId,
          input.tokenHash,
          input.normalizedEmail,
          input.userId,
          input.actionPurpose,
          input.expiresAt,
          input.nowIso,
        );
      this.db.exec('COMMIT;');
      return true;
    } catch (error) {
      this.db.exec('ROLLBACK;');
      throw error;
    }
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
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db
        .prepare(
          `UPDATE phone_verifications SET consumed_at = ?
           WHERE normalized_phone = ? AND purpose = ? AND consumed_at IS NULL`,
        )
        .run(input.createdAt, input.normalizedPhone, input.purpose);

      this.db
        .prepare(
          `INSERT INTO phone_verifications
           (id, normalized_phone, user_id, provider, provider_sid, purpose, expires_at, attempt_count, consumed_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 0, NULL, ?)`,
        )
        .run(
          input.id,
          input.normalizedPhone,
          input.userId,
          input.provider,
          input.providerSid,
          input.purpose,
          input.expiresAt,
          input.createdAt,
        );
      this.db.exec('COMMIT;');
    } catch (error) {
      this.db.exec('ROLLBACK;');
      throw error;
    }
  }

  async deletePhoneVerificationById(id: string): Promise<void> {
    this.db.prepare('DELETE FROM phone_verifications WHERE id = ?').run(id);
  }

  async findPhoneVerificationByIdAndPhone(
    id: string,
    normalizedPhone: string,
    purpose: OtpPurpose,
  ): Promise<StoredPhoneVerificationRecord | null> {
    const row = this.db
      .prepare(
        `SELECT id, normalized_phone, user_id, provider, provider_sid, purpose, expires_at, attempt_count, consumed_at, created_at
         FROM phone_verifications
         WHERE id = ? AND normalized_phone = ? AND purpose = ?`,
      )
      .get(id, normalizedPhone, purpose) as SqlitePhoneVerificationRow | undefined;

    if (!row) return null;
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
    this.db
      .prepare('UPDATE phone_verifications SET consumed_at = ? WHERE id = ?')
      .run(consumedAt, id);
  }

  async incrementPhoneVerificationAttempt(
    id: string,
    nextAttemptCount: number,
    exhausted: boolean,
    nowIso: string,
  ): Promise<void> {
    this.db
      .prepare(
        `UPDATE phone_verifications
         SET attempt_count = ?, consumed_at = CASE WHEN ? THEN ? ELSE consumed_at END
         WHERE id = ?`,
      )
      .run(nextAttemptCount, exhausted ? 1 : 0, nowIso, id);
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
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const updateResult = this.db
        .prepare(
          `UPDATE phone_verifications
           SET consumed_at = ?
           WHERE id = ? AND consumed_at IS NULL`,
        )
        .run(input.nowIso, input.verificationId);

      if (updateResult.changes === 0) {
        this.db.exec('ROLLBACK;');
        return false;
      }

      this.db
        .prepare(
          `UPDATE auth_action_tokens
           SET used_at = ?
           WHERE normalized_phone = ? AND channel = 'phone' AND purpose = ? AND used_at IS NULL`,
        )
        .run(input.nowIso, input.normalizedPhone, input.actionPurpose);

      this.db
        .prepare(
          `INSERT INTO auth_action_tokens
           (id, token_hash, normalized_email, normalized_phone, channel, user_id, purpose, expires_at, used_at, created_at)
           VALUES (?, ?, NULL, ?, 'phone', ?, ?, ?, NULL, ?)`,
        )
        .run(
          input.tokenId,
          input.tokenHash,
          input.normalizedPhone,
          input.userId,
          input.actionPurpose,
          input.expiresAt,
          input.nowIso,
        );
      this.db.exec('COMMIT;');
      return true;
    } catch (error) {
      this.db.exec('ROLLBACK;');
      throw error;
    }
  }

  async findActionTokenByHash(
    tokenHash: string,
  ): Promise<StoredActionTokenRecord | null> {
    const row = this.db
      .prepare(
        `SELECT id, normalized_email, normalized_phone, channel, user_id, purpose, expires_at, used_at
         FROM auth_action_tokens WHERE token_hash = ?`,
      )
      .get(tokenHash) as SqliteActionTokenRow | undefined;

    if (!row) return null;
    return {
      id: row.id,
      normalizedEmail: row.normalized_email,
      normalizedPhone: row.normalized_phone,
      channel: row.channel,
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
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const consumeToken = this.db
        .prepare(
          `UPDATE auth_action_tokens
           SET used_at = ?
           WHERE id = ? AND channel = 'email' AND used_at IS NULL AND expires_at > ?`,
        )
        .run(input.nowIso, input.tokenId, input.nowIso);

      if (consumeToken.changes === 0) {
        this.db.exec('ROLLBACK;');
        return 'INVALID_TOKEN';
      }

      this.db
        .prepare(
          `UPDATE otp_verifications
           SET consumed_at = ?
           WHERE normalized_email = ? AND purpose = 'signup' AND consumed_at IS NULL`,
        )
        .run(input.nowIso, input.normalizedEmail);

      this.db
        .prepare(
          `INSERT INTO users
           (id, email, normalized_email, phone_number, normalized_phone, full_name, organization_name, role, password_hash, email_verified, phone_verified, account_status, created_at, updated_at)
           VALUES (?, ?, ?, NULL, NULL, ?, ?, 'farmer', ?, 1, 0, 'active', ?, ?)`,
        )
        .run(
          input.userId,
          input.normalizedEmail,
          input.normalizedEmail,
          input.fullName,
          input.organizationName,
          input.passwordHash,
          input.nowIso,
          input.nowIso,
        );

      this.db.exec('COMMIT;');
      return 'OK';
    } catch (error) {
      this.db.exec('ROLLBACK;');
      const errMsg = error instanceof Error ? error.message : '';
      if (errMsg.includes('UNIQUE constraint failed')) {
        return 'EMAIL_EXISTS';
      }
      throw error;
    }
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
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const consumeToken = this.db
        .prepare(
          `UPDATE auth_action_tokens
           SET used_at = ?
           WHERE id = ? AND channel = 'phone' AND used_at IS NULL AND expires_at > ?`,
        )
        .run(input.nowIso, input.tokenId, input.nowIso);

      if (consumeToken.changes === 0) {
        this.db.exec('ROLLBACK;');
        return 'INVALID_TOKEN';
      }

      this.db
        .prepare(
          `UPDATE phone_verifications
           SET consumed_at = ?
           WHERE normalized_phone = ? AND purpose = 'signup' AND consumed_at IS NULL`,
        )
        .run(input.nowIso, input.normalizedPhone);

      this.db
        .prepare(
          `INSERT INTO users
           (id, email, normalized_email, phone_number, normalized_phone, full_name, organization_name, role, password_hash, email_verified, phone_verified, account_status, created_at, updated_at)
           VALUES (?, NULL, NULL, ?, ?, ?, ?, 'farmer', ?, 0, 1, 'active', ?, ?)`,
        )
        .run(
          input.userId,
          input.normalizedPhone,
          input.normalizedPhone,
          input.fullName,
          input.organizationName,
          input.passwordHash,
          input.nowIso,
          input.nowIso,
        );

      this.db.exec('COMMIT;');
      return 'OK';
    } catch (error) {
      this.db.exec('ROLLBACK;');
      const errMsg = error instanceof Error ? error.message : '';
      if (errMsg.includes('UNIQUE constraint failed')) {
        return 'PHONE_EXISTS';
      }
      throw error;
    }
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
    this.db
      .prepare(
        `INSERT INTO sessions
         (id, token_hash, user_id, csrf_secret, remember_me, expires_at, revoked_at, created_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
      )
      .run(
        input.id,
        input.tokenHash,
        input.userId,
        input.csrfSecret,
        input.rememberMe ? 1 : 0,
        input.expiresAt,
        input.createdAt,
        input.createdAt,
      );
  }

  async findSessionWithUserByTokenHash(
    tokenHash: string,
  ): Promise<StoredSessionWithUser | null> {
    const row = this.db
      .prepare(
        `SELECT s.id AS session_id, s.csrf_secret, s.expires_at AS session_expires_at, s.revoked_at,
                u.id AS user_id, u.email, u.normalized_email, u.phone_number, u.normalized_phone,
                u.full_name, u.organization_name, u.role, u.email_verified, u.phone_verified, u.account_status
         FROM sessions s
         INNER JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?`,
      )
      .get(tokenHash) as SqliteSessionJoinRow | undefined;

    if (!row) return null;
    return {
      sessionId: row.session_id,
      csrfSecret: row.csrf_secret,
      sessionExpiresAt: row.session_expires_at,
      revokedAt: row.revoked_at,
      user: {
        id: row.user_id,
        email: row.email,
        normalizedEmail: row.normalized_email,
        phoneNumber: row.phone_number,
        normalizedPhone: row.normalized_phone,
        fullName: row.full_name,
        organizationName: row.organization_name,
        role: row.role,
        emailVerified: row.email_verified === 1,
        phoneVerified: row.phone_verified === 1,
        accountStatus: row.account_status,
      },
    };
  }

  async touchSessionLastSeen(sessionId: string, nowIso: string): Promise<void> {
    this.db
      .prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?')
      .run(nowIso, sessionId);
  }

  async findActiveSessionCsrfByTokenHash(
    tokenHash: string,
  ): Promise<{ id: string; csrfSecret: string } | null> {
    const row = this.db
      .prepare(
        'SELECT id, csrf_secret FROM sessions WHERE token_hash = ? AND revoked_at IS NULL',
      )
      .get(tokenHash) as { id: string; csrf_secret: string } | undefined;

    if (!row) return null;
    return { id: row.id, csrfSecret: row.csrf_secret };
  }

  async revokeSessionById(sessionId: string, nowIso: string): Promise<void> {
    this.db
      .prepare('UPDATE sessions SET revoked_at = ? WHERE id = ?')
      .run(nowIso, sessionId);
  }

  async completePasswordResetWithToken(input: {
    tokenId: string;
    userId: string;
    normalizedEmail: string;
    passwordHash: string;
    nowIso: string;
  }): Promise<'OK' | 'INVALID_TOKEN'> {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const consumeToken = this.db
        .prepare(
          `UPDATE auth_action_tokens
           SET used_at = ?
           WHERE id = ? AND channel = 'email' AND used_at IS NULL AND expires_at > ?`,
        )
        .run(input.nowIso, input.tokenId, input.nowIso);

      if (consumeToken.changes === 0) {
        this.db.exec('ROLLBACK;');
        return 'INVALID_TOKEN';
      }

      this.db
        .prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
        .run(input.passwordHash, input.nowIso, input.userId);

      this.db
        .prepare(
          `UPDATE otp_verifications
           SET consumed_at = ?
           WHERE normalized_email = ? AND purpose = 'password_reset' AND consumed_at IS NULL`,
        )
        .run(input.nowIso, input.normalizedEmail);

      this.db
        .prepare(
          'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL',
        )
        .run(input.nowIso, input.userId);

      this.db.exec('COMMIT;');
      return 'OK';
    } catch (error) {
      this.db.exec('ROLLBACK;');
      throw error;
    }
  }

  async completePhonePasswordResetWithToken(input: {
    tokenId: string;
    userId: string;
    normalizedPhone: string;
    passwordHash: string;
    nowIso: string;
  }): Promise<'OK' | 'INVALID_TOKEN'> {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const consumeToken = this.db
        .prepare(
          `UPDATE auth_action_tokens
           SET used_at = ?
           WHERE id = ? AND channel = 'phone' AND used_at IS NULL AND expires_at > ?`,
        )
        .run(input.nowIso, input.tokenId, input.nowIso);

      if (consumeToken.changes === 0) {
        this.db.exec('ROLLBACK;');
        return 'INVALID_TOKEN';
      }

      this.db
        .prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
        .run(input.passwordHash, input.nowIso, input.userId);

      this.db
        .prepare(
          `UPDATE phone_verifications
           SET consumed_at = ?
           WHERE normalized_phone = ? AND purpose = 'password_reset' AND consumed_at IS NULL`,
        )
        .run(input.nowIso, input.normalizedPhone);

      this.db
        .prepare(
          'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL',
        )
        .run(input.nowIso, input.userId);

      this.db.exec('COMMIT;');
      return 'OK';
    } catch (error) {
      this.db.exec('ROLLBACK;');
      throw error;
    }
  }
}
