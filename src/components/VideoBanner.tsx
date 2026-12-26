import { useEffect, useRef, useState } from 'react';
import { Truck, Volume2, VolumeX, Phone, ArrowDown } from 'lucide-react';
import {
  BRAND_NAME,
  MAIN_LOGO_URL,
  MAX_VIDEO_DURATION_SEC,
  WHATSAPP_DISPLAY,
  WHATSAPP_E164,
} from '../constants';
import type { BannerVideoItem } from '../types';

interface VideoBannerProps {
  videos: BannerVideoItem[];
  onScrollToMenu: () => void;
}

export function VideoBanner({ videos, onScrollToMenu }: VideoBannerProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isMuted, setIsMuted] = useState(true);
  const [progress, setProgress] = useState(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const timerRef = useRef<number | null>(null);

  const safeIndex = videos.length > 0 ? currentIndex % videos.length : 0;
  const activeVideo = videos[safeIndex];

  useEffect(() => {
    setProgress(0);
    if (!activeVideo || videos.length === 0) return;

    const el = videoRef.current;
    if (!el) return;

    el.currentTime = 0;
    el.muted = isMuted;
    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Fallback to muted autoplay if browser blocks unmuted playback
        el.muted = true;
        setIsMuted(true);
        el.play().catch(() => {});
      });
    }

    // Hard safety cap of 10s per video so the sequence always advances smoothly
    const capMs = Math.min(
      Math.max(1000, (activeVideo.duration || MAX_VIDEO_DURATION_SEC) * 1000),
      MAX_VIDEO_DURATION_SEC * 1000 + 200
    );

    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      if (videos.length > 1) {
        setCurrentIndex((prev) => (prev + 1) % videos.length);
      } else {
        el.currentTime = 0;
        el.play().catch(() => {});
      }
    }, capMs);

    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [activeVideo?.id, safeIndex, videos.length]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = isMuted;
    }
  }, [isMuted]);

  const handleVideoEnded = () => {
    if (videos.length <= 1) {
      if (videoRef.current) {
        videoRef.current.currentTime = 0;
        videoRef.current.play().catch(() => {});
      }
      setProgress(0);
      return;
    }
    setCurrentIndex((prev) => (prev + 1) % videos.length);
  };

  const handleTimeUpdate = () => {
    const el = videoRef.current;
    if (!el || !el.duration) return;
    const effectiveDur = Math.min(el.duration, MAX_VIDEO_DURATION_SEC);
    setProgress(Math.min(1, el.currentTime / effectiveDur));
  };

  const toggleSound = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (videoRef.current) {
      videoRef.current.muted = nextMuted;
      if (videoRef.current.paused) {
        videoRef.current.play().catch(() => {});
      }
    }
  };

  return (
    <section aria-label="Restoran təqdimat və video bölməsi" className="w-full">
      {videos.length > 0 && activeVideo ? (
        <div className="relative w-full overflow-hidden bg-[#1A1413]">
          {/* Uncloseable full-width sequential video stage */}
          <div className="relative mx-auto aspect-[16/9] max-h-[500px] w-full overflow-hidden sm:aspect-[21/9]">
            <video
              key={activeVideo.id}
              ref={videoRef}
              src={activeVideo.url}
              autoPlay
              playsInline
              muted={isMuted}
              onEnded={handleVideoEnded}
              onTimeUpdate={handleTimeUpdate}
              className="h-full w-full animate-video-enter object-cover"
            />

            {/* Subtle dark scrim strictly for legibility of bottom controls */}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/25" />

            {/* Top-left subtle logo stamp & video index */}
            <div className="absolute top-3 left-4 right-4 flex items-center justify-between gap-4 sm:top-4 sm:left-6 sm:right-6">
              <div className="flex items-center gap-3">
                <img
                  src={MAIN_LOGO_URL}
                  alt={BRAND_NAME}
                  referrerPolicy="no-referrer"
                  className="h-9 w-auto rounded-md border border-white/25 object-contain shadow-md sm:h-11"
                />
                <span className="font-mono text-xs font-semibold text-white/95 tabular-nums drop-shadow">
                  {safeIndex + 1} / {videos.length}
                </span>
              </div>

              {/* Public mute/unmute button (no close button allowed!) */}
              <button
                type="button"
                onClick={toggleSound}
                aria-label={isMuted ? 'Videonun səsini aç' : 'Videonun səsini bağla'}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-black/60 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-sm transition-all duration-150 hover:bg-[#C81D11] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white whitespace-nowrap shrink-0"
              >
                {isMuted ? (
                  <>
                    <VolumeX className="h-4 w-4" />
                    <span>Səsi aç</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="h-4 w-4" />
                    <span>Səs açıq</span>
                  </>
                )}
              </button>
            </div>

            {/* Bottom sequential progress indicators */}
            <div className="absolute bottom-3 left-4 right-4 flex items-center gap-1.5 sm:bottom-4 sm:left-6 sm:right-6">
              {videos.map((v, idx) => {
                const isPast = idx < safeIndex;
                const isActive = idx === safeIndex;
                return (
                  <button
                    key={v.id}
                    type="button"
                    aria-label={`${idx + 1}-ci videoya keç`}
                    onClick={() => setCurrentIndex(idx)}
                    className="group flex h-4 flex-1 items-center focus-visible:outline-none"
                  >
                    <span className="block h-1 w-full overflow-hidden rounded-full bg-white/35 transition-all group-hover:h-1.5">
                      <span
                        className="block h-full origin-left bg-[#D61F13] transition-transform duration-100 ease-linear"
                        style={{
                          transform: `scaleX(${isPast ? 1 : isActive ? progress : 0})`,
                        }}
                      />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        /* Clean high-impact red & white storefront hero when no banner videos uploaded yet */
        <div className="relative w-full overflow-hidden bg-[#C81D11] text-white">
          <div className="mx-auto grid max-w-6xl items-center gap-8 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-[1.15fr_0.85fr] lg:gap-12">
            <div className="space-y-5 animate-fade-up">
              <p className="text-sm font-medium tracking-wide text-white/85">
                Təzə hazırlanan əsl çiğköftə · Hər gün sifarişlə
              </p>

              <h1 className="font-display text-[clamp(2.25rem,4.5vw,3.75rem)] font-extrabold leading-[1.06] tracking-tight text-white [text-wrap:balance]">
                Əl ilə yoğrulmuş dad, pulsuz çatdırılma ilə qapınızda.
              </h1>

              <p className="max-w-xl text-base leading-relaxed text-white/90">
                Menyudan istədiyiniz çiğköftə dürüm və porsiyonları səbətə əlavə edin, promo
                kodunuzu tətbiq edin və bir toxunuşla WhatsApp üzərindən sifarişinizi göndərin.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={onScrollToMenu}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-white px-6 py-3 text-sm font-bold text-[#C81D11] shadow-sm transition-transform duration-150 hover:bg-[#FAF8F7] active:scale-[0.98] whitespace-nowrap shrink-0"
                >
                  <span>Menyuya bax</span>
                  <ArrowDown className="h-4 w-4" />
                </button>

                <a
                  href={`https://wa.me/${WHATSAPP_E164}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-white/40 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition-colors duration-150 hover:bg-white/20 whitespace-nowrap shrink-0"
                >
                  <Phone className="h-4 w-4" />
                  <span className="tabular-nums">{WHATSAPP_DISPLAY}</span>
                </a>
              </div>
            </div>

            <div className="flex items-center justify-center animate-fade-up">
              <div className="w-full max-w-md overflow-hidden rounded-2xl border border-white/20 bg-[#D61F13] shadow-2xl">
                <img
                  src={MAIN_LOGO_URL}
                  alt={BRAND_NAME}
                  referrerPolicy="no-referrer"
                  className="aspect-[16/9] w-full object-contain"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Prominent Free Delivery strip always visible below the banner */}
      <div className="border-b border-[#ECE4E2] bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-8 gap-y-2 px-5 py-3 text-center text-sm sm:justify-between sm:px-8">
          <div className="flex items-center gap-2 font-bold text-[#C81D11]">
            <Truck className="h-4 w-4 shrink-0" />
            <span>Bütün sifarişlərdə çatdırılma TAMAMİLƏ PULSUZDUR!</span>
          </div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[#6B5F5D] sm:text-sm">
            <span>WhatsApp sifariş:</span>
            <a
              href={`https://wa.me/${WHATSAPP_E164}`}
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono font-bold text-[#1A1413] underline decoration-[#C81D11]/50 underline-offset-4 transition-colors hover:text-[#C81D11] tabular-nums"
            >
              {WHATSAPP_DISPLAY}
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
