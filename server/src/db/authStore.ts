export type OtpPurpose = 'signup' | 'password_reset';
export type ActionTokenPurpose = 'signup_password_setup' | 'password_reset';
export type AuthChannel = 'email' | 'phone';

export interface StoredUserRecord {
  id: string;
  email: string | null;
  normalizedEmail: string | null;
  phoneNumber: string | null;
  normalizedPhone: string | null;
  fullName: string | null;
  organizationName: string | null;
  role: string;
  passwordHash: string;
  emailVerified: boolean;
  phoneVerified: boolean;
  accountStatus: string;
}

export interface StoredOtpRecord {
  id: string;
  normalizedEmail: string;
  userId: string | null;
  otpHash: string;
  purpose: OtpPurpose;
  expiresAt: string;
  attemptCount: number;
  consumedAt: string | null;
  createdAt: string;
}

export interface StoredPhoneVerificationRecord {
  id: string;
  normalizedPhone: string;
  userId: string | null;
  provider: string;
  providerSid: string | null;
  purpose: OtpPurpose;
  expiresAt: string;
  attemptCount: number;
  consumedAt: string | null;
  createdAt: string;
}

export interface StoredActionTokenRecord {
  id: string;
  normalizedEmail: string | null;
  normalizedPhone: string | null;
  channel: AuthChannel;
  userId: string | null;
  purpose: ActionTokenPurpose;
  expiresAt: string;
  usedAt: string | null;
}

export interface StoredSessionWithUser {
  sessionId: string;
  csrfSecret: string;
  sessionExpiresAt: string;
  revokedAt: string | null;
  user: Omit<StoredUserRecord, 'passwordHash'>;
}

export interface RateLimitCheck {
  allowed: boolean;
  retryAfterSeconds: number;
}

export interface AuthStore {
  readonly backendName: 'sqlite' | 'supabase';

  consumeRateLimit(
    key: string,
    maxRequests: number,
    windowMs: number,
    nowMs: number,
  ): Promise<RateLimitCheck>;

  getLatestOtpCreatedAt(
    normalizedEmail: string,
    purpose: OtpPurpose,
  ): Promise<string | null>;

  getLatestPhoneVerificationCreatedAt(
    normalizedPhone: string,
    purpose: OtpPurpose,
  ): Promise<string | null>;

  findUserByNormalizedEmail(normalizedEmail: string): Promise<StoredUserRecord | null>;

  findUserByNormalizedPhone(normalizedPhone: string): Promise<StoredUserRecord | null>;

  issueOtp(input: {
    id: string;
    normalizedEmail: string;
    userId: string | null;
    otpHash: string;
    purpose: OtpPurpose;
    expiresAt: string;
    createdAt: string;
  }): Promise<void>;

  deleteOtpById(id: string): Promise<void>;

  findOtpByIdAndEmail(
    id: string,
    normalizedEmail: string,
    purpose: OtpPurpose,
  ): Promise<StoredOtpRecord | null>;

  markOtpConsumed(id: string, consumedAt: string): Promise<void>;

  incrementOtpAttempt(
    id: string,
    nextAttemptCount: number,
    exhausted: boolean,
    nowIso: string,
  ): Promise<void>;

  consumeOtpAndIssueActionToken(input: {
    otpId: string;
    tokenId: string;
    tokenHash: string;
    normalizedEmail: string;
    userId: string | null;
    actionPurpose: ActionTokenPurpose;
    expiresAt: string;
    nowIso: string;
  }): Promise<boolean>;

  issuePhoneVerification(input: {
    id: string;
    normalizedPhone: string;
    userId: string | null;
    provider: string;
    providerSid: string | null;
    purpose: OtpPurpose;
    expiresAt: string;
    createdAt: string;
  }): Promise<void>;

  deletePhoneVerificationById(id: string): Promise<void>;

  findPhoneVerificationByIdAndPhone(
    id: string,
    normalizedPhone: string,
    purpose: OtpPurpose,
  ): Promise<StoredPhoneVerificationRecord | null>;

  markPhoneVerificationConsumed(id: string, consumedAt: string): Promise<void>;

  incrementPhoneVerificationAttempt(
    id: string,
    nextAttemptCount: number,
    exhausted: boolean,
    nowIso: string,
  ): Promise<void>;

  consumePhoneVerificationAndIssueActionToken(input: {
    verificationId: string;
    tokenId: string;
    tokenHash: string;
    normalizedPhone: string;
    userId: string | null;
    actionPurpose: ActionTokenPurpose;
    expiresAt: string;
    nowIso: string;
  }): Promise<boolean>;

  findActionTokenByHash(tokenHash: string): Promise<StoredActionTokenRecord | null>;

  completeSignupWithToken(input: {
    tokenId: string;
    userId: string;
    normalizedEmail: string;
    fullName: string | null;
    organizationName: string | null;
    passwordHash: string;
    nowIso: string;
  }): Promise<'OK' | 'INVALID_TOKEN' | 'EMAIL_EXISTS'>;

  completePhoneSignupWithToken(input: {
    tokenId: string;
    userId: string;
    normalizedPhone: string;
    fullName: string | null;
    organizationName: string | null;
    passwordHash: string;
    nowIso: string;
  }): Promise<'OK' | 'INVALID_TOKEN' | 'PHONE_EXISTS'>;

  createSession(input: {
    id: string;
    tokenHash: string;
    userId: string;
    csrfSecret: string;
    rememberMe: boolean;
    expiresAt: string;
    createdAt: string;
  }): Promise<void>;

  findSessionWithUserByTokenHash(
    tokenHash: string,
  ): Promise<StoredSessionWithUser | null>;

  touchSessionLastSeen(sessionId: string, nowIso: string): Promise<void>;

  findActiveSessionCsrfByTokenHash(
    tokenHash: string,
  ): Promise<{ id: string; csrfSecret: string } | null>;

  revokeSessionById(sessionId: string, nowIso: string): Promise<void>;

  completePasswordResetWithToken(input: {
    tokenId: string;
    userId: string;
    normalizedEmail: string;
    passwordHash: string;
    nowIso: string;
  }): Promise<'OK' | 'INVALID_TOKEN'>;

  completePhonePasswordResetWithToken(input: {
    tokenId: string;
    userId: string;
    normalizedPhone: string;
    passwordHash: string;
    nowIso: string;
  }): Promise<'OK' | 'INVALID_TOKEN'>;
}
