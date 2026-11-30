import React from 'react';
import { STUDIO_CONFIG } from '../config/studio.config';

interface BrandLogoProps {
  compact?: boolean;
  customLogoUrl?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ compact = false, customLogoUrl }) => {
  if (customLogoUrl || STUDIO_CONFIG.customLogoUrl) {
    return (
      <div className="flex items-center gap-2.5 shrink-0">
        <img
          src={customLogoUrl || STUDIO_CONFIG.customLogoUrl}
          alt={STUDIO_CONFIG.appName}
          referrerPolicy="no-referrer"
          className="h-8 w-8 object-contain rounded"
        />
        {!compact && (
          <span className="text-base font-extrabold tracking-tight text-blue-900 whitespace-nowrap">
            {STUDIO_CONFIG.appName}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2.5 shrink-0">
      <svg
        width="32"
        height="32"
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="36" height="36" rx="8" fill="#1D4ED8" />
        <path
          d="M10 10.5C10 9.67157 10.6716 9 11.5 9H21.5L26 13.5V25.5C26 26.3284 25.3284 27 24.5 27H11.5C10.6716 27 10 26.3284 10 25.5V10.5Z"
          fill="#FFFFFF"
          fillOpacity="0.16"
          stroke="#FFFFFF"
          strokeWidth="1.5"
        />
        <path d="M13.5 16H22.5M13.5 20H19.5" stroke="#FFFFFF" strokeWidth="1.75" strokeLinecap="round" />
        <circle cx="24" cy="23" r="4.5" fill="#EA580C" />
        <path
          d="M22.4 23L23.5 24.1L25.7 21.9"
          stroke="#FFFFFF"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {!compact && (
        <span className="text-base font-extrabold tracking-tight text-blue-900 whitespace-nowrap">
          {STUDIO_CONFIG.appName}
        </span>
      )}
    </div>
  );
};
