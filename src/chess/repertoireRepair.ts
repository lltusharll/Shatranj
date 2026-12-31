// Offline Opening Repertoire Repair analyzer.
// Compares saved/reviewed games against Shatranj's opening library to pinpoint
// first move deviations, win-rate leaks, and spaced-repetition repair priority.

import {RepertoireMasteryEntry} from './drillsStorage';
import {POPULAR_OPENINGS, PopularOpening} from './openings';
import {SavedGame} from './types';

export interface RepertoireRepairItem {
  opening: PopularOpening;
  gamesPlayed: number;
  scorePct: number;
  deviationsCount: number;
  lastDeviation?: {
    ply: number;
    moveLabel: string;
    playedSan: string;
    expectedSan: string;
    gameDate: string;
    winProbLoss?: number;
  };
  due: boolean;
  masteryLevel: 'new' | 'learning' | 'solid';
  priorityScore: number;
}

const OPENING_TOKENS = new Map<string, string[]>(
  POPULAR_OPENINGS.map((op) => [op.id, op.moves.trim().split(/\s+/).filter(Boolean)])
);

function formatPlyLabel(plyZeroBased: number): string {
  const num = Math.floor(plyZeroBased / 2) + 1;
  return plyZeroBased % 2 === 0 ? `${num}.` : `${num}...`;
}

function getPlayerScore(game: SavedGame): number | null {
  if (game.result === '1/2-1/2') return 0.5;
  if (game.result !== '1-0' && game.result !== '0-1') return null;
  const side = game.playerColor ?? 'w';
  return (game.result === '1-0' && side === 'w') || (game.result === '0-1' && side === 'b') ? 1 : 0;
}

function matchOpeningForGame(game: SavedGame): PopularOpening | null {
  // Prefer longest shared opening prefix (>= 4 plies) from analyzedMoves so deep deviations are caught
  if (game.analyzedMoves && game.analyzedMoves.length >= 4) {
    const sans = game.analyzedMoves.slice(0, 12).map((m) => m.san);
    let best: {op: PopularOpening; len: number; totalLen: number} | null = null;
    for (const op of POPULAR_OPENINGS) {
      const toks = OPENING_TOKENS.get(op.id) ?? [];
      let len = 0;
      while (len < sans.length && len < toks.length && sans[len] === toks[len]) {
        len += 1;
      }
      if (
        len >= 4 &&
        (!best || len > best.len || (len === best.len && toks.length > best.totalLen))
      ) {
        best = {op, len, totalLen: toks.length};
      }
    }
    if (best) return best.op;
  }

  const name = game.openingName?.trim().toLowerCase();
  if (name) {
    const exact = POPULAR_OPENINGS.find((op) => op.name.toLowerCase() === name);
    if (exact) return exact;
    const prefix = POPULAR_OPENINGS.find(
      (op) => name.includes(op.name.toLowerCase()) || op.name.toLowerCase().includes(name)
    );
    if (prefix) return prefix;
  }
  return null;
}

/**
 * Computes real opening deviations and spaced-repetition repair queue from saved games.
 */
export function buildRepertoireRepairList(
  savedGames: SavedGame[],
  mastery: Record<string, RepertoireMasteryEntry>,
  nowMs: number = Date.now(),
  limit = 4
): RepertoireRepairItem[] {
  const buckets = new Map<
    string,
    {
      opening: PopularOpening;
      games: number;
      scoreSum: number;
      scoredGames: number;
      deviationsCount: number;
      lastDeviation?: RepertoireRepairItem['lastDeviation'];
    }
  >();

  const sorted = [...savedGames].sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  for (const game of sorted) {
    const op = matchOpeningForGame(game);
    if (!op) continue;
    const entry = buckets.get(op.id) ?? {
      opening: op,
      games: 0,
      scoreSum: 0,
      scoredGames: 0,
      deviationsCount: 0,
    };
    entry.games += 1;
    const s = getPlayerScore(game);
    if (s !== null) {
      entry.scoreSum += s;
      entry.scoredGames += 1;
    }

    const tokens = OPENING_TOKENS.get(op.id) ?? [];
    const moves = game.analyzedMoves ?? [];
    const playerSide = game.playerColor ?? 'w';
    if (tokens.length > 0 && moves.length > 0) {
      const maxCheck = Math.min(tokens.length, moves.length, 14);
      for (let i = 0; i < maxCheck; i += 1) {
        const m = moves[i];
        if (m.san !== tokens[i]) {
          // Only count as player's repairable deviation if it was the player's move
          const mover = i % 2 === 0 ? 'w' : 'b';
          if (mover === playerSide) {
            const loss = m.winProbLoss ?? 0;
            const isBad =
              loss >= 4 ||
              m.classification === 'inaccuracy' ||
              m.classification === 'mistake' ||
              m.classification === 'blunder' ||
              m.classification === 'miss';
            if (isBad) {
              entry.deviationsCount += 1;
              if (!entry.lastDeviation) {
                entry.lastDeviation = {
                  ply: i,
                  moveLabel: formatPlyLabel(i),
                  playedSan: m.san,
                  expectedSan: tokens[i],
                  gameDate: game.date || '',
                  winProbLoss: loss > 0 ? Math.round(loss) : undefined,
                };
              }
            }
          }
          break;
        }
      }
    }

    buckets.set(op.id, entry);
  }

  const items: RepertoireRepairItem[] = [];
  for (const b of buckets.values()) {
    const scorePct = b.scoredGames > 0 ? Math.round((b.scoreSum / b.scoredGames) * 100) : 50;
    const m = mastery[b.opening.id];
    const due = !m || new Date(m.nextDueAt).getTime() <= nowMs;
    const masteryLevel: RepertoireRepairItem['masteryLevel'] =
      !m || m.attempts === 0 ? 'new' : m.intervalDays >= 7 && m.perfectRuns >= 2 ? 'solid' : 'learning';
    const priorityScore =
      b.deviationsCount * 40 + (due ? 25 : 0) + Math.max(0, 60 - scorePct) + Math.min(20, b.games * 4);
    items.push({
      opening: b.opening,
      gamesPlayed: b.games,
      scorePct,
      deviationsCount: b.deviationsCount,
      lastDeviation: b.lastDeviation,
      due,
      masteryLevel,
      priorityScore,
    });
  }

  items.sort((a, b) => b.priorityScore - a.priorityScore);
  return items.slice(0, limit);
}
