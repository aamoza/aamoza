// Subtle synthesized Web Audio API feedback tones (zero external assets)

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx) {
    try {
      sharedCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => {
      // Autoplay policies may keep context suspended until user gesture
    });
  }
  return sharedCtx;
}

function playTone(
  startFreq: number,
  endFreq: number,
  durationSec: number,
  delaySec = 0,
  gainPeak = 0.06
): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, now);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + durationSec);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  } catch {
    // Gracefully ignore audio errors in restricted environments
  }
}

export function playConnectSound(): void {
  playTone(440, 523.25, 0.14, 0, 0.055);
  playTone(587.33, 659.25, 0.18, 0.1, 0.065);
}

export function playDisconnectSound(): void {
  playTone(523.25, 392.0, 0.16, 0, 0.05);
  playTone(349.23, 293.66, 0.18, 0.09, 0.045);
}

export function playErrorSound(): void {
  playTone(260, 210, 0.12, 0, 0.055);
  playTone(220, 175, 0.14, 0.14, 0.055);
}
