import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  Download,
  Link2,
  Loader2,
  MessageCircle,
  MousePointerClick,
  Pause,
  Play,
  Plus,
  Scissors,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  MAX_VIDEO_DURATION_SEC,
  formatTimeSec,
  sanitizeHotspotUrl,
} from '../constants';
import { trimVideoSegment } from '../utils/videoTrimmer';
import type { BannerHotspot, BannerHotspotActionType, BannerMediaType } from '../types';

export interface BannerMediaEditorSavePayload {
  file: File;
  mediaType: BannerMediaType;
  duration: number;
  maxLoops: number | null;
  expiresAt: number | null;
  hotspots: BannerHotspot[];
}

export interface BannerMediaEditorEditPayload {
  duration: number;
  maxLoops: number | null;
  expiresAt: number | null;
  hotspots: BannerHotspot[];
}

interface BannerMediaEditorModalProps {
  open: boolean;
  mode: 'create' | 'edit-hotspots';
  mediaType: BannerMediaType;
  /** File provided when mode === 'create' */
  file?: File | null;
  /** Media URL provided when mode === 'edit-hotspots' */
  existingUrl?: string;
  existingName?: string;
  existingDuration?: number;
  existingMaxLoops?: number | null;
  existingExpiresAt?: number | null;
  existingHotspots?: BannerHotspot[];
  initialImageDuration?: string;
  initialMaxLoops?: string;
  initialExpiresAt?: string;
  autoStartDrawing?: boolean;
  defaultWhatsappDisplay: string;
  onClose: () => void;
  onSaveNew?: (payload: BannerMediaEditorSavePayload) => Promise<void>;
  onSaveEdit?: (payload: BannerMediaEditorEditPayload) => Promise<void>;
}

type DragTarget = 'start' | 'end' | 'window' | null;

export function BannerMediaEditorModal({
  open,
  mode,
  mediaType,
  file = null,
  existingUrl = '',
  existingName = '',
  existingDuration = 5,
  existingMaxLoops = null,
  existingExpiresAt = null,
  existingHotspots = [],
  initialImageDuration = '5',
  initialMaxLoops = '',
  initialExpiresAt = '',
  autoStartDrawing = false,
  defaultWhatsappDisplay,
  onClose,
  onSaveNew,
  onSaveEdit,
}: BannerMediaEditorModalProps) {
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [videoTotalDuration, setVideoTotalDuration] = useState<number>(existingDuration || 0);
  const [trimStart, setTrimStart] = useState<number>(0);
  const [trimEnd, setTrimEnd] = useState<number>(
    Math.min(MAX_VIDEO_DURATION_SEC, existingDuration || MAX_VIDEO_DURATION_SEC)
  );
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);

  // Hotspot drawing state
  const [hotspots, setHotspots] = useState<BannerHotspot[]>([]);
  const [selectedHotspotId, setSelectedHotspotId] = useState<string | null>(null);
  const [isDrawingMode, setIsDrawingMode] = useState<boolean>(false);
  const [draftRect, setDraftRect] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);

  // Settings (for mode === 'create')
  const [imageDuration, setImageDuration] = useState<string>(initialImageDuration);
  const [maxLoops, setMaxLoops] = useState<string>(initialMaxLoops);
  const [expiresAt, setExpiresAt] = useState<string>(initialExpiresAt);

  // Progress & errors
  const [processing, setProcessing] = useState<'idle' | 'trimming-download' | 'saving'>('idle');
  const [progressRatio, setProgressRatio] = useState<number>(0);
  const [errorText, setErrorText] = useState<string>('');
  const [statusText, setStatusText] = useState<string>('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const drawOriginRef = useRef<{ x: number; y: number } | null>(null);
  const draftRectRef = useRef<{ x: number; y: number; width: number; height: number } | null>(null);
  const existingHotspotsRef = useRef<BannerHotspot[]>(existingHotspots);
  existingHotspotsRef.current = existingHotspots;
  const timelineDragRef = useRef<{
    target: DragTarget;
    originX: number;
    initialStart: number;
    initialEnd: number;
  }>({ target: null, originX: 0, initialStart: 0, initialEnd: 0 });
  const abortRef = useRef<AbortController | null>(null);

  // Initialize state cleanly whenever modal opens for a new target/file
  useEffect(() => {
    if (!open) return;

    const toLocal = (ts: number | null) => {
      if (!ts) return '';
      const d = new Date(ts);
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
        d.getHours()
      )}:${pad(d.getMinutes())}`;
    };

    setErrorText('');
    setStatusText('');
    setProcessing('idle');
    setProgressRatio(0);
    setDraftRect(null);
    draftRectRef.current = null;
    setIsDrawingMode(Boolean(autoStartDrawing));
    setIsPlaying(false);
    setCurrentTime(0);

    if (mode === 'edit-hotspots') {
      const cloned = existingHotspotsRef.current.map((h) => ({ ...h }));
      setHotspots(cloned);
      setSelectedHotspotId(cloned[0]?.id ?? null);
      setPreviewUrl(existingUrl);
      setVideoTotalDuration(existingDuration || 0);
      setImageDuration(String(existingDuration || 5));
      setMaxLoops(existingMaxLoops !== null && existingMaxLoops !== undefined ? String(existingMaxLoops) : '');
      setExpiresAt(toLocal(existingExpiresAt ?? null));
      setTrimStart(0);
      setTrimEnd(Math.min(MAX_VIDEO_DURATION_SEC, existingDuration || MAX_VIDEO_DURATION_SEC));
      return;
    }

    setImageDuration(initialImageDuration || '5');
    setMaxLoops(initialMaxLoops || '');
    setExpiresAt(initialExpiresAt || '');
    setHotspots([]);
    setSelectedHotspotId(null);

    if (!file) {
      setPreviewUrl('');
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
    setTrimStart(0);
    setTrimEnd(MAX_VIDEO_DURATION_SEC);
    setVideoTotalDuration(0);

    return () => {
      abortRef.current?.abort();
      URL.revokeObjectURL(objectUrl);
    };
  }, [
    open,
    mode,
    file,
    existingUrl,
    existingDuration,
    existingMaxLoops,
    existingExpiresAt,
    autoStartDrawing,
    initialImageDuration,
    initialMaxLoops,
    initialExpiresAt,
  ]);

  if (!open) return null;

  const isTrimmingVideo = mode === 'create' && mediaType === 'video';
  const clipLength = Math.max(0, trimEnd - trimStart);
  const needsTrim =
    isTrimmingVideo &&
    videoTotalDuration > 0 &&
    (videoTotalDuration > MAX_VIDEO_DURATION_SEC + 0.25 ||
      trimStart > 0.15 ||
      trimEnd < videoTotalDuration - 0.15);

  /* ---------------- VIDEO PREVIEW CONTROLS ---------------- */

  const handleVideoLoadedMetadata = () => {
    const el = videoRef.current;
    if (!el || !Number.isFinite(el.duration) || el.duration <= 0) return;
    const dur = el.duration;
    setVideoTotalDuration(dur);
    if (mode === 'create') {
      setTrimStart(0);
      setTrimEnd(Math.min(MAX_VIDEO_DURATION_SEC, Number(dur.toFixed(1))));
      setCurrentTime(0);
    }
  };

  const handleVideoTimeUpdate = () => {
    const el = videoRef.current;
    if (!el) return;
    setCurrentTime(el.currentTime);
    if (isTrimmingVideo && el.currentTime >= trimEnd) {
      el.currentTime = trimStart;
      if (isPlaying) {
        el.play().catch(() => {});
      }
    }
  };

  const handleTogglePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      if (isTrimmingVideo && (el.currentTime < trimStart || el.currentTime >= trimEnd - 0.05)) {
        el.currentTime = trimStart;
      }
      el.play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    if (videoRef.current) videoRef.current.muted = next;
  };

  const clampTrimWindow = (nextStart: number, nextEnd: number, anchor: 'start' | 'end' | 'window') => {
    const total = Math.max(0.5, videoTotalDuration);
    let s = Math.max(0, Math.min(total - 0.5, nextStart));
    let e = Math.max(0.5, Math.min(total, nextEnd));

    if (anchor === 'start') {
      if (e - s < 0.5) s = Math.max(0, e - 0.5);
      if (e - s > MAX_VIDEO_DURATION_SEC) e = Math.min(total, s + MAX_VIDEO_DURATION_SEC);
    } else if (anchor === 'end') {
      if (e - s < 0.5) e = Math.min(total, s + 0.5);
      if (e - s > MAX_VIDEO_DURATION_SEC) s = Math.max(0, e - MAX_VIDEO_DURATION_SEC);
    } else {
      const len = Math.min(MAX_VIDEO_DURATION_SEC, Math.max(0.5, e - s));
      if (s < 0) {
        s = 0;
        e = len;
      }
      if (e > total) {
        e = total;
        s = Math.max(0, e - len);
      }
    }

    setTrimStart(Number(s.toFixed(1)));
    setTrimEnd(Number(e.toFixed(1)));
    if (videoRef.current && anchor !== 'end') {
      videoRef.current.currentTime = s;
      setCurrentTime(s);
    }
  };

  /* ---------------- TIMELINE DRAG HANDLERS ---------------- */

  const startTimelineDrag = (target: DragTarget, e: ReactPointerEvent<HTMLElement>) => {
    if (!timelineRef.current || videoTotalDuration <= 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    timelineDragRef.current = {
      target,
      originX: e.clientX,
      initialStart: trimStart,
      initialEnd: trimEnd,
    };
  };

  const handleTimelinePointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const drag = timelineDragRef.current;
    if (!drag.target || !timelineRef.current || videoTotalDuration <= 0) return;
    const rect = timelineRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const deltaSec = ((e.clientX - drag.originX) / rect.width) * videoTotalDuration;

    if (drag.target === 'start') {
      clampTrimWindow(drag.initialStart + deltaSec, drag.initialEnd, 'start');
    } else if (drag.target === 'end') {
      clampTrimWindow(drag.initialStart, drag.initialEnd + deltaSec, 'end');
    } else if (drag.target === 'window') {
      const len = drag.initialEnd - drag.initialStart;
      const desiredStart = Math.max(0, Math.min(videoTotalDuration - len, drag.initialStart + deltaSec));
      clampTrimWindow(desiredStart, desiredStart + len, 'window');
    }
  };

  const endTimelineDrag = () => {
    timelineDragRef.current.target = null;
  };

  /* ---------------- HOTSPOT RECTANGLE DRAWING ---------------- */

  const getRelativePercent = (clientX: number, clientY: number) => {
    const el = overlayRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
    const x = Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100));
    const y = Math.min(100, Math.max(0, ((clientY - rect.top) / rect.height) * 100));
    return { x, y };
  };

  const handleDrawPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isDrawingMode) return;
    e.preventDefault();
    e.stopPropagation();
    // Pause video gently so the user can trace a button precisely
    if (videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
      setIsPlaying(false);
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getRelativePercent(e.clientX, e.clientY);
    drawOriginRef.current = pt;
    const init = { x: pt.x, y: pt.y, width: 0, height: 0 };
    draftRectRef.current = init;
    setDraftRect(init);
  };

  const handleDrawPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isDrawingMode || !drawOriginRef.current) return;
    e.preventDefault();
    const pt = getRelativePercent(e.clientX, e.clientY);
    const origin = drawOriginRef.current;
    const x = Math.min(origin.x, pt.x);
    const y = Math.min(origin.y, pt.y);
    const width = Math.abs(pt.x - origin.x);
    const height = Math.abs(pt.y - origin.y);
    const next = { x, y, width, height };
    draftRectRef.current = next;
    setDraftRect(next);
  };

  const handleDrawPointerUp = () => {
    if (!isDrawingMode || !drawOriginRef.current) return;
    const rect = draftRectRef.current;
    drawOriginRef.current = null;
    draftRectRef.current = null;
    setDraftRect(null);

    if (!rect || rect.width < 2 || rect.height < 2) {
      return;
    }

    const newHotspot: BannerHotspot = {
      id: `hs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      x: Number(rect.x.toFixed(2)),
      y: Number(rect.y.toFixed(2)),
      width: Number(rect.width.toFixed(2)),
      height: Number(rect.height.toFixed(2)),
      actionType: 'url',
      value: '',
      label: '',
    };

    setHotspots((prev) => [...prev, newHotspot]);
    setSelectedHotspotId(newHotspot.id);
    setIsDrawingMode(false);
    setErrorText('');
  };

  const updateHotspot = (id: string, patch: Partial<BannerHotspot>) => {
    setHotspots((prev) => prev.map((h) => (h.id === id ? { ...h, ...patch } : h)));
    if (errorText) setErrorText('');
  };

  const removeHotspot = (id: string) => {
    setHotspots((prev) => {
      const next = prev.filter((h) => h.id !== id);
      if (selectedHotspotId === id) setSelectedHotspotId(next[0]?.id ?? null);
      return next;
    });
  };

  const validateAndNormalizeHotspots = (): BannerHotspot[] | null => {
    const normalized: BannerHotspot[] = [];
    for (let i = 0; i < hotspots.length; i++) {
      const h = hotspots[i];
      if (h.actionType === 'url') {
        const cleanUrl = sanitizeHotspotUrl(h.value);
        if (!cleanUrl) {
          setSelectedHotspotId(h.id);
          setErrorText(
            `Düymə #${i + 1} üçün düzgün URL link daxil edin (məs: https://instagram.com/...).`
          );
          return null;
        }
        normalized.push({ ...h, value: cleanUrl, label: h.label?.trim() || undefined });
      } else {
        const digits = h.value.replace(/\D/g, '');
        if (digits.length < 7) {
          setSelectedHotspotId(h.id);
          setErrorText(
            `Düymə #${i + 1} üçün düzgün WhatsApp nömrəsi daxil edin (məs: ${defaultWhatsappDisplay}).`
          );
          return null;
        }
        normalized.push({ ...h, value: h.value.trim(), label: h.label?.trim() || undefined });
      }
    }
    return normalized;
  };

  /* ---------------- TRIM & DOWNLOAD ---------------- */

  const handleDownloadTrimmed = async () => {
    if (!file || !isTrimmingVideo) return;
    setErrorText('');
    setStatusText('');

    if (videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
      setIsPlaying(false);
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setProcessing('trimming-download');
    setProgressRatio(0);

    try {
      const trimmed = await trimVideoSegment({
        file,
        startSec: trimStart,
        endSec: trimEnd,
        onProgress: setProgressRatio,
        signal: controller.signal,
      });

      const downloadUrl = URL.createObjectURL(trimmed.blob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = trimmed.file.name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 4000);

      setStatusText(`Kəsilmiş video (${trimmed.duration.toFixed(1)} san) cihazınıza endirildi.`);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setStatusText('Video kəsmə dayandırıldı.');
      } else {
        setErrorText(err instanceof Error ? err.message : 'Videonu kəsmək mümkün olmadı.');
      }
    } finally {
      setProcessing('idle');
      setProgressRatio(0);
      abortRef.current = null;
    }
  };

  const handleCancelProcessing = () => {
    abortRef.current?.abort();
  };

  /* ---------------- FINAL SAVE ---------------- */

  const handleSave = async () => {
    setErrorText('');
    setStatusText('');

    const validatedHotspots = validateAndNormalizeHotspots();
    if (!validatedHotspots) return;

    const parsedLoops = maxLoops.trim() === '' ? null : Math.floor(Number(maxLoops));
    if (parsedLoops !== null && (!Number.isFinite(parsedLoops) || parsedLoops < 1)) {
      setErrorText('Döngü sayı ən azı 1 olmalıdır (sınırsız üçün boş buraxın).');
      return;
    }

    const parsedExpires = expiresAt.trim() === '' ? null : new Date(expiresAt).getTime();
    if (parsedExpires !== null && !Number.isFinite(parsedExpires)) {
      setErrorText('Düzgün tarix seçin (müddətsiz üçün boş buraxın).');
      return;
    }

    if (mode === 'edit-hotspots') {
      if (!onSaveEdit) return;
      let nextDuration = Math.min(MAX_VIDEO_DURATION_SEC, Math.max(1, existingDuration || 5));
      if (mediaType === 'image') {
        const chosenDur = Number(imageDuration.replace(',', '.'));
        if (!Number.isFinite(chosenDur) || chosenDur < 1 || chosenDur > MAX_VIDEO_DURATION_SEC) {
          setErrorText(`Şəklin qalma müddəti 1 ilə ${MAX_VIDEO_DURATION_SEC} saniyə arasında olmalıdır.`);
          return;
        }
        nextDuration = Number(chosenDur.toFixed(1));
      }
      setProcessing('saving');
      try {
        await onSaveEdit({
          duration: nextDuration,
          maxLoops: parsedLoops,
          expiresAt: parsedExpires,
          hotspots: validatedHotspots,
        });
        onClose();
      } catch (err) {
        setErrorText(err instanceof Error ? err.message : 'Dəyişiklikləri yadda saxlamaq olmadı.');
      } finally {
        setProcessing('idle');
      }
      return;
    }

    if (!file || !onSaveNew) return;

    if (videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
      setIsPlaying(false);
    }

    setProcessing('saving');
    setProgressRatio(0);

    try {
      let uploadFile = file;
      let finalDuration = 5;

      if (mediaType === 'video') {
        if (needsTrim) {
          const controller = new AbortController();
          abortRef.current = controller;
          setStatusText('Video seçdiyiniz hissəyə kəsilir...');
          const trimmed = await trimVideoSegment({
            file,
            startSec: trimStart,
            endSec: trimEnd,
            onProgress: setProgressRatio,
            signal: controller.signal,
          });
          uploadFile = trimmed.file;
          finalDuration = trimmed.duration;
          abortRef.current = null;
        } else {
          finalDuration = Math.min(
            MAX_VIDEO_DURATION_SEC,
            Math.max(1, Number((videoTotalDuration || clipLength || 5).toFixed(1)))
          );
        }
      } else {
        const chosenDur = Number(imageDuration.replace(',', '.'));
        if (!Number.isFinite(chosenDur) || chosenDur < 1 || chosenDur > MAX_VIDEO_DURATION_SEC) {
          setErrorText(`Şəklin qalma müddəti 1 ilə ${MAX_VIDEO_DURATION_SEC} saniyə arasında olmalıdır.`);
          setProcessing('idle');
          return;
        }
        finalDuration = Number(chosenDur.toFixed(1));
      }

      setStatusText('Bannerə yüklənir...');
      await onSaveNew({
        file: uploadFile,
        mediaType,
        duration: finalDuration,
        maxLoops: parsedLoops,
        expiresAt: parsedExpires,
        hotspots: validatedHotspots,
      });
      onClose();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setStatusText('Əməliyyat ləğv edildi.');
      } else {
        setErrorText(err instanceof Error ? err.message : 'Yükləmək mümkün olmadı.');
      }
    } finally {
      setProcessing('idle');
      setProgressRatio(0);
      abortRef.current = null;
    }
  };

  const titleText =
    mode === 'edit-hotspots'
      ? `Banneri redaktə et və düymə əlavə et${existingName ? ` — ${existingName}` : ''}`
      : mediaType === 'video'
        ? 'Videonu kəs və düymə əlavə et'
        : 'Şəkilə düymə əlavə et';

  const startPct = videoTotalDuration > 0 ? (trimStart / videoTotalDuration) * 100 : 0;
  const endPct = videoTotalDuration > 0 ? (trimEnd / videoTotalDuration) * 100 : 100;
  const playheadPct = videoTotalDuration > 0 ? (currentTime / videoTotalDuration) * 100 : 0;
  const isBusy = processing !== 'idle';

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-2 backdrop-blur-[2px] sm:p-5"
      onClick={() => {
        if (!isBusy) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={titleText}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[95vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl animate-modal-in"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#ECE4E2] px-4 py-3.5 sm:px-6">
          <div className="min-w-0">
            <h2 className="font-display text-base font-extrabold text-[#1A1413] truncate sm:text-lg">
              {titleText}
            </h2>
            <p className="text-xs text-[#6B5F5D]">
              {isTrimmingVideo
                ? `Videonu başdan-sondan kəsib max ${MAX_VIDEO_DURATION_SEC} san edin və istəsəniz üzərinə kliklənən düymə çəkin.`
                : '«Düymə əlavə et» basıb siçan və ya barmaqla şəkil/videonun istədiyiniz hissəsini seçin.'}
            </p>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            aria-label="Bağla"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#6B5F5D] hover:bg-[#FAF8F7] hover:text-[#1A1413] disabled:opacity-40"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto">
          <div className="grid gap-5 p-4 lg:grid-cols-[1.35fr_0.95fr] sm:p-6">
            {/* LEFT: Media Stage + Drawing Overlay + Video Trimmer */}
            <div className="space-y-4">
              {/* Top quick bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setIsDrawingMode((prev) => !prev)}
                  className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition whitespace-nowrap ${
                    isDrawingMode
                      ? 'bg-[#C81D11] text-white shadow-md ring-2 ring-[#C81D11]/30'
                      : 'border-2 border-[#C81D11] bg-white text-[#C81D11] hover:bg-[#FDF2F1]'
                  }`}
                >
                  <MousePointerClick className="h-4 w-4" />
                  <span>
                    {isDrawingMode ? 'Çəkmə rejimi açıq (indi çəkin)' : 'Düymə əlavə et'}
                  </span>
                </button>

                {mediaType === 'video' && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleTogglePlay}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] px-3 py-1.5 text-xs font-bold text-[#1A1413] hover:bg-[#ECE4E2]"
                    >
                      {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                      <span>{isPlaying ? 'Dayandır' : 'Önizlə'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleMute}
                      aria-label={isMuted ? 'Səsi aç' : 'Səsi bağla'}
                      className="flex h-[38px] w-[38px] items-center justify-center rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] text-[#1A1413] hover:bg-[#ECE4E2]"
                    >
                      {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                    </button>
                  </div>
                )}
              </div>

              {isDrawingMode && (
                <p className="rounded-lg bg-[#FDF2F1] px-3 py-2 text-xs font-semibold text-[#C81D11]">
                  Düymə qoymaq istədiyiniz yerin sol üstündən tutub barmaqla və ya siçanla sağ
                  altına çəkin.
                </p>
              )}

              {/* Tight media stage so % coordinates map 1:1 to artwork */}
              <div
                className="flex min-h-[220px] items-center justify-center overflow-hidden rounded-2xl border border-[#ECE4E2] p-3"
                style={{
                  background:
                    'linear-gradient(125deg, #9E140B 0%, #C81D11 32%, #FFFFFF 32%, #FFFFFF 68%, #C81D11 68%, #9E140B 100%)',
                }}
              >
                {previewUrl && (
                  <div className="relative inline-block overflow-hidden rounded-xl bg-black/5 shadow-xl">
                    {mediaType === 'image' ? (
                      <img
                        src={previewUrl}
                        alt="Önizləmə"
                        draggable={false}
                        className="block max-h-[380px] w-auto max-w-full select-none object-contain"
                      />
                    ) : (
                      <video
                        ref={videoRef}
                        src={previewUrl}
                        playsInline
                        muted={isMuted}
                        preload="auto"
                        onLoadedMetadata={handleVideoLoadedMetadata}
                        onTimeUpdate={handleVideoTimeUpdate}
                        onPlay={() => setIsPlaying(true)}
                        onPause={() => setIsPlaying(false)}
                        onEnded={() => {
                          setIsPlaying(false);
                          if (videoRef.current && isTrimmingVideo) {
                            videoRef.current.currentTime = trimStart;
                          }
                        }}
                        className="block max-h-[380px] w-auto max-w-full select-none object-contain"
                      />
                    )}

                    {/* Drawing & existing hotspots overlay pinned directly over actual image/video */}
                    <div
                      ref={overlayRef}
                      onPointerDown={handleDrawPointerDown}
                      onPointerMove={handleDrawPointerMove}
                      onPointerUp={handleDrawPointerUp}
                      onPointerCancel={handleDrawPointerUp}
                      className={`absolute inset-0 z-20 ${
                        isDrawingMode
                          ? 'cursor-crosshair touch-none bg-black/10'
                          : 'pointer-events-none'
                      }`}
                    >
                      {hotspots.map((h, idx) => {
                        const isSelected = h.id === selectedHotspotId;
                        return (
                          <button
                            key={h.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!isDrawingMode) setSelectedHotspotId(h.id);
                            }}
                            style={{
                              left: `${h.x}%`,
                              top: `${h.y}%`,
                              width: `${h.width}%`,
                              height: `${h.height}%`,
                            }}
                            className={`absolute flex items-start justify-start rounded-md border-2 transition ${
                              isDrawingMode ? 'pointer-events-none' : 'pointer-events-auto'
                            } ${
                              isSelected
                                ? 'border-[#FFD166] bg-[#FFD166]/25 shadow-[0_0_0_2px_rgba(200,29,11,0.9)]'
                                : 'border-white bg-[#C81D11]/20 hover:bg-[#C81D11]/35'
                            }`}
                          >
                            <span className="m-0.5 inline-flex items-center gap-1 rounded bg-[#C81D11] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white shadow">
                              #{idx + 1}
                              {h.actionType === 'whatsapp' ? ' WA' : ' Link'}
                            </span>
                          </button>
                        );
                      })}

                      {draftRect && (
                        <div
                          className="pointer-events-none absolute rounded-md border-2 border-dashed border-[#FFD166] bg-[#FFD166]/30"
                          style={{
                            left: `${draftRect.x}%`,
                            top: `${draftRect.y}%`,
                            width: `${draftRect.width}%`,
                            height: `${draftRect.height}%`,
                          }}
                        />
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* VIDEO TRIMMER TIMELINE (for ANY duration video) */}
              {isTrimmingVideo && videoTotalDuration > 0 && (
                <div className="space-y-3 rounded-xl border border-[#ECE4E2] bg-[#FAF8F7] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#1A1413]">
                      <Scissors className="h-4 w-4 text-[#C81D11]" />
                      <span>Video kəsmə (max {MAX_VIDEO_DURATION_SEC} san)</span>
                    </div>
                    <span className="font-mono text-xs font-bold text-[#C81D11] tabular-nums">
                      {formatTimeSec(trimStart)} – {formatTimeSec(trimEnd)} ({clipLength.toFixed(1)}{' '}
                      san / cəmi {formatTimeSec(videoTotalDuration)})
                    </span>
                  </div>

                  {videoTotalDuration > MAX_VIDEO_DURATION_SEC + 0.25 && (
                    <p className="text-[11px] font-semibold text-[#9E140B]">
                      Video {videoTotalDuration.toFixed(1)} saniyədir. Tutacaqları sürüşdürərək ən
                      çox {MAX_VIDEO_DURATION_SEC} saniyəlik hissəni seçin.
                    </p>
                  )}

                  {/* Interactive Drag Timeline */}
                  <div
                    ref={timelineRef}
                    className="relative h-12 select-none overflow-hidden rounded-lg border border-[#E2D8D5] bg-[#1A1413]/15"
                  >
                    {/* Selected window */}
                    <div
                      onPointerDown={(e) => startTimelineDrag('window', e)}
                      onPointerMove={handleTimelinePointerMove}
                      onPointerUp={endTimelineDrag}
                      onPointerCancel={endTimelineDrag}
                      className="absolute inset-y-0 cursor-grab touch-none border-y-4 border-[#C81D11] bg-[#C81D11]/25 active:cursor-grabbing"
                      style={{
                        left: `${startPct}%`,
                        width: `${Math.max(2, endPct - startPct)}%`,
                      }}
                    >
                      {/* Left trim handle */}
                      <div
                        onPointerDown={(e) => startTimelineDrag('start', e)}
                        onPointerMove={handleTimelinePointerMove}
                        onPointerUp={endTimelineDrag}
                        onPointerCancel={endTimelineDrag}
                        aria-label="Başlanğıc kəsim tutacağı"
                        className="absolute -left-2 inset-y-0 flex w-4 cursor-ew-resize touch-none items-center justify-center rounded-l-md bg-[#C81D11]"
                      >
                        <span className="h-5 w-1 rounded-full bg-white" />
                      </div>

                      {/* Right trim handle */}
                      <div
                        onPointerDown={(e) => startTimelineDrag('end', e)}
                        onPointerMove={handleTimelinePointerMove}
                        onPointerUp={endTimelineDrag}
                        onPointerCancel={endTimelineDrag}
                        aria-label="Son kəsim tutacağı"
                        className="absolute -right-2 inset-y-0 flex w-4 cursor-ew-resize touch-none items-center justify-center rounded-r-md bg-[#C81D11]"
                      >
                        <span className="h-5 w-1 rounded-full bg-white" />
                      </div>
                    </div>

                    {/* Playhead */}
                    <div
                      className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_4px_rgba(0,0,0,0.8)]"
                      style={{ left: `${Math.min(100, Math.max(0, playheadPct))}%` }}
                    />
                  </div>

                  {/* Numeric Start/End Controls + Download Trimmed Button */}
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                    <div className="space-y-1">
                      <label className="block text-[11px] font-bold text-[#6B5F5D]">
                        Başlanğıc (san)
                      </label>
                      <input
                        type="number"
                        min="0"
                        max={Math.max(0, videoTotalDuration - 0.5).toFixed(1)}
                        step="0.5"
                        value={trimStart}
                        onChange={(e) =>
                          clampTrimWindow(Number(e.target.value) || 0, trimEnd, 'start')
                        }
                        className="w-full rounded-lg border border-[#E2D8D5] bg-white px-2.5 py-2 font-mono text-xs tabular-nums outline-none focus:border-[#C81D11]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] font-bold text-[#6B5F5D]">
                        Son (san)
                      </label>
                      <input
                        type="number"
                        min="0.5"
                        max={videoTotalDuration.toFixed(1)}
                        step="0.5"
                        value={trimEnd}
                        onChange={(e) =>
                          clampTrimWindow(trimStart, Number(e.target.value) || 0.5, 'end')
                        }
                        className="w-full rounded-lg border border-[#E2D8D5] bg-white px-2.5 py-2 font-mono text-xs tabular-nums outline-none focus:border-[#C81D11]"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={handleDownloadTrimmed}
                      className="col-span-2 inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[#C81D11] bg-white px-3.5 py-2 text-xs font-bold text-[#C81D11] transition hover:bg-[#FDF2F1] disabled:opacity-50 sm:col-span-1 whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Kəsilmiş videonu endir</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* RIGHT: Drawn Buttons List + Banner Upload Settings */}
            <div className="space-y-5">
              {/* Hotspots Section */}
              <div className="space-y-3 rounded-xl border border-[#ECE4E2] bg-[#FAF8F7] p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#1A1413]">
                    Kliklənən düymələr ({hotspots.length})
                  </h3>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setIsDrawingMode(true)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#C81D11] hover:underline"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Yeni sahə çək</span>
                  </button>
                </div>

                {hotspots.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-[#D8CAC7] bg-white px-3.5 py-5 text-center text-xs leading-relaxed text-[#6B5F5D]">
                    Hələ heç bir düymə əlavə edilməyib. Soldakı <strong>«Düymə əlavə et»</strong>{' '}
                    düyməsinə basıb şəklin/videonun istədiyiniz hissəsini (məs: «SİFARİŞ ET»)
                    dördbucaqlı kimi seçin.
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-0.5">
                    {hotspots.map((h, idx) => {
                      const isSelected = h.id === selectedHotspotId;
                      return (
                        <div
                          key={h.id}
                          onClick={() => setSelectedHotspotId(h.id)}
                          className={`space-y-2.5 rounded-xl border bg-white p-3 transition ${
                            isSelected
                              ? 'border-[#C81D11] shadow-sm'
                              : 'border-[#E2D8D5] hover:border-[#C81D11]/50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-bold text-[#C81D11]">
                              Düymə #{idx + 1}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                removeHotspot(h.id);
                              }}
                              aria-label="Düyməni sil"
                              className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold text-[#C81D11] hover:bg-[#FDF2F1]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Sil</span>
                            </button>
                          </div>

                          {/* Choose Action: Link OR WhatsApp Number */}
                          <div className="grid grid-cols-2 gap-1.5">
                            {(['url', 'whatsapp'] as BannerHotspotActionType[]).map((type) => {
                              const active = h.actionType === type;
                              return (
                                <button
                                  key={type}
                                  type="button"
                                  onClick={() =>
                                    updateHotspot(h.id, {
                                      actionType: type,
                                      value:
                                        type === 'whatsapp' && !h.value
                                          ? defaultWhatsappDisplay
                                          : type === 'url' && h.value === defaultWhatsappDisplay
                                            ? ''
                                            : h.value,
                                    })
                                  }
                                  className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-bold transition ${
                                    active
                                      ? 'bg-[#C81D11] text-white'
                                      : 'border border-[#E2D8D5] bg-[#FAF8F7] text-[#6B5F5D] hover:text-[#1A1413]'
                                  }`}
                                >
                                  {type === 'url' ? (
                                    <>
                                      <Link2 className="h-3.5 w-3.5" />
                                      <span>Link qoy</span>
                                    </>
                                  ) : (
                                    <>
                                      <MessageCircle className="h-3.5 w-3.5" />
                                      <span>Nömrə aç</span>
                                    </>
                                  )}
                                </button>
                              );
                            })}
                          </div>

                          <input
                            type={h.actionType === 'whatsapp' ? 'tel' : 'url'}
                            value={h.value}
                            onChange={(e) => updateHotspot(h.id, { value: e.target.value })}
                            placeholder={
                              h.actionType === 'whatsapp'
                                ? `WhatsApp nömrəsi (məs: ${defaultWhatsappDisplay})`
                                : 'https://instagram.com/...'
                            }
                            className="w-full rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] px-3 py-2 font-mono text-xs text-[#1A1413] outline-none focus:border-[#C81D11] focus:bg-white"
                          />

                          <input
                            type="text"
                            value={h.label || ''}
                            onChange={(e) => updateHotspot(h.id, { label: e.target.value })}
                            placeholder="Düymə adı (istəyə bağlı, məs: Sifariş et)"
                            className="w-full rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] px-3 py-1.5 text-xs text-[#1A1413] outline-none focus:border-[#C81D11] focus:bg-white"
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Banner Settings (shown in BOTH create and edit modes) */}
              <div className="space-y-3 rounded-xl border border-[#ECE4E2] bg-white p-4">
                <h3 className="text-sm font-bold text-[#1A1413]">Banner parametrləri</h3>

                {mediaType === 'image' && (
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-[#6B5F5D]">
                      Şəklin qalma müddəti (1–{MAX_VIDEO_DURATION_SEC} san)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max={MAX_VIDEO_DURATION_SEC}
                      step="1"
                      value={imageDuration}
                      onChange={(e) => setImageDuration(e.target.value)}
                      className="w-full rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] px-3 py-2 font-mono text-sm tabular-nums outline-none focus:border-[#C81D11] focus:bg-white"
                    />
                  </div>
                )}

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#6B5F5D]">
                    Döngü sayı (dəfə)
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={maxLoops}
                    onChange={(e) => setMaxLoops(e.target.value)}
                    placeholder="Boş = sınırsız"
                    className="w-full rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] px-3 py-2 font-mono text-sm tabular-nums outline-none focus:border-[#C81D11] focus:bg-white"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#6B5F5D]">
                    Bitmə tarixi və saatı
                  </label>
                  <input
                    type="datetime-local"
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                    className="w-full rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] px-3 py-2 font-mono text-xs outline-none focus:border-[#C81D11] focus:bg-white sm:text-sm"
                  />
                  <p className="text-[11px] text-[#8A7D7A]">Boş qoyulsa müddətsiz qalır.</p>
                </div>
              </div>

              {/* Live Trimming / Upload Progress */}
              {isBusy && (
                <div className="space-y-2 rounded-xl border border-[#C81D11]/30 bg-[#FDF2F1] p-3.5">
                  <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#C81D11]">
                    <span className="inline-flex items-center gap-1.5">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>
                        {processing === 'trimming-download'
                          ? `Video kəsilir... ${Math.round(progressRatio * 100)}%`
                          : statusText || 'Yadda saxlanılır...'}
                      </span>
                    </span>
                    {abortRef.current && (
                      <button
                        type="button"
                        onClick={handleCancelProcessing}
                        className="rounded px-2 py-0.5 text-[11px] font-bold text-[#1A1413] underline"
                      >
                        Dayandır
                      </button>
                    )}
                  </div>
                  {progressRatio > 0 && (
                    <div className="h-2 w-full overflow-hidden rounded-full bg-white">
                      <div
                        className="h-full bg-[#C81D11] transition-all duration-150"
                        style={{ width: `${Math.round(progressRatio * 100)}%` }}
                      />
                    </div>
                  )}
                </div>
              )}

              {statusText && !isBusy && (
                <p className="rounded-lg bg-[#FAF8F7] px-3 py-2 text-xs font-semibold text-[#1A1413]">
                  {statusText}
                </p>
              )}

              {errorText && (
                <p className="rounded-lg bg-[#FDF2F1] px-3 py-2 text-xs font-semibold text-[#C81D11]" role="alert">
                  {errorText}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#ECE4E2] bg-white px-4 py-3.5 sm:px-6">
          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            className="min-h-[44px] rounded-xl border border-[#E2D8D5] bg-white px-4 py-2.5 text-sm font-semibold text-[#6B5F5D] hover:bg-[#FAF8F7] disabled:opacity-40"
          >
            Ləğv et
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={handleSave}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#C81D11] px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#9E140B] disabled:opacity-60"
          >
            {isBusy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Gözləyin...</span>
              </>
            ) : mode === 'edit-hotspots' ? (
              <span>Yadda saxla</span>
            ) : needsTrim ? (
              <>
                <Scissors className="h-4 w-4" />
                <span>Kəs və bannerə əlavə et ({clipLength.toFixed(1)} san)</span>
              </>
            ) : (
              <span>Bannerə əlavə et</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
