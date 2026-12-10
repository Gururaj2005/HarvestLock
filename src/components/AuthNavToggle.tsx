import { Link } from 'react-router-dom';

interface AuthNavToggleProps {
  active: 'login' | 'signup';
}

/**
 * Provides clear Login and Sign Up navigation tabs for unauthenticated visitors.
 */
export function AuthNavToggle({ active }: AuthNavToggleProps) {
  return (
    <nav
      aria-label="Authentication navigation"
      className="grid grid-cols-2 gap-1.5 rounded-2xl border border-sage-200 bg-sage-50 p-1"
    >
      <Link
        to="/login"
        aria-current={active === 'login' ? 'page' : undefined}
        className={`flex min-h-[38px] items-center justify-center rounded-xl px-3 py-1.5 text-sm font-semibold transition-all duration-150 ${
          active === 'login'
            ? 'bg-white text-forest-950 shadow-sm ring-1 ring-sage-200/80'
            : 'text-sage-600 hover:text-forest-900'
        }`}
      >
        Login
      </Link>
      <Link
        to="/signup"
        aria-current={active === 'signup' ? 'page' : undefined}
        className={`flex min-h-[38px] items-center justify-center rounded-xl px-3 py-1.5 text-sm font-semibold transition-all duration-150 ${
          active === 'signup'
            ? 'bg-white text-forest-950 shadow-sm ring-1 ring-sage-200/80'
            : 'text-sage-600 hover:text-forest-900'
        }`}
      >
        Sign Up
      </Link>
    </nav>
  );
}
