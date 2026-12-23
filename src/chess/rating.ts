/**
 * Official Glicko-2 rating system implementation (Mark Glickman),
 * matching the rating mechanics used by Lichess.
 */

export interface RatingRecord {
  date: string;
  rating: number;
  delta: number;
  opponentRating: number;
  outcome: 1 | 0.5 | 0; // 1 = win, 0.5 = draw, 0 = loss
}

export interface PlayerRating {
  rating: number;
  rd: number; // Rating Deviation (provisional when > 110, matching Lichess)
  volatility: number;
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  peakRating: number;
  lastDelta?: number;
  history: RatingRecord[];
}

export const LOWEST_ENGINE_ELO = 700;

export const DEFAULT_PLAYER_RATING: PlayerRating = {
  rating: LOWEST_ENGINE_ELO,
  rd: 350,
  volatility: 0.06,
  gamesPlayed: 0,
  wins: 0,
  losses: 0,
  draws: 0,
  peakRating: LOWEST_ENGINE_ELO,
  history: [],
};

const SCALE = 173.7178;
const TAU = 0.5; // Lichess system constant tau
const EPSILON = 0.000001;

function g(phi: number): number {
  return 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));
}

function E(mu: number, muJ: number, phiJ: number): number {
  return 1 / (1 + Math.exp(-g(phiJ) * (mu - muJ)));
}

/**
 * Update a player's Glicko-2 rating after a single rated game against an opponent.
 * Outcome: 1 (win), 0.5 (draw), 0 (loss).
 */
export function updateGlicko2(
  current: PlayerRating,
  opponentRating: number,
  outcome: 1 | 0.5 | 0,
  opponentRd = 60
): PlayerRating {
  const mu = (current.rating - 1500) / SCALE;
  const phi = current.rd / SCALE;
  const sigma = current.volatility;

  const muJ = (opponentRating - 1500) / SCALE;
  const phiJ = opponentRd / SCALE;

  const gPhiJ = g(phiJ);
  const eVal = E(mu, muJ, phiJ);

  // Step 3: estimated variance v
  const v = 1 / (gPhiJ * gPhiJ * eVal * (1 - eVal));

  // Step 4: estimated improvement delta
  const delta = v * gPhiJ * (outcome - eVal);

  // Step 5: compute new volatility sigma' via Illinois iterative algorithm
  const a = Math.log(sigma * sigma);
  const f = (x: number) => {
    const ex = Math.exp(x);
    const d2 = delta * delta;
    const p2 = phi * phi;
    const num1 = ex * (d2 - p2 - v - ex);
    const den1 = 2 * Math.pow(p2 + v + ex, 2);
    return num1 / den1 - (x - a) / (TAU * TAU);
  };

  let A = a;
  let B: number;
  if (delta * delta > phi * phi + v) {
    B = Math.log(delta * delta - phi * phi - v);
  } else {
    let k = 1;
    while (f(a - k * TAU) < 0 && k < 50) k++;
    B = a - k * TAU;
  }

  let fA = f(A);
  let fB = f(B);
  let iter = 0;
  while (Math.abs(B - A) > EPSILON && iter < 60) {
    iter++;
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) {
      A = B;
      fA = fB;
    } else {
      fA = fA / 2;
    }
    B = C;
    fB = fC;
  }

  const newSigma = Math.exp(A / 2);

  // Step 6: update phi to pre-rating period value
  const phiStar = Math.sqrt(phi * phi + newSigma * newSigma);

  // Step 7: new phi and mu
  const newPhi = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const newMu = mu + newPhi * newPhi * gPhiJ * (outcome - eVal);

  // Step 8: convert back to Lichess scale
  const newRating = Math.round(Math.max(400, Math.min(3200, newMu * SCALE + 1500)));
  const newRd = Math.round(Math.max(45, Math.min(350, newPhi * SCALE)) * 10) / 10;
  const ratingDelta = newRating - current.rating;

  const record: RatingRecord = {
    date: new Date().toISOString().slice(0, 10),
    rating: newRating,
    delta: ratingDelta,
    opponentRating,
    outcome,
  };

  return {
    rating: newRating,
    rd: newRd,
    volatility: Number(newSigma.toFixed(6)),
    gamesPlayed: current.gamesPlayed + 1,
    wins: current.wins + (outcome === 1 ? 1 : 0),
    losses: current.losses + (outcome === 0 ? 1 : 0),
    draws: current.draws + (outcome === 0.5 ? 1 : 0),
    peakRating: Math.max(current.peakRating, newRating),
    lastDelta: ratingDelta,
    history: [record, ...current.history].slice(0, 25),
  };
}

/**
 * Format rating with Lichess-style provisional `?` when RD > 110.
 */
export function formatLichessRating(r: PlayerRating): string {
  return `${r.rating}${r.rd > 110 ? '?' : ''}`;
}

/**
 * Compute dynamic Stockfish target Elo from the player's current rating.
 */
export function getAdaptiveEngineElo(playerRating: number): number {
  return Math.max(700, Math.min(2800, Math.round(playerRating / 50) * 50));
}
