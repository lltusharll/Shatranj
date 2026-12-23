import React from 'react';

interface ShatranjIconProps {
  className?: string;
}

/**
 * Plain, abstract monochrome Gaja (ancient Indian Chaturanga war elephant) icon.
 * Uses `currentColor` so it adapts cleanly to light and dark themes.
 */
export const ShatranjIcon: React.FC<ShatranjIconProps> = ({className = 'w-6 h-6'}) => (
  <svg
    viewBox="0 0 32 32"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.1"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <circle cx="16" cy="5.2" r="1.4" fill="currentColor" stroke="none" />
    <path d="M9.5 14.5C9.5 10.1 12.4 7 16 7s6.5 3.1 6.5 7.5" />
    <path d="M9.5 14.5L6.5 16.5C5.5 13 6.8 9.2 9.5 8.5" />
    <path d="M22.5 14.5l3 2c1-3.5-.3-7.3-3-8" />
    <path d="M12.2 15.8c0 3.2-2.2 6.8-5.2 8.2" />
    <path d="M19.8 15.8c0 3.2 2.2 6.8 5.2 8.2" />
    <path d="M14.2 15.5c0 5 .8 9.8 4.1 11.2 1.2.5 2-.1 2.2-1.1" />
  </svg>
);
