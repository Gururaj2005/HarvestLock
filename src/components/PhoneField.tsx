import type { CountryCode } from 'libphonenumber-js';
import { Phone } from 'lucide-react';
import { getCountryOptions } from '../services/phoneValidation';

interface PhoneFieldProps {
  id: string;
  label?: string;
  countryCode: CountryCode;
  phoneNumber: string;
  onCountryChange: (nextCountry: CountryCode) => void;
  onPhoneChange: (nextPhone: string) => void;
  onBlur?: () => void;
  error?: string | null;
  disabled?: boolean;
  required?: boolean;
  placeholder?: string;
}

export function PhoneField({
  id,
  label = 'Phone Number',
  countryCode,
  phoneNumber,
  onCountryChange,
  onPhoneChange,
  onBlur,
  error,
  disabled = false,
  required = true,
  placeholder = 'Enter your phone number',
}: PhoneFieldProps) {
  const countries = getCountryOptions();
  const errorId = `${id}-error`;

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-forest-900">
        {label}
      </label>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="sm:w-[148px] shrink-0">
          <label htmlFor={`${id}-country`} className="sr-only">
            Country code
          </label>
          <select
            id={`${id}-country`}
            value={countryCode}
            onChange={(e) => onCountryChange(e.target.value as CountryCode)}
            disabled={disabled}
            aria-label="Country code"
            className="w-full min-h-[46px] rounded-xl border border-sage-200 bg-white px-3 py-2.5 text-sm font-medium text-forest-950 transition-all duration-150 hover:border-sage-300 focus:border-emeraldBrand-600 focus:outline-none focus:ring-4 focus:ring-emeraldBrand-500/15 disabled:cursor-not-allowed disabled:bg-sage-50 disabled:opacity-70"
          >
            {countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} ({c.dialCode}) — {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="relative flex-1">
          <span
            className={`pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 transition-colors ${
              error ? 'text-red-500' : 'text-sage-600'
            }`}
            aria-hidden="true"
          >
            <Phone className="h-4 w-4" />
          </span>

          <input
            id={id}
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            placeholder={placeholder}
            value={phoneNumber}
            onChange={(e) => onPhoneChange(e.target.value)}
            onBlur={onBlur}
            disabled={disabled}
            required={required}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? errorId : undefined}
            className={`w-full min-h-[46px] rounded-xl border bg-white py-2.5 pl-10 pr-3.5 text-sm text-forest-950 placeholder:text-sage-600/70 transition-all duration-150 ${
              error
                ? 'border-red-400 bg-red-50/30 focus:border-red-500 focus:ring-4 focus:ring-red-500/15'
                : 'border-sage-200 hover:border-sage-300 focus:border-emeraldBrand-600 focus:ring-4 focus:ring-emeraldBrand-500/15'
            } focus:outline-none disabled:cursor-not-allowed disabled:bg-sage-50 disabled:opacity-70`}
          />
        </div>
      </div>

      {error && (
        <p
          id={errorId}
          role="alert"
          className="text-xs font-medium text-red-600 flex items-center gap-1.5 pt-0.5"
        >
          <span
            className="inline-block h-1.5 w-1.5 rounded-full bg-red-500 shrink-0"
            aria-hidden="true"
          />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
