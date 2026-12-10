import { ClipboardCheck, Clock, QrCode, ShieldCheck } from 'lucide-react';
import { FarmHeroVisual } from './FarmHeroVisual';
import { HarvestLockLogo } from './HarvestLockLogo';

// eslint-disable-next-line react-refresh/only-export-components
export const FEATURE_HIGHLIGHTS = [
  {
    icon: ClipboardCheck,
    title: 'Pesticide Application Records',
    description: 'Digitally record pesticide applications for individual farm plots.',
  },
  {
    icon: Clock,
    title: 'Pre-Harvest Interval Monitoring',
    description:
      'Track verified waiting periods and identify plots requiring further review before harvesting.',
  },
  {
    icon: QrCode,
    title: 'QR-Based Crop Traceability',
    description:
      'Connect harvest batches to their originating plots and crop-treatment records.',
  },
];

interface AuthBrandPanelProps {
  compactOnMobile?: boolean;
}

export function AuthBrandPanel({ compactOnMobile = false }: AuthBrandPanelProps) {
  return (
    <section
      aria-label="About HarvestLock"
      className="relative flex flex-1 flex-col justify-between overflow-hidden rounded-3xl bg-gradient-to-br from-forest-900 via-forest-800 to-forest-950 p-6 sm:p-8 lg:p-10 text-white shadow-card"
    >
      {/* Subtle agricultural plot grid texture */}
      <div className="pointer-events-none absolute inset-0 hl-plot-grid opacity-70" aria-hidden="true" />
      <div
        className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-emeraldBrand-500/15 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-emeraldBrand-600/15 blur-3xl"
        aria-hidden="true"
      />

      <div className="relative z-10 space-y-6">
        {/* Brand Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <HarvestLockLogo size="md" variant="light" />
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emeraldBrand-200/25 bg-emeraldBrand-500/15 px-3 py-1 text-xs font-medium text-emeraldBrand-100">
            <ShieldCheck className="h-3.5 w-3.5 text-emeraldBrand-200" aria-hidden="true" />
            Verified Label PHI Tracking
          </span>
        </div>

        {/* Tagline & Description */}
        <div className="space-y-3">
          <h1 className="text-2xl sm:text-3xl lg:text-[2rem] font-bold tracking-tight text-white leading-[1.18]">
            From Pesticide Application to Harvest Traceability.
          </h1>
          <p className="text-sm sm:text-base text-sage-100/90 leading-relaxed max-w-xl">
            Smarter crop treatment records. Better harvest planning. Transparent farm-to-batch traceability.
          </p>
        </div>

        {/* Agriculture-Themed Visual */}
        <div className={compactOnMobile ? 'hidden lg:block' : 'block'}>
          <FarmHeroVisual variant="dark" />
        </div>

        {/* Three Feature Highlights */}
        <ul
          className={`space-y-3 pt-1 ${compactOnMobile ? 'hidden lg:block' : 'block'}`}
          aria-label="Core HarvestLock capabilities"
        >
          {FEATURE_HIGHLIGHTS.map((feature) => {
            const Icon = feature.icon;
            return (
              <li
                key={feature.title}
                className="group flex items-start gap-3.5 rounded-2xl border border-white/10 bg-white/[0.06] p-3.5 transition-colors duration-200 hover:bg-white/[0.1]"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emeraldBrand-500/20 text-emeraldBrand-200 ring-1 ring-emeraldBrand-200/20 transition-transform duration-200 group-hover:scale-105">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="space-y-0.5">
                  <h2 className="text-sm font-semibold text-white">
                    {feature.title}
                  </h2>
                  <p className="text-xs sm:text-[13px] text-sage-100/85 leading-relaxed">
                    {feature.description}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Subtle footer note on desktop brand panel */}
      <div className="relative z-10 mt-6 hidden lg:flex items-center justify-between border-t border-white/10 pt-4 text-xs text-sage-200/80">
        <span>Built for Farmers, Supervisors, FPOs, Consultants &amp; Buyers</span>
        <span className="font-medium text-emeraldBrand-200">Traceable Harvests</span>
      </div>
    </section>
  );
}
