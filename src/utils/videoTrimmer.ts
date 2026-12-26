import { MAX_VIDEO_DURATION_SEC } from '../constants';

export interface TrimVideoOptions {
  file: File;
  startSec: number;
  endSec: number;
  onProgress?: (ratio: number) => void;
  signal?: AbortSignal;
}

export interface TrimVideoResult {
  file: File;
  blob: Blob;
  duration: number;
  mimeType: string;
}

function pickSupportedRecorderMime(): { mimeType: string; ext: string } | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates: { mimeType: string; ext: string }[] = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
    { mimeType: 'video/mp4', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
  ];
  for (const candidate of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
        return candidate;
      }
    } catch {
      // ignore unsupported checks
    }
  }
  return { mimeType: '', ext: 'webm' };
}

function buildTrimmedFileName(originalName: string, ext: string): string {
  const base = originalName.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 48);
  return `${base || 'video'}-trimmed.${ext}`;
}

export function isVideoTrimmingSupported(): boolean {
  return (
    typeof document !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    typeof HTMLCanvasElement !== 'undefined' &&
    typeof HTMLCanvasElement.prototype.captureStream === 'function'
  );
}

/**
 * Cuts a video file to [startSec, endSec] (max 20s) in the browser using
 * HTMLVideoElement + Canvas + Web Audio + MediaRecorder.
 * Preserves the video's original aspect ratio and caps resolution at 1280px
 * so exported clips stay fast to upload and smooth on mobile.
 */
export async function trimVideoSegment({
  file,
  startSec,
  endSec,
  onProgress,
  signal,
}: TrimVideoOptions): Promise<TrimVideoResult> {
  if (!isVideoTrimmingSupported()) {
    throw new Error('Bu brauzer videonu kəsməyi dəstəkləmir. Zəhmət olmasa Chrome və ya müasir brauzer istifadə edin.');
  }

  const recorderFormat = pickSupportedRecorderMime();
  if (!recorderFormat) {
    throw new Error('Bu brauzerdə video formatı dəstəklənmir.');
  }

  const safeStart = Math.max(0, startSec);
  const clampedEnd = Math.min(endSec, safeStart + MAX_VIDEO_DURATION_SEC);
  const targetDuration = Math.max(0.5, clampedEnd - safeStart);

  const tempUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.src = tempUrl;
  video.playsInline = true;
  video.preload = 'auto';
  video.crossOrigin = 'anonymous';
  // Must NOT be muted at element level if we route audio through AudioContext,
  // because AudioContext takes over speaker output (silent to user during export).
  video.muted = false;
  video.volume = 1;

  let audioCtx: AudioContext | null = null;
  let recorder: MediaRecorder | null = null;
  let canvasStream: MediaStream | null = null;
  let combinedStream: MediaStream | null = null;
  let rafId = 0;
  let intervalId = 0;
  let finished = false;

  const cleanup = () => {
    if (rafId) window.cancelAnimationFrame(rafId);
    if (intervalId) window.clearInterval(intervalId);
    try {
      video.pause();
      video.src = '';
      video.load();
    } catch {
      // ignore
    }
    if (combinedStream) {
      combinedStream.getTracks().forEach((t) => t.stop());
    }
    if (canvasStream) {
      canvasStream.getTracks().forEach((t) => t.stop());
    }
    if (audioCtx) {
      audioCtx.close().catch(() => {});
    }
    URL.revokeObjectURL(tempUrl);
  };

  try {
    await new Promise<void>((resolve, reject) => {
      const onLoaded = () => {
        video.removeEventListener('loadedmetadata', onLoaded);
        video.removeEventListener('error', onError);
        resolve();
      };
      const onError = () => {
        video.removeEventListener('loadedmetadata', onLoaded);
        video.removeEventListener('error', onError);
        reject(new Error('Videonu oxumaq mümkün olmadı. Başqa format sınayın (MP4/MOV/WebM).'));
      };
      video.addEventListener('loadedmetadata', onLoaded);
      video.addEventListener('error', onError);
    });

    if (signal?.aborted) {
      throw new DOMException('Ləğv edildi.', 'AbortError');
    }

    const nativeDuration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : clampedEnd;
    const effectiveEnd = Math.min(clampedEnd, nativeDuration);
    const effectiveStart = Math.min(safeStart, Math.max(0, effectiveEnd - 0.5));
    const effectiveDuration = Math.max(0.5, effectiveEnd - effectiveStart);

    // If the original video already fits in <= 20s and wasn't trimmed, keep original file untouched!
    if (
      nativeDuration <= MAX_VIDEO_DURATION_SEC + 0.25 &&
      effectiveStart <= 0.15 &&
      effectiveEnd >= nativeDuration - 0.15
    ) {
      onProgress?.(1);
      cleanup();
      return {
        file,
        blob: file,
        duration: Number(Math.min(MAX_VIDEO_DURATION_SEC, nativeDuration).toFixed(1)),
        mimeType: file.type || 'video/mp4',
      };
    }

    const srcWidth = video.videoWidth || 1280;
    const srcHeight = video.videoHeight || 720;
    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(srcWidth, srcHeight));
    const outWidth = Math.max(2, Math.round((srcWidth * scale) / 2) * 2);
    const outHeight = Math.max(2, Math.round((srcHeight * scale) / 2) * 2);

    const canvas = document.createElement('canvas');
    canvas.width = outWidth;
    canvas.height = outHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Video kəsmə sahəsi yaradıla bilmədi.');
    }

    // Seek to exact trim start and wait for first frame ready
    await new Promise<void>((resolve, reject) => {
      const onSeeked = () => {
        video.removeEventListener('seeked', onSeeked);
        video.removeEventListener('error', onErr);
        resolve();
      };
      const onErr = () => {
        video.removeEventListener('seeked', onSeeked);
        video.removeEventListener('error', onErr);
        reject(new Error('Videonun başlanğıc nöqtəsinə keçmək olmadı.'));
      };
      video.addEventListener('seeked', onSeeked);
      video.addEventListener('error', onErr);
      video.currentTime = effectiveStart;
    });

    ctx.drawImage(video, 0, 0, outWidth, outHeight);

    canvasStream = canvas.captureStream(30);
    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

    // Attach audio cleanly without playing loud audio to the user's speakers
    try {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        audioCtx = new AudioCtx();
        const source = audioCtx.createMediaElementSource(video);
        const destination = audioCtx.createMediaStreamDestination();
        source.connect(destination);
        // Do NOT connect destination to audioCtx.destination so export stays silent
        destination.stream.getAudioTracks().forEach((t) => tracks.push(t));
      } else {
        video.muted = true;
      }
    } catch {
      video.muted = true;
    }

    combinedStream = new MediaStream(tracks);

    const recorderOptions: MediaRecorderOptions = {
      videoBitsPerSecond: 2_800_000,
    };
    if (recorderFormat.mimeType) {
      recorderOptions.mimeType = recorderFormat.mimeType;
    }

    recorder = new MediaRecorder(combinedStream, recorderOptions);
    const chunks: BlobPart[] = [];

    const blobPromise = new Promise<Blob>((resolve, reject) => {
      if (!recorder) {
        reject(new Error('Video qeydi başladılmadı.'));
        return;
      }
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onerror = () => {
        reject(new Error('Videonu kəsərkən xəta baş verdi.'));
      };
      recorder.onstop = () => {
        const finalType = recorder?.mimeType || recorderFormat.mimeType || 'video/webm';
        resolve(new Blob(chunks, { type: finalType }));
      };
    });

    const stopRecording = () => {
      if (finished) return;
      finished = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (intervalId) window.clearInterval(intervalId);
      try {
        video.pause();
      } catch {
        // ignore
      }
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // ignore
        }
      }
    };

    const onAbort = () => {
      stopRecording();
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    const pumpFrame = () => {
      if (finished) return;
      if (signal?.aborted) {
        stopRecording();
        return;
      }
      ctx.drawImage(video, 0, 0, outWidth, outHeight);
      const elapsed = Math.max(0, video.currentTime - effectiveStart);
      onProgress?.(Math.min(0.99, elapsed / effectiveDuration));

      if (video.currentTime >= effectiveEnd - 0.03 || video.ended) {
        stopRecording();
        return;
      }
      rafId = window.requestAnimationFrame(pumpFrame);
    };

    recorder.start(100);
    if (audioCtx && audioCtx.state === 'suspended') {
      await audioCtx.resume().catch(() => {});
    }
    await video.play();
    rafId = window.requestAnimationFrame(pumpFrame);

    // Backup safety interval in case the tab is briefly throttled
    intervalId = window.setInterval(() => {
      if (finished) return;
      if (video.currentTime >= effectiveEnd - 0.03 || video.ended) {
        stopRecording();
      }
    }, 150);

    // Hard timeout safety (duration + 6s buffer)
    const hardTimeout = window.setTimeout(() => {
      stopRecording();
    }, (effectiveDuration + 6) * 1000);

    const blob = await blobPromise;
    window.clearTimeout(hardTimeout);
    signal?.removeEventListener('abort', onAbort);

    if (signal?.aborted) {
      throw new DOMException('Ləğv edildi.', 'AbortError');
    }

    if (blob.size === 0) {
      throw new Error('Kəsilmiş video boş alındı. Zəhmət olmasa yenidən sınayın.');
    }

    const finalMime = blob.type || recorderFormat.mimeType || 'video/webm';
    const ext = finalMime.includes('mp4') ? 'mp4' : 'webm';
    const outFile = new File([blob], buildTrimmedFileName(file.name, ext), {
      type: finalMime,
    });

    onProgress?.(1);
    return {
      file: outFile,
      blob,
      duration: Number(Math.min(MAX_VIDEO_DURATION_SEC, Math.max(0.5, targetDuration)).toFixed(1)),
      mimeType: finalMime,
    };
  } finally {
    cleanup();
  }
}
