// Reusable full-game analysis coverage validator.
// Always compares classified player moves against the FULL expected player move count
// of the complete game (never just the subset present in `analyzedMoves`).

import {SavedGame} from './types';

export interface AnalysisCoverage {
  expectedTotalPlies: number;
  expectedPlayerMoves: number;
  classifiedPlayerMoves: number;
  coveragePct: number;
  isComplete: boolean;
}

/**
 * Counts plies in a PGN string cleanly without throwing on malformed headers/comments.
 */
export function countPliesFromPgn(pgn?: string): number {
  if (!pgn || !pgn.trim()) return 0;
  // Strip PGN tag headers [...], comments {...}, variations (...), and NAGs $N
  let body = pgn
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/\$\d+/g, ' ');
  // Strip nested parenthetical variations up to 3 levels safely
  for (let i = 0; i < 3; i += 1) {
    body = body.replace(/\([^()]*\)/g, ' ');
  }
  const tokens = body
    .split(/\s+/)
    .filter((t) => t && !/^\d+\.+$/.test(t) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t));
  return tokens.length;
}

export function expectedPlayerMoveCount(totalPlies: number, playerColor: 'w' | 'b'): number {
  if (totalPlies <= 0) return 0;
  return playerColor === 'w' ? Math.ceil(totalPlies / 2) : Math.floor(totalPlies / 2);
}

/**
 * Evaluates whether a game has complete move-by-move analysis coverage for the player's side.
 * Default threshold is 85% of the complete game's expected player moves.
 */
export function computeAnalysisCoverage(
  game: SavedGame,
  minCoveragePct = 85
): AnalysisCoverage {
  const playerColor = game.playerColor ?? 'w';
  const moves = game.analyzedMoves ?? [];
  const pgnPlies = countPliesFromPgn(game.pgn);
  const declaredPlies = typeof game.moveCount === 'number' && game.moveCount > 0 ? game.moveCount : 0;
  const expectedTotalPlies = Math.max(declaredPlies, pgnPlies, moves.length);
  const expectedPlayerMoves = expectedPlayerMoveCount(expectedTotalPlies, playerColor);

  if (expectedPlayerMoves <= 0 || moves.length === 0) {
    return {
      expectedTotalPlies,
      expectedPlayerMoves,
      classifiedPlayerMoves: 0,
      coveragePct: 0,
      isComplete: false,
    };
  }

  const classifiedPlayerMoves = moves.filter(
    (m) => m.color === playerColor && Boolean(m.classification)
  ).length;
  const coveragePct = Math.min(100, Math.round((classifiedPlayerMoves / expectedPlayerMoves) * 100));

  return {
    expectedTotalPlies,
    expectedPlayerMoves,
    classifiedPlayerMoves,
    coveragePct,
    isComplete: classifiedPlayerMoves > 0 && coveragePct >= minCoveragePct,
  };
}
