import nodemailer, { type Transporter } from 'nodemailer';
import type { ServerConfig } from '../config.ts';

export interface EmailService {
  isConfigured(): boolean;
  verifyConnection(): Promise<boolean>;
  sendSignupOtpEmail(to: string, otp: string): Promise<void>;
  sendPasswordResetOtpEmail(to: string, otp: string): Promise<void>;
  sendPasswordChangedEmail(to: string): Promise<void>;
}

export function buildSignupOtpEmailText(otp: string): string {
  return [
    'Hello,',
    '',
    'Thank you for registering with HarvestLock.',
    '',
    'Your email verification code is:',
    '',
    otp,
    '',
    'This code is valid for 5 minutes.',
    '',
    'If you did not request this code, you can ignore this email.',
    '',
    'Regards,',
    'HarvestLock Team',
  ].join('\n');
}

export function buildPasswordResetOtpEmailText(otp: string): string {
  return [
    'Hello,',
    '',
    'We received a request to reset your HarvestLock account password.',
    '',
    'Your verification code is:',
    '',
    otp,
    '',
    'This code expires in 5 minutes.',
    '',
    'If you did not request a password reset, you can ignore this email.',
    '',
    'Regards,',
    'HarvestLock Team',
  ].join('\n');
}

export function buildPasswordChangedEmailText(): string {
  return [
    'Hello,',
    '',
    'Your HarvestLock account password was recently changed.',
    '',
    'If you made this change, no further action is needed. All previous active sessions have been signed out for your security.',
    '',
    'If you did not authorize this change, please reset your password immediately or contact your HarvestLock administrator.',
    '',
    'Regards,',
    'HarvestLock Team',
  ].join('\n');
}

export class GmailSmtpEmailService implements EmailService {
  private readonly transporter: Transporter | null;
  private readonly fromAddress: string;
  private readonly configured: boolean;

  constructor(config: ServerConfig) {
    this.configured = Boolean(config.smtpUser && config.smtpPass);
    this.fromAddress = `"${config.smtpFromName}" <${config.smtpUser}>`;

    if (!this.configured) {
      this.transporter = null;
      return;
    }

    const useImplicitTls = config.smtpPort === 465;
    this.transporter = nodemailer.createTransport({
      host: config.smtpHost,
      port: config.smtpPort,
      secure: useImplicitTls,
      auth: {
        user: config.smtpUser,
        pass: config.smtpPass,
      },
      tls: {
        rejectUnauthorized: true,
        minVersion: 'TLSv1.2',
      },
    });
  }

  isConfigured(): boolean {
    return this.configured;
  }

  async verifyConnection(): Promise<boolean> {
    if (!this.transporter) {
      return false;
    }
    try {
      await this.transporter.verify();
      return true;
    } catch {
      return false;
    }
  }

  async sendSignupOtpEmail(to: string, otp: string): Promise<void> {
    await this.sendTextEmail(
      to,
      'HarvestLock — Verify Your Email Address',
      buildSignupOtpEmailText(otp),
    );
  }

  async sendPasswordResetOtpEmail(to: string, otp: string): Promise<void> {
    await this.sendTextEmail(
      to,
      'HarvestLock — Password Reset Verification',
      buildPasswordResetOtpEmailText(otp),
    );
  }

  async sendPasswordChangedEmail(to: string): Promise<void> {
    await this.sendTextEmail(
      to,
      'HarvestLock — Password Changed',
      buildPasswordChangedEmailText(),
    );
  }

  private async sendTextEmail(to: string, subject: string, text: string): Promise<void> {
    if (!this.transporter) {
      throw new Error('SMTP email service is not configured.');
    }
    await this.transporter.sendMail({
      from: this.fromAddress,
      to,
      subject,
      text,
    });
  }
}
