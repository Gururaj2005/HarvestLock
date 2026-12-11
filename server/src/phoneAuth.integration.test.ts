// @vitest-environment node
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from './app.ts';
import { getServerConfig } from './config.ts';
import { openDatabase } from './db/database.ts';
import { SqliteAuthStore } from './db/sqliteAuthStore.ts';
import type { EmailService } from './services/emailService.ts';
import type {
  SmsCheckStatus,
  SmsVerificationService,
} from './services/smsService.ts';

class NoopEmailService implements EmailService {
  isConfigured(): boolean {
    return true;
  }
  async verifyConnection(): Promise<boolean> {
    return true;
  }
  async sendSignupOtpEmail(): Promise<void> {}
  async sendPasswordResetOtpEmail(): Promise<void> {}
  async sendPasswordChangedEmail(): Promise<void> {}
}

class MockSmsVerificationService implements SmsVerificationService {
  public readonly providerName = 'mock_twilio_verify';
  public configured = true;
  public activeCodes = new Map<string, string>();
  public sentCount = 0;

  isConfigured(): boolean {
    return this.configured;
  }

  async startVerification(toE164: string): Promise<{ providerSid: string }> {
    this.sentCount += 1;
    const sid = `VE_TEST_${this.sentCount}`;
    const code = String(100000 + this.sentCount).slice(0, 6);
    this.activeCodes.set(toE164, code);
    return { providerSid: sid };
  }

  async checkVerification(
    toE164: string,
    code: string,
  ): Promise<{ approved: boolean; status: SmsCheckStatus }> {
    const expected = this.activeCodes.get(toE164);
    if (!expected) {
      return { approved: false, status: 'expired' };
    }
    if (expected === code) {
      this.activeCodes.delete(toE164);
      return { approved: true, status: 'approved' };
    }
    return { approved: false, status: 'pending' };
  }
}

function setupPhoneTestServer() {
  let currentNowMs = Date.parse('2026-12-11T10:00:00.000Z');
  const db = openDatabase(':memory:');
  const smsService = new MockSmsVerificationService();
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
    emailService: new NoopEmailService(),
    smsService,
    now: () => currentNowMs,
  });

  return {
    app,
    db,
    smsService,
    advanceTimeMs: (ms: number) => {
      currentNowMs += ms;
    },
  };
}

describe('HarvestLock Phone Auth API & Security Integration', () => {
  it('completes phone signup -> SMS OTP -> verify -> Argon2id password -> phone login -> dashboard -> logout', async () => {
    const { app, db, smsService, advanceTimeMs } = setupPhoneTestServer();

    // 1. Reject invalid phone numbers
    const badPhone = await request(app)
      .post('/api/auth/phone/signup/request-otp')
      .send({ phone: '12345', countryCode: 'IN' });
    expect(badPhone.status).toBe(400);
    expect(badPhone.body.code).toBe('INVALID_PHONE');

    // 2. Request SMS OTP with valid Indian phone number (national format normalized to E.164)
    const otpReq = await request(app)
      .post('/api/auth/phone/signup/request-otp')
      .send({ phone: '9876543210', countryCode: 'IN' });
    expect(otpReq.status).toBe(200);
    expect(otpReq.body.code).toBe('SMS_OTP_SENT');
    expect(otpReq.body.data.phone).toBe('+919876543210');

    const firstCode = smsService.activeCodes.get('+919876543210')!;
    expect(JSON.stringify(otpReq.body)).not.toContain(firstCode);

    // 3. Enforce 60-second resend cooldown
    const earlyResend = await request(app)
      .post('/api/auth/phone/signup/request-otp')
      .send({ phone: '+919876543210' });
    expect(earlyResend.status).toBe(429);
    expect(earlyResend.body.code).toBe('RESEND_COOLDOWN');

    // 4. After 61 seconds, resend issues new challenge & invalidates old verificationId
    advanceTimeMs(61_000);
    const resendReq = await request(app)
      .post('/api/auth/phone/signup/request-otp')
      .send({ phone: '+919876543210' });
    expect(resendReq.status).toBe(200);
    const secondCode = smsService.activeCodes.get('+919876543210')!;

    const staleVerify = await request(app)
      .post('/api/auth/phone/signup/verify-otp')
      .send({
        verificationId: otpReq.body.data.verificationId,
        phone: '+919876543210',
        otp: firstCode,
      });
    expect(staleVerify.status).toBe(400);

    // 5. Incorrect OTP fails; correct OTP succeeds and returns single-use actionToken
    const wrongOtpRes = await request(app)
      .post('/api/auth/phone/signup/verify-otp')
      .send({
        verificationId: resendReq.body.data.verificationId,
        phone: '+919876543210',
        otp: '999999',
      });
    expect(wrongOtpRes.status).toBe(400);
    expect(wrongOtpRes.body.code).toBe('OTP_INCORRECT');

    const goodOtpRes = await request(app)
      .post('/api/auth/phone/signup/verify-otp')
      .send({
        verificationId: resendReq.body.data.verificationId,
        phone: '+919876543210',
        otp: secondCode,
      });
    expect(goodOtpRes.status).toBe(200);
    expect(goodOtpRes.body.code).toBe('OTP_VERIFIED');
    const actionToken = goodOtpRes.body.data.actionToken as string;

    // 6. OTP replay is rejected
    const replayRes = await request(app)
      .post('/api/auth/phone/signup/verify-otp')
      .send({
        verificationId: resendReq.body.data.verificationId,
        phone: '+919876543210',
        otp: secondCode,
      });
    expect(replayRes.status).toBe(400);

    // 7. Complete phone signup with valid passphrase
    const completeRes = await request(app)
      .post('/api/auth/phone/signup/complete')
      .send({
        actionToken,
        password: 'punjab wheat harvest 2026',
        confirmPassword: 'punjab wheat harvest 2026',
        fullName: 'Aarav Patel',
      });
    expect(completeRes.status).toBe(201);
    expect(completeRes.body.code).toBe('ACCOUNT_CREATED');
    expect(completeRes.body.data.phone).toBe('+919876543210');
    expect(completeRes.headers['set-cookie']).toBeUndefined();

    // Action token cannot be reused
    const reuseRes = await request(app)
      .post('/api/auth/phone/signup/complete')
      .send({
        actionToken,
        password: 'another passphrase here',
        confirmPassword: 'another passphrase here',
      });
    expect(reuseRes.status).toBe(401);

    // Duplicate phone registration blocked
    const dupRes = await request(app)
      .post('/api/auth/phone/signup/request-otp')
      .send({ phone: '+919876543210' });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.code).toBe('PHONE_EXISTS');

    // Verify DB stores normalized E.164, Argon2id hash, phone_verified=1, email_verified=0
    const userRow = db
      .prepare(
        'SELECT normalized_phone, password_hash, email_verified, phone_verified FROM users WHERE normalized_phone = ?',
      )
      .get('+919876543210') as {
      normalized_phone: string;
      password_hash: string;
      email_verified: number;
      phone_verified: number;
    };
    expect(userRow.normalized_phone).toBe('+919876543210');
    expect(userRow.password_hash.startsWith('$argon2id$')).toBe(true);
    expect(userRow.phone_verified).toBe(1);
    expect(userRow.email_verified).toBe(0);

    // 8. Phone login: wrong password, unknown phone, and valid credentials
    const wrongPass = await request(app).post('/api/auth/phone/login').send({
      phone: '+919876543210',
      password: 'wrong passphrase here',
    });
    expect(wrongPass.status).toBe(401);

    const unknownPhone = await request(app).post('/api/auth/phone/login').send({
      phone: '+919811111111',
      password: 'punjab wheat harvest 2026',
    });
    expect(unknownPhone.status).toBe(401);

    const agent = request.agent(app);
    const loginRes = await agent.post('/api/auth/phone/login').send({
      phone: '9876543210',
      countryCode: 'IN',
      password: 'punjab wheat harvest 2026',
      rememberMe: true,
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.user.phoneNumber).toBe('+919876543210');

    const dashRes = await agent.get('/api/dashboard/summary');
    expect(dashRes.status).toBe(200);

    const logoutRes = await agent
      .post('/api/auth/logout')
      .set('X-CSRF-Token', loginRes.body.data.csrfToken);
    expect(logoutRes.status).toBe(200);

    const afterLogout = await agent.get('/api/dashboard/summary');
    expect(afterLogout.status).toBe(401);
  });

  it('supports international non-10-digit phone numbers (e.g. Singapore +65) and blocks unconfigured SMS', async () => {
    const { app, smsService } = setupPhoneTestServer();

    // Singapore valid 8-digit phone number
    const sgRes = await request(app)
      .post('/api/auth/phone/signup/request-otp')
      .send({ phone: '91234567', countryCode: 'SG' });
    expect(sgRes.status).toBe(200);
    expect(sgRes.body.data.phone).toBe('+6591234567');

    // When SMS provider is not configured, returns honest 503 without fabricating delivery
    smsService.configured = false;
    const noSms = await request(app)
      .post('/api/auth/phone/signup/request-otp')
      .send({ phone: '+919812345678' });
    expect(noSms.status).toBe(503);
    expect(noSms.body.code).toBe('SMS_NOT_CONFIGURED');
  });

  it('enforces 5-minute OTP expiry, max attempts, and per-phone rate limiting', async () => {
    const { app, smsService, advanceTimeMs } = setupPhoneTestServer();

    const req1 = await request(app)
      .post('/api/auth/phone/signup/request-otp')
      .send({ phone: '+919822222222' });
    for (let i = 0; i < 4; i += 1) {
      const bad = await request(app).post('/api/auth/phone/signup/verify-otp').send({
        verificationId: req1.body.data.verificationId,
        phone: '+919822222222',
        otp: '000000',
      });
      expect(bad.status).toBe(400);
    }
    const fifth = await request(app).post('/api/auth/phone/signup/verify-otp').send({
      verificationId: req1.body.data.verificationId,
      phone: '+919822222222',
      otp: '000000',
    });
    expect(fifth.status).toBe(429);
    expect(fifth.body.code).toBe('OTP_MAX_ATTEMPTS');

    // Expiry check
    const req2 = await request(app)
      .post('/api/auth/phone/signup/request-otp')
      .send({ phone: '+919833333333' });
    const otp2 = smsService.activeCodes.get('+919833333333')!;
    advanceTimeMs(5 * 60 * 1000 + 1000);
    const expired = await request(app).post('/api/auth/phone/signup/verify-otp').send({
      verificationId: req2.body.data.verificationId,
      phone: '+919833333333',
      otp: otp2,
    });
    expect(expired.status).toBe(410);
    expect(expired.body.code).toBe('OTP_EXPIRED');

    // Rate limit check (5 requests max per 15 min)
    for (let i = 0; i < 5; i += 1) {
      const ok = await request(app)
        .post('/api/auth/phone/password/forgot')
        .send({ phone: '+919844444444' });
      expect(ok.status).toBe(200);
      advanceTimeMs(61_000);
    }
    const rateLimited = await request(app)
      .post('/api/auth/phone/password/forgot')
      .send({ phone: '+919844444444' });
    expect(rateLimited.status).toBe(429);
    expect(rateLimited.body.code).toBe('RATE_LIMITED');
  });

  it('completes phone forgot-password -> OTP verify -> password reset -> old-session revocation & unverified login block', async () => {
    const { app, db, smsService } = setupPhoneTestServer();

    // Register phone user
    const sReq = await request(app)
      .post('/api/auth/phone/signup/request-otp')
      .send({ phone: '+919855555555' });
    const sVerify = await request(app).post('/api/auth/phone/signup/verify-otp').send({
      verificationId: sReq.body.data.verificationId,
      phone: '+919855555555',
      otp: smsService.activeCodes.get('+919855555555')!,
    });
    await request(app).post('/api/auth/phone/signup/complete').send({
      actionToken: sVerify.body.data.actionToken,
      password: 'first phone passphrase',
      confirmPassword: 'first phone passphrase',
    });

    // Establish an active session
    const oldAgent = request.agent(app);
    await oldAgent.post('/api/auth/phone/login').send({
      phone: '+919855555555',
      password: 'first phone passphrase',
    });

    // Neutral forgot-password responses for unknown & known numbers
    const ghostForgot = await request(app)
      .post('/api/auth/phone/password/forgot')
      .send({ phone: '+919866666666' });
    expect(ghostForgot.status).toBe(200);
    expect(ghostForgot.body.message).toBe(
      'If an account exists for this phone number, a verification code will be sent.',
    );

    const realForgot = await request(app)
      .post('/api/auth/phone/password/forgot')
      .send({ phone: '+919855555555' });
    expect(realForgot.status).toBe(200);
    expect(realForgot.body.message).toBe(ghostForgot.body.message);

    // Verify reset OTP
    const resetOtp = smsService.activeCodes.get('+919855555555')!;
    const resetVerify = await request(app)
      .post('/api/auth/phone/password/verify-otp')
      .send({
        verificationId: realForgot.body.data.verificationId,
        phone: '+919855555555',
        otp: resetOtp,
      });
    expect(resetVerify.status).toBe(200);
    const resetToken = resetVerify.body.data.actionToken as string;

    // Mismatch rejected
    const mismatch = await request(app).post('/api/auth/phone/password/reset').send({
      actionToken: resetToken,
      password: 'second phone passphrase',
      confirmPassword: 'mismatch passphrase',
    });
    expect(mismatch.status).toBe(400);

    // Valid password reset
    const resetOk = await request(app).post('/api/auth/phone/password/reset').send({
      actionToken: resetToken,
      password: 'second phone passphrase',
      confirmPassword: 'second phone passphrase',
    });
    expect(resetOk.status).toBe(200);

    // Reset token cannot be reused
    const reuseToken = await request(app).post('/api/auth/phone/password/reset').send({
      actionToken: resetToken,
      password: 'third phone passphrase',
      confirmPassword: 'third phone passphrase',
    });
    expect(reuseToken.status).toBe(401);

    // Old session revoked, old password rejected, new password accepted
    expect((await oldAgent.get('/api/auth/me')).status).toBe(401);
    expect(
      (
        await request(app).post('/api/auth/phone/login').send({
          phone: '+919855555555',
          password: 'first phone passphrase',
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await request(app).post('/api/auth/phone/login').send({
          phone: '+919855555555',
          password: 'second phone passphrase',
        })
      ).status,
    ).toBe(200);

    // Unverified phone blocked
    db.prepare('UPDATE users SET phone_verified = 0 WHERE normalized_phone = ?').run(
      '+919855555555',
    );
    const unverifiedRes = await request(app).post('/api/auth/phone/login').send({
      phone: '+919855555555',
      password: 'second phone passphrase',
    });
    expect(unverifiedRes.status).toBe(403);
    expect(unverifiedRes.body.code).toBe('PHONE_NOT_VERIFIED');
  });
});
