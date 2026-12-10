import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  Eye,
  EyeOff,
  Loader2,
  Lock,
} from 'lucide-react';
import { FormField } from './FormField';
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  validateNewPassword,
} from '../services/authService';

interface PasswordSetupFormProps {
  email: string;
  submitLabel: string;
  submittingLabel: string;
  isSubmitting: boolean;
  submitError: string | null;
  extraFields?: React.ReactNode;
  onSubmit: (values: { password: string; confirmPassword: string }) => Promise<void>;
  onErrorToast?: (message: string) => void;
}

export function PasswordSetupForm({
  email,
  submitLabel,
  submittingLabel,
  isSubmitting,
  submitError,
  extraFields,
  onSubmit,
  onErrorToast,
}: PasswordSetupFormProps) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [touchedPassword, setTouchedPassword] = useState(false);
  const [touchedConfirm, setTouchedConfirm] = useState(false);

  const meetsMinLength = password.length >= PASSWORD_MIN_LENGTH;
  const withinMaxLength = password.length <= PASSWORD_MAX_LENGTH;
  const passwordsMatch = Boolean(password) && password === confirmPassword;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    const nextPasswordError = validateNewPassword(password, email);
    const nextConfirmError = !confirmPassword
      ? 'Please confirm your password.'
      : confirmPassword !== password
        ? 'Passwords do not match.'
        : null;

    setTouchedPassword(true);
    setTouchedConfirm(true);
    setPasswordError(nextPasswordError);
    setConfirmError(nextConfirmError);

    if (nextPasswordError) {
      return;
    }
    if (nextConfirmError) {
      if (confirmPassword && confirmPassword !== password) {
        onErrorToast?.('Passwords do not match.');
      }
      return;
    }

    await onSubmit({ password, confirmPassword });
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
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

      {extraFields}

      <FormField
        id="setup-new-password"
        name="password"
        type={showPassword ? 'text' : 'password'}
        autoComplete="new-password"
        label="New Password"
        placeholder="Create a passphrase or strong password"
        value={password}
        onChange={(e) => {
          const val = e.target.value;
          setPassword(val);
          if (touchedPassword) {
            setPasswordError(validateNewPassword(val, email));
          }
          if (touchedConfirm && confirmPassword) {
            setConfirmError(val === confirmPassword ? null : 'Passwords do not match.');
          }
        }}
        onBlur={() => {
          setTouchedPassword(true);
          setPasswordError(validateNewPassword(password, email));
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
            aria-label={showPassword ? 'Hide new password' : 'Show new password'}
            aria-pressed={showPassword}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-sage-600 transition-colors hover:bg-sage-100 hover:text-forest-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-emeraldBrand-600"
          >
            {showPassword ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        }
      />

      <FormField
        id="setup-confirm-password"
        name="confirmPassword"
        type={showConfirmPassword ? 'text' : 'password'}
        autoComplete="new-password"
        label="Confirm Password"
        placeholder="Re-enter your new password"
        value={confirmPassword}
        onChange={(e) => {
          const val = e.target.value;
          setConfirmPassword(val);
          if (touchedConfirm) {
            setConfirmError(
              !val
                ? 'Please confirm your password.'
                : val !== password
                  ? 'Passwords do not match.'
                  : null,
            );
          }
        }}
        onBlur={() => {
          setTouchedConfirm(true);
          setConfirmError(
            !confirmPassword
              ? 'Please confirm your password.'
              : confirmPassword !== password
                ? 'Passwords do not match.'
                : null,
          );
        }}
        error={confirmError}
        disabled={isSubmitting}
        required
        icon={<Lock className="h-4 w-4" />}
        rightElement={
          <button
            type="button"
            onClick={() => setShowConfirmPassword((prev) => !prev)}
            disabled={isSubmitting}
            aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
            aria-pressed={showConfirmPassword}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-sage-600 transition-colors hover:bg-sage-100 hover:text-forest-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-emeraldBrand-600"
          >
            {showConfirmPassword ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        }
      />

      {/* Helpful passphrase guidance without unnecessary complexity restrictions */}
      <ul className="space-y-1.5 rounded-2xl border border-sage-200/80 bg-sage-50 p-3.5 text-xs text-sage-700">
        <li className="flex items-center gap-2">
          <Check
            className={`h-3.5 w-3.5 shrink-0 ${
              meetsMinLength && withinMaxLength
                ? 'text-emeraldBrand-600'
                : 'text-sage-300'
            }`}
            aria-hidden="true"
          />
          <span>
            12 to {PASSWORD_MAX_LENGTH} characters (passphrases and special characters supported)
          </span>
        </li>
        <li className="flex items-center gap-2">
          <Check
            className={`h-3.5 w-3.5 shrink-0 ${
              passwordsMatch ? 'text-emeraldBrand-600' : 'text-sage-300'
            }`}
            aria-hidden="true"
          />
          <span>Password and Confirm Password match</span>
        </li>
      </ul>

      <button
        type="submit"
        disabled={isSubmitting}
        className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-forest-800 via-forest-700 to-emeraldBrand-700 px-5 py-3 text-sm font-semibold text-white shadow-sm transition-all duration-200 hover:from-forest-900 hover:via-forest-800 hover:to-emeraldBrand-600 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-75"
      >
        {isSubmitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>{submittingLabel}</span>
          </>
        ) : (
          <span>{submitLabel}</span>
        )}
      </button>
    </form>
  );
}
