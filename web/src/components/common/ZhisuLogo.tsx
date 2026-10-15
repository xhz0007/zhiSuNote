import React from 'react';

interface ZhisuLogoProps {
  /** 'full' includes the icon mark and typography; 'icon' is only the graphic mark */
  variant?: 'full' | 'icon';
  /** Preset or custom size in pixels */
  size?: 'sm' | 'md' | 'lg' | 'xl' | number;
  /** Optional custom CSS classes for the container */
  className?: string;
  /** Force light or dark mode styling; defaults to adaptive */
  forceDark?: boolean;
  /** Subtitle to show below the brand name in full mode (defaults to 'ZHISU') */
  subtitle?: string;
}

export const ZhisuLogo: React.FC<ZhisuLogoProps> = ({
  variant = 'full',
  size = 'md',
  className = '',
  forceDark,
  subtitle = 'ZHISU',
}) => {
  // Determine pixel dimensions for the icon mark
  let iconPx = 28;
  if (typeof size === 'number') {
    iconPx = size;
  } else {
    switch (size) {
      case 'sm':
        iconPx = 20;
        break;
      case 'md':
        iconPx = 28;
        break;
      case 'lg':
        iconPx = 36;
        break;
      case 'xl':
        iconPx = 48;
        break;
    }
  }

  // Two staggered overlapping rounded sheets with negative gap and dog-ear fold on the front sheet
  const IconSvg = (
    <svg
      width={iconPx}
      height={iconPx}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0 select-none"
      aria-label="知序 Logo"
    >
      <defs>
        {/* Mask to cut out the front page and gap from the back page */}
        <mask id="zhisu-back-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
          <rect width="100" height="100" fill="white" />
          {/* Subtract front sheet area with border gap */}
          <path
            d="M 36 26
               H 68
               A 4 4 0 0 1 71 27.5
               L 87.5 45
               A 4 4 0 0 1 89 48
               V 88
               A 12 12 0 0 1 77 100
               H 48
               A 12 12 0 0 1 36 88
               Z"
            fill="black"
          />
        </mask>

        {/* Gradient for subtle depth matching #3B5BDB to #5B7CFF */}
        <linearGradient id="zhisu-primary-grad" x1="20" y1="10" x2="80" y2="90" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#4C6EF5" />
          <stop offset="100%" stopColor="#3B5BDB" />
        </linearGradient>
      </defs>

      {/* Back Sheet (Top-Left) */}
      <rect
        x="15"
        y="12"
        width="48"
        height="64"
        rx="10"
        fill="url(#zhisu-primary-grad)"
        mask="url(#zhisu-back-mask)"
      />

      {/* Front Sheet (Offset Down-Right) with Dog-Ear Notch */}
      <path
        d="M 40 32
           H 68
           L 84 48
           V 84
           A 8 8 0 0 1 76 92
           H 48
           A 8 8 0 0 1 40 84
           Z"
        fill="url(#zhisu-primary-grad)"
      />

      {/* Dog-Ear Fold Flap on Top-Right */}
      <path
        d="M 68 32
           V 44
           A 4 4 0 0 0 72 48
           H 84
           Z"
        fill="url(#zhisu-primary-grad)"
        opacity="0.92"
      />
    </svg>
  );

  if (variant === 'icon') {
    return <div className={`inline-flex items-center justify-center ${className}`}>{IconSvg}</div>;
  }

  // Full Lockup: Icon + "知序" + Subtitle ("ZHISU")
  const textTitleClasses = forceDark
    ? 'text-white'
    : 'text-zinc-900 dark:text-white';
  const textSubClasses = forceDark
    ? 'text-zinc-400'
    : 'text-zinc-500 dark:text-zinc-400';

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      {IconSvg}
      <div className="flex flex-col justify-center leading-none">
        <span
          className={`font-bold tracking-tight ${textTitleClasses}`}
          style={{
            fontSize: `${Math.round(iconPx * 0.72)}px`,
            lineHeight: 1.1,
            fontFamily:
              '"Microsoft YaHei", "微软雅黑", "PingFang SC", "Noto Sans SC", "Segoe UI", system-ui, sans-serif',
          }}
        >
          知序
        </span>
        {subtitle && (
          <span
            className={`font-semibold tracking-[0.28em] uppercase ${textSubClasses}`}
            style={{
              fontSize: `${Math.max(9, Math.round(iconPx * 0.32))}px`,
              marginTop: `${Math.max(2, Math.round(iconPx * 0.08))}px`,
            }}
          >
            {subtitle}
          </span>
        )}
      </div>
    </div>
  );
};
