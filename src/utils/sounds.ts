type SoundKind = 'click' | 'open' | 'success' | 'error' | 'delete';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioContextClass =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!audioCtx) {
    audioCtx = new AudioContextClass();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function playPanelSound(kind: SoundKind, enabled: boolean): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;

  const playTone = (
    freq: number,
    startOffset: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainPeak = 0.08
  ) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now + startOffset);
    gain.gain.setValueAtTime(0.0001, now + startOffset);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + startOffset + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + startOffset);
    osc.stop(now + startOffset + duration + 0.02);
  };

  switch (kind) {
    case 'click':
      playTone(620, 0, 0.06, 'triangle', 0.05);
      break;
    case 'open':
      playTone(440, 0, 0.09, 'sine', 0.06);
      playTone(660, 0.07, 0.14, 'sine', 0.065);
      break;
    case 'success':
      playTone(523.25, 0, 0.1, 'sine', 0.07);
      playTone(659.25, 0.08, 0.12, 'sine', 0.07);
      playTone(783.99, 0.16, 0.18, 'sine', 0.08);
      break;
    case 'delete':
      playTone(340, 0, 0.09, 'triangle', 0.065);
      playTone(230, 0.08, 0.14, 'triangle', 0.06);
      break;
    case 'error':
      playTone(220, 0, 0.12, 'sawtooth', 0.045);
      playTone(185, 0.11, 0.16, 'sawtooth', 0.04);
      break;
  }
}
