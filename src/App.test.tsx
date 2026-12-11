import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { clearOtpFlowState, setInMemoryActionFlow } from './services/authFlowStorage';

describe('HarvestLock End-to-End Frontend Flows', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    clearOtpFlowState();
    setInMemoryActionFlow(null);
  });

  it('completes Email Signup -> OTP Verification -> Create Password -> Prefilled Login -> Dashboard -> Logout', async () => {
    let authenticated = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();

      if (url.endsWith('/api/auth/me')) {
        if (!authenticated) {
          return new Response(
            JSON.stringify({ ok: false, code: 'UNAUTHORIZED', message: 'Unauthorized' }),
            { status: 401 },
          );
        }
        return new Response(
          JSON.stringify({
            ok: true,
            code: 'AUTHENTICATED',
            message: 'OK',
            data: {
              user: {
                id: 'u-1',
                email: 'newfarmer@example.com',
                fullName: 'New Farmer',
                role: 'farmer',
              },
              csrfToken: 'csrf-123',
            },
          }),
          { status: 200 },
        );
      }

      if (url.endsWith('/api/auth/signup/request-otp')) {
        return new Response(
          JSON.stringify({
            ok: true,
            code: 'OTP_SENT',
            message: 'Verification code sent successfully.',
            data: {
              verificationId: 'ver-1',
              email: 'newfarmer@example.com',
              expiresInSeconds: 300,
              resendCooldownSeconds: 60,
            },
          }),
          { status: 200 },
        );
      }

      if (url.endsWith('/api/auth/signup/verify-otp')) {
        return new Response(
          JSON.stringify({
            ok: true,
            code: 'OTP_VERIFIED',
            message: 'Email verified successfully! You can now create your password.',
            data: {
              actionToken: 'act-1',
              email: 'newfarmer@example.com',
              expiresInSeconds: 600,
            },
          }),
          { status: 200 },
        );
      }

      if (url.endsWith('/api/auth/signup/complete')) {
        return new Response(
          JSON.stringify({
            ok: true,
            code: 'ACCOUNT_CREATED',
            message: 'Your HarvestLock account has been created successfully! Please log in.',
            data: { email: 'newfarmer@example.com' },
          }),
          { status: 201 },
        );
      }

      if (url.endsWith('/api/auth/login')) {
        authenticated = true;
        return new Response(
          JSON.stringify({
            ok: true,
            code: 'LOGIN_SUCCESS',
            message: 'Login successful! Welcome to HarvestLock.',
            data: {
              user: {
                id: 'u-1',
                email: 'newfarmer@example.com',
                fullName: 'New Farmer',
                role: 'farmer',
              },
              csrfToken: 'csrf-123',
            },
          }),
          { status: 200 },
        );
      }

      if (url.endsWith('/api/dashboard/summary')) {
        return new Response(
          JSON.stringify({
            ok: true,
            code: 'DASHBOARD_SUMMARY',
            message: 'OK',
            data: {
              user: {
                id: 'u-1',
                email: 'newfarmer@example.com',
                fullName: 'New Farmer',
                role: 'farmer',
              },
              platformStatus: 'Recordkeeping & PHI Verification Ready',
            },
          }),
          { status: 200 },
        );
      }

      if (url.endsWith('/api/auth/logout')) {
        authenticated = false;
        return new Response(
          JSON.stringify({ ok: true, code: 'LOGGED_OUT', message: 'Logged out.' }),
          { status: 200 },
        );
      }

      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup({ delay: null });
    window.history.pushState({}, '', '/login');
    render(<App />);

    await user.click(await screen.findByRole('link', { name: 'Sign Up' }));
    expect(
      screen.getByRole('heading', { name: 'Create Your HarvestLock Account' }),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText('Email Address'), 'newfarmer@example.com');
    await user.click(screen.getByRole('button', { name: /Send OTP/i }));

    expect(await screen.findByRole('heading', { name: 'Verify Your Email' })).toBeInTheDocument();
    expect(screen.getByText('newfarmer@example.com')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Resend OTP in 60s/i })).toBeDisabled();

    for (let i = 1; i <= 6; i += 1) {
      await user.type(screen.getByLabelText(`Verification code digit ${i}`), String(i));
    }
    await user.click(screen.getByRole('button', { name: 'Verify OTP' }));

    expect(
      await screen.findByRole('heading', { name: 'Create Your Password' }),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText('New Password'), 'harvest orchard passphrase');
    await user.type(screen.getByLabelText('Confirm Password'), 'harvest orchard passphrase');
    await user.click(screen.getByRole('button', { name: 'Create Account' }));

    expect(
      await screen.findByRole('heading', { name: 'Welcome Back to HarvestLock!' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Email Address')).toHaveValue('newfarmer@example.com');
    expect(screen.getByLabelText('Password')).toHaveValue('');

    await user.type(screen.getByLabelText('Password'), 'harvest orchard passphrase');
    await user.click(screen.getByRole('button', { name: /Sign In to HarvestLock/i }));

    expect(
      await screen.findByRole('heading', { name: 'HarvestLock Dashboard' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Logout' }));
    expect(
      await screen.findByRole('heading', { name: 'Welcome Back to HarvestLock!' }),
    ).toBeInTheDocument();
  }, 15000);

  it('completes Phone Signup -> SMS OTP Verification -> Create Password -> Prefilled Phone Login -> Dashboard', async () => {
    let authenticated = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();

      if (url.endsWith('/api/auth/me')) {
        if (!authenticated) {
          return new Response(
            JSON.stringify({ ok: false, code: 'UNAUTHORIZED', message: 'Unauthorized' }),
            { status: 401 },
          );
        }
        return new Response(
          JSON.stringify({
            ok: true,
            code: 'AUTHENTICATED',
            message: 'OK',
            data: {
              user: {
                id: 'u-phone-1',
                phoneNumber: '+919876543210',
                fullName: '+919876543210',
                role: 'farmer',
              },
              csrfToken: 'csrf-phone',
            },
          }),
          { status: 200 },
        );
      }

      if (url.endsWith('/api/auth/phone/signup/request-otp')) {
        return new Response(
          JSON.stringify({
            ok: true,
            code: 'SMS_OTP_SENT',
            message: 'Verification code sent to your phone number.',
            data: {
              verificationId: 'p-ver-1',
              phone: '+919876543210',
              expiresInSeconds: 300,
              resendCooldownSeconds: 60,
            },
          }),
          { status: 200 },
        );
      }

      if (url.endsWith('/api/auth/phone/signup/verify-otp')) {
        return new Response(
          JSON.stringify({
            ok: true,
            code: 'OTP_VERIFIED',
            message: 'Phone number verified successfully! You can now create your password.',
            data: {
              actionToken: 'p-act-1',
              phone: '+919876543210',
              expiresInSeconds: 600,
            },
          }),
          { status: 200 },
        );
      }

      if (url.endsWith('/api/auth/phone/signup/complete')) {
        return new Response(
          JSON.stringify({
            ok: true,
            code: 'ACCOUNT_CREATED',
            message: 'Your HarvestLock account has been created successfully! Please log in.',
            data: { phone: '+919876543210' },
          }),
          { status: 201 },
        );
      }

      if (url.endsWith('/api/auth/phone/login')) {
        authenticated = true;
        return new Response(
          JSON.stringify({
            ok: true,
            code: 'LOGIN_SUCCESS',
            message: 'Login successful! Welcome to HarvestLock.',
            data: {
              user: {
                id: 'u-phone-1',
                phoneNumber: '+919876543210',
                fullName: '+919876543210',
                role: 'farmer',
              },
              csrfToken: 'csrf-phone',
            },
          }),
          { status: 200 },
        );
      }

      if (url.endsWith('/api/dashboard/summary')) {
        return new Response(
          JSON.stringify({
            ok: true,
            code: 'DASHBOARD_SUMMARY',
            message: 'OK',
            data: {
              user: {
                id: 'u-phone-1',
                phoneNumber: '+919876543210',
                fullName: '+919876543210',
                role: 'farmer',
              },
              platformStatus: 'Recordkeeping & PHI Verification Ready',
            },
          }),
          { status: 200 },
        );
      }

      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup({ delay: null });
    window.history.pushState({}, '', '/signup');
    render(<App />);

    await user.click(
      await screen.findByRole('tab', { name: 'Continue with Phone Number' }),
    );
    await user.type(screen.getByLabelText('Phone Number'), '9876543210');
    await user.click(screen.getByRole('button', { name: /Send OTP/i }));

    expect(
      await screen.findByRole('heading', { name: 'Verify Your Phone Number' }),
    ).toBeInTheDocument();
    expect(screen.getByText('+919876543210')).toBeInTheDocument();

    for (let i = 1; i <= 6; i += 1) {
      await user.type(screen.getByLabelText(`Verification code digit ${i}`), String(i));
    }
    await user.click(screen.getByRole('button', { name: 'Verify OTP' }));

    expect(
      await screen.findByRole('heading', { name: 'Create Your Password' }),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText('New Password'), 'india sugarcane farm 2026');
    await user.type(screen.getByLabelText('Confirm Password'), 'india sugarcane farm 2026');
    await user.click(screen.getByRole('button', { name: 'Create Account' }));

    expect(
      await screen.findByRole('heading', { name: 'Welcome Back to HarvestLock!' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Phone Number')).toHaveValue('9876543210');
    expect(screen.getByLabelText('Password')).toHaveValue('');

    await user.type(screen.getByLabelText('Password'), 'india sugarcane farm 2026');
    await user.click(screen.getByRole('button', { name: /Sign In to HarvestLock/i }));

    expect(
      await screen.findByRole('heading', { name: 'HarvestLock Dashboard' }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('+919876543210').length).toBeGreaterThanOrEqual(1);
  }, 15000);

  it('blocks direct manual navigation to /create-password and /reset-password without OTP verification', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ ok: false, code: 'UNAUTHORIZED', message: 'No' }), {
        status: 401,
      }),
    );

    window.history.pushState({}, '', '/create-password');
    render(<App />);
    expect(
      await screen.findByRole('heading', { name: 'Create Your HarvestLock Account' }),
    ).toBeInTheDocument();

    cleanup();
    window.history.pushState({}, '', '/reset-password');
    render(<App />);
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Forgot Your Password?' }),
      ).toBeInTheDocument();
    });
  });

  it('completes Forgot Password -> Verify OTP -> Reset Password -> Prefilled Login for both Email and Phone', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();

      if (url.endsWith('/api/auth/me')) {
        return new Response(
          JSON.stringify({ ok: false, code: 'UNAUTHORIZED', message: 'No' }),
          { status: 401 },
        );
      }
      if (url.endsWith('/api/auth/password/forgot')) {
        return new Response(
          JSON.stringify({
            ok: true,
            code: 'RESET_OTP_REQUESTED',
            message:
              'If an account exists for this email address, a verification code will be sent.',
            data: {
              verificationId: 'ver-reset-1',
              email: 'reset@example.com',
              expiresInSeconds: 300,
              resendCooldownSeconds: 60,
            },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/auth/password/verify-otp')) {
        return new Response(
          JSON.stringify({
            ok: true,
            code: 'OTP_VERIFIED',
            message: 'Email verified successfully.',
            data: {
              actionToken: 'reset-tok-1',
              email: 'reset@example.com',
              expiresInSeconds: 600,
            },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/auth/password/reset')) {
        return new Response(
          JSON.stringify({
            ok: true,
            code: 'PASSWORD_RESET_SUCCESS',
            message: 'Password reset successful! Please log in using your new password.',
            data: { email: 'reset@example.com' },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/auth/phone/password/forgot')) {
        return new Response(
          JSON.stringify({
            ok: true,
            code: 'RESET_OTP_REQUESTED',
            message:
              'If an account exists for this phone number, a verification code will be sent.',
            data: {
              verificationId: 'ver-p-reset-1',
              phone: '+919876500000',
              expiresInSeconds: 300,
              resendCooldownSeconds: 60,
            },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/auth/phone/password/verify-otp')) {
        return new Response(
          JSON.stringify({
            ok: true,
            code: 'OTP_VERIFIED',
            message: 'Phone number verified successfully.',
            data: {
              actionToken: 'p-reset-tok-1',
              phone: '+919876500000',
              expiresInSeconds: 600,
            },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/auth/phone/password/reset')) {
        return new Response(
          JSON.stringify({
            ok: true,
            code: 'PASSWORD_RESET_SUCCESS',
            message: 'Password reset successful! Please log in using your new password.',
            data: { phone: '+919876500000' },
          }),
          { status: 200 },
        );
      }
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup({ delay: null });

    // Email reset flow
    window.history.pushState({}, '', '/forgot-password');
    render(<App />);

    await user.type(await screen.findByLabelText('Email Address'), 'reset@example.com');
    await user.click(screen.getByRole('button', { name: /Send OTP/i }));

    expect(await screen.findByRole('heading', { name: 'Verify Your Email' })).toBeInTheDocument();
    for (let i = 1; i <= 6; i += 1) {
      await user.type(screen.getByLabelText(`Verification code digit ${i}`), String(i));
    }
    await user.click(screen.getByRole('button', { name: 'Verify OTP' }));

    expect(
      await screen.findByRole('heading', { name: 'Set a New Password' }),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText('New Password'), 'new harvest passphrase 2026');
    await user.type(
      screen.getByLabelText('Confirm Password'),
      'new harvest passphrase 2026',
    );
    await user.click(screen.getByRole('button', { name: 'Reset Password' }));

    expect(
      await screen.findByRole('heading', { name: 'Welcome Back to HarvestLock!' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Email Address')).toHaveValue('reset@example.com');

    // Phone reset flow
    cleanup();
    clearOtpFlowState();
    setInMemoryActionFlow(null);
    window.history.pushState({}, '', '/forgot-password');
    render(<App />);

    await user.click(
      await screen.findByRole('tab', { name: 'Continue with Phone Number' }),
    );
    await user.type(screen.getByLabelText('Phone Number'), '9876500000');
    await user.click(screen.getByRole('button', { name: /Send OTP/i }));

    expect(
      await screen.findByRole('heading', { name: 'Verify Your Phone Number' }),
    ).toBeInTheDocument();
    for (let i = 1; i <= 6; i += 1) {
      await user.type(screen.getByLabelText(`Verification code digit ${i}`), String(i));
    }
    await user.click(screen.getByRole('button', { name: 'Verify OTP' }));

    expect(
      await screen.findByRole('heading', { name: 'Set a New Password' }),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText('New Password'), 'new phone passphrase 2026');
    await user.type(
      screen.getByLabelText('Confirm Password'),
      'new phone passphrase 2026',
    );
    await user.click(screen.getByRole('button', { name: 'Reset Password' }));

    expect(
      await screen.findByRole('heading', { name: 'Welcome Back to HarvestLock!' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Phone Number')).toHaveValue('9876500000');
    expect(screen.getByLabelText('Password')).toHaveValue('');
  }, 15000);
});
