import {Chess} from 'chess.js';
import {describe, expect, it} from 'vitest';
import {
  evalToBarPercent,
  evalToNumericCp,
  formatEval,
  getMaterialCount,
  isPieceSacrifice,
  winProbFor,
  winProbWhite,
} from './classifier';

describe('eval classifier helpers', () => {
  it('converts cp and mate scores to ordered numeric values', () => {
    expect(evalToNumericCp({cp: 150, mate: null})).toBe(150);
    expect(evalToNumericCp({cp: -220, mate: null})).toBe(-220);
    expect(evalToNumericCp({cp: null, mate: 1})).toBeGreaterThan(
      evalToNumericCp({cp: null, mate: 5})
    );
    expect(evalToNumericCp({cp: null, mate: -1})).toBeLessThan(
      evalToNumericCp({cp: null, mate: -4})
    );
  });

  it('formats centipawn and mate scores cleanly', () => {
    expect(formatEval({cp: 0, mate: null})).toBe('0.0');
    expect(formatEval({cp: 145, mate: null})).toBe('+1.4');
    expect(formatEval({cp: -80, mate: null})).toBe('-0.8');
    expect(formatEval({cp: null, mate: 3})).toBe('M3');
    expect(formatEval({cp: null, mate: -2})).toBe('-M2');
    expect(formatEval({cp: 1, mate: 0})).toBe('1-0');
    expect(formatEval({cp: -1, mate: 0})).toBe('0-1');
  });

  it('computes symmetric win probabilities and clamps eval bar', () => {
    expect(winProbWhite({cp: 0, mate: null})).toBeCloseTo(50, 2);
    expect(winProbFor({cp: 300, mate: null}, 'w')).toBeGreaterThan(70);
    expect(
      winProbFor({cp: 300, mate: null}, 'w') + winProbFor({cp: 300, mate: null}, 'b')
    ).toBeCloseTo(100, 4);
    expect(evalToBarPercent({cp: null, mate: 2})).toBe(96);
    expect(evalToBarPercent({cp: null, mate: -2})).toBe(4);
    expect(evalToBarPercent({cp: 1, mate: 0})).toBe(100);
  });

  it('counts starting material accurately', () => {
    const start = new Chess();
    expect(getMaterialCount(start, 'w')).toBe(39);
    expect(getMaterialCount(start, 'b')).toBe(39);
  });

  it('detects a knight sacrifice on f7', () => {
    // Italian-like setup where White knight can take f7 undefended by other pieces (only king defends)
    const fen = 'r1bqk2r/pppp1ppp/2n2n2/2b1p1N1/2B1P3/8/PPPP1PPP/RNBQK2R w KQkq - 4 4';
    expect(isPieceSacrifice(fen, 'g5f7')).toBe(true);
    // Quiet pawn move is not a sacrifice
    expect(isPieceSacrifice(fen, 'd2d3')).toBe(false);
  });
});
