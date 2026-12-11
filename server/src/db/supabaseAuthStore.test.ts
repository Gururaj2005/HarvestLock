// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { getServerConfig } from '../config.ts';
import { SupabaseAuthStore } from './supabaseAuthStore.ts';

describe('Supabase Config & SupabaseAuthStore', () => {
  it('detects publishable vs secret keys safely without exposing secrets', () => {
    const prevUrl = process.env.supabaseUrl;
    const prevKey = process.env.supabase_key;
    const prevSecret = process.env.SUPABASE_SECRET_KEY;
    const prevServiceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const prevLowerServiceRole = process.env.service_role;

    try {
      process.env.supabaseUrl = 'https://demo.supabase.co';
      process.env.supabase_key = 'sb_publishable_demo_key';
      process.env.SUPABASE_SECRET_KEY = '';
      process.env.SUPABASE_SERVICE_ROLE_KEY = '';
      process.env.service_role = '';

      const pubOnly = getServerConfig();
      expect(pubOnly.supabaseUrl).toBe('https://demo.supabase.co');
      expect(pubOnly.supabasePublishableKey).toBe('sb_publishable_demo_key');
      expect(pubOnly.supabaseSecretKey).toBe('');

      process.env.SUPABASE_SECRET_KEY = 'sb_secret_demo_key';
      const withSecret = getServerConfig();
      expect(withSecret.supabaseSecretKey).toBe('sb_secret_demo_key');
    } finally {
      if (prevUrl === undefined) delete process.env.supabaseUrl;
      else process.env.supabaseUrl = prevUrl;

      if (prevKey === undefined) delete process.env.supabase_key;
      else process.env.supabase_key = prevKey;

      if (prevSecret === undefined) delete process.env.SUPABASE_SECRET_KEY;
      else process.env.SUPABASE_SECRET_KEY = prevSecret;

      if (prevServiceRole === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      else process.env.SUPABASE_SERVICE_ROLE_KEY = prevServiceRole;

      if (prevLowerServiceRole === undefined) delete process.env.service_role;
      else process.env.service_role = prevLowerServiceRole;
    }
  });

  it('calls Supabase RPCs and table queries with expected schema payloads', async () => {
    const rpcMock = vi.fn().mockResolvedValue({
      data: [{ allowed: true, retry_after_seconds: 0 }],
      error: null,
    });
    const maybeSingleMock = vi.fn().mockResolvedValue({
      data: {
        id: 'u-1',
        email: 'grower@farm.org',
        normalized_email: 'grower@farm.org',
        full_name: 'Jane',
        organization_name: 'Green FPO',
        role: 'farmer',
        password_hash: '$argon2id$hash',
        email_verified: true,
        account_status: 'active',
      },
      error: null,
    });
    const eqMock = vi.fn().mockReturnValue({ maybeSingle: maybeSingleMock });
    const selectMock = vi.fn().mockReturnValue({ eq: eqMock });
    const fromMock = vi.fn().mockReturnValue({ select: selectMock });

    const store = new SupabaseAuthStore(
      'https://demo.supabase.co',
      'sb_secret_demo_key',
    );
    // Inject mocked Supabase client internals for unit verification without network calls.
    (store as unknown as { client: { rpc: typeof rpcMock; from: typeof fromMock } }).client = {
      rpc: rpcMock,
      from: fromMock,
    };

    const rateRes = await store.consumeRateLimit('ip:otp:127.0.0.1', 15, 900_000, 1_700_000_000_000);
    expect(rateRes).toEqual({ allowed: true, retryAfterSeconds: 0 });
    expect(rpcMock).toHaveBeenCalledWith('hl_consume_rate_limit', {
      p_key: 'ip:otp:127.0.0.1',
      p_max_requests: 15,
      p_window_ms: 900_000,
      p_now: new Date(1_700_000_000_000).toISOString(),
    });

    const user = await store.findUserByNormalizedEmail('grower@farm.org');
    expect(fromMock).toHaveBeenCalledWith('users');
    expect(user?.emailVerified).toBe(true);
    expect(user?.role).toBe('farmer');
  });
});
