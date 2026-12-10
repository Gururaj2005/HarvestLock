import type { AppDatabase } from '../db/database.ts';

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

export function checkAndConsumeRateLimit(
  db: AppDatabase,
  key: string,
  maxRequests: number,
  windowMs: number,
  nowMs = Date.now(),
): RateLimitResult {
  const row = db
    .prepare('SELECT count, expires_at FROM rate_limits WHERE key = ?')
    .get(key) as { count: number; expires_at: string } | undefined;

  const nowIso = new Date(nowMs).toISOString();
  const nextExpiryIso = new Date(nowMs + windowMs).toISOString();

  if (!row || Date.parse(row.expires_at) <= nowMs) {
    db.prepare(
      `INSERT INTO rate_limits (key, count, window_start, expires_at)
       VALUES (?, 1, ?, ?)
       ON CONFLICT(key) DO UPDATE SET count = 1, window_start = excluded.window_start, expires_at = excluded.expires_at`,
    ).run(key, nowIso, nextExpiryIso);
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (row.count >= maxRequests) {
    const remainingMs = Math.max(1000, Date.parse(row.expires_at) - nowMs);
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil(remainingMs / 1000),
    };
  }

  db.prepare('UPDATE rate_limits SET count = count + 1 WHERE key = ?').run(key);
  return { allowed: true, retryAfterSeconds: 0 };
}

export function getActiveOtpCooldownSeconds(
  db: AppDatabase,
  normalizedEmail: string,
  purpose: 'signup' | 'password_reset',
  cooldownMs: number,
  nowMs = Date.now(),
): number {
  const row = db
    .prepare(
      `SELECT created_at FROM otp_verifications
       WHERE normalized_email = ? AND purpose = ?
       ORDER BY created_at DESC LIMIT 1`,
    )
    .get(normalizedEmail, purpose) as { created_at: string } | undefined;

  if (!row) {
    return 0;
  }

  const elapsedMs = nowMs - Date.parse(row.created_at);
  if (elapsedMs >= cooldownMs) {
    return 0;
  }
  return Math.max(1, Math.ceil((cooldownMs - elapsedMs) / 1000));
}
