// Lightweight haptic feedback helper for Android WebView / mobile browsers.
// Uses the standard Vibration API with safe guards so desktop and iOS silently no-op.

export type HapticKind =
  | 'move'
  | 'capture'
  | 'castle'
  | 'check'
  | 'promote'
  | 'end'
  | 'brilliant'
  | 'blunder'
  | 'puzzle-ok'
  | 'puzzle-fail'
  | 'low-time';

const PATTERNS: Record<HapticKind, number | number[]> = {
  move: 8,
  capture: 16,
  castle: [10, 35, 10],
  check: [14, 40, 22],
  promote: [12, 30, 18],
  brilliant: [12, 30, 12, 30, 24],
  blunder: [30, 40, 30],
  end: [20, 45, 35],
  'puzzle-ok': [10, 30, 18],
  'puzzle-fail': [28, 36, 28],
  'low-time': 6,
};

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function triggerHaptic(kind: HapticKind, enabled = true): void {
  if (!enabled) return;
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  if (prefersReducedMotion()) return;
  try {
    navigator.vibrate(PATTERNS[kind]);
  } catch {
    // Ignore blocked or unsupported vibration calls
  }
}
