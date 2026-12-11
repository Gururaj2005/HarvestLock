import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface ServerConfig {
  port: number;
  nodeEnv: string;
  isProduction: boolean;
  clientOrigin: string;
  databasePath: string;
  authSecret: string;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPass: string;
  smtpFromName: string;
  supabaseUrl: string;
  supabasePublishableKey: string;
  supabaseSecretKey: string;
  twilioAccountSid: string;
  twilioAuthToken: string;
  twilioVerifyServiceSid: string;
}

/**
 * Loads `.env` entries into `process.env` only if not already set,
 * preserving existing environment variable names (`SMTP_USER`, `SMTP_PASS`, `supabaseUrl`, `supabase_key`, `service_role`, etc.).
 */
export function loadDotEnvIfPresent(envFilePath = path.resolve(process.cwd(), '.env')): void {
  if (!fs.existsSync(envFilePath)) {
    return;
  }

  const content = fs.readFileSync(envFilePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function getOrCreateLocalAuthSecret(dataDir: string): string {
  const fromEnv = process.env.AUTH_SECRET?.trim() || process.env.SESSION_SECRET?.trim();
  if (fromEnv && fromEnv.length >= 32) {
    return fromEnv;
  }

  fs.mkdirSync(dataDir, { recursive: true });
  const secretFile = path.join(dataDir, '.auth-secret');
  if (fs.existsSync(secretFile)) {
    const stored = fs.readFileSync(secretFile, 'utf8').trim();
    if (stored.length >= 32) {
      return stored;
    }
  }

  const generated = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(secretFile, generated, { mode: 0o600 });
  return generated;
}

function resolveSupabaseKeys(): { publishableKey: string; secretKey: string } {
  const explicitSecret =
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.service_role?.trim() ||
    '';

  const genericKey =
    process.env.supabase_key?.trim() ||
    process.env.SUPABASE_KEY?.trim() ||
    process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.SUPABASE_ANON_KEY?.trim() ||
    '';

  if (explicitSecret) {
    return { publishableKey: genericKey, secretKey: explicitSecret };
  }

  if (genericKey.startsWith('sb_secret_')) {
    return { publishableKey: '', secretKey: genericKey };
  }

  return { publishableKey: genericKey, secretKey: '' };
}

export function getServerConfig(overrides?: Partial<ServerConfig>): ServerConfig {
  loadDotEnvIfPresent();

  const nodeEnv = overrides?.nodeEnv ?? process.env.NODE_ENV ?? 'development';
  const databasePath =
    overrides?.databasePath ??
    process.env.DATABASE_PATH ??
    path.resolve(process.cwd(), 'server', 'data', 'harvestlock.db');

  const dataDir =
    databasePath === ':memory:'
      ? path.resolve(process.cwd(), 'server', 'data')
      : path.dirname(databasePath);

  const authSecret = overrides?.authSecret ?? getOrCreateLocalAuthSecret(dataDir);
  const smtpPort = Number(overrides?.smtpPort ?? process.env.SMTP_PORT ?? 465);

  const supabaseUrl = (
    overrides?.supabaseUrl ??
    process.env.supabaseUrl ??
    process.env.SUPABASE_URL ??
    ''
  ).trim();
  const resolvedKeys = resolveSupabaseKeys();

  return {
    port: Number(overrides?.port ?? process.env.API_PORT ?? process.env.PORT ?? 4000),
    nodeEnv,
    isProduction: nodeEnv === 'production',
    clientOrigin: overrides?.clientOrigin ?? process.env.CLIENT_ORIGIN ?? 'http://localhost:5173',
    databasePath,
    authSecret,
    smtpHost: overrides?.smtpHost ?? process.env.SMTP_HOST ?? 'smtp.gmail.com',
    smtpPort: Number.isFinite(smtpPort) ? smtpPort : 465,
    smtpUser: overrides?.smtpUser ?? process.env.SMTP_USER ?? '',
    smtpPass: overrides?.smtpPass ?? process.env.SMTP_PASS ?? '',
    smtpFromName: overrides?.smtpFromName ?? 'HarvestLock Team',
    supabaseUrl,
    supabasePublishableKey: overrides?.supabasePublishableKey ?? resolvedKeys.publishableKey,
    supabaseSecretKey: overrides?.supabaseSecretKey ?? resolvedKeys.secretKey,
    twilioAccountSid: overrides?.twilioAccountSid ?? process.env.TWILIO_ACCOUNT_SID?.trim() ?? '',
    twilioAuthToken: overrides?.twilioAuthToken ?? process.env.TWILIO_AUTH_TOKEN?.trim() ?? '',
    twilioVerifyServiceSid:
      overrides?.twilioVerifyServiceSid ?? process.env.TWILIO_VERIFY_SERVICE_SID?.trim() ?? '',
  };
}
