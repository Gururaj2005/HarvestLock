import { type ReactNode } from 'react';
import { AuthBrandPanel, FEATURE_HIGHLIGHTS } from './AuthBrandPanel';
import { FarmHeroVisual } from './FarmHeroVisual';

interface AuthLayoutProps {
  children: ReactNode;
}

/**
 * Responsive two-column SaaS authentication layout:
 * - Desktop (`lg:`): balanced left branding panel + right form card
 * - Tablet & Mobile: prioritizes compact HarvestLock branding and the form above the fold,
 *   followed cleanly by the agriculture visual & feature highlights below without horizontal overflow.
 */
export function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <div className="min-h-screen w-full hl-bg-canvas flex flex-col justify-between overflow-x-hidden">
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 sm:px-6 sm:py-8 lg:px-8 lg:py-10 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
          {/* Left Branding Section (compact header on mobile/tablet, full panel on desktop) */}
          <div className="lg:col-span-6 xl:col-span-7 flex flex-col">
            <AuthBrandPanel compactOnMobile />
          </div>

          {/* Right Form Card Section */}
          <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-center">
            <div className="hl-animate-fade-up rounded-3xl border border-sage-200/80 bg-white p-6 sm:p-8 lg:p-9 shadow-card">
              {children}
            </div>
          </div>

          {/* Mobile/Tablet Feature Highlights & Farm Visual (shown below form so login is prioritized) */}
          <div className="lg:hidden space-y-4 pt-1">
            <FarmHeroVisual variant="light" lazy />

            <ul className="grid grid-cols-1 sm:grid-cols-3 gap-3" aria-label="HarvestLock highlights">
              {FEATURE_HIGHLIGHTS.map((feature) => {
                const Icon = feature.icon;
                return (
                  <li
                    key={feature.title}
                    className="flex items-start gap-3 rounded-2xl border border-sage-200/90 bg-white/90 p-3.5 shadow-sm"
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emeraldBrand-50 text-emeraldBrand-700 border border-emeraldBrand-200/70">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <h2 className="text-xs font-semibold text-forest-900">
                        {feature.title}
                      </h2>
                      <p className="mt-0.5 text-xs text-sage-600 leading-relaxed">
                        {feature.description}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </main>

      {/* Transparent compliance & copyright footer */}
      <footer className="mx-auto w-full max-w-7xl px-4 pb-5 pt-2 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-2 border-t border-sage-200/70 pt-4 text-center sm:text-left text-xs text-sage-600">
          <p>
            HarvestLock supports crop-treatment recordkeeping and pre-harvest interval (PHI) verification, not independent food-safety certification.
          </p>
          <p className="shrink-0 font-medium text-forest-800">
            &copy; {new Date().getFullYear()} HarvestLock
          </p>
        </div>
      </footer>
    </div>
  );
}
