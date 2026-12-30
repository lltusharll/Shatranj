import {describe, expect, it} from 'vitest';
import {
  DEFAULT_PLAYER_RATING,
  formatLichessRating,
  updateGlicko2,
} from './rating';

describe('Glicko-2 rating system', () => {
  it('increases rating on win and records positive delta', () => {
    const next = updateGlicko2(DEFAULT_PLAYER_RATING, 1000, 1);
    expect(next.rating).toBeGreaterThan(DEFAULT_PLAYER_RATING.rating);
    expect(next.lastDelta).toBeGreaterThan(0);
    expect(next.gamesPlayed).toBe(1);
    expect(next.wins).toBe(1);
    expect(next.peakRating).toBe(next.rating);
    expect(next.history).toHaveLength(1);
  });

  it('decreases rating on loss and lowers RD', () => {
    const base = {...DEFAULT_PLAYER_RATING, rating: 1400, peakRating: 1400};
    const next = updateGlicko2(base, 1300, 0);
    expect(next.rating).toBeLessThan(base.rating);
    expect(next.lastDelta).toBeLessThan(0);
    expect(next.rd).toBeLessThan(base.rd);
    expect(next.losses).toBe(1);
    expect(next.peakRating).toBe(1400);
  });

  it('moves rating upward when drawing a much stronger opponent', () => {
    const base = {...DEFAULT_PLAYER_RATING, rating: 1000, peakRating: 1000};
    const next = updateGlicko2(base, 1800, 0.5);
    expect(next.rating).toBeGreaterThan(1000);
    expect(next.draws).toBe(1);
  });

  it('marks provisional rating when RD > 110', () => {
    expect(formatLichessRating({...DEFAULT_PLAYER_RATING, rating: 1250, rd: 180})).toBe('1250?');
    expect(formatLichessRating({...DEFAULT_PLAYER_RATING, rating: 1250, rd: 85})).toBe('1250');
  });

  it('caps history length at 25 entries', () => {
    let cur = DEFAULT_PLAYER_RATING;
    for (let i = 0; i < 30; i++) {
      cur = updateGlicko2(cur, cur.rating, i % 2 === 0 ? 1 : 0);
    }
    expect(cur.history).toHaveLength(25);
    expect(cur.gamesPlayed).toBe(30);
  });
});
