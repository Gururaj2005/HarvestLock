import { useState } from 'react';

interface FarmHeroVisualProps {
  variant?: 'dark' | 'light';
  lazy?: boolean;
}

export function FarmHeroVisual({ variant = 'dark', lazy = false }: FarmHeroVisualProps) {
  const [imageFailed, setImageFailed] = useState(false);

  const frameBorder =
    variant === 'dark' ? 'border-white/15 bg-forest-950/60' : 'border-sage-200 bg-forest-900';

  return (
    <div className={`relative overflow-hidden rounded-2xl border shadow-soft ${frameBorder}`}>
      <div className="relative aspect-[16/9] w-full overflow-hidden">
        {!imageFailed ? (
          <img
            src="/images/harvestlock-farm-hero.jpg"
            alt="Aerial view of organized green cultivated farm plots and crop rows under morning sunlight"
            className="h-full w-full object-cover object-center transition-transform duration-700 hover:scale-[1.02]"
            loading={lazy ? 'lazy' : 'eager'}
            onError={() => setImageFailed(true)}
          />
        ) : (
          <svg
            viewBox="0 0 640 360"
            className="h-full w-full bg-gradient-to-br from-forest-800 to-forest-950"
            role="img"
            aria-label="Cultivated agricultural plots illustration"
          >
            <defs>
              <linearGradient id="hl-field-a" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#1B5E3F" />
                <stop offset="100%" stopColor="#0D3322" />
              </linearGradient>
              <linearGradient id="hl-field-b" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#10B981" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#047857" stopOpacity="0.65" />
              </linearGradient>
            </defs>
            <rect width="640" height="360" fill="url(#hl-field-a)" />
            <path d="M0 210 Q180 155 360 205 T640 175 L640 360 L0 360 Z" fill="url(#hl-field-b)" />
            <path d="M0 260 Q200 220 420 265 T640 240 L640 360 L0 360 Z" fill="#071E14" fillOpacity="0.55" />
          </svg>
        )}

        <div
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-forest-950/85 via-forest-950/20 to-transparent"
          aria-hidden="true"
        />

        <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-between gap-2 p-3.5 sm:p-4">
          <div className="flex items-center gap-2">
            <span
              className="h-2 w-2 rounded-full bg-emeraldBrand-500 ring-4 ring-emeraldBrand-500/25"
              aria-hidden="true"
            />
            <span className="text-xs font-medium text-emeraldBrand-100">
              Plot-to-Batch Digital Ledger
            </span>
          </div>
          <span className="rounded-lg border border-white/10 bg-forest-950/75 px-2.5 py-1 text-[11px] font-medium text-sage-100 backdrop-blur-sm">
            Recordkeeping &amp; PHI Review
          </span>
        </div>
      </div>
    </div>
  );
}
