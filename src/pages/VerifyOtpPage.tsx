import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Loader2,
  MailCheck,
  RefreshCw,
  Smartphone,
} from 'lucide-react';
import { AuthLayout } from '../components/AuthLayout';
import { OtpInput } from '../components/OtpInput';
import { useToast } from '../context/ToastContext';
import {
  clearOtpFlowState,
  loadOtpFlowState,
  saveOtpFlowState,
  setInMemoryActionFlow,
  type OtpFlowState,
} from '../services/authFlowStorage';
import {
  requestPasswordResetOtp,
  requestPhonePasswordResetOtp,
  requestPhoneSignupOtp,
  requestSignupOtp,
  verifyPasswordResetOtp,
  verifyPhonePasswordResetOtp,
  verifyPhoneSignupOtp,
  verifySignupOtp,
} from '../services/authService';

export function VerifyOtpPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const routeFlow = (location.state as OtpFlowState | null) ?? null;
  const initialFlow = routeFlow ?? loadOtpFlowState();

  const [flowState, setFlowState] = useState<OtpFlowState | null>(initialFlow);
  const [otp, setOtp] = useState('');
  const [otpError, setOtpError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(() => {
    if (!initialFlow) return 0;
    return Math.max(0, Math.ceil((initialFlow.cooldownUntilMs - Date.now()) / 1000));
  });

  useEffect(() => {
    if (routeFlow) {
      saveOtpFlowState(routeFlow);
      setFlowState(routeFlow);
      setSecondsLeft(
        Math.max(0, Math.ceil((routeFlow.cooldownUntilMs - Date.now()) / 1000)),
      );
    }
  }, [routeFlow]);

  useEffect(() => {
    if (secondsLeft <= 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [secondsLeft]);

  if (!flowState) {
    return <Navigate to="/signup" replace />;
  }

  const isSignup = flowState.purpose === 'signup';
  const isPhone = flowState.channel === 'phone';
  const backRoute = isSignup ? '/signup' : '/forgot-password';
  const backLabel = isPhone
    ? 'Change phone number'
    : isSignup
      ? 'Back to Signup'
      : 'Back to Forgot Password';

  async function handleVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!flowState || isVerifying || isResending) {
      return;
    }

    setSubmitError(null);
    if (!/^\d{6}$/.test(otp)) {
      setOtpError('Please enter all 6 digits of your verification code.');
      return;
    }

    setIsVerifying(true);
    try {
      if (isPhone) {
        const result = isSignup
          ? await verifyPhoneSignupOtp({
              verificationId: flowState.verificationId,
              phone: flowState.identifier,
              countryCode: flowState.countryCode,
              otp,
            })
          : await verifyPhonePasswordResetOtp({
              verificationId: flowState.verificationId,
              phone: flowState.identifier,
              countryCode: flowState.countryCode,
              otp,
            });

        if (!result.ok || !result.data) {
          setSubmitError(result.message);
          if (result.code === 'OTP_EXPIRED') {
            showToast('warning', 'Verification code expired. Request a new code.');
          } else if (result.code === 'OTP_MAX_ATTEMPTS' || result.code === 'RATE_LIMITED') {
            showToast('error', 'Too many attempts. Please try again later.');
          } else {
            showToast('error', result.message || 'Incorrect verification code.');
          }
          return;
        }

        clearOtpFlowState();
        const actionFlow = {
          purpose: isSignup
            ? ('signup_password_setup' as const)
            : ('password_reset' as const),
          channel: 'phone' as const,
          identifier: result.data.phone,
          actionToken: result.data.actionToken,
        };
        setInMemoryActionFlow(actionFlow);

        if (isSignup) {
          showToast(
            'success',
            'Phone number verified successfully! You can now create your password.',
          );
          navigate('/create-password', { replace: true, state: actionFlow });
        } else {
          showToast('success', 'Phone number verified successfully.');
          navigate('/reset-password', { replace: true, state: actionFlow });
        }
        return;
      }

      const result = isSignup
        ? await verifySignupOtp({
            verificationId: flowState.verificationId,
            email: flowState.identifier,
            otp,
          })
        : await verifyPasswordResetOtp({
            verificationId: flowState.verificationId,
            email: flowState.identifier,
            otp,
          });

      if (!result.ok || !result.data) {
        setSubmitError(result.message);
        if (result.code === 'OTP_EXPIRED') {
          showToast('warning', 'Verification code expired. Request a new code.');
        } else if (result.code === 'OTP_MAX_ATTEMPTS' || result.code === 'RATE_LIMITED') {
          showToast('error', 'Too many attempts. Please try again later.');
        } else {
          showToast('error', result.message || 'Incorrect verification code.');
        }
        return;
      }

      clearOtpFlowState();
      const actionFlow = {
        purpose: isSignup
          ? ('signup_password_setup' as const)
          : ('password_reset' as const),
        channel: 'email' as const,
        identifier: result.data.email,
        actionToken: result.data.actionToken,
      };
      setInMemoryActionFlow(actionFlow);

      if (isSignup) {
        showToast(
          'success',
          'Email verified successfully! You can now create your password.',
        );
        navigate('/create-password', { replace: true, state: actionFlow });
      } else {
        showToast('success', 'Email verified successfully.');
        navigate('/reset-password', { replace: true, state: actionFlow });
      }
    } finally {
      setIsVerifying(false);
    }
  }

  async function handleResendOtp() {
    if (!flowState || secondsLeft > 0 || isResending || isVerifying) {
      return;
    }

    setSubmitError(null);
    setOtpError(null);
    setIsResending(true);
    try {
      if (isPhone) {
        const result = isSignup
          ? await requestPhoneSignupOtp(flowState.identifier, flowState.countryCode ?? 'IN')
          : await requestPhonePasswordResetOtp(
              flowState.identifier,
              flowState.countryCode ?? 'IN',
            );

        if (!result.ok || !result.data) {
          setSubmitError(result.message);
          if (result.code === 'RESEND_COOLDOWN' && result.data?.resendCooldownSeconds) {
            setSecondsLeft(result.data.resendCooldownSeconds);
            showToast('warning', result.message);
          } else {
            showToast('error', result.message);
          }
          return;
        }

        const nextFlow: OtpFlowState = {
          purpose: flowState.purpose,
          channel: 'phone',
          identifier: result.data.phone,
          countryCode: flowState.countryCode,
          verificationId: result.data.verificationId,
          cooldownUntilMs: Date.now() + result.data.resendCooldownSeconds * 1000,
        };
        setFlowState(nextFlow);
        saveOtpFlowState(nextFlow);
        setOtp('');
        setSecondsLeft(result.data.resendCooldownSeconds);
        showToast('success', 'A new verification code has been sent to your phone.');
        return;
      }

      const result = isSignup
        ? await requestSignupOtp(flowState.identifier)
        : await requestPasswordResetOtp(flowState.identifier);

      if (!result.ok || !result.data) {
        setSubmitError(result.message);
        if (result.code === 'RESEND_COOLDOWN' && result.data?.resendCooldownSeconds) {
          setSecondsLeft(result.data.resendCooldownSeconds);
          showToast('warning', result.message);
        } else {
          showToast('error', result.message);
        }
        return;
      }

      const nextFlow: OtpFlowState = {
        purpose: flowState.purpose,
        channel: 'email',
        identifier: result.data.email,
        verificationId: result.data.verificationId,
        cooldownUntilMs: Date.now() + result.data.resendCooldownSeconds * 1000,
      };
      setFlowState(nextFlow);
      saveOtpFlowState(nextFlow);
      setOtp('');
      setSecondsLeft(result.data.resendCooldownSeconds);
      showToast('success', 'A new verification code has been sent.');
    } finally {
      setIsResending(false);
    }
  }

  return (
    <AuthLayout>
      <div className="space-y-6">
        <div>
          <Link
            to={backRoute}
            state={{ authMethod: flowState.channel }}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-emeraldBrand-700 transition-colors hover:text-forest-900 hover:underline underline-offset-4"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {backLabel}
          </Link>
        </div>

        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emeraldBrand-50 px-3 py-1 text-xs font-semibold text-emeraldBrand-700 border border-emeraldBrand-200/70">
            {isPhone ? (
              <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <MailCheck className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {isPhone ? 'SMS Verification' : 'Email Verification'}
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-forest-950">
            {isPhone ? 'Verify Your Phone Number' : 'Verify Your Email'}
          </h2>
          <p className="text-sm text-sage-600 leading-relaxed">
            {isPhone
              ? 'Enter the verification code sent to your phone '
              : 'Enter the six-digit verification code sent to '}
            <span className="font-semibold text-forest-900">{flowState.identifier}</span>.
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

        <form onSubmit={handleVerify} noValidate className="space-y-5">
          <OtpInput
            value={otp}
            onChange={(val) => {
              setOtp(val);
              if (otpError) setOtpError(null);
              if (submitError) setSubmitError(null);
            }}
            disabled={isVerifying || isResending}
            error={otpError}
          />

          <button
            type="submit"
            disabled={isVerifying || isResending}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-forest-800 via-forest-700 to-emeraldBrand-700 px-5 py-3 text-sm font-semibold text-white shadow-sm transition-all duration-200 hover:from-forest-900 hover:via-forest-800 hover:to-emeraldBrand-600 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-75"
          >
            {isVerifying ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Verifying Code...</span>
              </>
            ) : (
              <span>Verify OTP</span>
            )}
          </button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-sage-100 pt-4 text-sm">
          <span className="text-xs text-sage-600">
            Code expires in 5 minutes
          </span>

          <button
            type="button"
            onClick={handleResendOtp}
            disabled={secondsLeft > 0 || isResending || isVerifying}
            className="inline-flex items-center gap-1.5 font-semibold text-emeraldBrand-700 transition-colors hover:text-forest-900 disabled:cursor-not-allowed disabled:text-sage-600/70"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isResending ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {secondsLeft > 0
              ? `Resend OTP in ${secondsLeft}s`
              : isResending
                ? 'Sending...'
                : 'Resend OTP'}
          </button>
        </div>
      </div>
    </AuthLayout>
  );
}
