import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ClipboardCheck, Clock, LogOut, QrCode, ShieldCheck } from 'lucide-react';
import { HarvestLockLogo } from '../components/HarvestLockLogo';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { fetchDashboardSummary } from '../services/authService';

const ROLE_LABELS: Record<string, string> = {
  farmer: 'Farmer',
  farm_supervisor: 'Farm Supervisor',
  fpo_representative: 'FPO Representative',
  agricultural_consultant: 'Agricultural Consultant',
  buyer: 'Buyer',
};

export function DashboardPage() {
  const { user, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [platformStatus, setPlatformStatus] = useState<string>(
    'Verifying backend session...',
  );
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  useEffect(() => {
    let active = true;
    fetchDashboardSummary().then((res) => {
      if (!active) return;
      if (res.ok && res.data) {
        setPlatformStatus(res.data.platformStatus);
      } else if (res.code === 'UNAUTHORIZED') {
        navigate('/login', { replace: true });
      }
    });
    return () => {
      active = false;
    };
  }, [navigate]);

  async function handleLogout() {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await logout();
      showToast('info', 'You have been signed out of HarvestLock.');
      navigate('/login', { replace: true });
    } finally {
      setIsLoggingOut(false);
    }
  }

  return (
    <div className="min-h-screen hl-bg-canvas flex flex-col">
      <header className="border-b border-sage-200/80 bg-white/90 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <HarvestLockLogo size="sm" />

          <div className="flex items-center gap-3">
            <div className="hidden sm:block text-right">
              <p className="text-sm font-semibold text-forest-950">
                {user?.fullName || user?.email || user?.phoneNumber}
              </p>
              <p className="text-xs text-sage-600">
                {ROLE_LABELS[user?.role ?? 'farmer'] ?? user?.role}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              disabled={isLoggingOut}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-sage-200 bg-white px-3.5 py-2 text-sm font-semibold text-forest-800 transition-colors hover:bg-sage-50 hover:border-sage-300 disabled:opacity-60"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>{isLoggingOut ? 'Signing Out...' : 'Logout'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        <section className="rounded-3xl border border-sage-200/80 bg-white p-6 sm:p-8 shadow-card space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emeraldBrand-50 px-3 py-1 text-xs font-semibold text-emeraldBrand-700 border border-emeraldBrand-200/70">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Authenticated Session Active
              </span>
              <h1 className="text-2xl font-bold tracking-tight text-forest-950">
                HarvestLock Dashboard
              </h1>
              <p className="text-sm text-sage-600">
                Signed in as{' '}
                <span className="font-semibold text-forest-900">
                  {user?.email || user?.phoneNumber}
                </span>
                {user?.organizationName ? ` • ${user.organizationName}` : ''}
              </p>
            </div>

            <span className="rounded-xl border border-sage-200 bg-sage-50 px-3.5 py-2 text-xs font-medium text-forest-800">
              {platformStatus}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
            <div className="rounded-2xl border border-sage-200/80 bg-sage-50/70 p-4 space-y-2">
              <ClipboardCheck className="h-5 w-5 text-emeraldBrand-700" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-forest-950">
                Pesticide Application Records
              </h2>
              <p className="text-xs text-sage-600 leading-relaxed">
                Digitally record pesticide applications for individual farm plots.
              </p>
            </div>

            <div className="rounded-2xl border border-sage-200/80 bg-sage-50/70 p-4 space-y-2">
              <Clock className="h-5 w-5 text-emeraldBrand-700" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-forest-950">
                Pre-Harvest Interval Monitoring
              </h2>
              <p className="text-xs text-sage-600 leading-relaxed">
                Track verified waiting periods and identify plots requiring further review before harvesting.
              </p>
            </div>

            <div className="rounded-2xl border border-sage-200/80 bg-sage-50/70 p-4 space-y-2">
              <QrCode className="h-5 w-5 text-emeraldBrand-700" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-forest-950">
                QR-Based Crop Traceability
              </h2>
              <p className="text-xs text-sage-600 leading-relaxed">
                Connect harvest batches to their originating plots and crop-treatment records.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
