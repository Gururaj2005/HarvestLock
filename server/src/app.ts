import cookieParser from 'cookie-parser';
import express, { type Request, type Response } from 'express';
import helmet from 'helmet';
import type { CountryCode } from 'libphonenumber-js';
import type { ServerConfig } from './config.ts';
import type { AuthStore } from './db/authStore.ts';
import { AuthService, type AuthServiceResponse } from './services/authLogic.ts';
import type { EmailService } from './services/emailService.ts';
import type { SmsVerificationService } from './services/smsService.ts';

export const SESSION_COOKIE_NAME = 'hl_session';
export const CSRF_COOKIE_NAME = 'hl_csrf';

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function parseOptionalCountryCode(value: unknown): CountryCode | undefined {
  if (typeof value === 'string' && /^[A-Z]{2}$/.test(value.trim().toUpperCase())) {
    return value.trim().toUpperCase() as CountryCode;
  }
  return undefined;
}

function sendAuthResponse(
  res: Response,
  config: ServerConfig,
  result: AuthServiceResponse,
): void {
  if (result.cookies?.clear) {
    res.clearCookie(SESSION_COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.isProduction,
      path: '/',
    });
    res.clearCookie(CSRF_COOKIE_NAME, {
      httpOnly: false,
      sameSite: 'lax',
      secure: config.isProduction,
      path: '/',
    });
  } else if (result.cookies?.sessionToken && result.cookies?.csrfToken) {
    const maxAgeOption = result.cookies.maxAgeMs
      ? { maxAge: result.cookies.maxAgeMs }
      : {};

    res.cookie(SESSION_COOKIE_NAME, result.cookies.sessionToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.isProduction,
      path: '/',
      ...maxAgeOption,
    });
    res.cookie(CSRF_COOKIE_NAME, result.cookies.csrfToken, {
      httpOnly: false,
      sameSite: 'lax',
      secure: config.isProduction,
      path: '/',
      ...maxAgeOption,
    });
  }

  res.status(result.status).json(result.body);
}

export function createApp(options: {
  config: ServerConfig;
  store: AuthStore;
  emailService: EmailService;
  smsService?: SmsVerificationService;
  now?: () => number;
}) {
  const { config, store, emailService, smsService, now } = options;
  const authService = new AuthService({
    store,
    config,
    emailService,
    smsService,
    now,
  });

  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
    }),
  );
  app.use(express.json({ limit: '32kb' }));
  app.use(cookieParser());

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && origin === config.clientOrigin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-CSRF-Token');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    }
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'harvestlock-auth',
      database: store.backendName,
      supabaseUrlConfigured: Boolean(config.supabaseUrl),
      smtpConfigured: emailService.isConfigured(),
      smsConfigured: Boolean(smsService?.isConfigured()),
      smsProvider: smsService?.providerName ?? 'none',
    });
  });

  // ---------------------------------------------------------------------------
  // Email Authentication Routes (Preserved)
  // ---------------------------------------------------------------------------
  app.post('/api/auth/signup/request-otp', async (req, res, next) => {
    try {
      const result = await authService.requestSignupOtp({
        email: String(req.body?.email ?? ''),
        ip: getClientIp(req),
      });
      sendAuthResponse(res, config, result);
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/auth/signup/verify-otp', async (req, res, next) => {
    try {
      const result = await authService.verifyOtp({
        verificationId: String(req.body?.verificationId ?? ''),
        email: String(req.body?.email ?? ''),
        otp: String(req.body?.otp ?? ''),
        purpose: 'signup',
      });
      sendAuthResponse(res, config, result);
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/auth/signup/complete', async (req, res, next) => {
    try {
      const result = await authService.completeSignup({
        actionToken: String(req.body?.actionToken ?? ''),
        password: String(req.body?.password ?? ''),
        confirmPassword: String(req.body?.confirmPassword ?? ''),
        fullName:
          typeof req.body?.fullName === 'string' ? req.body.fullName : undefined,
        organizationName:
          typeof req.body?.organizationName === 'string'
            ? req.body.organizationName
            : undefined,
      });
      sendAuthResponse(res, config, result);
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/auth/login', async (req, res, next) => {
    try {
      const result = await authService.login({
        email: String(req.body?.email ?? ''),
        password: String(req.body?.password ?? ''),
        rememberMe: Boolean(req.body?.rememberMe),
        ip: getClientIp(req),
      });
      sendAuthResponse(res, config, result);
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/auth/password/forgot', async (req, res, next) => {
    try {
      const result = await authService.requestPasswordResetOtp({
        email: String(req.body?.email ?? ''),
        ip: getClientIp(req),
      });
      sendAuthResponse(res, config, result);
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/auth/password/verify-otp', async (req, res, next) => {
    try {
      const result = await authService.verifyOtp({
        verificationId: String(req.body?.verificationId ?? ''),
        email: String(req.body?.email ?? ''),
        otp: String(req.body?.otp ?? ''),
        purpose: 'password_reset',
      });
      sendAuthResponse(res, config, result);
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/auth/password/reset', async (req, res, next) => {
    try {
      const result = await authService.completePasswordReset({
        actionToken: String(req.body?.actionToken ?? ''),
        password: String(req.body?.password ?? ''),
        confirmPassword: String(req.body?.confirmPassword ?? ''),
      });
      sendAuthResponse(res, config, result);
    } catch (error) {
      next(error);
    }
  });

  // ---------------------------------------------------------------------------
  // Phone Number Authentication Routes (SMS OTP)
  // ---------------------------------------------------------------------------
  app.post('/api/auth/phone/signup/request-otp', async (req, res, next) => {
    try {
      const result = await authService.requestPhoneSignupOtp({
        phone: String(req.body?.phone ?? ''),
        countryCode: parseOptionalCountryCode(req.body?.countryCode),
        ip: getClientIp(req),
      });
      sendAuthResponse(res, config, result);
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/auth/phone/signup/verify-otp', async (req, res, next) => {
    try {
      const result = await authService.verifyPhoneOtp({
        verificationId: String(req.body?.verificationId ?? ''),
        phone: String(req.body?.phone ?? ''),
        countryCode: parseOptionalCountryCode(req.body?.countryCode),
        otp: String(req.body?.otp ?? ''),
        purpose: 'signup',
      });
      sendAuthResponse(res, config, result);
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/auth/phone/signup/complete', async (req, res, next) => {
    try {
      const result = await authService.completePhoneSignup({
        actionToken: String(req.body?.actionToken ?? ''),
        password: String(req.body?.password ?? ''),
        confirmPassword: String(req.body?.confirmPassword ?? ''),
        fullName:
          typeof req.body?.fullName === 'string' ? req.body.fullName : undefined,
        organizationName:
          typeof req.body?.organizationName === 'string'
            ? req.body.organizationName
            : undefined,
      });
      sendAuthResponse(res, config, result);
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/auth/phone/login', async (req, res, next) => {
    try {
      const result = await authService.loginWithPhone({
        phone: String(req.body?.phone ?? ''),
        countryCode: parseOptionalCountryCode(req.body?.countryCode),
        password: String(req.body?.password ?? ''),
        rememberMe: Boolean(req.body?.rememberMe),
        ip: getClientIp(req),
      });
      sendAuthResponse(res, config, result);
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/auth/phone/password/forgot', async (req, res, next) => {
    try {
      const result = await authService.requestPhonePasswordResetOtp({
        phone: String(req.body?.phone ?? ''),
        countryCode: parseOptionalCountryCode(req.body?.countryCode),
        ip: getClientIp(req),
      });
      sendAuthResponse(res, config, result);
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/auth/phone/password/verify-otp', async (req, res, next) => {
    try {
      const result = await authService.verifyPhoneOtp({
        verificationId: String(req.body?.verificationId ?? ''),
        phone: String(req.body?.phone ?? ''),
        countryCode: parseOptionalCountryCode(req.body?.countryCode),
        otp: String(req.body?.otp ?? ''),
        purpose: 'password_reset',
      });
      sendAuthResponse(res, config, result);
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/auth/phone/password/reset', async (req, res, next) => {
    try {
      const result = await authService.completePhonePasswordReset({
        actionToken: String(req.body?.actionToken ?? ''),
        password: String(req.body?.password ?? ''),
        confirmPassword: String(req.body?.confirmPassword ?? ''),
      });
      sendAuthResponse(res, config, result);
    } catch (error) {
      next(error);
    }
  });

  // ---------------------------------------------------------------------------
  // Shared Session & Protected Routes
  // ---------------------------------------------------------------------------
  app.get('/api/auth/me', async (req, res, next) => {
    try {
      const sessionToken = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
      const result = await authService.getAuthenticatedSession(sessionToken);
      sendAuthResponse(res, config, result);
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/auth/logout', async (req, res, next) => {
    try {
      const sessionToken = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
      const csrfCookie = req.cookies?.[CSRF_COOKIE_NAME] as string | undefined;
      const csrfHeader = req.get('x-csrf-token');
      const result = await authService.logout({
        rawSessionToken: sessionToken,
        csrfHeader,
        csrfCookie,
      });
      sendAuthResponse(res, config, result);
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/dashboard/summary', async (req, res, next) => {
    try {
      const sessionToken = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
      const sessionCheck = await authService.getAuthenticatedSession(sessionToken);
      if (!sessionCheck.body.ok || !sessionCheck.body.data) {
        sendAuthResponse(res, config, sessionCheck);
        return;
      }

      res.json({
        ok: true,
        code: 'DASHBOARD_SUMMARY',
        message: 'Dashboard data loaded.',
        data: {
          user: sessionCheck.body.data.user,
          platformStatus: 'Recordkeeping & PHI Verification Ready',
        },
      });
    } catch (error) {
      next(error);
    }
  });

  app.use((err: unknown, _req: Request, res: Response, _next: express.NextFunction) => {
    void _next;
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({
        ok: false,
        code: 'VALIDATION_ERROR',
        message: 'Invalid JSON request payload.',
      });
      return;
    }
    res.status(500).json({
      ok: false,
      code: 'INTERNAL_ERROR',
      message: 'An unexpected server error occurred. Please try again later.',
    });
  });

  return app;
}
