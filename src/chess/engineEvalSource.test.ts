import {describe, expect, it} from 'vitest';
import {shouldUseCloudEval} from './engine';
import {DEFAULT_SETTINGS} from './types';

describe('engine eval source selection', () => {
  it('defaults to offline-first local Stockfish instead of silently calling Lichess Cloud', () => {
    expect(DEFAULT_SETTINGS.evalSource).toBe('local');
    expect(shouldUseCloudEval(DEFAULT_SETTINGS, true, true)).toBe(false);
  });

  it('uses Lichess Cloud Eval only when explicitly enabled, allowed, and online', () => {
    expect(shouldUseCloudEval({backend: 'auto', evalSource: 'cloud-first'}, true, true)).toBe(true);
    expect(shouldUseCloudEval({backend: 'full-stockfish', evalSource: 'cloud-first'}, true, true)).toBe(true);
    expect(shouldUseCloudEval({backend: 'local-stockfish', evalSource: 'cloud-first'}, true, true)).toBe(true);
    expect(shouldUseCloudEval({backend: 'auto', evalSource: 'cloud-first'}, true, false)).toBe(false);
    expect(shouldUseCloudEval({backend: 'auto', evalSource: 'cloud-first'}, false, true)).toBe(false);
  });

  it('never uses Lichess Cloud Eval when user chooses local only', () => {
    expect(shouldUseCloudEval({backend: 'auto', evalSource: 'local'}, true, true)).toBe(false);
    expect(shouldUseCloudEval({backend: 'full-stockfish', evalSource: 'local'}, true, true)).toBe(false);
    expect(shouldUseCloudEval({backend: 'builtin', evalSource: 'local'}, true, true)).toBe(false);
  });

  it('preserves legacy auto behavior only when evalSource is unset', () => {
    expect(shouldUseCloudEval({backend: 'auto'}, true, true)).toBe(true);
    expect(shouldUseCloudEval({backend: 'local-stockfish'}, true, true)).toBe(false);
  });
});
