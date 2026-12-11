import { Mail, Phone } from 'lucide-react';
import type { AuthChannel } from '../types/auth';

interface AuthMethodToggleProps {
  method: AuthChannel;
  onChange: (nextMethod: AuthChannel) => void;
  disabled?: boolean;
}

/**
 * Allows switching cleanly between Email and Phone Number authentication
 * without leaving the current page.
 */
export function AuthMethodToggle({
  method,
  onChange,
  disabled = false,
}: AuthMethodToggleProps) {
  return (
    <div
      role="tablist"
      aria-label="Choose authentication method"
      className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 rounded-2xl border border-sage-200 bg-sage-50/90 p-1"
    >
      <button
        type="button"
        role="tab"
        aria-selected={method === 'email'}
        disabled={disabled}
        onClick={() => onChange('email')}
        className={`flex min-h-[40px] items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs sm:text-[13px] font-semibold transition-all duration-150 ${
          method === 'email'
            ? 'bg-white text-forest-950 shadow-sm ring-1 ring-emeraldBrand-500/30'
            : 'text-sage-600 hover:text-forest-900'
        } disabled:cursor-not-allowed disabled:opacity-60`}
      >
        <Mail
          className={`h-3.5 w-3.5 shrink-0 ${
            method === 'email' ? 'text-emeraldBrand-600' : 'text-sage-600'
          }`}
          aria-hidden="true"
        />
        <span>Continue with Email</span>
      </button>

      <button
        type="button"
        role="tab"
        aria-selected={method === 'phone'}
        disabled={disabled}
        onClick={() => onChange('phone')}
        className={`flex min-h-[40px] items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs sm:text-[13px] font-semibold transition-all duration-150 ${
          method === 'phone'
            ? 'bg-white text-forest-950 shadow-sm ring-1 ring-emeraldBrand-500/30'
            : 'text-sage-600 hover:text-forest-900'
        } disabled:cursor-not-allowed disabled:opacity-60`}
      >
        <Phone
          className={`h-3.5 w-3.5 shrink-0 ${
            method === 'phone' ? 'text-emeraldBrand-600' : 'text-sage-600'
          }`}
          aria-hidden="true"
        />
        <span>Continue with Phone Number</span>
      </button>
    </div>
  );
}
