import crypto from 'node:crypto';
import argon2 from 'argon2';
import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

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

let dummyHashPromise: Promise<string> | null = null;

function getDummyHash(): Promise<string> {
  if (!dummyHashPromise) {
    dummyHashPromise = argon2.hash('harvestlock-timing-dummy-value-do-not-use', {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    });
  }
  return dummyHashPromise;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  const trimmed = email.trim();
  return trimmed.length > 0 && trimmed.length <= 254 && EMAIL_PATTERN.test(trimmed);
}

/**
 * Validates and normalizes an international phone number to strict E.164 format.
 * Defaults to India ('IN') when a national format is passed without a `+` prefix.
 */
export function normalizeAndValidatePhone(
  rawPhone: string,
  defaultCountry: CountryCode = 'IN',
): { ok: true; e164: string } | { ok: false; message: string } {
  const trimmed = (rawPhone ?? '').trim();
  if (!trimmed) {
    return { ok: false, message: 'Phone number is required.' };
  }

  const parsed = parsePhoneNumberFromString(trimmed, defaultCountry);
  if (!parsed || !parsed.isValid()) {
    return {
      ok: false,
      message: 'Please enter a valid international phone number.',
    };
  }

  return { ok: true, e164: parsed.number };
}

export function validatePasswordPolicy(
  password: string,
  identifier?: string,
): string | null {
  if (typeof password !== 'string' || password.length === 0) {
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

export function generateOtpCode(): string {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
}

export function hashOtp(
  otp: string,
  verificationId: string,
  normalizedEmail: string,
  secret: string,
): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`${verificationId}:${normalizedEmail}:${otp}`)
    .digest('hex');
}

export function verifyOtpHash(
  inputOtp: string,
  verificationId: string,
  normalizedEmail: string,
  expectedHash: string,
  secret: string,
): boolean {
  const actualHash = hashOtp(inputOtp, verificationId, normalizedEmail, secret);
  const actualBuf = Buffer.from(actualHash, 'hex');
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function generateOpaqueToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });
}

export async function verifyPassword(
  storedHash: string | null,
  candidatePassword: string,
): Promise<boolean> {
  if (!storedHash) {
    const dummy = await getDummyHash();
    await argon2.verify(dummy, candidatePassword).catch(() => false);
    return false;
  }
  try {
    return await argon2.verify(storedHash, candidatePassword);
  } catch {
    return false;
  }
}
