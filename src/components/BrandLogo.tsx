import React, { useId } from 'react';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  tone?: 'auto' | 'light' | 'dark';
  showWordmark?: boolean;
  brandName?: string;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<BrandLogoProps['size']>, { icon: string; text: string; gap: string }> = {
  sm: { icon: 'w-6 h-6', text: 'text-base', gap: 'gap-2' },
  md: { icon: 'w-7 h-7', text: 'text-lg', gap: 'gap-2.5' },
  lg: { icon: 'w-8 h-8', text: 'text-xl', gap: 'gap-3' },
};

export function BrandLogo({
  size = 'md',
  tone = 'auto',
  showWordmark = true,
  brandName = 'Traffic Pilot',
  className = '',
}: BrandLogoProps) {
  const gradId = useId().replace(/:/g, '');
  const dims = SIZE_CLASSES[size];

  const textColor =
    tone === 'dark'
      ? 'text-white'
      : tone === 'light'
      ? 'text-slate-950'
      : 'text-slate-950 dark:text-white';

  return (
    <span className={`inline-flex items-center ${dims.gap} whitespace-nowrap shrink-0 ${className}`}>
      <svg
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className={`${dims.icon} shrink-0`}
      >
        <defs>
          <linearGradient id={gradId} x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#1E3A8A" />
          </linearGradient>
        </defs>
        <rect x="0.5" y="0.5" width="31" height="31" rx="8" fill={`url(#${gradId})`} />
        <rect x="1" y="1" width="30" height="30" rx="7.5" stroke="#FFFFFF" strokeOpacity="0.16" />
        {/* Ascending organic traffic bars */}
        <rect x="6" y="22" width="2.8" height="4.5" rx="0.9" fill="#93C5FD" fillOpacity="0.85" />
        <rect x="10.2" y="19.2" width="2.8" height="7.3" rx="0.9" fill="#BFDBFE" fillOpacity="0.92" />
        <rect x="14.4" y="16.4" width="2.8" height="10.1" rx="0.9" fill="#FFFFFF" fillOpacity="0.95" />
        {/* Pilot navigation delta arrow pointing upward */}
        <path d="M12.5 11.2L26 5.8L20.6 19.3L16.8 15L12.5 11.2Z" fill="#FFFFFF" />
        <path d="M26 5.8L16.8 15L20.6 19.3L26 5.8Z" fill="#DBEAFE" />
      </svg>
      {showWordmark && (
        <span className={`font-display ${dims.text} font-bold tracking-tight ${textColor}`}>
          {brandName}
        </span>
      )}
    </span>
  );
}
