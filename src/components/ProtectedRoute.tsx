import { Navigate, useLocation } from 'react-router-dom';
import { type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated, isBootstrapping } = useAuth();
  const location = useLocation();

  if (isBootstrapping) {
    return (
      <div className="min-h-screen hl-bg-canvas flex items-center justify-center p-6">
        <div className="flex items-center gap-3 rounded-2xl border border-sage-200 bg-white px-5 py-4 shadow-soft text-sm font-medium text-forest-900">
          <Loader2 className="h-5 w-5 animate-spin text-emeraldBrand-600" aria-hidden="true" />
          <span>Verifying session...</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return <>{children}</>;
}
