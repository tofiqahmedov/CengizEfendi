import { useEffect, useRef } from 'react';
import { BRAND_NAME, CHEF_HEAD_RED_URL, DEFAULT_SPLASH_DURATION_SEC } from '../constants';

interface SplashScreenProps {
  visible: boolean;
  isInitial?: boolean;
  label?: string;
  durationSec?: number;
}

export function SplashScreen({
  visible,
  isInitial = false,
  label,
  durationSec = DEFAULT_SPLASH_DURATION_SEC,
}: SplashScreenProps) {
  const barRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!barRef.current || !isInitial || !visible) return;
    const safeSec = Math.max(0.5, durationSec - 0.05);
    barRef.current.style.animationDuration = `${safeSec}s`;
  }, [durationSec, isInitial, visible]);

  if (!visible) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-white transition-opacity duration-300"
      role="status"
      aria-live="polite"
      aria-label="Yüklənir"
    >
      <div className="flex flex-col items-center gap-6 px-6 text-center">
        <div className="relative flex h-32 w-32 items-center justify-center sm:h-40 sm:w-40">
          <img
            src={CHEF_HEAD_RED_URL}
            alt={BRAND_NAME}
            referrerPolicy="no-referrer"
            className="h-28 w-28 animate-spin-chef object-contain mix-blend-multiply select-none sm:h-36 sm:w-36"
          />
        </div>

        <div className="space-y-1.5">
          <p className="font-display text-2xl font-extrabold tracking-tight text-[#C81D11] sm:text-3xl">
            {BRAND_NAME}
          </p>
          <p className="text-sm font-medium text-[#6B5F5D]">
            {label || 'Səhifə yüklənir...'}
          </p>
        </div>

        {isInitial && (
          <div className="h-1 w-44 overflow-hidden rounded-full bg-[#F2E6E4]">
            <div
              ref={barRef}
              className="h-full w-full animate-splash-progress rounded-full bg-[#C81D11]"
            />
          </div>
        )}
      </div>
    </div>
  );
}
