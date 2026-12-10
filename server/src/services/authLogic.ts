import crypto from 'node:crypto';
import type { ServerConfig } from '../config.ts';
import type { AuthStore, OtpPurpose } from '../db/authStore.ts';
import {
  generateOpaqueToken,
  generateOtpCode,
  hashOtp,
  hashPassword,
  hashToken,
  isValidEmail,
  normalizeEmail,
  validatePasswordPolicy,
  verifyOtpHash,
  verifyPassword,
} from '../security/crypto.ts';
import type { EmailService } from './emailService.ts';

export const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
export const OTP_MAX_ATTEMPTS = 5;
export const ACTION_TOKEN_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const SESSION_STANDARD_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const SESSION_REMEMBER_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export interface AuthServiceResponse<T = unknown> {
  status: number;
  body: {
    ok: boolean;
    code: string;
    message: string;
    data?: T;
  };
  cookies?: {
    sessionToken?: string;
    csrfToken?: string;
    maxAgeMs?: number;
    clear?: boolean;
  };
}

export interface SafeUserDto {
  id: string;
  email: string;
  fullName: string;
  role: string;
  organizationName?: string;
  emailVerified: boolean;
}

function toSafeUser(user: {
  id: string;
  email: string;
  fullName: string | null;
  organizationName: string | null;
  role: string;
  emailVerified: boolean;
}): SafeUserDto {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName ?? user.email.split('@')[0],
    role: user.role,
    organizationName: user.organizationName ?? undefined,
    emailVerified: user.emailVerified,
  };
}

export class AuthService {
  private readonly store: AuthStore;
  private readonly config: ServerConfig;
  private readonly emailService: EmailService;
  private readonly now: () => number;

  constructor(options: {
    store: AuthStore;
    config: ServerConfig;
    emailService: EmailService;
    now?: () => number;
  }) {
    this.store = options.store;
    this.config = options.config;
    this.emailService = options.emailService;
    this.now = options.now ?? (() => Date.now());
  }

  private async getCooldownSeconds(
    normalizedEmail: string,
    purpose: OtpPurpose,
    nowMs: number,
  ): Promise<number> {
    const latestCreatedAt = await this.store.getLatestOtpCreatedAt(
      normalizedEmail,
      purpose,
    );
    if (!latestCreatedAt) {
      return 0;
    }
    const elapsedMs = nowMs - Date.parse(latestCreatedAt);
    if (elapsedMs >= OTP_RESEND_COOLDOWN_MS) {
      return 0;
    }
    return Math.max(1, Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsedMs) / 1000));
  }

  async requestSignupOtp(input: {
    email: string;
    ip: string;
  }): Promise<
    AuthServiceResponse<{
      verificationId: string;
      email: string;
      expiresInSeconds: number;
      resendCooldownSeconds: number;
    }>
  > {
    if (!input.email || !isValidEmail(input.email)) {
      return {
        status: 400,
        body: {
          ok: false,
          code: 'VALIDATION_ERROR',
          message: 'Please enter a valid email address.',
        },
      };
    }

    const normalized = normalizeEmail(input.email);
    const nowMs = this.now();

    const ipLimit = await this.store.consumeRateLimit(
      `ip:otp:${input.ip}`,
      15,
      15 * 60 * 1000,
      nowMs,
    );
    if (!ipLimit.allowed) {
      return {
        status: 429,
        body: {
          ok: false,
          code: 'RATE_LIMITED',
          message: 'Too many attempts. Please try again later.',
        },
      };
    }

    const emailLimit = await this.store.consumeRateLimit(
      `email:signup:${normalized}`,
      5,
      15 * 60 * 1000,
      nowMs,
    );
    if (!emailLimit.allowed) {
      return {
        status: 429,
        body: {
          ok: false,
          code: 'RATE_LIMITED',
          message: 'Too many verification code requests. Please try again later.',
        },
      };
    }

    const existingUser = await this.store.findUserByNormalizedEmail(normalized);
    if (existingUser) {
      return {
        status: 409,
        body: {
          ok: false,
          code: 'EMAIL_EXISTS',
          message: 'An account with this email address already exists. Please log in instead.',
        },
      };
    }

    const cooldownSeconds = await this.getCooldownSeconds(normalized, 'signup', nowMs);
    if (cooldownSeconds > 0) {
      return {
        status: 429,
        body: {
          ok: false,
          code: 'RESEND_COOLDOWN',
          message: `Please wait ${cooldownSeconds} seconds before requesting a new verification code.`,
          data: {
            verificationId: '',
            email: normalized,
            expiresInSeconds: 300,
            resendCooldownSeconds: cooldownSeconds,
          },
        },
      };
    }

    if (!this.emailService.isConfigured()) {
      return {
        status: 503,
        body: {
          ok: false,
          code: 'SMTP_NOT_CONFIGURED',
          message: 'Email verification service is currently unavailable. Please contact support.',
        },
      };
    }

    const verificationId = crypto.randomUUID();
    const otp = generateOtpCode();
    const otpHash = hashOtp(otp, verificationId, normalized, this.config.authSecret);
    const createdAt = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + OTP_TTL_MS).toISOString();

    await this.store.issueOtp({
      id: verificationId,
      normalizedEmail: normalized,
      userId: null,
      otpHash,
      purpose: 'signup',
      expiresAt,
      createdAt,
    });

    try {
      await this.emailService.sendSignupOtpEmail(normalized, otp);
    } catch {
      await this.store.deleteOtpById(verificationId);
      return {
        status: 502,
        body: {
          ok: false,
          code: 'SMTP_DELIVERY_FAILED',
          message: 'Unable to send verification code right now. Please try again shortly.',
        },
      };
    }

    return {
      status: 200,
      body: {
        ok: true,
        code: 'OTP_SENT',
        message: 'Verification code sent successfully.',
        data: {
          verificationId,
          email: normalized,
          expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
          resendCooldownSeconds: Math.floor(OTP_RESEND_COOLDOWN_MS / 1000),
        },
      },
    };
  }

  async verifyOtp(input: {
    verificationId: string;
    email: string;
    otp: string;
    purpose: OtpPurpose;
  }): Promise<
    AuthServiceResponse<{
      actionToken: string;
      email: string;
      expiresInSeconds: number;
    }>
  > {
    if (!input.email || !isValidEmail(input.email)) {
      return {
        status: 400,
        body: {
          ok: false,
          code: 'VALIDATION_ERROR',
          message: 'A valid email address is required.',
        },
      };
    }

    const otpTrimmed = (input.otp ?? '').trim();
    if (!/^\d{6}$/.test(otpTrimmed)) {
      return {
        status: 400,
        body: {
          ok: false,
          code: 'VALIDATION_ERROR',
          message: 'Please enter the six-digit numeric verification code.',
        },
      };
    }

    const normalized = normalizeEmail(input.email);
    const nowMs = this.now();
    const nowIso = new Date(nowMs).toISOString();

    const row = input.verificationId
      ? await this.store.findOtpByIdAndEmail(
          input.verificationId,
          normalized,
          input.purpose,
        )
      : null;

    if (!row || row.consumedAt !== null) {
      return {
        status: 400,
        body: {
          ok: false,
          code: 'OTP_INVALID_OR_CONSUMED',
          message: 'Incorrect verification code. Please try again.',
        },
      };
    }

    if (Date.parse(row.expiresAt) <= nowMs) {
      await this.store.markOtpConsumed(row.id, nowIso);
      return {
        status: 410,
        body: {
          ok: false,
          code: 'OTP_EXPIRED',
          message: 'Your verification code has expired. Please request a new OTP.',
        },
      };
    }

    if (row.attemptCount >= OTP_MAX_ATTEMPTS) {
      await this.store.markOtpConsumed(row.id, nowIso);
      return {
        status: 429,
        body: {
          ok: false,
          code: 'OTP_MAX_ATTEMPTS',
          message: 'Too many incorrect attempts. Please request a new verification code.',
        },
      };
    }

    const isMatch = verifyOtpHash(
      otpTrimmed,
      row.id,
      normalized,
      row.otpHash,
      this.config.authSecret,
    );

    if (!isMatch) {
      const nextAttempts = row.attemptCount + 1;
      const exhausted = nextAttempts >= OTP_MAX_ATTEMPTS;
      await this.store.incrementOtpAttempt(row.id, nextAttempts, exhausted, nowIso);

      if (exhausted) {
        return {
          status: 429,
          body: {
            ok: false,
            code: 'OTP_MAX_ATTEMPTS',
            message: 'Too many incorrect attempts. Please request a new verification code.',
          },
        };
      }

      return {
        status: 400,
        body: {
          ok: false,
          code: 'OTP_INCORRECT',
          message: 'Incorrect verification code. Please try again.',
        },
      };
    }

    const rawActionToken = generateOpaqueToken();
    const tokenHash = hashToken(rawActionToken);
    const actionPurpose =
      input.purpose === 'signup' ? 'signup_password_setup' : 'password_reset';
    const tokenExpiresAt = new Date(nowMs + ACTION_TOKEN_TTL_MS).toISOString();

    const issued = await this.store.consumeOtpAndIssueActionToken({
      otpId: row.id,
      tokenId: crypto.randomUUID(),
      tokenHash,
      normalizedEmail: normalized,
      userId: row.userId,
      actionPurpose,
      expiresAt: tokenExpiresAt,
      nowIso,
    });

    if (!issued) {
      return {
        status: 400,
        body: {
          ok: false,
          code: 'OTP_INVALID_OR_CONSUMED',
          message: 'This verification code has already been used. Please request a new OTP.',
        },
      };
    }

    return {
      status: 200,
      body: {
        ok: true,
        code: 'OTP_VERIFIED',
        message:
          input.purpose === 'signup'
            ? 'Email verified successfully! You can now create your password.'
            : 'Email verified successfully.',
        data: {
          actionToken: rawActionToken,
          email: normalized,
          expiresInSeconds: Math.floor(ACTION_TOKEN_TTL_MS / 1000),
        },
      },
    };
  }

  async completeSignup(input: {
    actionToken: string;
    password: string;
    confirmPassword: string;
    fullName?: string;
    organizationName?: string;
  }): Promise<AuthServiceResponse<{ email: string }>> {
    if (!input.actionToken || typeof input.actionToken !== 'string') {
      return {
        status: 401,
        body: {
          ok: false,
          code: 'INVALID_ACTION_TOKEN',
          message: 'Email verification is required before creating a password.',
        },
      };
    }

    const tokenHash = hashToken(input.actionToken);
    const nowMs = this.now();
    const nowIso = new Date(nowMs).toISOString();

    const tokenRow = await this.store.findActionTokenByHash(tokenHash);
    if (
      !tokenRow ||
      tokenRow.purpose !== 'signup_password_setup' ||
      tokenRow.usedAt !== null ||
      Date.parse(tokenRow.expiresAt) <= nowMs
    ) {
      return {
        status: 401,
        body: {
          ok: false,
          code: 'INVALID_ACTION_TOKEN',
          message: 'Your verification session is invalid or has expired. Please verify your email again.',
        },
      };
    }

    const passwordError = validatePasswordPolicy(
      input.password,
      tokenRow.normalizedEmail,
    );
    if (passwordError) {
      return {
        status: 400,
        body: {
          ok: false,
          code: 'WEAK_PASSWORD',
          message: passwordError,
        },
      };
    }

    if (input.password !== input.confirmPassword) {
      return {
        status: 400,
        body: {
          ok: false,
          code: 'PASSWORD_MISMATCH',
          message: 'Passwords do not match.',
        },
      };
    }

    const passwordHash = await hashPassword(input.password);
    const outcome = await this.store.completeSignupWithToken({
      tokenId: tokenRow.id,
      userId: crypto.randomUUID(),
      normalizedEmail: tokenRow.normalizedEmail,
      fullName: input.fullName?.trim() || null,
      organizationName: input.organizationName?.trim() || null,
      passwordHash,
      nowIso,
    });

    if (outcome === 'INVALID_TOKEN') {
      return {
        status: 401,
        body: {
          ok: false,
          code: 'INVALID_ACTION_TOKEN',
          message: 'Your verification session has already been used or expired.',
        },
      };
    }

    if (outcome === 'EMAIL_EXISTS') {
      return {
        status: 409,
        body: {
          ok: false,
          code: 'EMAIL_EXISTS',
          message: 'An account with this email address already exists. Please log in instead.',
        },
      };
    }

    return {
      status: 201,
      body: {
        ok: true,
        code: 'ACCOUNT_CREATED',
        message: 'Your HarvestLock account has been created successfully! Please log in.',
        data: { email: tokenRow.normalizedEmail },
      },
    };
  }

  async login(input: {
    email: string;
    password: string;
    rememberMe?: boolean;
    ip: string;
  }): Promise<AuthServiceResponse<{ user: SafeUserDto; csrfToken: string }>> {
    if (!input.email || !isValidEmail(input.email) || !input.password) {
      return {
        status: 400,
        body: {
          ok: false,
          code: 'VALIDATION_ERROR',
          message: 'Please provide a valid email address and password.',
        },
      };
    }

    const nowMs = this.now();
    const ipLimit = await this.store.consumeRateLimit(
      `ip:login:${input.ip}`,
      25,
      15 * 60 * 1000,
      nowMs,
    );
    if (!ipLimit.allowed) {
      return {
        status: 429,
        body: {
          ok: false,
          code: 'RATE_LIMITED',
          message: 'Too many login attempts. Please try again later.',
        },
      };
    }

    const normalized = normalizeEmail(input.email);
    const userRow = await this.store.findUserByNormalizedEmail(normalized);

    const passwordValid = await verifyPassword(
      userRow ? userRow.passwordHash : null,
      input.password,
    );

    if (!userRow || !passwordValid) {
      return {
        status: 401,
        body: {
          ok: false,
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid email or password. Please try again.',
        },
      };
    }

    if (!userRow.emailVerified) {
      return {
        status: 403,
        body: {
          ok: false,
          code: 'EMAIL_NOT_VERIFIED',
          message: 'Your email address is not verified. Please complete verification.',
        },
      };
    }

    if (userRow.accountStatus !== 'active') {
      return {
        status: 403,
        body: {
          ok: false,
          code: 'ACCOUNT_DISABLED',
          message: 'This account is currently inactive. Please contact your administrator.',
        },
      };
    }

    const rawSessionToken = generateOpaqueToken();
    const sessionHash = hashToken(rawSessionToken);
    const csrfToken = generateOpaqueToken();
    const rememberMe = Boolean(input.rememberMe);
    const ttlMs = rememberMe ? SESSION_REMEMBER_TTL_MS : SESSION_STANDARD_TTL_MS;
    const createdAt = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + ttlMs).toISOString();

    await this.store.createSession({
      id: crypto.randomUUID(),
      tokenHash: sessionHash,
      userId: userRow.id,
      csrfSecret: csrfToken,
      rememberMe,
      expiresAt,
      createdAt,
    });

    return {
      status: 200,
      body: {
        ok: true,
        code: 'LOGIN_SUCCESS',
        message: 'Login successful! Welcome to HarvestLock.',
        data: {
          user: toSafeUser(userRow),
          csrfToken,
        },
      },
      cookies: {
        sessionToken: rawSessionToken,
        csrfToken,
        maxAgeMs: rememberMe ? ttlMs : undefined,
      },
    };
  }

  async getAuthenticatedSession(rawSessionToken?: string): Promise<
    AuthServiceResponse<{
      user: SafeUserDto;
      csrfToken: string;
    }>
  > {
    if (!rawSessionToken) {
      return {
        status: 401,
        body: {
          ok: false,
          code: 'UNAUTHORIZED',
          message: 'Authentication required.',
        },
      };
    }

    const tokenHash = hashToken(rawSessionToken);
    const nowMs = this.now();
    const row = await this.store.findSessionWithUserByTokenHash(tokenHash);

    if (
      !row ||
      row.revokedAt !== null ||
      Date.parse(row.sessionExpiresAt) <= nowMs ||
      !row.user.emailVerified ||
      row.user.accountStatus !== 'active'
    ) {
      return {
        status: 401,
        body: {
          ok: false,
          code: 'UNAUTHORIZED',
          message: 'Session is invalid or has expired.',
        },
      };
    }

    await this.store.touchSessionLastSeen(
      row.sessionId,
      new Date(nowMs).toISOString(),
    );

    return {
      status: 200,
      body: {
        ok: true,
        code: 'AUTHENTICATED',
        message: 'Session active.',
        data: {
          user: toSafeUser(row.user),
          csrfToken: row.csrfSecret,
        },
      },
    };
  }

  async logout(input: {
    rawSessionToken?: string;
    csrfHeader?: string;
    csrfCookie?: string;
  }): Promise<AuthServiceResponse> {
    if (!input.rawSessionToken) {
      return {
        status: 200,
        body: {
          ok: true,
          code: 'LOGGED_OUT',
          message: 'Logged out successfully.',
        },
        cookies: { clear: true },
      };
    }

    const tokenHash = hashToken(input.rawSessionToken);
    const row = await this.store.findActiveSessionCsrfByTokenHash(tokenHash);

    if (row) {
      const provided = input.csrfHeader ?? '';
      const expected = row.csrfSecret;
      const providedBuf = Buffer.from(provided, 'utf8');
      const expectedBuf = Buffer.from(expected, 'utf8');
      const csrfMatches =
        providedBuf.length === expectedBuf.length &&
        crypto.timingSafeEqual(providedBuf, expectedBuf);

      if (!csrfMatches) {
        return {
          status: 403,
          body: {
            ok: false,
            code: 'CSRF_INVALID',
            message: 'Invalid security token. Please refresh and try again.',
          },
        };
      }

      await this.store.revokeSessionById(row.id, new Date(this.now()).toISOString());
    }

    return {
      status: 200,
      body: {
        ok: true,
        code: 'LOGGED_OUT',
        message: 'Logged out successfully.',
      },
      cookies: { clear: true },
    };
  }

  async requestPasswordResetOtp(input: {
    email: string;
    ip: string;
  }): Promise<
    AuthServiceResponse<{
      verificationId: string;
      email: string;
      expiresInSeconds: number;
      resendCooldownSeconds: number;
    }>
  > {
    if (!input.email || !isValidEmail(input.email)) {
      return {
        status: 400,
        body: {
          ok: false,
          code: 'VALIDATION_ERROR',
          message: 'Please enter a valid email address.',
        },
      };
    }

    const normalized = normalizeEmail(input.email);
    const nowMs = this.now();

    const ipLimit = await this.store.consumeRateLimit(
      `ip:otp:${input.ip}`,
      15,
      15 * 60 * 1000,
      nowMs,
    );
    if (!ipLimit.allowed) {
      return {
        status: 429,
        body: {
          ok: false,
          code: 'RATE_LIMITED',
          message: 'Too many attempts. Please try again later.',
        },
      };
    }

    const emailLimit = await this.store.consumeRateLimit(
      `email:password_reset:${normalized}`,
      5,
      15 * 60 * 1000,
      nowMs,
    );
    if (!emailLimit.allowed) {
      return {
        status: 429,
        body: {
          ok: false,
          code: 'RATE_LIMITED',
          message: 'Too many attempts. Please try again later.',
        },
      };
    }

    const cooldownSeconds = await this.getCooldownSeconds(
      normalized,
      'password_reset',
      nowMs,
    );
    if (cooldownSeconds > 0) {
      return {
        status: 429,
        body: {
          ok: false,
          code: 'RESEND_COOLDOWN',
          message: `Please wait ${cooldownSeconds} seconds before requesting another verification code.`,
          data: {
            verificationId: '',
            email: normalized,
            expiresInSeconds: 300,
            resendCooldownSeconds: cooldownSeconds,
          },
        },
      };
    }

    const userRow = await this.store.findUserByNormalizedEmail(normalized);

    const verificationId = crypto.randomUUID();
    if (!userRow || userRow.accountStatus !== 'active' || !userRow.emailVerified) {
      return {
        status: 200,
        body: {
          ok: true,
          code: 'RESET_OTP_REQUESTED',
          message:
            'If an account exists for this email address, a verification code will be sent.',
          data: {
            verificationId,
            email: normalized,
            expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
            resendCooldownSeconds: Math.floor(OTP_RESEND_COOLDOWN_MS / 1000),
          },
        },
      };
    }

    if (!this.emailService.isConfigured()) {
      return {
        status: 503,
        body: {
          ok: false,
          code: 'SMTP_NOT_CONFIGURED',
          message: 'Email service is currently unavailable. Please try again later.',
        },
      };
    }

    const otp = generateOtpCode();
    const otpHash = hashOtp(otp, verificationId, normalized, this.config.authSecret);
    const createdAt = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + OTP_TTL_MS).toISOString();

    await this.store.issueOtp({
      id: verificationId,
      normalizedEmail: normalized,
      userId: userRow.id,
      otpHash,
      purpose: 'password_reset',
      expiresAt,
      createdAt,
    });

    try {
      await this.emailService.sendPasswordResetOtpEmail(normalized, otp);
    } catch {
      await this.store.deleteOtpById(verificationId);
      return {
        status: 502,
        body: {
          ok: false,
          code: 'SMTP_DELIVERY_FAILED',
          message: 'Unable to send verification code right now. Please try again shortly.',
        },
      };
    }

    return {
      status: 200,
      body: {
        ok: true,
        code: 'RESET_OTP_REQUESTED',
        message:
          'If an account exists for this email address, a verification code will be sent.',
        data: {
          verificationId,
          email: normalized,
          expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
          resendCooldownSeconds: Math.floor(OTP_RESEND_COOLDOWN_MS / 1000),
        },
      },
    };
  }

  async completePasswordReset(input: {
    actionToken: string;
    password: string;
    confirmPassword: string;
  }): Promise<AuthServiceResponse<{ email: string }>> {
    if (!input.actionToken || typeof input.actionToken !== 'string') {
      return {
        status: 401,
        body: {
          ok: false,
          code: 'INVALID_ACTION_TOKEN',
          message: 'OTP verification is required before resetting your password.',
        },
      };
    }

    const tokenHash = hashToken(input.actionToken);
    const nowMs = this.now();
    const nowIso = new Date(nowMs).toISOString();

    const tokenRow = await this.store.findActionTokenByHash(tokenHash);
    if (
      !tokenRow ||
      tokenRow.purpose !== 'password_reset' ||
      !tokenRow.userId ||
      tokenRow.usedAt !== null ||
      Date.parse(tokenRow.expiresAt) <= nowMs
    ) {
      return {
        status: 401,
        body: {
          ok: false,
          code: 'INVALID_ACTION_TOKEN',
          message: 'Your password reset session is invalid or has expired. Please request a new OTP.',
        },
      };
    }

    const passwordError = validatePasswordPolicy(
      input.password,
      tokenRow.normalizedEmail,
    );
    if (passwordError) {
      return {
        status: 400,
        body: {
          ok: false,
          code: 'WEAK_PASSWORD',
          message: passwordError,
        },
      };
    }

    if (input.password !== input.confirmPassword) {
      return {
        status: 400,
        body: {
          ok: false,
          code: 'PASSWORD_MISMATCH',
          message: 'Passwords do not match.',
        },
      };
    }

    const newPasswordHash = await hashPassword(input.password);
    const outcome = await this.store.completePasswordResetWithToken({
      tokenId: tokenRow.id,
      userId: tokenRow.userId,
      normalizedEmail: tokenRow.normalizedEmail,
      passwordHash: newPasswordHash,
      nowIso,
    });

    if (outcome === 'INVALID_TOKEN') {
      return {
        status: 401,
        body: {
          ok: false,
          code: 'INVALID_ACTION_TOKEN',
          message: 'Your password reset session has already been used or expired.',
        },
      };
    }

    if (this.emailService.isConfigured()) {
      await this.emailService
        .sendPasswordChangedEmail(tokenRow.normalizedEmail)
        .catch(() => undefined);
    }

    return {
      status: 200,
      body: {
        ok: true,
        code: 'PASSWORD_RESET_SUCCESS',
        message: 'Password reset successful! Please log in using your new password.',
        data: { email: tokenRow.normalizedEmail },
      },
      cookies: { clear: true },
    };
  }
}
