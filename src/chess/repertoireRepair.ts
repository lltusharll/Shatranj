// Offline Opening Repertoire Repair analyzer.
// Separates harmful engine-confirmed deviation mistakes from playable alternative lines,
// and lets players accept/keep alternative variations without false "leak" alerts.

import {RepertoireMasteryEntry} from './drillsStorage';
import {POPULAR_OPENINGS, PopularOpening} from './openings';
import {SavedGame} from './types';

export interface RepertoireDeviation {
  ply: number;
  moveLabel: string;
  playedSan: string;
  expectedSan: string;
  gameDate: string;
  kind: 'mistake' | 'alternative';
  winProbLoss?: number;
  lineKey: string;
}

export interface RepertoireRepairItem {
  opening: PopularOpening;
  gamesPlayed: number;
  scorePct: number;
  deviationsCount: number;
  mistakeDeviationsCount: number;
  alternativeDeviationsCount: number;
  lastDeviation?: RepertoireDeviation;
  due: boolean;
  masteryLevel: 'new' | 'learning' | 'solid';
  priorityScore: number;
}

const ACCEPTED_ALT_KEY = 'shatranj_accepted_repertoire_v1';

export function loadAcceptedAlternatives(): string[] {
  try {
    const raw = localStorage.getItem(ACCEPTED_ALT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export function acceptAlternativeLine(lineKey: string): string[] {
  const cur = loadAcceptedAlternatives();
  if (cur.includes(lineKey)) return cur;
  const next = [...cur, lineKey].slice(-200);
  try {
    localStorage.setItem(ACCEPTED_ALT_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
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
 * Computes opening deviations while separating engine-confirmed mistakes from
 * playable alternative lines (and honoring user-accepted alternatives).
 */
export function buildRepertoireRepairList(
  savedGames: SavedGame[],
  mastery: Record<string, RepertoireMasteryEntry>,
  nowMs: number = Date.now(),
  limit = 4,
  acceptedAlternatives: string[] = []
): RepertoireRepairItem[] {
  const acceptedSet = new Set(acceptedAlternatives);
  const buckets = new Map<
    string,
    {
      opening: PopularOpening;
      games: number;
      scoreSum: number;
      scoredGames: number;
      mistakeCount: number;
      altCount: number;
      lastDeviation?: RepertoireDeviation;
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
      mistakeCount: 0,
      altCount: 0,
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
          const mover = i % 2 === 0 ? 'w' : 'b';
          if (mover === playerSide) {
            const lineKey = `${op.id}:${i}:${m.san}`;
            if (acceptedSet.has(lineKey)) break;

            const loss = m.winProbLoss ?? 0;
            const isHarmfulMistake =
              m.classification === 'blunder' ||
              m.classification === 'mistake' ||
              m.classification === 'miss' ||
              loss >= 8;
            const isPlayableAlt =
              !isHarmfulMistake &&
              (m.classification === 'best' ||
                m.classification === 'great' ||
                m.classification === 'brilliant' ||
                m.classification === 'excellent' ||
                m.classification === 'good' ||
                m.classification === 'book' ||
                m.classification === 'inaccuracy' ||
                m.classification === undefined);

            if (isHarmfulMistake) {
              entry.mistakeCount += 1;
              if (!entry.lastDeviation || entry.lastDeviation.kind === 'alternative') {
                entry.lastDeviation = {
                  ply: i,
                  moveLabel: formatPlyLabel(i),
                  playedSan: m.san,
                  expectedSan: tokens[i],
                  gameDate: game.date || '',
                  kind: 'mistake',
                  winProbLoss: loss > 0 ? Math.round(loss) : undefined,
                  lineKey,
                };
              }
            } else if (isPlayableAlt) {
              entry.altCount += 1;
              if (!entry.lastDeviation) {
                entry.lastDeviation = {
                  ply: i,
                  moveLabel: formatPlyLabel(i),
                  playedSan: m.san,
                  expectedSan: tokens[i],
                  gameDate: game.date || '',
                  kind: 'alternative',
                  winProbLoss: loss > 0 ? Math.round(loss) : undefined,
                  lineKey,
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
    // Only harmful engine mistakes drive high repair priority; playable alternatives are subtle info
    const priorityScore =
      b.mistakeCount * 50 + (due ? 20 : 0) + Math.max(0, 60 - scorePct) + Math.min(20, b.games * 4);
    items.push({
      opening: b.opening,
      gamesPlayed: b.games,
      scorePct,
      deviationsCount: b.mistakeCount,
      mistakeDeviationsCount: b.mistakeCount,
      alternativeDeviationsCount: b.altCount,
      lastDeviation: b.lastDeviation,
      due,
      masteryLevel,
      priorityScore,
    });
  }

  items.sort((a, b) => b.priorityScore - a.priorityScore);
  return items.slice(0, limit);
}
