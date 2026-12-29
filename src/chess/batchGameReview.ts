import {Chess} from 'chess.js';
import {classifyMove, computeGameSummary} from './classifier';
import {sharedEngine} from './engine';
import {fetchChessComGames, fetchLichessGames} from './importer';
import {detectOpening} from './openings';
import {
  buildReviewCacheKey,
  CachedGameReview,
  deleteCachedReview,
  loadAllCachedReviews,
  loadCachedReview,
  saveCachedReview,
} from './reviewCache';
import {AnalyzedMove, EngineSettings, GameSummaryStats, SavedGame} from './types';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export interface OnlineSyncResult {
  mergedGames: SavedGame[];
  importedGames: SavedGame[];
  newlyAddedGames: SavedGame[];
  addedCount: number;
  removedCount: number;
  chessComCount: number;
  lichessCount: number;
  errors: string[];
}

function buildGameFingerprint(g: SavedGame): string {
  const movesOnly = (g.pgn || '')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return `${g.source}:${g.date}:${movesOnly.slice(0, 120)}`;
}

/**
 * Fetches up to `maxPerPlatform` (default 100) recent games from Chess.com and Lichess.
 * For each platform that succeeds, keeps ONLY that latest window (forgetting older online games
 * and pruning their cached reviews). Already-received games keep their existing summary and are
 * NOT returned in `newlyAddedGames` so Sync & Review never reruns on them.
 */
export async function syncRecentOnlineGames(params: {
  chessComUsername?: string;
  lichessUsername?: string;
  maxPerPlatform?: number;
  existingGames: SavedGame[];
}): Promise<OnlineSyncResult> {
  const max = Math.max(1, Math.min(100, params.maxPerPlatform ?? 100));
  const ccUser = params.chessComUsername?.trim().replace(/^@+/, '') ?? '';
  const liUser = params.lichessUsername?.trim().replace(/^@+/, '') ?? '';

  if (!ccUser && !liUser) {
    return {
      mergedGames: params.existingGames,
      importedGames: [],
      newlyAddedGames: [],
      addedCount: 0,
      removedCount: 0,
      chessComCount: 0,
      lichessCount: 0,
      errors: ['Link or enter a Chess.com or Lichess username first.'],
    };
  }

  const errors: string[] = [];
  let ccGames: SavedGame[] = [];
  let liGames: SavedGame[] = [];
  let ccOk = false;
  let liOk = false;

  const tasks: Array<Promise<void>> = [];
  if (ccUser) {
    tasks.push(
      fetchChessComGames(ccUser, max)
        .then((list) => {
          ccGames = list.slice(0, max);
          ccOk = true;
        })
        .catch((err) => {
          errors.push(err instanceof Error ? err.message : 'Chess.com fetch failed.');
        })
    );
  }
  if (liUser) {
    tasks.push(
      fetchLichessGames(liUser, max)
        .then((list) => {
          liGames = list.slice(0, max);
          liOk = true;
        })
        .catch((err) => {
          errors.push(err instanceof Error ? err.message : 'Lichess fetch failed.');
        })
    );
  }

  await Promise.all(tasks);

  const existingById = new Map<string, SavedGame>();
  const existingByFp = new Map<string, SavedGame>();
  for (const g of params.existingGames) {
    existingById.set(g.id, g);
    existingByFp.set(buildGameFingerprint(g), g);
  }

  const reconcilePlatformWindow = (fetched: SavedGame[]) => {
    const windowGames: SavedGame[] = [];
    const added: SavedGame[] = [];
    const seenIds = new Set<string>();
    const seenFps = new Set<string>();

    for (const g of fetched) {
      const fp = buildGameFingerprint(g);
      if (seenIds.has(g.id) || seenFps.has(fp)) continue;
      const existing = existingById.get(g.id) ?? existingByFp.get(fp);
      if (existing) {
        windowGames.push(existing);
        seenIds.add(existing.id);
        seenFps.add(buildGameFingerprint(existing));
      } else {
        windowGames.push(g);
        added.push(g);
        seenIds.add(g.id);
        seenFps.add(fp);
      }
    }
    return {windowGames, added, seenIds};
  };

  const ccReconciled = ccOk ? reconcilePlatformWindow(ccGames) : null;
  const liReconciled = liOk ? reconcilePlatformWindow(liGames) : null;

  const keptOtherGames: SavedGame[] = [];
  const removedGames: SavedGame[] = [];
  for (const g of params.existingGames) {
    if (g.source === 'chess.com' && ccReconciled) {
      if (!ccReconciled.seenIds.has(g.id)) removedGames.push(g);
      continue;
    }
    if (g.source === 'lichess' && liReconciled) {
      if (!liReconciled.seenIds.has(g.id)) removedGames.push(g);
      continue;
    }
    keptOtherGames.push(g);
  }

  // Tidy IndexedDB cache entries for online games that fell outside the latest window
  for (const old of removedGames) {
    const replayed = replaySavedGameMoves(old);
    if (replayed) {
      void deleteCachedReview(buildReviewCacheKey(replayed.cleanPgn, replayed.startFen));
    }
  }

  const newlyAddedGames = [
    ...(ccReconciled?.added ?? []),
    ...(liReconciled?.added ?? []),
  ].sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const mergedGames = [
    ...(ccReconciled?.windowGames ?? []),
    ...(liReconciled?.windowGames ?? []),
    ...keptOtherGames,
  ].sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const importedGames = [...ccGames, ...liGames].sort((a, b) =>
    (b.date || '').localeCompare(a.date || '')
  );

  return {
    mergedGames,
    importedGames,
    newlyAddedGames,
    addedCount: newlyAddedGames.length,
    removedCount: removedGames.length,
    chessComCount: ccGames.length,
    lichessCount: liGames.length,
    errors,
  };
}

function replaySavedGameMoves(game: SavedGame): {
  moves: AnalyzedMove[];
  startFen: string;
  cleanPgn: string;
} | null {
  if (!game.pgn?.trim()) return null;
  const parser = new Chess();
  try {
    parser.loadPgn(game.pgn);
  } catch {
    return null;
  }
  const verbose = parser.history({verbose: true});
  if (verbose.length === 0) return null;

  const headerFen = parser.header()?.FEN;
  const startFen = game.startFen || headerFen || START_FEN;
  const sim = new Chess(startFen === START_FEN ? undefined : startFen);
  const moves: AnalyzedMove[] = [];

  for (let i = 0; i < verbose.length; i += 1) {
    const step = verbose[i];
    const fenBefore = sim.fen();
    const applied = sim.move({
      from: step.from,
      to: step.to,
      promotion: step.promotion,
    });
    if (!applied) break;
    const uci = `${applied.from}${applied.to}${applied.promotion ?? ''}`;
    moves.push({
      ply: i + 1,
      color: applied.color,
      san: applied.san,
      uci,
      from: applied.from,
      to: applied.to,
      fenBefore,
      fenAfter: sim.fen(),
    });
  }

  if (moves.length === 0) return null;
  return {moves, startFen, cleanPgn: sim.pgn()};
}

/**
 * Reviews a single SavedGame with Stockfish (`sharedEngine.evaluateMove`),
 * saves full move-by-move output into IndexedDB cache for instant loading in Analyze,
 * and returns the summary stats (or null if cancelled / unparseable).
 */
export async function reviewSavedGameWithEngine(params: {
  game: SavedGame;
  settings: EngineSettings;
  depth?: number;
  shouldCancel: () => boolean;
  onMoveProgress?: (done: number, total: number) => void;
}): Promise<{summary: GameSummaryStats; analyzedMoves: AnalyzedMove[]} | null> {
  const {game, settings, shouldCancel, onMoveProgress} = params;
  const depth = Math.max(8, Math.min(16, params.depth ?? 8));
  const replayed = replaySavedGameMoves(game);
  if (!replayed) return null;

  const {moves, startFen, cleanPgn} = replayed;
  const cacheKey = buildReviewCacheKey(cleanPgn, startFen);

  // Reuse already-cached review at equal or higher depth instantly
  const existing = await loadCachedReview(cacheKey);
  if (existing && existing.analyzedMoves.length === moves.length && existing.depth >= depth) {
    onMoveProgress?.(moves.length, moves.length);
    return {summary: existing.summary, analyzedMoves: existing.analyzedMoves};
  }

  const fullStrength: EngineSettings = {...settings, limitByElo: false, engineSkill: 20};
  const updated: AnalyzedMove[] = moves.map((m) => ({...m}));
  const sanHistory: string[] = [];

  for (let i = 0; i < updated.length; i += 1) {
    if (shouldCancel()) return null;
    const m = updated[i];
    sanHistory.push(m.san);

    const pair = await sharedEngine.evaluateMove(
      m.fenBefore,
      m.fenAfter,
      m.uci,
      depth,
      fullStrength
    );
    if (shouldCancel()) return null;

    const beforeLines = pair?.beforeLines ?? [];
    const afterLines = pair?.afterLines ?? [];
    const evalBefore = beforeLines[0]?.score;
    const evalAfter = afterLines[0]?.score;
    const bestMoveUci = beforeLines[0]?.pvUci[0] ?? m.uci;
    const secondBestEval = beforeLines[1]?.score;

    const classified =
      evalBefore && evalAfter
        ? classifyMove({
            color: m.color,
            fenBefore: m.fenBefore,
            uci: m.uci,
            sanHistoryUpToMove: sanHistory.slice(),
            evalBefore,
            evalAfter,
            bestMoveUci,
            secondBestEval,
          })
        : undefined;

    const openingAtMove = startFen === START_FEN ? detectOpening(sanHistory) : null;

    updated[i] = {
      ...m,
      evalBefore,
      evalAfter,
      bestMoveUci: beforeLines[0]?.pvUci[0],
      bestMoveSan: beforeLines[0]?.pvSan[0],
      classification: classified?.classification,
      winProbBefore: classified?.winProbBefore,
      winProbAfter: classified?.winProbAfter,
      winProbLoss: classified?.winProbLoss,
      isOnlyMove: classified?.isOnlyMove,
      isForced: classified?.isForced,
      bestLinePvSan: beforeLines[0]?.pvSan,
      bestLinePvUci: beforeLines[0]?.pvUci,
      bestLineScore: beforeLines[0]?.score,
      openingName: openingAtMove?.name,
      eco: openingAtMove?.eco,
    };

    onMoveProgress?.(i + 1, updated.length);
  }

  if (shouldCancel()) return null;
  const summary = computeGameSummary(updated);
  await saveCachedReview(cacheKey, updated, summary, depth);
  return {summary, analyzedMoves: updated};
}

function moveSequenceSignature(moves: Array<{san: string}>): string {
  return moves.map((m) => m.san.replace(/[+#!?]+$/g, '')).join(' ');
}

function pgnToSanSignature(pgn: string): string {
  if (!pgn) return '';
  const body = pgn
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(1-0|0-1|1\/2-1\/2|\*)\b/g, ' ')
    .replace(/\d+\.(\.\.)?/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!body) return '';
  return body
    .split(' ')
    .filter(Boolean)
    .map((tok) => tok.replace(/[+#!?]+$/g, ''))
    .join(' ');
}

/**
 * Re-attaches move-by-move reviews from IndexedDB (`shatranj_review_cache_v1`) onto
 * SavedGame records whose `analyzedMoves` were stripped from localStorage on reload.
 * Matches by exact cache key first, then falls back to exact move-sequence signature
 * so previously reviewed local and online games are recovered even after header changes.
 */
export async function hydrateGamesFromReviewCache(games: SavedGame[]): Promise<{
  hydratedGames: SavedGame[];
  matchedUpdates: Array<{game: SavedGame; summary: GameSummaryStats; analyzedMoves: AnalyzedMove[]}>;
}> {
  const needsHydration = games.some(
    (g) => !g.analyzedMoves || !g.analyzedMoves.some((m) => Boolean(m.classification))
  );
  if (!needsHydration) {
    return {hydratedGames: games, matchedUpdates: []};
  }

  const cachedList = await loadAllCachedReviews();
  if (cachedList.length === 0) {
    return {hydratedGames: games, matchedUpdates: []};
  }

  const byKey = new Map<string, CachedGameReview>();
  const byMoveSig = new Map<string, CachedGameReview>();
  for (const entry of cachedList) {
    byKey.set(entry.key, entry);
    const sig = moveSequenceSignature(entry.analyzedMoves);
    if (sig) {
      const existing = byMoveSig.get(sig);
      if (!existing || entry.depth >= existing.depth || entry.savedAt > existing.savedAt) {
        byMoveSig.set(sig, entry);
      }
    }
  }

  const matchedUpdates: Array<{
    game: SavedGame;
    summary: GameSummaryStats;
    analyzedMoves: AnalyzedMove[];
  }> = [];

  const hydratedGames = games.map((g) => {
    if (g.analyzedMoves && g.analyzedMoves.some((m) => Boolean(m.classification))) {
      return g;
    }
    if (!g.pgn?.trim()) return g;

    let match: CachedGameReview | undefined;

    // 1. Fast pure-string cache key match (zero chess.js parsing overhead)
    match =
      byKey.get(buildReviewCacheKey(g.pgn, g.startFen ?? START_FEN)) ??
      byKey.get(buildReviewCacheKey(g.pgn, undefined));

    // 2. Fast stripped SAN move-sequence signature match (handles header/clock/comment diffs)
    if (!match) {
      const rawSig = pgnToSanSignature(g.pgn);
      if (rawSig) match = byMoveSig.get(rawSig);
    }

    if (!match || !match.analyzedMoves.some((m) => Boolean(m.classification))) {
      return g;
    }

    const summary = g.summary ?? match.summary;
    const updated: SavedGame = {
      ...g,
      summary,
      analyzedMoves: match.analyzedMoves,
    };
    matchedUpdates.push({game: updated, summary, analyzedMoves: match.analyzedMoves});
    return updated;
  });

  return {hydratedGames, matchedUpdates};
}

