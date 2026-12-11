import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { KeyRound } from 'lucide-react';
import { AuthLayout } from '../components/AuthLayout';
import { PasswordSetupForm } from '../components/PasswordSetupForm';
import { useToast } from '../context/ToastContext';
import {
  getInMemoryActionFlow,
  setInMemoryActionFlow,
  type ActionTokenFlowState,
} from '../services/authFlowStorage';
import {
  completePasswordReset,
  completePhonePasswordReset,
} from '../services/authService';

export function ResetPasswordPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const routeState = (location.state as ActionTokenFlowState | null) ?? null;
  const activeFlow =
    routeState?.purpose === 'password_reset'
      ? routeState
      : getInMemoryActionFlow()?.purpose === 'password_reset'
        ? getInMemoryActionFlow()
        : null;

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!activeFlow || !activeFlow.actionToken) {
    return <Navigate to="/forgot-password" replace />;
  }

  async function handleResetPassword(values: {
    password: string;
    confirmPassword: string;
  }) {
    if (!activeFlow) return;

    setSubmitError(null);
    setIsSubmitting(true);
    try {
      if (activeFlow.channel === 'phone') {
        const result = await completePhonePasswordReset({
          actionToken: activeFlow.actionToken,
          password: values.password,
          confirmPassword: values.confirmPassword,
        });

        if (!result.ok || !result.data) {
          setSubmitError(result.message);
          showToast('error', result.message);
          return;
        }

        setInMemoryActionFlow(null);
        showToast(
          'success',
          'Password reset successful! Please log in using your new password.',
        );
        navigate('/login', {
          replace: true,
          state: {
            authMethod: 'phone',
            prefilledPhone: result.data.phone,
          },
        });
        return;
      }

      const result = await completePasswordReset({
        actionToken: activeFlow.actionToken,
        password: values.password,
        confirmPassword: values.confirmPassword,
      });

      if (!result.ok || !result.data) {
        setSubmitError(result.message);
        showToast('error', result.message);
        return;
      }

      setInMemoryActionFlow(null);
      showToast(
        'success',
        'Password reset successful! Please log in using your new password.',
      );
      navigate('/login', {
        replace: true,
        state: {
          authMethod: 'email',
          prefilledEmail: result.data.email,
        },
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthLayout>
      <div className="space-y-5">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emeraldBrand-50 px-3 py-1 text-xs font-semibold text-emeraldBrand-700 border border-emeraldBrand-200/70">
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            Verified: {activeFlow.identifier}
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-forest-950">
            Set a New Password
          </h2>
          <p className="text-sm text-sage-600 leading-relaxed">
            Choose a strong password or passphrase for your HarvestLock account.
          </p>
        </div>

        <PasswordSetupForm
          email={activeFlow.identifier}
          submitLabel="Reset Password"
          submittingLabel="Updating Password..."
          isSubmitting={isSubmitting}
          submitError={submitError}
          onSubmit={handleResetPassword}
          onErrorToast={(msg) => showToast('error', msg)}
        />
      </div>
    </AuthLayout>
  );
}
