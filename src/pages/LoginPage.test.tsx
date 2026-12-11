import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastContainer } from '../components/ToastContainer';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../context/ToastContext';
import type { AuthChannel } from '../types/auth';
import { LoginPage } from './LoginPage';

function renderLogin(initialState?: {
  authMethod?: AuthChannel;
  prefilledEmail?: string;
  prefilledPhone?: string;
}) {
  return render(
    <ToastProvider>
      <AuthProvider>
        <ToastContainer />
        <MemoryRouter
          initialEntries={[{ pathname: '/login', state: initialState }]}
        >
          <LoginPage />
        </MemoryRouter>
      </AuthProvider>
    </ToastProvider>,
  );
}

describe('HarvestLock LoginPage UI & Validation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders HarvestLock branding, Login/Sign Up options, Email/Phone tabs, and feature highlights', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ ok: false, code: 'UNAUTHORIZED', message: 'No' }), {
        status: 401,
      }),
    );

    renderLogin();

    const brandPanel = screen.getByLabelText('About HarvestLock');
    expect(
      within(brandPanel).getByText('From Pesticide Application to Harvest Traceability.'),
    ).toBeInTheDocument();
    expect(within(brandPanel).getByText('Pesticide Application Records')).toBeInTheDocument();
    expect(within(brandPanel).getByText('Pre-Harvest Interval Monitoring')).toBeInTheDocument();
    expect(within(brandPanel).getByText('QR-Based Crop Traceability')).toBeInTheDocument();

    expect(
      screen.getByRole('heading', { name: 'Welcome Back to HarvestLock!' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Continue with Email' })).toBeInTheDocument();
    expect(
      screen.getByRole('tab', { name: 'Continue with Phone Number' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Login' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: 'Sign Up' })).toHaveAttribute('href', '/signup');
    expect(screen.getByRole('link', { name: 'Forgot Password?' })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
    expect(screen.getByRole('link', { name: 'Create an Account' })).toHaveAttribute(
      'href',
      '/signup',
    );

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalled();
    });
  });

  it('switches to Phone Number login with India (+91) default and validates phone numbers', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ ok: false, code: 'UNAUTHORIZED', message: 'No' }), {
        status: 401,
      }),
    );

    const user = userEvent.setup({ delay: null });
    renderLogin();

    await user.click(screen.getByRole('tab', { name: 'Continue with Phone Number' }));

    const countrySelect = screen.getByLabelText('Country code') as HTMLSelectElement;
    expect(countrySelect.value).toBe('IN');
    expect(screen.getByLabelText('Phone Number')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Phone Number'), '12345');
    await user.click(screen.getByRole('button', { name: /Sign In to HarvestLock/i }));

    expect(
      await screen.findByText('Please enter a valid phone number for the selected country.'),
    ).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('prefills registered email or phone from navigation state while keeping password empty', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ ok: false, code: 'UNAUTHORIZED', message: 'No' }), {
        status: 401,
      }),
    );

    const { unmount } = renderLogin({ prefilledEmail: 'farmer@example.com' });
    expect(screen.getByLabelText('Email Address')).toHaveValue('farmer@example.com');
    expect(screen.getByLabelText('Password')).toHaveValue('');
    unmount();

    renderLogin({ authMethod: 'phone', prefilledPhone: '+919876543210' });
    expect(screen.getByLabelText('Phone Number')).toHaveValue('9876543210');
    expect((screen.getByLabelText('Country code') as HTMLSelectElement).value).toBe('IN');
    expect(screen.getByLabelText('Password')).toHaveValue('');

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalled();
    });
  });

  it('validates empty and invalid email fields before calling backend', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ ok: false, code: 'UNAUTHORIZED', message: 'No' }), {
        status: 401,
      }),
    );

    const user = userEvent.setup({ delay: null });
    renderLogin();

    await user.click(screen.getByRole('button', { name: /Sign In to HarvestLock/i }));
    expect(await screen.findByText('Email address is required.')).toBeInTheDocument();
    expect(screen.getByText('Password is required.')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Email Address'), 'invalid-email');
    await user.click(screen.getByRole('button', { name: /Sign In to HarvestLock/i }));
    expect(
      await screen.findByText('Please enter a valid email address (e.g. name@farmcoop.com).'),
    ).toBeInTheDocument();

    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('toggles password visibility and shows loading state + backend error toast', async () => {
    let resolveLogin!: (value: Response) => void;
    const pendingLogin = new Promise<Response>((resolve) => {
      resolveLogin = resolve;
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/auth/me')) {
        return Promise.resolve(
          new Response(JSON.stringify({ ok: false, code: 'UNAUTHORIZED', message: 'No' }), {
            status: 401,
          }),
        );
      }
      return pendingLogin;
    });

    const user = userEvent.setup({ delay: null });
    renderLogin();

    const passwordInput = screen.getByLabelText('Password');
    expect(passwordInput).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(passwordInput).toHaveAttribute('type', 'text');

    await user.type(screen.getByLabelText('Email Address'), 'farmer@example.com');
    await user.type(passwordInput, 'wrong passphrase value');
    await user.click(screen.getByRole('button', { name: /Sign In to HarvestLock/i }));

    expect(await screen.findByRole('button', { name: /Signing In/i })).toBeDisabled();

    resolveLogin(
      new Response(
        JSON.stringify({
          ok: false,
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid email or password. Please try again.',
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const matches = await screen.findAllByText(
      'Invalid email or password. Please try again.',
    );
    expect(matches.length).toBeGreaterThanOrEqual(1);
  });
});
