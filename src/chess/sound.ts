// Lightweight synthesized Web Audio API chess sound effects — zero external files, offline-ready.
import {triggerHaptic} from './haptics';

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

export type SoundKind = 'move' | 'capture' | 'castle' | 'check' | 'promote' | 'end' | 'brilliant' | 'blunder' | 'puzzle-ok' | 'puzzle-fail' | 'low-time';

export function playChessSound(kind: SoundKind, enabled = true): void {
  if (!enabled) return;
  triggerHaptic(kind, true);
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
      // Crisp, dry wooden tap without low-end rumble or buzzing
      tone(520, 340, 0.042, 0.11, 'sine');
      tone(980, 620, 0.018, 0.04, 'sine');
      break;
    case 'capture':
      tone(440, 260, 0.055, 0.14, 'triangle');
      tone(860, 480, 0.028, 0.06, 'sine');
      break;
    case 'castle':
      tone(500, 340, 0.04, 0.1, 'sine', 0);
      tone(560, 370, 0.042, 0.1, 'sine', 0.075);
      break;
    case 'check':
      tone(660, 520, 0.075, 0.1, 'sine', 0);
      tone(880, 680, 0.1, 0.075, 'sine', 0.045);
      break;
    case 'promote':
      tone(494, 622, 0.075, 0.1, 'sine', 0);
      tone(740, 988, 0.13, 0.1, 'sine', 0.065);
      break;
    case 'brilliant':
      tone(523, 523, 0.09, 0.09, 'sine', 0);
      tone(659, 659, 0.11, 0.09, 'sine', 0.07);
      tone(1046, 1046, 0.2, 0.09, 'sine', 0.13);
      break;
    case 'blunder':
      tone(320, 220, 0.12, 0.09, 'triangle', 0);
      break;
    case 'end':
      tone(440, 440, 0.14, 0.09, 'sine', 0);
      tone(554, 554, 0.22, 0.1, 'sine', 0.11);
      break;
    case 'puzzle-ok':
      tone(523, 659, 0.09, 0.1, 'sine', 0);
      tone(784, 1046, 0.18, 0.1, 'sine', 0.07);
      break;
    case 'puzzle-fail':
      tone(330, 250, 0.12, 0.09, 'triangle', 0);
      break;
    case 'low-time':
      tone(880, 620, 0.025, 0.055, 'sine', 0);
      break;
  }
}
