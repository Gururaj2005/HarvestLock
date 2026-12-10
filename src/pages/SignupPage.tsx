import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Loader2, Mail, ShieldCheck, UserPlus } from 'lucide-react';
import { AuthLayout } from '../components/AuthLayout';
import { AuthNavToggle } from '../components/AuthNavToggle';
import { FormField } from '../components/FormField';
import { useToast } from '../context/ToastContext';
import { saveOtpFlowState } from '../services/authFlowStorage';
import { requestSignupOtp, validateEmail } from '../services/authService';

export function SignupPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [touchedEmail, setTouchedEmail] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    setSubmitError(null);
    const nextEmailError = validateEmail(email);
    setTouchedEmail(true);
    setEmailError(nextEmailError);
    if (nextEmailError) {
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await requestSignupOtp(email);
      if (!result.ok || !result.data) {
        setSubmitError(result.message);
        if (result.code === 'RATE_LIMITED' || result.code === 'RESEND_COOLDOWN') {
          showToast('warning', result.message);
        } else {
          showToast('error', result.message);
        }
        return;
      }

      const flowState = {
        purpose: 'signup' as const,
        email: result.data.email,
        verificationId: result.data.verificationId,
        cooldownUntilMs: Date.now() + result.data.resendCooldownSeconds * 1000,
      };
      saveOtpFlowState(flowState);
      showToast('success', 'Verification code sent successfully.');
      navigate('/verify-otp', { state: flowState });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthLayout>
      <div className="space-y-6">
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
            Enter your email address to receive a six-digit verification code. You will set your password right after verifying your email.
          </p>
        </div>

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

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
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
              if (touchedEmail) {
                setEmailError(validateEmail(e.target.value));
              }
            }}
            onBlur={() => {
              setTouchedEmail(true);
              setEmailError(validateEmail(email));
            }}
            error={emailError}
            disabled={isSubmitting}
            required
            icon={<Mail className="h-4 w-4" />}
          />

          <div className="flex items-start gap-2.5 rounded-xl border border-sage-200/80 bg-sage-50 p-3 text-xs text-sage-700">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emeraldBrand-700" aria-hidden="true" />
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
            className="font-semibold text-emeraldBrand-700 transition-colors hover:text-forest-900 hover:underline underline-offset-4"
          >
            Return to Login
          </Link>
        </div>
      </div>
    </AuthLayout>
  );
}
