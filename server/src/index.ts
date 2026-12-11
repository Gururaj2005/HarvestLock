import { createApp } from './app.ts';
import { getServerConfig } from './config.ts';
import type { AuthStore } from './db/authStore.ts';
import { openDatabase, type AppDatabase } from './db/database.ts';
import { SqliteAuthStore } from './db/sqliteAuthStore.ts';
import { SupabaseAuthStore } from './db/supabaseAuthStore.ts';
import { GmailSmtpEmailService } from './services/emailService.ts';
import { TwilioVerifySmsService } from './services/smsService.ts';

async function bootstrap() {
  const config = getServerConfig();
  const emailService = new GmailSmtpEmailService(config);
  const smsService = new TwilioVerifySmsService(config);

  let store: AuthStore;
  let sqliteDb: AppDatabase | null = null;

  if (config.supabaseUrl && config.supabaseSecretKey) {
    const supabaseStore = new SupabaseAuthStore(
      config.supabaseUrl,
      config.supabaseSecretKey,
    );
    const schemaCheck = await supabaseStore.verifySchemaReady();
    if (!schemaCheck.ok) {
      console.error(
        `[HarvestLock API] Supabase schema check failed (${schemaCheck.reason ?? 'unknown'}). Run supabase/migrations/001_initial_auth.sql and 002_phone_auth.sql in your Supabase SQL Editor.`,
      );
      process.exit(1);
    }
    store = supabaseStore;
  } else {
    if (config.supabaseUrl && !config.supabaseSecretKey) {
      console.warn(
        '[HarvestLock API] supabaseUrl is set, but SUPABASE_SECRET_KEY / service_role is missing in .env; falling back to local SQLite.',
      );
    }
    sqliteDb = openDatabase(config.databasePath);
    store = new SqliteAuthStore(sqliteDb);
  }

  const app = createApp({ config, store, emailService, smsService });

  const server = app.listen(config.port, '127.0.0.1', () => {
    console.info(
      `[HarvestLock API] Listening on http://127.0.0.1:${config.port} (database: ${store.backendName}, SMTP: ${emailService.isConfigured()}, SMS: ${smsService.isConfigured()})`,
    );
  });

  const shutdown = () => {
    server.close(() => {
      sqliteDb?.close();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((error) => {
  console.error(
    '[HarvestLock API] Failed to start:',
    error instanceof Error ? error.message : 'Unknown error',
  );
  process.exit(1);
});
