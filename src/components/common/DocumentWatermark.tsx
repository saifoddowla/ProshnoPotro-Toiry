import React from 'react';
import { LOCAL_DEFAULT_LOGO, resolveSiteLogoUrl } from '../../utils/mediaAssets';

interface DocumentWatermarkProps {
  logoUrl?: string;
  websiteText?: string;
  subtle?: boolean;
}

/**
 * Centered translucent watermark showing the official Jog Biyog logo + www.jogbiog.com text.
 * Intended to sit inside any `relative` printable/downloadable document container.
 */
export const DocumentWatermark: React.FC<DocumentWatermarkProps> = ({
  logoUrl,
  websiteText = 'যোগ বিয়োগ',
  subtle = false,
}) => {
  const resolvedLogo = resolveSiteLogoUrl(logoUrl || LOCAL_DEFAULT_LOGO);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none absolute inset-0 z-20 flex items-center justify-center overflow-hidden"
    >
      <div
        className={`flex flex-col items-center justify-center -rotate-18 text-center ${
          subtle ? 'opacity-[0.11] print:opacity-[0.14]' : 'opacity-[0.14] print:opacity-[0.17]'
        }`}
      >
        <div className="w-28 h-28 sm:w-40 sm:h-40 rounded-full bg-white/75 p-1.5 flex items-center justify-center shadow-xs border border-slate-300/60">
          <img
            src={resolvedLogo}
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain rounded-full"
            onError={(e) => {
              const img = e.currentTarget;
              if (img.src !== window.location.origin + LOCAL_DEFAULT_LOGO) {
                img.src = LOCAL_DEFAULT_LOGO;
              }
            }}
          />
        </div>
        <span className="mt-2 px-4 py-1 rounded-full bg-white/80 text-xl sm:text-3xl font-black tracking-widest text-slate-900 font-mono drop-shadow-[0_1px_1px_rgba(255,255,255,0.9)]">
          {websiteText}
        </span>
      </div>
    </div>
  );
};
