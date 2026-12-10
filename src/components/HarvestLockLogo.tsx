import { useId } from 'react';

interface HarvestLockLogoProps {
  size?: 'sm' | 'md' | 'lg';
  variant?: 'dark' | 'light';
  showWordmark?: boolean;
}

const SIZE_MAP = {
  sm: { icon: 34, title: 'text-lg', sub: 'text-[11px]' },
  md: { icon: 42, title: 'text-xl', sub: 'text-xs' },
  lg: { icon: 48, title: 'text-2xl', sub: 'text-xs' },
};

/**
 * Geometric HarvestLock brand mark combining:
 * - A protective shield (verification & lock integrity)
 * - Stylized crop plot furrows at the base (managed farm plots)
 * - A rising leaf with an integrated checkmark vein (responsible growth & verification)
 */
export function HarvestLockLogo({
  size = 'md',
  variant = 'dark',
  showWordmark = true,
}: HarvestLockLogoProps) {
  const uid = useId().replace(/:/g, '');
  const shieldGradId = `hl-shield-${uid}`;
  const leafGradId = `hl-leaf-${uid}`;
  const dimensions = SIZE_MAP[size];

  const titleColor = variant === 'light' ? 'text-white' : 'text-forest-900';
  const subtitleColor = variant === 'light' ? 'text-emeraldBrand-200' : 'text-sage-600';

  return (
    <div className="inline-flex items-center gap-3 select-none">
      <svg
        width={dimensions.icon}
        height={dimensions.icon}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="HarvestLock emblem"
        className="shrink-0 drop-shadow-sm"
      >
        <defs>
          <linearGradient id={shieldGradId} x1="6" y1="4" x2="42" y2="44" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1B5E3F" />
            <stop offset="55%" stopColor="#0D3322" />
            <stop offset="100%" stopColor="#071E14" />
          </linearGradient>
          <linearGradient id={leafGradId} x1="15" y1="12" x2="34" y2="30" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#A7F3D0" />
            <stop offset="100%" stopColor="#10B981" />
          </linearGradient>
        </defs>

        {/* Protective shield silhouette */}
        <path
          d="M24 3.5L7.5 10.2V22.4C7.5 33.1 14.6 41.6 24 44.5C33.4 41.6 40.5 33.1 40.5 22.4V10.2L24 3.5Z"
          fill={`url(#${shieldGradId})`}
          stroke="#34D399"
          strokeOpacity="0.35"
          strokeWidth="1.2"
        />

        {/* Stylized agricultural plot / furrow arcs */}
        <path
          d="M14 31.2C17.2 29.6 20.5 29 24 29C27.5 29 30.8 29.6 34 31.2"
          stroke="#6EE7B7"
          strokeOpacity="0.55"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path
          d="M16.5 35.2C19 34.1 21.5 33.6 24 33.6C26.5 33.6 29 34.1 31.5 35.2"
          stroke="#6EE7B7"
          strokeOpacity="0.38"
          strokeWidth="1.5"
          strokeLinecap="round"
        />

        {/* Rising crop leaf */}
        <path
          d="M24 27.5C24 27.5 15.5 25.5 15.5 18C15.5 13.5 19.4 10.5 24.4 10.5C29.6 10.5 32.8 14 32.8 18.5C32.8 24.8 24 27.5 24 27.5Z"
          fill={`url(#${leafGradId})`}
        />

        {/* Integrated verification checkmark inside leaf */}
        <path
          d="M20.2 19.2L23 22L28.5 16"
          stroke="#071E14"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      {showWordmark && (
        <div className="flex flex-col leading-tight">
          <span className={`font-bold tracking-tight ${dimensions.title} ${titleColor}`}>
            Harvest<span className={variant === 'light' ? 'text-emeraldBrand-200' : 'text-emeraldBrand-600'}>Lock</span>
          </span>
          <span className={`font-medium tracking-wide uppercase ${dimensions.sub} ${subtitleColor}`}>
            AgriTrace Platform
          </span>
        </div>
      )}
    </div>
  );
}
