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

  it('completes Signup -> OTP Verification -> Create Password -> Prefilled Login -> Dashboard -> Logout', async () => {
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

    // 1. Navigate to Sign Up
    await user.click(await screen.findByRole('link', { name: 'Sign Up' }));
    expect(
      screen.getByRole('heading', { name: 'Create Your HarvestLock Account' }),
    ).toBeInTheDocument();

    // 2. Enter email and Send OTP
    await user.type(screen.getByLabelText('Email Address'), 'newfarmer@example.com');
    await user.click(screen.getByRole('button', { name: /Send OTP/i }));

    // 3. OTP Verification Page
    expect(await screen.findByRole('heading', { name: 'Verify Your Email' })).toBeInTheDocument();
    expect(screen.getByText('newfarmer@example.com')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Resend OTP in 60s/i })).toBeDisabled();

    for (let i = 1; i <= 6; i += 1) {
      await user.type(screen.getByLabelText(`Verification code digit ${i}`), String(i));
    }
    await user.click(screen.getByRole('button', { name: 'Verify OTP' }));

    // 4. Create Password Page
    expect(
      await screen.findByRole('heading', { name: 'Create Your Password' }),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText('New Password'), 'harvest orchard passphrase');
    await user.type(screen.getByLabelText('Confirm Password'), 'harvest orchard passphrase');
    await user.click(screen.getByRole('button', { name: 'Create Account' }));

    // 5. Redirected to Login with email prefilled & password empty
    expect(
      await screen.findByRole('heading', { name: 'Welcome Back to HarvestLock!' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Email Address')).toHaveValue('newfarmer@example.com');
    expect(screen.getByLabelText('Password')).toHaveValue('');

    // 6. Log in to Dashboard and Logout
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

  it('completes Forgot Password -> Verify OTP -> Reset Password -> Prefilled Login flow', async () => {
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
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup({ delay: null });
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
    expect(screen.getByLabelText('Password')).toHaveValue('');
  });
});
