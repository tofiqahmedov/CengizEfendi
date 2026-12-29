import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  Phone,
  Truck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  BRAND_NAME,
  CHEF_HEAD_RED_URL,
  MAIN_LOGO_URL,
  MAX_VIDEO_DURATION_SEC,
  buildHotspotHref,
  isBannerItemExpired,
  normalizePhoneToE164,
} from '../constants';
import type { BannerVideoItem } from '../types';

interface VideoBannerProps {
  videos: BannerVideoItem[];
  whatsappDisplay: string;
  onScrollToMenu: () => void;
}

export function VideoBanner({ videos, whatsappDisplay, onScrollToMenu }: VideoBannerProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [playCounts, setPlayCounts] = useState<Record<string, number>>({});
  const [activeItemId, setActiveItemId] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(true);
  const [progress, setProgress] = useState(0);
  const [navCooldown, setNavCooldown] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const advancingRef = useRef(false);
  const playCountsRef = useRef<Record<string, number>>({});
  const activeItemIdRef = useRef<string | null>(null);
  const navCooldownRef = useRef<number | null>(null);
  const lastManualNavRef = useRef<number>(0);

  playCountsRef.current = playCounts;
  activeItemIdRef.current = activeItemId;

  useEffect(() => {
    return () => {
      if (navCooldownRef.current) window.clearTimeout(navCooldownRef.current);
      if (timerRef.current) window.clearTimeout(timerRef.current);
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const whatsappE164 = normalizePhoneToE164(whatsappDisplay);

  // Periodically check expiry ONLY when at least one banner item has an expiry date
  const hasAnyExpiry = useMemo(() => videos.some((v) => v.expiresAt !== null), [videos]);
  useEffect(() => {
    if (!hasAnyExpiry) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, [hasAnyExpiry]);

  // Filter out expired items AND items that already finished their maxLoops count
  const playableItems = useMemo(() => {
    return videos.filter((item) => {
      if (isBannerItemExpired(item.expiresAt, nowMs)) return false;
      if (item.maxLoops !== null && (playCounts[item.id] || 0) >= item.maxLoops) return false;
      return true;
    });
  }, [videos, nowMs, playCounts]);

  const playableItemsRef = useRef<BannerVideoItem[]>([]);
  playableItemsRef.current = playableItems;

  // Keep activeItemId valid whenever playableItems changes
  const activeIndex = useMemo(() => {
    if (playableItems.length === 0) return -1;
    const found = playableItems.findIndex((item) => item.id === activeItemId);
    return found >= 0 ? found : 0;
  }, [playableItems, activeItemId]);

  const activeItem = activeIndex >= 0 ? playableItems[activeIndex] : null;
  const nextPreloadItem =
    playableItems.length > 1
      ? playableItems[(activeIndex + 1) % playableItems.length]
      : null;

  useEffect(() => {
    if (activeItem && activeItem.id !== activeItemId) {
      setActiveItemId(activeItem.id);
    } else if (!activeItem && activeItemId !== null) {
      setActiveItemId(null);
    }
  }, [activeItem, activeItemId]);

  // Preload next image so transitions are instant with zero blank flash
  useEffect(() => {
    if (!nextPreloadItem || nextPreloadItem.mediaType !== 'image') return;
    const img = new Image();
    img.src = nextPreloadItem.url;
  }, [nextPreloadItem?.id, nextPreloadItem?.url, nextPreloadItem?.mediaType]);

  const handleManualStep = (direction: -1 | 1) => {
    const list = playableItemsRef.current;
    if (list.length <= 1) return;
    const now = Date.now();
    if (now - lastManualNavRef.current < 1000) return;

    lastManualNavRef.current = now;
    setNavCooldown(true);
    if (navCooldownRef.current) window.clearTimeout(navCooldownRef.current);
    navCooldownRef.current = window.setTimeout(() => {
      setNavCooldown(false);
    }, 1000);

    if (timerRef.current) window.clearTimeout(timerRef.current);
    if (rafRef.current) window.cancelAnimationFrame(rafRef.current);

    const curIdx = list.findIndex((i) => i.id === activeItemIdRef.current);
    const safeIdx = curIdx >= 0 ? curIdx : 0;
    const nextIdx = (safeIdx + direction + list.length) % list.length;
    const nextItem = list[nextIdx];
    if (nextItem) {
      setProgress(0);
      setActiveItemId(nextItem.id);
    }
  };

  const advanceAfterFinish = (finishedItem: BannerVideoItem) => {
    // Guard against duplicate triggers (e.g., onEnded + timeUpdate firing together)
    if (advancingRef.current) return;
    if (activeItemIdRef.current && activeItemIdRef.current !== finishedItem.id) return;
    advancingRef.current = true;

    if (timerRef.current) window.clearTimeout(timerRef.current);
    if (rafRef.current) window.cancelAnimationFrame(rafRef.current);

    const currentCounts = playCountsRef.current;
    const prevCount = currentCounts[finishedItem.id] || 0;
    const nextCount = prevCount + 1;
    const nextCounts = { ...currentCounts, [finishedItem.id]: nextCount };
    playCountsRef.current = nextCounts;

    const list = playableItemsRef.current;
    const finishedExhausted =
      finishedItem.maxLoops !== null && nextCount >= finishedItem.maxLoops;

    const remainingList = list.filter((item) => {
      if (item.id === finishedItem.id) return !finishedExhausted;
      return true;
    });

    setProgress(0);
    setPlayCounts(nextCounts);

    if (remainingList.length === 0) {
      setActiveItemId(null);
    } else if (remainingList.length === 1) {
      const only = remainingList[0];
      setActiveItemId(only.id);
      if (only.mediaType === 'video' && videoRef.current) {
        try {
          videoRef.current.currentTime = 0;
          videoRef.current.play().catch(() => {});
        } catch {
          // ignore
        }
      }
    } else {
      const currentIdxInPlayable = list.findIndex((i) => i.id === finishedItem.id);
      let nextItem: BannerVideoItem | null = null;
      for (let offset = 1; offset <= list.length; offset++) {
        const candidate = list[(currentIdxInPlayable + offset) % list.length];
        if (candidate.id !== finishedItem.id || !finishedExhausted) {
          nextItem = candidate;
          break;
        }
      }
      if (nextItem) setActiveItemId(nextItem.id);
    }

    // Wait a tick for the new slide effect to reset advancingRef cleanly
    window.setTimeout(() => {
      advancingRef.current = false;
    }, 180);
  };

  useEffect(() => {
    setProgress(0);
    advancingRef.current = false;

    if (timerRef.current) window.clearTimeout(timerRef.current);
    if (rafRef.current) window.cancelAnimationFrame(rafRef.current);

    if (!activeItem) return;

    const effectiveSec = Math.min(
      MAX_VIDEO_DURATION_SEC,
      Math.max(1, activeItem.duration || 5)
    );
    const capMs = effectiveSec * 1000;

    if (activeItem.mediaType === 'image') {
      // Smooth progress bar animation for static image slides
      const startTime = performance.now();
      const tick = (now: number) => {
        const elapsed = now - startTime;
        const pct = Math.min(1, elapsed / capMs);
        setProgress(pct);
        if (elapsed < capMs) {
          rafRef.current = window.requestAnimationFrame(tick);
        }
      };
      rafRef.current = window.requestAnimationFrame(tick);

      timerRef.current = window.setTimeout(() => {
        advanceAfterFinish(activeItem);
      }, capMs);
    } else {
      // Video playback: drive advancement smoothly from onEnded / onTimeUpdate
      // (so buffering never cuts a video off early)
      const el = videoRef.current;
      if (el) {
        try {
          el.currentTime = 0;
        } catch {
          // ignore if metadata isn't ready yet
        }
        el.muted = isMuted;
        const playPromise = el.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            el.muted = true;
            setIsMuted(true);
            el.play().catch(() => {});
          });
        }
      }
    }

    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    };
  }, [activeItem?.id, activeItem?.duration, activeItem?.mediaType, playCounts[activeItem?.id || '']]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = isMuted;
    }
  }, [isMuted]);

  const handleVideoEnded = () => {
    if (activeItem) {
      advanceAfterFinish(activeItem);
    }
  };

  const handleVideoError = () => {
    // Skip cleanly to the next slide if a video fails to load
    if (activeItem && playableItemsRef.current.length > 1) {
      timerRef.current = window.setTimeout(() => {
        advanceAfterFinish(activeItem);
      }, 600);
    }
  };

  const handleTimeUpdate = () => {
    const el = videoRef.current;
    if (!el || !activeItem) return;
    const effectiveDur = Math.min(
      Number.isFinite(el.duration) && el.duration > 0 ? el.duration : activeItem.duration || MAX_VIDEO_DURATION_SEC,
      MAX_VIDEO_DURATION_SEC
    );
    if (effectiveDur > 0) {
      setProgress(Math.min(1, el.currentTime / effectiveDur));
    }
    if (el.currentTime >= MAX_VIDEO_DURATION_SEC - 0.05) {
      advanceAfterFinish(activeItem);
    }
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
    <section aria-label="Restoran təqdimat və banner bölməsi" className="w-full">
      {playableItems.length > 0 && activeItem ? (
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
              {/* LEFT SIDE DESIGN */}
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

              {/* CENTER: Original uncropped video OR image frame */}
              <div className="relative mx-auto flex flex-col items-center">
                <div className="relative inline-block overflow-hidden rounded-2xl border-4 border-white bg-[#FAF8F7] shadow-2xl ring-2 ring-[#C81D11]/20">
                  {activeItem.mediaType === 'image' ? (
                    <img
                      key={activeItem.id}
                      src={activeItem.url}
                      alt={activeItem.name}
                      referrerPolicy="no-referrer"
                      className="block max-h-[500px] w-auto max-w-[min(92vw,720px)] animate-video-enter object-contain sm:max-h-[540px]"
                    />
                  ) : (
                    <video
                      key={activeItem.id}
                      ref={videoRef}
                      src={activeItem.url}
                      autoPlay
                      playsInline
                      muted={isMuted}
                      preload="auto"
                      onEnded={handleVideoEnded}
                      onError={handleVideoError}
                      onTimeUpdate={handleTimeUpdate}
                      className="block max-h-[500px] w-auto max-w-[min(92vw,720px)] animate-video-enter object-contain sm:max-h-[540px]"
                    />
                  )}
                  {nextPreloadItem && nextPreloadItem.mediaType === 'video' && (
                    <video
                      key={`preload-${nextPreloadItem.id}`}
                      src={nextPreloadItem.url}
                      preload="auto"
                      muted
                      playsInline
                      aria-hidden="true"
                      className="pointer-events-none hidden"
                    />
                  )}

                  {/* Clickable hotspot buttons pinned to exact % coordinates of the rendered image/video */}
                  {activeItem.hotspots && activeItem.hotspots.length > 0 && (
                    <div className="pointer-events-none absolute inset-0 z-20">
                      {activeItem.hotspots.map((hotspot, hIdx) => {
                        const href = buildHotspotHref(hotspot);
                        if (!href) return null;
                        const ariaLabel =
                          hotspot.label?.trim() ||
                          (hotspot.actionType === 'whatsapp'
                            ? `WhatsApp ilə əlaqə (${hotspot.value})`
                            : `Linki aç (${hIdx + 1})`);
                        return (
                          <a
                            key={hotspot.id}
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={ariaLabel}
                            title={ariaLabel}
                            className="pointer-events-auto absolute block cursor-pointer rounded-md transition-all hover:bg-white/10 hover:ring-2 hover:ring-white/80 active:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                            style={{
                              left: `${hotspot.x}%`,
                              top: `${hotspot.y}%`,
                              width: `${hotspot.width}%`,
                              height: `${hotspot.height}%`,
                            }}
                          />
                        );
                      })}
                    </div>
                  )}

                  {/* Top overlay: index counter + sound toggle (for videos only) */}
                  <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-16 bg-gradient-to-b from-black/55 to-transparent" />
                  <div className="pointer-events-none absolute left-3 right-3 top-3 z-30 flex items-center justify-between gap-2">
                    <span className="rounded-md bg-black/55 px-2.5 py-1 font-mono text-xs font-semibold text-white backdrop-blur-xs tabular-nums">
                      {activeIndex + 1} / {playableItems.length}
                    </span>

                    {activeItem.mediaType === 'video' && (
                      <button
                        type="button"
                        onClick={toggleSound}
                        aria-label={isMuted ? 'Videonun səsini aç' : 'Videonun səsini bağla'}
                        className="pointer-events-auto inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#C81D11] px-3 py-1.5 text-xs font-bold text-white shadow-md transition-colors hover:bg-[#9E140B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white whitespace-nowrap shrink-0"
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
                    )}
                  </div>

                  {/* Bottom sequential progress bar */}
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-12 bg-gradient-to-t from-black/50 to-transparent" />
                  <div className="absolute bottom-3 left-3 right-3 z-30 flex items-center gap-1.5">
                    {playableItems.map((item, idx) => {
                      const isPast = idx < activeIndex;
                      const isActive = idx === activeIndex;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          aria-label={`${idx + 1}-ci slayda keç`}
                          onClick={() => setActiveItemId(item.id)}
                          className="group flex h-4 flex-1 items-center focus-visible:outline-none"
                        >
                          <span className="block h-1.5 w-full overflow-hidden rounded-full bg-white/40 transition-all group-hover:h-2">
                            <span
                              className={`block h-full origin-left bg-[#D61F13] ${
                                isActive && progress > 0.01 ? 'transition-transform duration-100 ease-linear' : 'transition-none'
                              }`}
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

                {/* Left & Right navigation buttons with 1-second cooldown */}
                {playableItems.length > 1 && (
                  <>
                    <button
                      type="button"
                      disabled={navCooldown}
                      onClick={() => handleManualStep(-1)}
                      aria-label="Əvvəlki video və ya şəkil"
                      className="absolute -left-2 top-1/2 z-40 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-[#C81D11]/95 text-white shadow-lg transition hover:bg-[#9E140B] active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 sm:-left-5"
                    >
                      <ChevronLeft className="h-5 w-5" />
                    </button>

                    <button
                      type="button"
                      disabled={navCooldown}
                      onClick={() => handleManualStep(1)}
                      aria-label="Növbəti video və ya şəkil"
                      className="absolute -right-2 top-1/2 z-40 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-[#C81D11]/95 text-white shadow-lg transition hover:bg-[#9E140B] active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 sm:-right-5"
                    >
                      <ChevronRight className="h-5 w-5" />
                    </button>
                  </>
                )}
              </div>

              {/* RIGHT SIDE DESIGN */}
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

            {/* Compact mobile/tablet action row under media */}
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
        /* Clean high-impact red & white storefront hero when no active banner media exists */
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
