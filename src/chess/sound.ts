// Lightweight synthesized Web Audio API chess sound effects — zero external files, offline-ready.

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContextClass =
      window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
    if (!AudioContextClass) return null;
    try {
      audioCtx = new AudioContextClass();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export type SoundKind = 'move' | 'capture' | 'castle' | 'check' | 'promote' | 'end' | 'brilliant' | 'blunder' | 'puzzle-ok' | 'puzzle-fail';

export function playChessSound(kind: SoundKind, enabled = true): void {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;

  const now = ctx.currentTime;

  const tone = (
    freq: number,
    endFreq: number,
    duration: number,
    gainVal: number,
    type: OscillatorType = 'triangle',
    delay = 0
  ) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now + delay);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + delay + duration);
    }
    gain.gain.setValueAtTime(0.0001, now + delay);
    gain.gain.linearRampToValueAtTime(gainVal, now + delay + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + delay);
    osc.stop(now + delay + duration + 0.02);
  };

  switch (kind) {
    case 'move':
      tone(280, 120, 0.075, 0.16, 'triangle');
      tone(620, 260, 0.035, 0.06, 'sine');
      break;
    case 'capture':
      tone(220, 85, 0.1, 0.22, 'sawtooth');
      tone(520, 180, 0.055, 0.12, 'triangle');
      break;
    case 'castle':
      tone(260, 120, 0.07, 0.14, 'triangle', 0);
      tone(310, 140, 0.075, 0.15, 'triangle', 0.085);
      break;
    case 'check':
      tone(580, 440, 0.09, 0.13, 'sine', 0);
      tone(820, 620, 0.14, 0.1, 'triangle', 0.05);
      break;
    case 'promote':
      tone(440, 554, 0.09, 0.12, 'sine', 0);
      tone(659, 880, 0.16, 0.12, 'triangle', 0.07);
      break;
    case 'brilliant':
      tone(523, 523, 0.1, 0.1, 'sine', 0);
      tone(659, 659, 0.12, 0.1, 'sine', 0.07);
      tone(1046, 1046, 0.24, 0.11, 'triangle', 0.14);
      break;
    case 'blunder':
      tone(180, 110, 0.18, 0.14, 'sawtooth', 0);
      break;
    case 'end':
      tone(392, 392, 0.16, 0.11, 'triangle', 0);
      tone(523, 523, 0.24, 0.12, 'triangle', 0.12);
      break;
    case 'puzzle-ok':
      tone(523, 659, 0.1, 0.12, 'sine', 0);
      tone(784, 1046, 0.2, 0.12, 'triangle', 0.08);
      break;
    case 'puzzle-fail':
      tone(220, 165, 0.18, 0.14, 'triangle', 0);
      break;
  }
}
