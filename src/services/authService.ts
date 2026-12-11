import type { CountryCode } from 'libphonenumber-js';
import type {
  ApiResult,
  AuthUser,
  LoginCredentials,
  LoginSuccessData,
  OtpRequestData,
  OtpVerifyData,
  PhoneLoginCredentials,
  PhoneOtpRequestData,
  PhoneOtpVerifyData,
} from '../types/auth';
import { validateAndNormalizePhone } from './phoneValidation';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const REMEMBERED_EMAIL_KEY = 'harvestlock:remembered_email';
const REMEMBERED_PHONE_KEY = 'harvestlock:remembered_phone';

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

const COMMON_WEAK_PASSWORDS = new Set([
  '123456789012',
  '1234567890123',
  'password1234',
  'password12345',
  'password123456',
  'qwertyuiop12',
  'qwerty123456',
  'admin1234567',
  'iloveyou1234',
  'harvestlock1',
  'harvestlock12',
  'letmein12345',
  'welcome12345',
  '000000000000',
  '111111111111',
]);

function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL;
  if (typeof configured === 'string' && configured.trim().length > 0) {
    return configured.trim().replace(/\/+$/, '');
  }
  return '';
}

export function isGoogleAuthConfigured(): boolean {
  return Boolean(
    import.meta.env.VITE_API_BASE_URL &&
      import.meta.env.VITE_GOOGLE_AUTH_ENABLED === 'true',
  );
}

export function validateEmail(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) {
    return 'Email address is required.';
  }
  if (!EMAIL_PATTERN.test(trimmed)) {
    return 'Please enter a valid email address (e.g. name@farmcoop.com).';
  }
  return null;
}

export function validateNewPassword(password: string, identifier?: string): string | null {
  if (!password) {
    return 'Password is required.';
  }
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters long.`;
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return `Password must not exceed ${PASSWORD_MAX_LENGTH} characters.`;
  }

  const lower = password.toLowerCase();
  if (COMMON_WEAK_PASSWORDS.has(lower)) {
    return 'This password is too common. Please choose a more unique passphrase.';
  }
  if (/^(.)\1+$/.test(password)) {
    return 'Password cannot consist of a single repeated character.';
  }
  if (identifier) {
    const normalized = identifier.trim().toLowerCase();
    const localPart = normalized.includes('@') ? normalized.split('@')[0] : '';
    if (
      lower === normalized ||
      (localPart && localPart.length >= 6 && lower === localPart)
    ) {
      return 'Password cannot match your email address or phone number.';
    }
  }
  return null;
}

export function getRememberedEmail(): string {
  try {
    return window.localStorage.getItem(REMEMBERED_EMAIL_KEY) ?? '';
  } catch {
    return '';
  }
}

export function persistRememberedEmail(email: string, remember: boolean): void {
  try {
    if (remember && email.trim()) {
      window.localStorage.setItem(REMEMBERED_EMAIL_KEY, email.trim());
    } else {
      window.localStorage.removeItem(REMEMBERED_EMAIL_KEY);
    }
  } catch {
    // Ignore storage access errors in restricted browsing contexts.
  }
}

export function getRememberedPhone(): string {
  try {
    return window.localStorage.getItem(REMEMBERED_PHONE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function persistRememberedPhone(phoneE164: string, remember: boolean): void {
  try {
    if (remember && phoneE164.trim()) {
      window.localStorage.setItem(REMEMBERED_PHONE_KEY, phoneE164.trim());
    } else {
      window.localStorage.removeItem(REMEMBERED_PHONE_KEY);
    }
  } catch {
    // Ignore storage access errors in restricted browsing contexts.
  }
}

async function requestJson<T>(
  path: string,
  init: RequestInit = {},
): Promise<ApiResult<T>> {
  const baseUrl = getApiBaseUrl();
  try {
    const response = await fetch(`${baseUrl}${path}`, {
      ...init,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
    });

    const payload = (await response.json().catch(() => null)) as ApiResult<T> | null;
    if (!payload || typeof payload.ok !== 'boolean') {
      if (response.status >= 500) {
        return {
          ok: false,
          code: 'BACKEND_UNAVAILABLE',
          message: 'Unable to connect. Please try again.',
        };
      }
      return {
        ok: false,
        code: response.status === 429 ? 'RATE_LIMITED' : 'UNKNOWN_ERROR',
        message:
          response.status === 429
            ? 'Too many attempts. Please try again later.'
            : 'Unable to process request right now. Please try again.',
      };
    }

    return payload;
  } catch {
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      message: 'Unable to connect. Please try again.',
    };
  }
}

// =============================================================================
// Email Authentication API Calls
// =============================================================================

export async function requestSignupOtp(
  email: string,
): Promise<ApiResult<OtpRequestData>> {
  const emailError = validateEmail(email);
  if (emailError) {
    return { ok: false, code: 'VALIDATION_ERROR', message: emailError };
  }
  return requestJson<OtpRequestData>('/api/auth/signup/request-otp', {
    method: 'POST',
    body: JSON.stringify({ email: email.trim() }),
  });
}

export async function verifySignupOtp(input: {
  verificationId: string;
  email: string;
  otp: string;
}): Promise<ApiResult<OtpVerifyData>> {
  return requestJson<OtpVerifyData>('/api/auth/signup/verify-otp', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function completeSignup(input: {
  actionToken: string;
  password: string;
  confirmPassword: string;
  fullName?: string;
  organizationName?: string;
}): Promise<ApiResult<{ email: string }>> {
  return requestJson<{ email: string }>('/api/auth/signup/complete', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function loginWithEmail(
  credentials: LoginCredentials,
): Promise<ApiResult<LoginSuccessData>> {
  const emailError = validateEmail(credentials.email);
  if (emailError) {
    return { ok: false, code: 'VALIDATION_ERROR', message: emailError };
  }
  if (!credentials.password) {
    return { ok: false, code: 'VALIDATION_ERROR', message: 'Password is required.' };
  }

  const result = await requestJson<LoginSuccessData>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: credentials.email.trim(),
      password: credentials.password,
      rememberMe: credentials.rememberMe,
    }),
  });

  if (result.ok) {
    persistRememberedEmail(credentials.email, credentials.rememberMe);
  }
  return result;
}

export async function requestPasswordResetOtp(
  email: string,
): Promise<ApiResult<OtpRequestData>> {
  const emailError = validateEmail(email);
  if (emailError) {
    return { ok: false, code: 'VALIDATION_ERROR', message: emailError };
  }
  return requestJson<OtpRequestData>('/api/auth/password/forgot', {
    method: 'POST',
    body: JSON.stringify({ email: email.trim() }),
  });
}

export async function verifyPasswordResetOtp(input: {
  verificationId: string;
  email: string;
  otp: string;
}): Promise<ApiResult<OtpVerifyData>> {
  return requestJson<OtpVerifyData>('/api/auth/password/verify-otp', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function completePasswordReset(input: {
  actionToken: string;
  password: string;
  confirmPassword: string;
}): Promise<ApiResult<{ email: string }>> {
  return requestJson<{ email: string }>('/api/auth/password/reset', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

// =============================================================================
// Phone Number Authentication API Calls
// =============================================================================

export async function requestPhoneSignupOtp(
  phone: string,
  countryCode: CountryCode = 'IN',
): Promise<ApiResult<PhoneOtpRequestData>> {
  const parsed = validateAndNormalizePhone(phone, countryCode);
  if (!parsed.ok) {
    return { ok: false, code: 'INVALID_PHONE', message: parsed.message };
  }
  return requestJson<PhoneOtpRequestData>('/api/auth/phone/signup/request-otp', {
    method: 'POST',
    body: JSON.stringify({ phone: parsed.e164, countryCode }),
  });
}

export async function verifyPhoneSignupOtp(input: {
  verificationId: string;
  phone: string;
  countryCode?: CountryCode;
  otp: string;
}): Promise<ApiResult<PhoneOtpVerifyData>> {
  return requestJson<PhoneOtpVerifyData>('/api/auth/phone/signup/verify-otp', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function completePhoneSignup(input: {
  actionToken: string;
  password: string;
  confirmPassword: string;
  fullName?: string;
  organizationName?: string;
}): Promise<ApiResult<{ phone: string }>> {
  return requestJson<{ phone: string }>('/api/auth/phone/signup/complete', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function loginWithPhone(
  credentials: PhoneLoginCredentials,
): Promise<ApiResult<LoginSuccessData>> {
  const countryCode = (credentials.countryCode as CountryCode | undefined) ?? 'IN';
  const parsed = validateAndNormalizePhone(credentials.phone, countryCode);
  if (!parsed.ok) {
    return { ok: false, code: 'INVALID_PHONE', message: parsed.message };
  }
  if (!credentials.password) {
    return { ok: false, code: 'VALIDATION_ERROR', message: 'Password is required.' };
  }

  const result = await requestJson<LoginSuccessData>('/api/auth/phone/login', {
    method: 'POST',
    body: JSON.stringify({
      phone: parsed.e164,
      countryCode,
      password: credentials.password,
      rememberMe: credentials.rememberMe,
    }),
  });

  if (result.ok) {
    persistRememberedPhone(parsed.e164, credentials.rememberMe);
  }
  return result;
}

export async function requestPhonePasswordResetOtp(
  phone: string,
  countryCode: CountryCode = 'IN',
): Promise<ApiResult<PhoneOtpRequestData>> {
  const parsed = validateAndNormalizePhone(phone, countryCode);
  if (!parsed.ok) {
    return { ok: false, code: 'INVALID_PHONE', message: parsed.message };
  }
  return requestJson<PhoneOtpRequestData>('/api/auth/phone/password/forgot', {
    method: 'POST',
    body: JSON.stringify({ phone: parsed.e164, countryCode }),
  });
}

export async function verifyPhonePasswordResetOtp(input: {
  verificationId: string;
  phone: string;
  countryCode?: CountryCode;
  otp: string;
}): Promise<ApiResult<PhoneOtpVerifyData>> {
  return requestJson<PhoneOtpVerifyData>('/api/auth/phone/password/verify-otp', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function completePhonePasswordReset(input: {
  actionToken: string;
  password: string;
  confirmPassword: string;
}): Promise<ApiResult<{ phone: string }>> {
  return requestJson<{ phone: string }>('/api/auth/phone/password/reset', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

// =============================================================================
// Shared Session & Protected Endpoint Calls
// =============================================================================

export async function fetchCurrentSession(): Promise<LoginSuccessData | null> {
  const result = await requestJson<LoginSuccessData>('/api/auth/me', {
    method: 'GET',
  });
  if (!result.ok || !result.data) {
    return null;
  }
  return result.data;
}

export async function logoutSession(csrfToken: string | null): Promise<ApiResult> {
  return requestJson('/api/auth/logout', {
    method: 'POST',
    headers: csrfToken ? { 'X-CSRF-Token': csrfToken } : {},
  });
}

export async function fetchDashboardSummary(): Promise<
  ApiResult<{ user: AuthUser; platformStatus: string }>
> {
  return requestJson<{ user: AuthUser; platformStatus: string }>(
    '/api/dashboard/summary',
    { method: 'GET' },
  );
}
