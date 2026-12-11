import type { ServerConfig } from '../config.ts';

export type SmsCheckStatus =
  | 'approved'
  | 'pending'
  | 'expired'
  | 'max_attempts'
  | 'invalid';

export interface SmsVerificationService {
  readonly providerName: string;
  isConfigured(): boolean;
  startVerification(toE164: string): Promise<{ providerSid: string }>;
  checkVerification(
    toE164: string,
    code: string,
    providerSid?: string | null,
  ): Promise<{ approved: boolean; status: SmsCheckStatus }>;
}

export class SmsProviderError extends Error {
  public readonly code: 'SMS_RATE_LIMITED' | 'INVALID_PHONE' | 'SMS_DELIVERY_FAILED';

  constructor(
    code: 'SMS_RATE_LIMITED' | 'INVALID_PHONE' | 'SMS_DELIVERY_FAILED',
    message: string,
  ) {
    super(message);
    this.code = code;
  }
}

/**
 * Twilio Verify v2 SMS OTP integration over HTTPS.
 * Never logs credentials or OTP values. Requires TWILIO_ACCOUNT_SID,
 * TWILIO_AUTH_TOKEN, and TWILIO_VERIFY_SERVICE_SID on the backend.
 */
export class TwilioVerifySmsService implements SmsVerificationService {
  public readonly providerName = 'twilio_verify';
  private readonly accountSid: string;
  private readonly authToken: string;
  private readonly serviceSid: string;
  private readonly configured: boolean;

  constructor(config: ServerConfig) {
    this.accountSid = config.twilioAccountSid;
    this.authToken = config.twilioAuthToken;
    this.serviceSid = config.twilioVerifyServiceSid;
    this.configured = Boolean(
      this.accountSid && this.authToken && this.serviceSid,
    );
  }

  isConfigured(): boolean {
    return this.configured;
  }

  private getAuthHeader(): string {
    const encoded = Buffer.from(`${this.accountSid}:${this.authToken}`, 'utf8').toString(
      'base64',
    );
    return `Basic ${encoded}`;
  }

  async startVerification(toE164: string): Promise<{ providerSid: string }> {
    if (!this.configured) {
      throw new SmsProviderError(
        'SMS_DELIVERY_FAILED',
        'SMS verification provider is not configured.',
      );
    }

    const endpoint = `https://verify.twilio.com/v2/Services/${encodeURIComponent(
      this.serviceSid,
    )}/Verifications`;

    const body = new URLSearchParams({
      To: toE164,
      Channel: 'sms',
    });

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: this.getAuthHeader(),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });

    const payload = (await response.json().catch(() => null)) as
      | { sid?: string; code?: number; status?: number }
      | null;

    if (!response.ok || !payload?.sid) {
      if (response.status === 429 || payload?.code === 60203 || payload?.code === 60202) {
        throw new SmsProviderError(
          'SMS_RATE_LIMITED',
          'Too many SMS verification requests. Please try again later.',
        );
      }
      if (payload?.code === 60200) {
        throw new SmsProviderError(
          'INVALID_PHONE',
          'Please enter a valid phone number.',
        );
      }
      throw new SmsProviderError(
        'SMS_DELIVERY_FAILED',
        'Unable to send SMS verification code right now. Please try again shortly.',
      );
    }

    return { providerSid: payload.sid };
  }

  async checkVerification(
    toE164: string,
    code: string,
    providerSid?: string | null,
  ): Promise<{ approved: boolean; status: SmsCheckStatus }> {
    if (!this.configured) {
      throw new SmsProviderError(
        'SMS_DELIVERY_FAILED',
        'SMS verification provider is not configured.',
      );
    }

    const endpoint = `https://verify.twilio.com/v2/Services/${encodeURIComponent(
      this.serviceSid,
    )}/VerificationCheck`;

    const params: Record<string, string> = {
      To: toE164,
      Code: code,
    };
    if (providerSid) {
      params.VerificationSid = providerSid;
    }

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: this.getAuthHeader(),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams(params).toString(),
    });

    const payload = (await response.json().catch(() => null)) as
      | { status?: string; valid?: boolean; code?: number }
      | null;

    if (!response.ok) {
      if (response.status === 404 || payload?.code === 20404) {
        return { approved: false, status: 'expired' };
      }
      if (response.status === 429 || payload?.code === 60202) {
        return { approved: false, status: 'max_attempts' };
      }
      return { approved: false, status: 'invalid' };
    }

    if (payload?.status === 'approved' || payload?.valid === true) {
      return { approved: true, status: 'approved' };
    }

    if (payload?.status === 'expired' || payload?.status === 'canceled') {
      return { approved: false, status: 'expired' };
    }
    if (payload?.status === 'max_attempts_reached') {
      return { approved: false, status: 'max_attempts' };
    }

    return { approved: false, status: 'pending' };
  }
}
