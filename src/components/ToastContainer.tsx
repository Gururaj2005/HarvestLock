import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useToast, type ToastVariant } from '../context/ToastContext';

const VARIANT_STYLES: Record<
  ToastVariant,
  {
    container: string;
    iconColor: string;
    Icon: typeof CheckCircle2;
  }
> = {
  success: {
    container: 'border-emeraldBrand-300 bg-emeraldBrand-50 text-forest-950',
    iconColor: 'text-emeraldBrand-600',
    Icon: CheckCircle2,
  },
  error: {
    container: 'border-red-300 bg-red-50 text-red-950',
    iconColor: 'text-red-600',
    Icon: AlertCircle,
  },
  warning: {
    container: 'border-amber-300 bg-amber-50 text-amber-950',
    iconColor: 'text-amber-600',
    Icon: AlertTriangle,
  },
  info: {
    container: 'border-sky-300 bg-sky-50 text-slate-900',
    iconColor: 'text-sky-600',
    Icon: Info,
  },
};

export function ToastContainer() {
  const { toasts, dismissToast } = useToast();

  if (toasts.length === 0) {
    return null;
  }

  return (
    <div
      aria-label="Notifications"
      className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2.5 sm:bottom-6 sm:right-6"
    >
      {toasts.map((toast) => {
        const style = VARIANT_STYLES[toast.variant];
        const Icon = style.Icon;
        const isUrgent = toast.variant === 'error';

        return (
          <div
            key={toast.id}
            role={isUrgent ? 'alert' : 'status'}
            aria-live={isUrgent ? 'assertive' : 'polite'}
            className={`hl-toast-enter pointer-events-auto flex items-start gap-3 rounded-2xl border p-3.5 shadow-card backdrop-blur-sm ${style.container}`}
          >
            <Icon
              className={`mt-0.5 h-5 w-5 shrink-0 ${style.iconColor}`}
              aria-hidden="true"
            />
            <p className="flex-1 text-sm font-medium leading-snug">{toast.message}</p>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="rounded-lg p-1 text-current/60 transition-colors hover:bg-black/5 hover:text-current"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
