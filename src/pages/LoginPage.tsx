import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Sprout,
} from 'lucide-react';
import { AuthLayout } from '../components/AuthLayout';
import { AuthNavToggle } from '../components/AuthNavToggle';
import { FormField } from '../components/FormField';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  getRememberedEmail,
  isGoogleAuthConfigured,
  persistRememberedEmail,
  validateEmail,
} from '../services/authService';
import { ROLE_DEFAULT_ROUTES } from '../types/auth';

interface LoginLocationState {
  from?: string;
  prefilledEmail?: string;
}

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, isAuthenticated, user } = useAuth();
  const { showToast } = useToast();

  const locationState = (location.state as LoginLocationState | null) ?? null;
  const prefilledEmail = locationState?.prefilledEmail?.trim() ?? '';
  const initialEmail = prefilledEmail || getRememberedEmail();

  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(
    prefilledEmail ? false : Boolean(getRememberedEmail()),
  );
  const [showPassword, setShowPassword] = useState(false);

  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [touchedEmail, setTouchedEmail] = useState(false);
  const [touchedPassword, setTouchedPassword] = useState(false);

  const googleAuthEnabled = isGoogleAuthConfigured();

  // Redirect already-authenticated users away from login to their dashboard.
  useEffect(() => {
    if (isAuthenticated && user) {
      const dest = ROLE_DEFAULT_ROUTES[user.role] ?? '/dashboard';
      navigate(dest, { replace: true });
    }
  }, [isAuthenticated, user, navigate]);

  // Apply newly navigated prefilled email (from signup or password reset) and ensure password stays empty.
  useEffect(() => {
    if (prefilledEmail) {
      setEmail(prefilledEmail);
      setPassword('');
      setEmailError(null);
      setPasswordError(null);
      setSubmitError(null);
    }
  }, [prefilledEmail]);

  function validateFormFields(): boolean {
    const nextEmailError = validateEmail(email);
    const nextPasswordError = password ? null : 'Password is required.';
    setEmailError(nextEmailError);
    setPasswordError(nextPasswordError);
    setTouchedEmail(true);
    setTouchedPassword(true);
    return !nextEmailError && !nextPasswordError;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    setSubmitError(null);
    if (!validateFormFields()) {
      return;
    }

    setIsSubmitting(true);
    try {
      persistRememberedEmail(email, rememberMe);
      const result = await login({
        email,
        password,
        rememberMe,
      });

      if (!result.ok || !result.data) {
        setSubmitError(result.message);
        if (result.code === 'RATE_LIMITED') {
          showToast('warning', result.message);
        } else {
          showToast('error', result.message);
        }
        return;
      }

      showToast('success', result.message || 'Login successful! Welcome to HarvestLock.');
      const requestedPath = locationState?.from;
      const roleDestination = ROLE_DEFAULT_ROUTES[result.data.user.role] ?? '/dashboard';
      navigate(requestedPath && requestedPath !== '/login' ? requestedPath : roleDestination, {
        replace: true,
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleEmailChange(value: string) {
    setEmail(value);
    if (submitError) setSubmitError(null);
    if (touchedEmail) {
      setEmailError(validateEmail(value));
    }
  }

  function handlePasswordChange(value: string) {
    setPassword(value);
    if (submitError) setSubmitError(null);
    if (touchedPassword) {
      setPasswordError(value ? null : 'Password is required.');
    }
  }

  return (
    <AuthLayout>
      <div className="space-y-6">
        <AuthNavToggle active="login" />

        {/* Card Header */}
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emeraldBrand-50 px-3 py-1 text-xs font-semibold text-emeraldBrand-700 border border-emeraldBrand-200/70">
            <Sprout className="h-3.5 w-3.5" aria-hidden="true" />
            Stakeholder Sign In
          </div>
          <h2 className="text-2xl sm:text-[1.7rem] font-bold tracking-tight text-forest-950">
            Welcome Back to HarvestLock!
          </h2>
          <p className="text-sm text-sage-600 leading-relaxed">
            Sign in to manage your farms, monitor crop treatment records, and track your harvest batches.
          </p>
        </div>

        {/* Submission Error Feedback */}
        {submitError && (
          <div
            role="alert"
            aria-live="assertive"
            className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50/90 p-3.5 text-sm text-red-900"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
            <p className="text-xs sm:text-[13px] leading-relaxed">{submitError}</p>
          </div>
        )}

        {/* Login Form */}
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <FormField
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            label="Email Address"
            placeholder="Enter your email address"
            value={email}
            onChange={(e) => handleEmailChange(e.target.value)}
            onBlur={() => {
              setTouchedEmail(true);
              setEmailError(validateEmail(email));
            }}
            error={emailError}
            disabled={isSubmitting}
            required
            icon={<Mail className="h-4 w-4" />}
          />

          <FormField
            id="login-password"
            name="password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            label="Password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => handlePasswordChange(e.target.value)}
            onBlur={() => {
              setTouchedPassword(true);
              setPasswordError(password ? null : 'Password is required.');
            }}
            error={passwordError}
            disabled={isSubmitting}
            required
            icon={<Lock className="h-4 w-4" />}
            rightElement={
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                disabled={isSubmitting}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-sage-600 transition-colors hover:bg-sage-100 hover:text-forest-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-emeraldBrand-600 disabled:opacity-50"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            }
          />

          {/* Remember Me & Forgot Password */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5">
            <label className="inline-flex cursor-pointer items-center gap-2.5 select-none">
              <span className="relative flex h-5 w-5 items-center justify-center">
                <input
                  id="remember-me"
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  disabled={isSubmitting}
                  className="peer sr-only"
                />
                <span
                  className="flex h-5 w-5 items-center justify-center rounded-md border border-sage-300 bg-white transition-all peer-checked:border-emeraldBrand-600 peer-checked:bg-emeraldBrand-600 peer-focus-visible:ring-2 peer-focus-visible:ring-emeraldBrand-600 peer-focus-visible:ring-offset-2"
                  aria-hidden="true"
                >
                  <Check
                    className={`h-3.5 w-3.5 text-white transition-opacity ${
                      rememberMe ? 'opacity-100' : 'opacity-0'
                    }`}
                    strokeWidth={3}
                  />
                </span>
              </span>
              <span className="text-sm text-forest-800">Remember me</span>
            </label>

            <Link
              to="/forgot-password"
              className="text-sm font-medium text-emeraldBrand-700 transition-colors hover:text-forest-800 hover:underline underline-offset-4"
            >
              Forgot Password?
            </Link>
          </div>

          {/* Primary Submit Button */}
          <button
            type="submit"
            disabled={isSubmitting}
            className="group relative flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-forest-800 via-forest-700 to-emeraldBrand-700 px-5 py-3 text-sm font-semibold text-white shadow-sm transition-all duration-200 hover:from-forest-900 hover:via-forest-800 hover:to-emeraldBrand-600 hover:shadow-md active:scale-[0.995] disabled:cursor-not-allowed disabled:opacity-75"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Signing In...</span>
              </>
            ) : (
              <>
                <span>Sign In to HarvestLock</span>
                <ArrowRight
                  className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </>
            )}
          </button>

          {googleAuthEnabled && (
            <div className="space-y-3 pt-1">
              <div className="relative flex items-center">
                <div className="flex-grow border-t border-sage-200" />
                <span className="mx-3 shrink-0 text-xs font-medium text-sage-600">or</span>
                <div className="flex-grow border-t border-sage-200" />
              </div>
              <a
                href={`${import.meta.env.VITE_API_BASE_URL}/api/auth/google`}
                className="flex min-h-[46px] w-full items-center justify-center gap-2.5 rounded-xl border border-sage-200 bg-white px-4 py-2.5 text-sm font-medium text-forest-900 transition-colors hover:bg-sage-50"
              >
                <span>Continue with Google</span>
              </a>
            </div>
          )}
        </form>

        {/* Registration Link & Supporting Text */}
        <div className="space-y-4 border-t border-sage-100 pt-5 text-center">
          <p className="text-sm text-sage-700">
            New to HarvestLock?{' '}
            <Link
              to="/signup"
              className="font-semibold text-emeraldBrand-700 transition-colors hover:text-forest-900 hover:underline underline-offset-4"
            >
              Create an Account
            </Link>
          </p>

          <p className="rounded-xl bg-earth-50 border border-earth-200/70 px-3.5 py-2.5 text-xs font-medium tracking-wide text-earth-700">
            Smart Agriculture. Responsible Harvesting. Transparent Traceability.
          </p>
        </div>
      </div>
    </AuthLayout>
  );
}
