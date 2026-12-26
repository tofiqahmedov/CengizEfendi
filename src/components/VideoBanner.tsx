import { useEffect, useRef, useState } from 'react';
import { ArrowDown, MessageCircle, Phone, Truck, Volume2, VolumeX } from 'lucide-react';
import {
  BRAND_NAME,
  CHEF_HEAD_RED_URL,
  MAIN_LOGO_URL,
  MAX_VIDEO_DURATION_SEC,
  normalizePhoneToE164,
} from '../constants';
import type { BannerVideoItem } from '../types';

interface VideoBannerProps {
  videos: BannerVideoItem[];
  whatsappDisplay: string;
  onScrollToMenu: () => void;
}

export function VideoBanner({ videos, whatsappDisplay, onScrollToMenu }: VideoBannerProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isMuted, setIsMuted] = useState(true);
  const [progress, setProgress] = useState(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const timerRef = useRef<number | null>(null);

  const safeIndex = videos.length > 0 ? currentIndex % videos.length : 0;
  const activeVideo = videos[safeIndex];
  const whatsappE164 = normalizePhoneToE164(whatsappDisplay);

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
        <div
          className="relative w-full overflow-hidden border-b border-[#ECE4E2]"
          style={{
            background:
              'linear-gradient(125deg, #9E140B 0%, #C81D11 32%, #FFFFFF 32%, #FFFFFF 68%, #C81D11 68%, #9E140B 100%)',
          }}
        >
          {/* Subtle decorative red-and-white geometric diagonal bands */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.08]"
            style={{
              backgroundImage:
                'repeating-linear-gradient(-45deg, #FFFFFF 0px, #FFFFFF 12px, transparent 12px, transparent 28px)',
            }}
          />

          <div className="relative mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-8">
            <div className="grid items-center gap-6 lg:grid-cols-[1fr_auto_1fr] lg:gap-8">
              {/* LEFT SIDE DESIGN (visible on desktop; styled red/white branding panel) */}
              <div className="hidden flex-col items-start justify-center gap-5 rounded-2xl border border-white/25 bg-[#C81D11]/95 p-6 text-white shadow-lg lg:flex">
                <img
                  src={MAIN_LOGO_URL}
                  alt={BRAND_NAME}
                  referrerPolicy="no-referrer"
                  className="h-14 w-auto rounded-lg border border-white/25 object-contain shadow-sm"
                />
                <div className="space-y-2">
                  <h1 className="font-display text-2xl font-extrabold leading-tight text-white [text-wrap:balance]">
                    Təzə yoğrulmuş əsl çiğköftə
                  </h1>
                  <p className="text-sm leading-relaxed text-white/90">
                    Bütün sifarişlər təzə hazırlanır və qapınıza pulsuz çatdırılır.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onScrollToMenu}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-sm font-bold text-[#C81D11] shadow-sm transition-transform duration-150 hover:bg-[#FAF8F7] active:scale-[0.98] whitespace-nowrap shrink-0"
                >
                  <span>Menyuya bax</span>
                  <ArrowDown className="h-4 w-4" />
                </button>
              </div>

              {/* CENTER: Original uncropped video frame (ideal for Shorts / vertical, square, or horizontal videos!) */}
              <div className="relative mx-auto flex flex-col items-center">
                <div className="relative overflow-hidden rounded-2xl border-4 border-white bg-[#FAF8F7] shadow-2xl ring-2 ring-[#C81D11]/20">
                  <video
                    key={activeVideo.id}
                    ref={videoRef}
                    src={activeVideo.url}
                    autoPlay
                    playsInline
                    muted={isMuted}
                    onEnded={handleVideoEnded}
                    onTimeUpdate={handleTimeUpdate}
                    className="block max-h-[500px] w-auto max-w-[min(92vw,720px)] animate-video-enter object-contain sm:max-h-[540px]"
                  />

                  {/* Subtle top bar over video strictly for counter & sound control (no close button!) */}
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/55 to-transparent" />
                  <div className="absolute left-3 right-3 top-3 flex items-center justify-between gap-2">
                    <span className="rounded-md bg-black/55 px-2.5 py-1 font-mono text-xs font-semibold text-white backdrop-blur-xs tabular-nums">
                      {safeIndex + 1} / {videos.length}
                    </span>

                    <button
                      type="button"
                      onClick={toggleSound}
                      aria-label={isMuted ? 'Videonun səsini aç' : 'Videonun səsini bağla'}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#C81D11] px-3 py-1.5 text-xs font-bold text-white shadow-md transition-colors hover:bg-[#9E140B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white whitespace-nowrap shrink-0"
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

                  {/* Bottom sequential progress bar */}
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/50 to-transparent" />
                  <div className="absolute bottom-3 left-3 right-3 flex items-center gap-1.5">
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
                          <span className="block h-1.5 w-full overflow-hidden rounded-full bg-white/40 transition-all group-hover:h-2">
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

              {/* RIGHT SIDE DESIGN (visible on desktop; crisp white & red info panel) */}
              <div className="hidden flex-col items-center justify-center gap-5 rounded-2xl border-2 border-[#C81D11]/15 bg-white/95 p-6 text-center shadow-lg lg:flex">
                <img
                  src={CHEF_HEAD_RED_URL}
                  alt={BRAND_NAME}
                  referrerPolicy="no-referrer"
                  className="h-20 w-20 object-contain mix-blend-multiply"
                />

                <div className="space-y-1.5">
                  <p className="font-display text-xl font-extrabold text-[#C81D11]">
                    Pulsuz çatdırılma
                  </p>
                  <p className="text-xs font-medium leading-relaxed text-[#6B5F5D]">
                    Sifarişin məbləğindən asılı olmayaraq çatdırılma 0.00 ₼-dir.
                  </p>
                </div>

                <a
                  href={`https://wa.me/${whatsappE164}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-[#C81D11] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#9E140B] whitespace-nowrap"
                >
                  <MessageCircle className="h-4 w-4" />
                  <span className="font-mono tabular-nums">{whatsappDisplay}</span>
                </a>
              </div>
            </div>

            {/* Compact mobile/tablet action row under video */}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3 lg:hidden">
              <button
                type="button"
                onClick={onScrollToMenu}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-xs font-bold text-[#C81D11] shadow-md whitespace-nowrap"
              >
                <span>Menyuya bax</span>
                <ArrowDown className="h-4 w-4" />
              </button>
              <a
                href={`https://wa.me/${whatsappE164}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#C81D11] px-5 py-2.5 text-xs font-bold text-white shadow-md whitespace-nowrap"
              >
                <Phone className="h-4 w-4" />
                <span className="font-mono tabular-nums">{whatsappDisplay}</span>
              </a>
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
                  href={`https://wa.me/${whatsappE164}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-white/40 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition-colors duration-150 hover:bg-white/20 whitespace-nowrap shrink-0"
                >
                  <Phone className="h-4 w-4" />
                  <span className="tabular-nums">{whatsappDisplay}</span>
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
              href={`https://wa.me/${whatsappE164}`}
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono font-bold text-[#1A1413] underline decoration-[#C81D11]/50 underline-offset-4 transition-colors hover:text-[#C81D11] tabular-nums"
            >
              {whatsappDisplay}
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
