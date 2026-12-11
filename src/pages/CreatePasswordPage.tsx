import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Building2, ShieldCheck, User } from 'lucide-react';
import { AuthLayout } from '../components/AuthLayout';
import { FormField } from '../components/FormField';
import { PasswordSetupForm } from '../components/PasswordSetupForm';
import { useToast } from '../context/ToastContext';
import {
  getInMemoryActionFlow,
  setInMemoryActionFlow,
  type ActionTokenFlowState,
} from '../services/authFlowStorage';
import { completePhoneSignup, completeSignup } from '../services/authService';

export function CreatePasswordPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const routeState = (location.state as ActionTokenFlowState | null) ?? null;
  const activeFlow =
    routeState?.purpose === 'signup_password_setup'
      ? routeState
      : getInMemoryActionFlow()?.purpose === 'signup_password_setup'
        ? getInMemoryActionFlow()
        : null;

  const [fullName, setFullName] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!activeFlow || !activeFlow.actionToken) {
    return <Navigate to="/signup" replace />;
  }

  async function handleCompleteSignup(values: {
    password: string;
    confirmPassword: string;
  }) {
    if (!activeFlow) return;

    setSubmitError(null);
    setIsSubmitting(true);
    try {
      if (activeFlow.channel === 'phone') {
        const result = await completePhoneSignup({
          actionToken: activeFlow.actionToken,
          password: values.password,
          confirmPassword: values.confirmPassword,
          fullName: fullName.trim() || undefined,
          organizationName: organizationName.trim() || undefined,
        });

        if (!result.ok || !result.data) {
          setSubmitError(result.message);
          showToast('error', result.message);
          return;
        }

        setInMemoryActionFlow(null);
        showToast(
          'success',
          'Your HarvestLock account has been created successfully! Please log in.',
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

      const result = await completeSignup({
        actionToken: activeFlow.actionToken,
        password: values.password,
        confirmPassword: values.confirmPassword,
        fullName: fullName.trim() || undefined,
        organizationName: organizationName.trim() || undefined,
      });

      if (!result.ok || !result.data) {
        setSubmitError(result.message);
        showToast('error', result.message);
        return;
      }

      setInMemoryActionFlow(null);
      showToast(
        'success',
        'Your HarvestLock account has been created successfully! Please log in.',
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
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Verified: {activeFlow.identifier}
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-forest-950">
            Create Your Password
          </h2>
          <p className="text-sm text-sage-600 leading-relaxed">
            Secure your HarvestLock account by creating a password.
          </p>
        </div>

        <PasswordSetupForm
          email={activeFlow.identifier}
          submitLabel="Create Account"
          submittingLabel="Creating Account..."
          isSubmitting={isSubmitting}
          submitError={submitError}
          onSubmit={handleCompleteSignup}
          onErrorToast={(msg) => showToast('error', msg)}
          extraFields={
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField
                id="signup-fullname"
                name="fullName"
                type="text"
                autoComplete="name"
                label="Full Name (Optional)"
                placeholder="Your name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                disabled={isSubmitting}
                icon={<User className="h-4 w-4" />}
              />
              <FormField
                id="signup-organization"
                name="organizationName"
                type="text"
                autoComplete="organization"
                label="Farm / FPO (Optional)"
                placeholder="Organization"
                value={organizationName}
                onChange={(e) => setOrganizationName(e.target.value)}
                disabled={isSubmitting}
                icon={<Building2 className="h-4 w-4" />}
              />
            </div>
          }
        />
      </div>
    </AuthLayout>
  );
}
