import React, { useId } from 'react';

interface RobuxIconProps {
  className?: string;
  variant?: 'flat' | 'coin';
}

/**
 * Authentic Roblox Robux symbol:
 * Upright rounded hexagon rim + recessed hexagonal channel + solid center square.
 */
export const RobuxIcon: React.FC<RobuxIconProps> = ({
  className = 'w-5 h-5',
  variant = 'flat',
}) => {
  const uid = useId().replace(/:/g, '');
  const gradId = `rbx-gold-${uid}`;

  if (variant === 'coin') {
    return (
      <svg viewBox="0 0 32 32" className={className} fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={gradId} x1="4" y1="2" x2="28" y2="30" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFE17D" />
            <stop offset="50%" stopColor="#F2B438" />
            <stop offset="100%" stopColor="#C98718" />
          </linearGradient>
        </defs>
        {/* Outer brushed-gold coin rim */}
        <path
          d="M16 1.5L28.56 8.75V23.25L16 30.5L3.44 23.25V8.75L16 1.5Z"
          fill="#221C11"
          stroke={`url(#${gradId})`}
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        {/* Inner Robux hexagon ring + solid center square */}
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M16 5.4L25.18 10.7V21.3L16 26.6L6.82 21.3V10.7L16 5.4ZM16 8.35L9.37 12.17V19.83L16 23.65L22.63 19.83V12.17L16 8.35Z"
          fill={`url(#${gradId})`}
        />
        <rect x="12.6" y="12.6" width="6.8" height="6.8" rx="1" fill={`url(#${gradId})`} />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 1.6L21 6.8V17.2L12 22.4L3 17.2V6.8L12 1.6ZM12 5.05L6 8.5V15.5L12 18.95L18 15.5V8.5L12 5.05Z"
        fill="currentColor"
      />
      <rect x="9.15" y="9.15" width="5.7" height="5.7" rx="0.85" fill="currentColor" />
    </svg>
  );
};
