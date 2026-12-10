import { type InputHTMLAttributes, type ReactNode } from 'react';

interface FormFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  id: string;
  label: string;
  icon: ReactNode;
  error?: string | null;
  hint?: string;
  rightElement?: ReactNode;
}

export function FormField({
  id,
  label,
  icon,
  error,
  hint,
  rightElement,
  className = '',
  ...inputProps
}: FormFieldProps) {
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const describedBy = [
    error ? errorId : null,
    hint ? hintId : null,
  ]
    .filter(Boolean)
    .join(' ') || undefined;

  return (
    <div className="space-y-1.5">
      <label
        htmlFor={id}
        className="block text-sm font-medium text-forest-900"
      >
        {label}
      </label>

      <div className="relative">
        <span
          className={`pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 transition-colors ${
            error ? 'text-red-500' : 'text-sage-600'
          }`}
          aria-hidden="true"
        >
          {icon}
        </span>

        <input
          id={id}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          className={`w-full min-h-[46px] rounded-xl border bg-white py-2.5 pl-10 text-sm text-forest-950 placeholder:text-sage-600/70 transition-all duration-150 ${
            rightElement ? 'pr-11' : 'pr-3.5'
          } ${
            error
              ? 'border-red-400 bg-red-50/30 focus:border-red-500 focus:ring-4 focus:ring-red-500/15'
              : 'border-sage-200 hover:border-sage-300 focus:border-emeraldBrand-600 focus:ring-4 focus:ring-emeraldBrand-500/15'
          } focus:outline-none disabled:cursor-not-allowed disabled:bg-sage-50 disabled:opacity-70 ${className}`}
          {...inputProps}
        />

        {rightElement && (
          <div className="absolute inset-y-0 right-0 flex items-center pr-1.5">
            {rightElement}
          </div>
        )}
      </div>

      {hint && !error && (
        <p id={hintId} className="text-xs text-sage-600">
          {hint}
        </p>
      )}

      {error && (
        <p
          id={errorId}
          role="alert"
          className="text-xs font-medium text-red-600 flex items-center gap-1.5 pt-0.5"
        >
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-red-500 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
