// @vitest-environment node
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from './app.ts';
import { getServerConfig } from './config.ts';
import { openDatabase } from './db/database.ts';
import { SqliteAuthStore } from './db/sqliteAuthStore.ts';
import type { EmailService } from './services/emailService.ts';

interface SentEmail {
  type: 'signup_otp' | 'reset_otp' | 'password_changed';
  to: string;
  otp?: string;
}

class MockEmailService implements EmailService {
  public sent: SentEmail[] = [];
  public failNextSend = false;

  isConfigured(): boolean {
    return true;
  }

  async verifyConnection(): Promise<boolean> {
    return true;
  }

  async sendSignupOtpEmail(to: string, otp: string): Promise<void> {
    if (this.failNextSend) {
      this.failNextSend = false;
      throw new Error('Simulated SMTP transient error');
    }
    this.sent.push({ type: 'signup_otp', to, otp });
  }

  async sendPasswordResetOtpEmail(to: string, otp: string): Promise<void> {
    if (this.failNextSend) {
      this.failNextSend = false;
      throw new Error('Simulated SMTP transient error');
    }
    this.sent.push({ type: 'reset_otp', to, otp });
  }

  async sendPasswordChangedEmail(to: string): Promise<void> {
    this.sent.push({ type: 'password_changed', to });
  }
}

function setupTestServer() {
  let currentNowMs = Date.parse('2026-12-07T10:00:00.000Z');
  const db = openDatabase(':memory:');
  const emailService = new MockEmailService();
  const config = getServerConfig({
    databasePath: ':memory:',
    authSecret: 'test-harvestlock-auth-secret-minimum-32-bytes-long',
    smtpUser: 'noreply@harvestlock.test',
    smtpPass: 'test-app-password',
    nodeEnv: 'test',
  });

  const app = createApp({
    config,
    store: new SqliteAuthStore(db),
    emailService,
    now: () => currentNowMs,
  });

  return {
    app,
    db,
    emailService,
    advanceTimeMs: (ms: number) => {
      currentNowMs += ms;
    },
  };
}

describe('HarvestLock Backend Auth API & Security Integration', () => {
  it('completes full signup -> OTP email -> verify -> Argon2id password -> login -> dashboard -> logout flow', async () => {
    const { app, db, emailService, advanceTimeMs } = setupTestServer();

    // 1. Reject invalid and empty emails
    const emptyRes = await request(app)
      .post('/api/auth/signup/request-otp')
      .send({ email: '' });
    expect(emptyRes.status).toBe(400);
    expect(emptyRes.body.ok).toBe(false);

    const invalidRes = await request(app)
      .post('/api/auth/signup/request-otp')
      .send({ email: 'not-an-email' });
    expect(invalidRes.status).toBe(400);

    // 2. Request OTP for valid email
    const otpRes = await request(app)
      .post('/api/auth/signup/request-otp')
      .send({ email: 'Farmer.Jane@GreenValley.org' });
    expect(otpRes.status).toBe(200);
    expect(otpRes.body.ok).toBe(true);
    expect(otpRes.body.code).toBe('OTP_SENT');
    expect(otpRes.body.data.email).toBe('farmer.jane@greenvalley.org');
    expect(JSON.stringify(otpRes.body)).not.toContain(emailService.sent[0].otp);

    const firstOtp = emailService.sent[0].otp!;
    expect(firstOtp).toMatch(/^\d{6}$/);

    // Verify plaintext OTP is NOT stored in database
    const otpRow = db
      .prepare('SELECT otp_hash FROM otp_verifications WHERE id = ?')
      .get(otpRes.body.data.verificationId) as { otp_hash: string };
    expect(otpRow.otp_hash).not.toBe(firstOtp);
    expect(otpRow.otp_hash.length).toBe(64);

    // 3. Enforce 60-second resend cooldown
    const earlyResend = await request(app)
      .post('/api/auth/signup/request-otp')
      .send({ email: 'farmer.jane@greenvalley.org' });
    expect(earlyResend.status).toBe(429);
    expect(earlyResend.body.code).toBe('RESEND_COOLDOWN');

    // 4. After 61 seconds, resend generates a new OTP and invalidates the previous OTP
    advanceTimeMs(61_000);
    const resendRes = await request(app)
      .post('/api/auth/signup/request-otp')
      .send({ email: 'farmer.jane@greenvalley.org' });
    expect(resendRes.status).toBe(200);
    const secondOtp = emailService.sent[1].otp!;

    // Previous OTP cannot verify anymore
    const staleVerify = await request(app).post('/api/auth/signup/verify-otp').send({
      verificationId: otpRes.body.data.verificationId,
      email: 'farmer.jane@greenvalley.org',
      otp: firstOtp,
    });
    expect(staleVerify.status).toBe(400);

    // 5. Wrong OTP increments attempts; correct OTP returns single-use actionToken
    const wrongOtp = secondOtp === '000000' ? '999999' : '000000';
    const badVerify = await request(app).post('/api/auth/signup/verify-otp').send({
      verificationId: resendRes.body.data.verificationId,
      email: 'farmer.jane@greenvalley.org',
      otp: wrongOtp,
    });
    expect(badVerify.status).toBe(400);
    expect(badVerify.body.code).toBe('OTP_INCORRECT');

    const goodVerify = await request(app).post('/api/auth/signup/verify-otp').send({
      verificationId: resendRes.body.data.verificationId,
      email: 'farmer.jane@greenvalley.org',
      otp: secondOtp,
    });
    expect(goodVerify.status).toBe(200);
    expect(goodVerify.body.code).toBe('OTP_VERIFIED');
    const actionToken = goodVerify.body.data.actionToken as string;
    expect(actionToken.length).toBeGreaterThan(20);

    // Replay of same OTP is rejected
    const replayVerify = await request(app).post('/api/auth/signup/verify-otp').send({
      verificationId: resendRes.body.data.verificationId,
      email: 'farmer.jane@greenvalley.org',
      otp: secondOtp,
    });
    expect(replayVerify.status).toBe(400);

    // 6. Reject unauthorized / weak / mismatched password setup
    const noTokenRes = await request(app).post('/api/auth/signup/complete').send({
      actionToken: 'forged-token',
      password: 'green valley orchard harvest',
      confirmPassword: 'green valley orchard harvest',
    });
    expect(noTokenRes.status).toBe(401);

    const shortPassRes = await request(app).post('/api/auth/signup/complete').send({
      actionToken,
      password: 'short123',
      confirmPassword: 'short123',
    });
    expect(shortPassRes.status).toBe(400);
    expect(shortPassRes.body.code).toBe('WEAK_PASSWORD');

    const mismatchRes = await request(app).post('/api/auth/signup/complete').send({
      actionToken,
      password: 'green valley orchard harvest',
      confirmPassword: 'different passphrase here',
    });
    expect(mismatchRes.status).toBe(400);
    expect(mismatchRes.body.code).toBe('PASSWORD_MISMATCH');

    // 7. Complete signup with valid passphrase (no uppercase/symbol required)
    const completeRes = await request(app).post('/api/auth/signup/complete').send({
      actionToken,
      password: 'green valley orchard harvest',
      confirmPassword: 'green valley orchard harvest',
      fullName: 'Jane Grower',
      organizationName: 'Green Valley FPO',
    });
    expect(completeRes.status).toBe(201);
    expect(completeRes.body.code).toBe('ACCOUNT_CREATED');
    // Does not auto-login
    expect(completeRes.headers['set-cookie']).toBeUndefined();

    // Action token cannot be reused
    const reuseTokenRes = await request(app).post('/api/auth/signup/complete').send({
      actionToken,
      password: 'another passphrase here',
      confirmPassword: 'another passphrase here',
    });
    expect(reuseTokenRes.status).toBe(401);

    // Duplicate registration blocked
    const dupOtpRes = await request(app)
      .post('/api/auth/signup/request-otp')
      .send({ email: 'farmer.jane@greenvalley.org' });
    expect(dupOtpRes.status).toBe(409);
    expect(dupOtpRes.body.code).toBe('EMAIL_EXISTS');

    // Stored password hash uses Argon2id
    const userRow = db
      .prepare('SELECT password_hash, email_verified FROM users WHERE normalized_email = ?')
      .get('farmer.jane@greenvalley.org') as { password_hash: string; email_verified: number };
    expect(userRow.password_hash.startsWith('$argon2id$')).toBe(true);
    expect(userRow.email_verified).toBe(1);

    // 8. Protected endpoints reject unauthenticated access
    const unauthDash = await request(app).get('/api/dashboard/summary');
    expect(unauthDash.status).toBe(401);

    // 9. Login fails with wrong password, succeeds with correct password + Remember Me
    const badLogin = await request(app).post('/api/auth/login').send({
      email: 'farmer.jane@greenvalley.org',
      password: 'wrong passphrase altogether',
    });
    expect(badLogin.status).toBe(401);

    const agent = request.agent(app);
    const goodLogin = await agent.post('/api/auth/login').send({
      email: 'farmer.jane@greenvalley.org',
      password: 'green valley orchard harvest',
      rememberMe: true,
    });
    expect(goodLogin.status).toBe(200);
    expect(goodLogin.body.code).toBe('LOGIN_SUCCESS');
    const setCookies = goodLogin.headers['set-cookie'] as unknown as string[];
    const sessionCookie = setCookies.find((c) => c.startsWith('hl_session='));
    expect(sessionCookie).toContain('HttpOnly');
    expect(sessionCookie).toContain('SameSite=Lax');
    expect(sessionCookie).toContain('Max-Age=');

    const csrfToken = goodLogin.body.data.csrfToken as string;

    // 10. Authenticated access to /api/auth/me & /api/dashboard/summary works
    const meRes = await agent.get('/api/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe('farmer.jane@greenvalley.org');

    const dashRes = await agent.get('/api/dashboard/summary');
    expect(dashRes.status).toBe(200);

    // 11. Logout requires valid CSRF token and invalidates session
    const csrfMissingLogout = await agent.post('/api/auth/logout');
    expect(csrfMissingLogout.status).toBe(403);
    expect(csrfMissingLogout.body.code).toBe('CSRF_INVALID');

    const validLogout = await agent
      .post('/api/auth/logout')
      .set('X-CSRF-Token', csrfToken);
    expect(validLogout.status).toBe(200);

    const afterLogoutMe = await agent.get('/api/auth/me');
    expect(afterLogoutMe.status).toBe(401);
  });

  it('enforces OTP expiration (5 min) and max 5 incorrect verification attempts', async () => {
    const { app, emailService, advanceTimeMs } = setupTestServer();

    // Test max 5 incorrect attempts
    const req1 = await request(app)
      .post('/api/auth/signup/request-otp')
      .send({ email: 'attempts@farm.org' });
    const otp1 = emailService.sent[0].otp!;
    const wrongOtp = otp1 === '111111' ? '222222' : '111111';

    for (let i = 1; i <= 4; i += 1) {
      const attempt = await request(app).post('/api/auth/signup/verify-otp').send({
        verificationId: req1.body.data.verificationId,
        email: 'attempts@farm.org',
        otp: wrongOtp,
      });
      expect(attempt.status).toBe(400);
    }

    const fifthAttempt = await request(app).post('/api/auth/signup/verify-otp').send({
      verificationId: req1.body.data.verificationId,
      email: 'attempts@farm.org',
      otp: wrongOtp,
    });
    expect(fifthAttempt.status).toBe(429);
    expect(fifthAttempt.body.code).toBe('OTP_MAX_ATTEMPTS');

    // Even the real OTP is now locked out
    const afterLockout = await request(app).post('/api/auth/signup/verify-otp').send({
      verificationId: req1.body.data.verificationId,
      email: 'attempts@farm.org',
      otp: otp1,
    });
    expect(afterLockout.status).toBe(400);

    // Test 5-minute OTP expiration
    const req2 = await request(app)
      .post('/api/auth/signup/request-otp')
      .send({ email: 'expiry@farm.org' });
    const otp2 = emailService.sent[1].otp!;

    advanceTimeMs(5 * 60 * 1000 + 1000);
    const expiredRes = await request(app).post('/api/auth/signup/verify-otp').send({
      verificationId: req2.body.data.verificationId,
      email: 'expiry@farm.org',
      otp: otp2,
    });
    expect(expiredRes.status).toBe(410);
    expect(expiredRes.body.code).toBe('OTP_EXPIRED');
  });

  it('completes forgot-password neutral response, OTP verify, password reset, and old-session revocation', async () => {
    const { app, emailService } = setupTestServer();

    // Create a user via signup flow first
    const sReq = await request(app)
      .post('/api/auth/signup/request-otp')
      .send({ email: 'grower@coop.org' });
    const sVerify = await request(app).post('/api/auth/signup/verify-otp').send({
      verificationId: sReq.body.data.verificationId,
      email: 'grower@coop.org',
      otp: emailService.sent[0].otp!,
    });
    await request(app).post('/api/auth/signup/complete').send({
      actionToken: sVerify.body.data.actionToken,
      password: 'original orchard passphrase',
      confirmPassword: 'original orchard passphrase',
    });

    // Log in to establish an existing session
    const oldSessionAgent = request.agent(app);
    const loginRes = await oldSessionAgent.post('/api/auth/login').send({
      email: 'grower@coop.org',
      password: 'original orchard passphrase',
    });
    expect(loginRes.status).toBe(200);

    // Request reset for nonexistent email -> neutral response, no email sent
    const ghostRes = await request(app)
      .post('/api/auth/password/forgot')
      .send({ email: 'nobody@coop.org' });
    expect(ghostRes.status).toBe(200);
    expect(ghostRes.body.message).toBe(
      'If an account exists for this email address, a verification code will be sent.',
    );
    expect(emailService.sent.filter((m) => m.to === 'nobody@coop.org')).toHaveLength(0);

    // Request reset for existing email -> identical neutral response, OTP sent
    const resetReq = await request(app)
      .post('/api/auth/password/forgot')
      .send({ email: 'grower@coop.org' });
    expect(resetReq.status).toBe(200);
    expect(resetReq.body.message).toBe(ghostRes.body.message);

    const resetOtp = emailService.sent.find((m) => m.type === 'reset_otp')!.otp!;
    const resetVerify = await request(app).post('/api/auth/password/verify-otp').send({
      verificationId: resetReq.body.data.verificationId,
      email: 'grower@coop.org',
      otp: resetOtp,
    });
    expect(resetVerify.status).toBe(200);
    const resetToken = resetVerify.body.data.actionToken as string;

    // Complete password reset
    const resetDone = await request(app).post('/api/auth/password/reset').send({
      actionToken: resetToken,
      password: 'updated harvest passphrase!',
      confirmPassword: 'updated harvest passphrase!',
    });
    expect(resetDone.status).toBe(200);
    expect(resetDone.body.code).toBe('PASSWORD_RESET_SUCCESS');

    // Password-changed notification sent
    expect(
      emailService.sent.some(
        (m) => m.type === 'password_changed' && m.to === 'grower@coop.org',
      ),
    ).toBe(true);

    // Old session is invalidated
    const oldSessionCheck = await oldSessionAgent.get('/api/auth/me');
    expect(oldSessionCheck.status).toBe(401);

    // Old password rejected; new password accepted
    const oldPassLogin = await request(app).post('/api/auth/login').send({
      email: 'grower@coop.org',
      password: 'original orchard passphrase',
    });
    expect(oldPassLogin.status).toBe(401);

    const newPassLogin = await request(app).post('/api/auth/login').send({
      email: 'grower@coop.org',
      password: 'updated harvest passphrase!',
    });
    expect(newPassLogin.status).toBe(200);
  });

  it('rejects unverified account login and handles SMTP failures without leaking secrets', async () => {
    const { app, db, emailService } = setupTestServer();

    // SMTP failure during signup rolls back OTP record so user isn't stuck in cooldown
    emailService.failNextSend = true;
    const smtpFail = await request(app)
      .post('/api/auth/signup/request-otp')
      .send({ email: 'retry@farm.org' });
    expect(smtpFail.status).toBe(502);
    expect(smtpFail.body.code).toBe('SMTP_DELIVERY_FAILED');

    const retryRes = await request(app)
      .post('/api/auth/signup/request-otp')
      .send({ email: 'retry@farm.org' });
    expect(retryRes.status).toBe(200);

    // Unverified account check
    const sVerify = await request(app).post('/api/auth/signup/verify-otp').send({
      verificationId: retryRes.body.data.verificationId,
      email: 'retry@farm.org',
      otp: emailService.sent[0].otp!,
    });
    await request(app).post('/api/auth/signup/complete').send({
      actionToken: sVerify.body.data.actionToken,
      password: 'valid harvest passphrase',
      confirmPassword: 'valid harvest passphrase',
    });

    db.prepare('UPDATE users SET email_verified = 0 WHERE normalized_email = ?').run(
      'retry@farm.org',
    );
    const unverifiedLogin = await request(app).post('/api/auth/login').send({
      email: 'retry@farm.org',
      password: 'valid harvest passphrase',
    });
    expect(unverifiedLogin.status).toBe(403);
    expect(unverifiedLogin.body.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('enforces per-email OTP rate limiting across requests', async () => {
    const { app, advanceTimeMs } = setupTestServer();

    for (let i = 0; i < 5; i += 1) {
      const res = await request(app)
        .post('/api/auth/password/forgot')
        .send({ email: 'ratelimit@farm.org' });
      expect(res.status).toBe(200);
      advanceTimeMs(61_000);
    }

    const blocked = await request(app)
      .post('/api/auth/password/forgot')
      .send({ email: 'ratelimit@farm.org' });
    expect(blocked.status).toBe(429);
    expect(blocked.body.code).toBe('RATE_LIMITED');
  });
});
