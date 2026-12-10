import { useEffect, useRef, type ClipboardEvent, type KeyboardEvent } from 'react';

interface OtpInputProps {
  value: string;
  onChange: (nextValue: string) => void;
  disabled?: boolean;
  error?: string | null;
  autoFocus?: boolean;
}

const OTP_LENGTH = 6;

export function OtpInput({
  value,
  onChange,
  disabled = false,
  error,
  autoFocus = true,
}: OtpInputProps) {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: OTP_LENGTH }, (_, idx) => value[idx] ?? '');

  useEffect(() => {
    if (autoFocus) {
      inputRefs.current[0]?.focus();
    }
  }, [autoFocus]);

  function focusIndex(index: number) {
    const clamped = Math.max(0, Math.min(OTP_LENGTH - 1, index));
    inputRefs.current[clamped]?.focus();
    inputRefs.current[clamped]?.select();
  }

  function handleDigitChange(index: number, raw: string) {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      const next = digits.slice();
      next[index] = '';
      onChange(next.join(''));
      return;
    }

    if (cleaned.length > 1) {
      const next = digits.slice();
      for (let i = 0; i < cleaned.length && index + i < OTP_LENGTH; i += 1) {
        next[index + i] = cleaned[i];
      }
      onChange(next.join('').slice(0, OTP_LENGTH));
      focusIndex(Math.min(OTP_LENGTH - 1, index + cleaned.length));
      return;
    }

    const next = digits.slice();
    next[index] = cleaned;
    onChange(next.join(''));
    if (index < OTP_LENGTH - 1) {
      focusIndex(index + 1);
    }
  }

  function handleKeyDown(index: number, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Backspace') {
      if (digits[index]) {
        const next = digits.slice();
        next[index] = '';
        onChange(next.join(''));
        event.preventDefault();
      } else if (index > 0) {
        const next = digits.slice();
        next[index - 1] = '';
        onChange(next.join(''));
        focusIndex(index - 1);
        event.preventDefault();
      }
    } else if (event.key === 'ArrowLeft' && index > 0) {
      focusIndex(index - 1);
      event.preventDefault();
    } else if (event.key === 'ArrowRight' && index < OTP_LENGTH - 1) {
      focusIndex(index + 1);
      event.preventDefault();
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>) {
    const pasted = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, OTP_LENGTH);
    if (!pasted) {
      return;
    }
    event.preventDefault();
    onChange(pasted);
    focusIndex(Math.min(OTP_LENGTH - 1, pasted.length));
  }

  return (
    <div className="space-y-2">
      <div
        role="group"
        aria-label="Six-digit verification code"
        className="grid grid-cols-6 gap-2 sm:gap-2.5"
      >
        {digits.map((digit, idx) => (
          <input
            key={idx}
            ref={(el) => {
              inputRefs.current[idx] = el;
            }}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete={idx === 0 ? 'one-time-code' : 'off'}
            maxLength={6}
            value={digit}
            disabled={disabled}
            aria-label={`Verification code digit ${idx + 1}`}
            aria-invalid={Boolean(error)}
            onChange={(e) => handleDigitChange(idx, e.target.value)}
            onKeyDown={(e) => handleKeyDown(idx, e)}
            onPaste={handlePaste}
            className={`h-12 sm:h-13 w-full rounded-xl border text-center text-lg font-bold tracking-wider text-forest-950 transition-all duration-150 focus:outline-none ${
              error
                ? 'border-red-400 bg-red-50/40 focus:border-red-500 focus:ring-4 focus:ring-red-500/15'
                : 'border-sage-200 bg-white hover:border-sage-300 focus:border-emeraldBrand-600 focus:ring-4 focus:ring-emeraldBrand-500/15'
            } disabled:cursor-not-allowed disabled:bg-sage-50 disabled:opacity-70`}
          />
        ))}
      </div>

      {error && (
        <p
          role="alert"
          className="text-xs font-medium text-red-600 flex items-center gap-1.5"
        >
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-red-500 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
