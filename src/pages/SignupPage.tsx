import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import type { CountryCode } from 'libphonenumber-js';
import {
  AlertCircle,
  ArrowRight,
  Loader2,
  Mail,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { AuthLayout } from '../components/AuthLayout';
import { AuthMethodToggle } from '../components/AuthMethodToggle';
import { AuthNavToggle } from '../components/AuthNavToggle';
import { FormField } from '../components/FormField';
import { PhoneField } from '../components/PhoneField';
import { useToast } from '../context/ToastContext';
import { saveOtpFlowState } from '../services/authFlowStorage';
import {
  requestPhoneSignupOtp,
  requestSignupOtp,
  validateEmail,
} from '../services/authService';
import { validateAndNormalizePhone } from '../services/phoneValidation';
import type { AuthChannel } from '../types/auth';

export function SignupPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useToast();

  const initialMethod =
    ((location.state as { authMethod?: AuthChannel } | null)?.authMethod ?? 'email');

  const [authMethod, setAuthMethod] = useState<AuthChannel>(initialMethod);
  const [email, setEmail] = useState('');
  const [countryCode, setCountryCode] = useState<CountryCode>('IN');
  const [phoneNumber, setPhoneNumber] = useState('');

  const [emailError, setEmailError] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [touchedIdentifier, setTouchedIdentifier] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function handleMethodSwitch(nextMethod: AuthChannel) {
    setAuthMethod(nextMethod);
    setEmailError(null);
    setPhoneError(null);
    setSubmitError(null);
    setTouchedIdentifier(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    setSubmitError(null);
    setTouchedIdentifier(true);

    if (authMethod === 'email') {
      const nextEmailError = validateEmail(email);
      setEmailError(nextEmailError);
      if (nextEmailError) {
        return;
      }

      setIsSubmitting(true);
      try {
        const result = await requestSignupOtp(email);
        if (!result.ok || !result.data) {
          setSubmitError(result.message);
          showToast(
            result.code === 'RATE_LIMITED' || result.code === 'RESEND_COOLDOWN'
              ? 'warning'
              : 'error',
            result.message,
          );
          return;
        }

        const flowState = {
          purpose: 'signup' as const,
          channel: 'email' as const,
          identifier: result.data.email,
          verificationId: result.data.verificationId,
          cooldownUntilMs: Date.now() + result.data.resendCooldownSeconds * 1000,
        };
        saveOtpFlowState(flowState);
        showToast('success', 'Verification code sent successfully.');
        navigate('/verify-otp', { state: flowState });
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    const phoneValidation = validateAndNormalizePhone(phoneNumber, countryCode);
    if (!phoneValidation.ok) {
      setPhoneError(phoneValidation.message);
      showToast('error', phoneValidation.message);
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await requestPhoneSignupOtp(phoneValidation.e164, countryCode);
      if (!result.ok || !result.data) {
        setSubmitError(result.message);
        showToast(
          result.code === 'RATE_LIMITED' || result.code === 'RESEND_COOLDOWN'
            ? 'warning'
            : 'error',
          result.message,
        );
        return;
      }

      const flowState = {
        purpose: 'signup' as const,
        channel: 'phone' as const,
        identifier: result.data.phone,
        countryCode,
        verificationId: result.data.verificationId,
        cooldownUntilMs: Date.now() + result.data.resendCooldownSeconds * 1000,
      };
      saveOtpFlowState(flowState);
      showToast('success', 'Verification code sent to your phone number.');
      navigate('/verify-otp', { state: flowState });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthLayout>
      <div className="space-y-5">
        <AuthNavToggle active="signup" />

        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emeraldBrand-50 px-3 py-1 text-xs font-semibold text-emeraldBrand-700 border border-emeraldBrand-200/70">
            <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
            New Account Registration
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-forest-950">
            Create Your HarvestLock Account
          </h2>
          <p className="text-sm text-sage-600 leading-relaxed">
            {authMethod === 'email'
              ? 'Enter your email address to receive a six-digit verification code. You will set your password right after verifying your email.'
              : 'Enter your phone number to receive an SMS verification code. You will set your password right after verifying your number.'}
          </p>
        </div>

        <AuthMethodToggle
          method={authMethod}
          onChange={handleMethodSwitch}
          disabled={isSubmitting}
        />

        {submitError && (
          <div
            role="alert"
            aria-live="assertive"
            className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50/90 p-3.5 text-sm text-red-900"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
              aria-hidden="true"
            />
            <p className="text-xs sm:text-[13px] leading-relaxed">{submitError}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {authMethod === 'email' ? (
            <FormField
              id="signup-email"
              name="email"
              type="email"
              autoComplete="email"
              label="Email Address"
              placeholder="Enter your email address"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (submitError) setSubmitError(null);
                if (touchedIdentifier) {
                  setEmailError(validateEmail(e.target.value));
                }
              }}
              onBlur={() => {
                setTouchedIdentifier(true);
                setEmailError(validateEmail(email));
              }}
              error={emailError}
              disabled={isSubmitting}
              required
              icon={<Mail className="h-4 w-4" />}
            />
          ) : (
            <PhoneField
              id="signup-phone"
              label="Phone Number"
              countryCode={countryCode}
              phoneNumber={phoneNumber}
              onCountryChange={(nextCountry) => {
                setCountryCode(nextCountry);
                if (submitError) setSubmitError(null);
                if (touchedIdentifier && phoneNumber.trim()) {
                  const v = validateAndNormalizePhone(phoneNumber, nextCountry);
                  setPhoneError(v.ok ? null : v.message);
                }
              }}
              onPhoneChange={(nextPhone) => {
                setPhoneNumber(nextPhone);
                if (submitError) setSubmitError(null);
                if (touchedIdentifier) {
                  const v = validateAndNormalizePhone(nextPhone, countryCode);
                  setPhoneError(v.ok ? null : v.message);
                }
              }}
              onBlur={() => {
                setTouchedIdentifier(true);
                const v = validateAndNormalizePhone(phoneNumber, countryCode);
                setPhoneError(v.ok ? null : v.message);
              }}
              error={phoneError}
              disabled={isSubmitting}
            />
          )}

          <div className="flex items-start gap-2.5 rounded-xl border border-sage-200/80 bg-sage-50 p-3 text-xs text-sage-700">
            <ShieldCheck
              className="mt-0.5 h-4 w-4 shrink-0 text-emeraldBrand-700"
              aria-hidden="true"
            />
            <p className="leading-relaxed">
              Your verification code expires in 5 minutes. Role permissions are enforced securely by the backend after registration.
            </p>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="group flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-forest-800 via-forest-700 to-emeraldBrand-700 px-5 py-3 text-sm font-semibold text-white shadow-sm transition-all duration-200 hover:from-forest-900 hover:via-forest-800 hover:to-emeraldBrand-600 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-75"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Sending Verification Code...</span>
              </>
            ) : (
              <>
                <span>Send OTP</span>
                <ArrowRight
                  className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </>
            )}
          </button>
        </form>

        <div className="border-t border-sage-100 pt-4 text-center text-sm text-sage-700">
          Already have a HarvestLock account?{' '}
          <Link
            to="/login"
            state={{ authMethod }}
            className="font-semibold text-emeraldBrand-700 transition-colors hover:text-forest-900 hover:underline underline-offset-4"
          >
            Return to Login
          </Link>
        </div>
      </div>
    </AuthLayout>
  );
}
