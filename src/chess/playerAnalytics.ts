import {Chess, PieceSymbol, Square} from 'chess.js';
import {PlayerRating} from './rating';
import {AnalyzedMove, Color, MoveClassification, SavedGame} from './types';

export type BlunderTypeId =
  | 'hanging-piece'
  | 'rushed-error'
  | 'missed-mate'
  | 'tactical-miss'
  | 'king-safety'
  | 'opening-slip'
  | 'endgame-error'
  | 'positional-drift';

export interface BlunderTypeStat {
  id: BlunderTypeId;
  label: string;
  desc: string;
  count: number;
  blunderCount: number;
  sharePct: number;
  avgTimeSec: number | null;
}

export interface ColorSplitStat {
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
  avgAccuracy: number | null;
  blundersPerGame: number;
  avgTimeSec: number | null;
}

export interface OpeningStat {
  key: string;
  name: string;
  eco?: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
  scorePct: number;
  avgAccuracy: number | null;
  colors: {w: number; b: number};
}

export interface PhaseStat {
  id: 'opening' | 'middlegame' | 'endgame';
  label: string;
  moves: number;
  avgLoss: number | null;
  errorCount: number;
  blunderCount: number;
  errorRate: number;
  avgTimeSec: number | null;
}

export interface EloBracketStat {
  id: 'lower' | 'similar' | 'higher';
  label: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
}

export interface ResultReasonStat {
  label: string;
  count: number;
  pct: number;
}

export interface RatingPoint {
  index: number;
  label: string;
  rating: number;
  date?: string;
  delta?: number;
}

export interface AccuracyPoint {
  index: number;
  label: string;
  accuracy: number;
  result: 'W' | 'D' | 'L' | '?';
  date: string;
}

export interface TimeManagementStats {
  trackedMoves: number;
  avgMoveSec: number | null;
  medianMoveSec: number | null;
  avgGoodSec: number | null;
  avgInaccuracySec: number | null;
  avgMistakeSec: number | null;
  avgBlunderSec: number | null;
  rushedBlunders: number;
  rushedBlunderPct: number;
  fastestBlunderSec: number | null;
  slowestBlunderSec: number | null;
}

export interface ComprehensiveAnalytics {
  totalGames: number;
  completedGames: number;
  reviewedGames: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
  scorePct: number;
  totalMovesPlayed: number;
  avgGameLengthMoves: number;
  avgAccuracy: number | null;
  bestAccuracy: number | null;
  worstAccuracy: number | null;
  avgEstElo: number | null;
  currentStreak: {type: 'W' | 'D' | 'L' | null; count: number};
  longestWinStreak: number;
  recentForm: Array<'W' | 'D' | 'L'>;
  ratingCurrent: number;
  ratingPeak: number;
  ratingLow: number;
  ratingSeries: RatingPoint[];
  accuracySeries: AccuracyPoint[];
  byColor: {white: ColorSplitStat; black: ColorSplitStat};
  classificationCounts: Record<MoveClassification, number>;
  blunderTypes: BlunderTypeStat[];
  topOpenings: OpeningStat[];
  weakestOpenings: OpeningStat[];
  phases: PhaseStat[];
  timeStats: TimeManagementStats;
  brackets: EloBracketStat[];
  resultReasons: ResultReasonStat[];
  insights: Array<{title: string; detail: string; tone: 'emerald' | 'amber' | 'rose'}>;
}

const PIECE_VAL: Record<PieceSymbol, number> = {p: 1, n: 3, b: 3, r: 5, q: 9, k: 0};

const BLUNDER_META: Record<BlunderTypeId, {label: string; desc: string}> = {
  'hanging-piece': {
    label: 'Hanging piece',
    desc: 'Moved or left a piece where the opponent can capture it cheaply.',
  },
  'rushed-error': {
    label: 'Rushed move',
    desc: 'Blundered quickly before scanning captures, checks, and threats.',
  },
  'missed-mate': {
    label: 'Mate threat / miss',
    desc: 'Allowed a forced checkmate or missed a forced mating sequence.',
  },
  'tactical-miss': {
    label: 'Missed tactic',
    desc: 'Overlooked a winning capture, fork, pin, or sharp forcing line.',
  },
  'king-safety': {
    label: 'King safety slip',
    desc: 'Exposed your king or drifted into a dangerous attack.',
  },
  'opening-slip': {
    label: 'Opening mistake',
    desc: 'Lost advantage early in moves 1–10 before completing development.',
  },
  'endgame-error': {
    label: 'Endgame slip',
    desc: 'Precision error in simplified positions with fewer pieces.',
  },
  'positional-drift': {
    label: 'Positional drift',
    desc: 'Gradually gave up activity, structure, or space without a single drop.',
  },
};

function parseClockTokenToMs(tok: string): number | null {
  const parts = tok.trim().split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return null;
  if (parts.length === 3) return (parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000;
  if (parts.length === 2) return (parts[0] * 60 + parts[1]) * 1000;
  return null;
}

/**
 * Extract per-move think times (ms) from PGN {[%clk H:M:S]} annotations (Chess.com & Lichess)
 * or {[%emt ...]} elapsed-move-time tags when available.
 */
export function extractMoveTimesFromPgn(pgn: string): Array<number | undefined> {
  const result: Array<number | undefined> = [];
  if (!pgn) return result;
  const body = pgn.replace(/\[[^\]]*\]/g, ' ');
  const clockRegex = /\[%clk\s+([0-9:.]+)\]/gi;
  const emtRegex = /\[%emt\s+([0-9:.]+)\]/gi;

  const emts = Array.from(body.matchAll(emtRegex)).map((m) => parseClockTokenToMs(m[1]));
  if (emts.length > 0) {
    return emts.map((v) => (v !== null && v >= 0 && v < 600_000 ? v : undefined));
  }

  const clks = Array.from(body.matchAll(clockRegex)).map((m) => parseClockTokenToMs(m[1]));
  if (clks.length < 2) return result;

  const prev: {w: number | null; b: number | null} = {w: null, b: null};
  for (let i = 0; i < clks.length; i++) {
    const color: Color = i % 2 === 0 ? 'w' : 'b';
    const cur = clks[i];
    if (cur === null) {
      result.push(undefined);
      continue;
    }
    const p = prev[color];
    if (p !== null && p >= cur && p - cur < 600_000) {
      result.push(p - cur);
    } else {
      result.push(undefined);
    }
    prev[color] = cur;
  }
  return result;
}

function getGameResultForPlayer(g: SavedGame): 'W' | 'D' | 'L' | null {
  if (g.result === '1/2-1/2') return 'D';
  if (g.result !== '1-0' && g.result !== '0-1') return null;
  const color = g.playerColor ?? 'w';
  if (color === 'w') return g.result === '1-0' ? 'W' : 'L';
  return g.result === '0-1' ? 'W' : 'L';
}

function inferMaterialTotal(fen: string): number {
  const board = fen.split(' ')[0] ?? '';
  let total = 0;
  for (const ch of board) {
    const low = ch.toLowerCase() as PieceSymbol;
    if (PIECE_VAL[low]) total += PIECE_VAL[low];
  }
  return total;
}

function diagnoseMistakeType(
  move: AnalyzedMove,
  avgMoveMs: number | null
): BlunderTypeId {
  // 1. Forced mate swings
  if (
    (move.evalAfter?.mate !== null && move.evalAfter?.mate !== undefined) ||
    (move.evalBefore?.mate !== null && move.evalBefore?.mate !== undefined)
  ) {
    return 'missed-mate';
  }

  // 2. Rushed error (when we know the move time!)
  if (
    move.thinkTimeMs !== undefined &&
    move.thinkTimeMs > 0 &&
    (move.thinkTimeMs < 3000 || (avgMoveMs && avgMoveMs > 5000 && move.thinkTimeMs < avgMoveMs * 0.4))
  ) {
    return 'rushed-error';
  }

  // 3. Board geometry: hanging piece or king safety
  try {
    const after = new Chess(move.fenAfter);
    const mover = move.color;
    const opp: Color = mover === 'w' ? 'b' : 'w';
    const destSq = move.to as Square;
    const movedPiece = after.get(destSq);

    if (movedPiece && movedPiece.color === mover && movedPiece.type !== 'k') {
      const attackedByOpp = after.isAttacked(destSq, opp);
      const defendedBySelf = after.isAttacked(destSq, mover);
      if (attackedByOpp && (!defendedBySelf || PIECE_VAL[movedPiece.type] >= 3)) {
        return 'hanging-piece';
      }
    }

    // Check if the move immediately lets the opponent give check or take a valuable piece
    if (after.inCheck()) return 'king-safety';
    const oppMoves = after.moves({verbose: true});
    const takesHangingValuable = oppMoves.some((om) => {
      if (!om.captured) return false;
      const capVal = PIECE_VAL[om.captured];
      const attVal = PIECE_VAL[om.piece];
      return capVal >= 3 && (capVal > attVal || !after.isAttacked(om.to, mover));
    });
    if (takesHangingValuable) return 'hanging-piece';

    const allowsCheck = oppMoves.some((om) => om.san.includes('+') || om.san.includes('#'));
    if (movedPiece?.type === 'k' || (allowsCheck && (move.winProbLoss ?? 0) >= 10)) {
      return 'king-safety';
    }
  } catch {
    // ignore invalid FEN
  }

  // 4. Phase-specific errors
  const totalMat = inferMaterialTotal(move.fenBefore);
  if (move.ply <= 20) return 'opening-slip';
  if (move.ply >= 50 || totalMat <= 22) return 'endgame-error';

  // 5. Large tactical swing vs positional drift
  if ((move.winProbLoss ?? 0) >= 12) return 'tactical-miss';
  return 'positional-drift';
}

function median(vals: number[]): number | null {
  if (vals.length === 0) return null;
  const s = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[mid - 1] + s[mid]) / 2 : s[mid];
}

function average(vals: number[]): number | null {
  if (vals.length === 0) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

function emptyClassCounts(): Record<MoveClassification, number> {
  return {
    brilliant: 0,
    great: 0,
    best: 0,
    excellent: 0,
    good: 0,
    book: 0,
    inaccuracy: 0,
    mistake: 0,
    miss: 0,
    blunder: 0,
  };
}

export function computeComprehensiveAnalytics(
  games: SavedGame[],
  playerRating: PlayerRating,
  options?: {scope?: 'app' | 'online' | 'all'; onlineRatingFallback?: number | null}
): ComprehensiveAnalytics {
  const scope = options?.scope ?? 'app';
  const orderedOldestFirst = [...games].reverse();

  let wins = 0;
  let draws = 0;
  let losses = 0;
  let totalMovesPlayed = 0;
  let totalGameMoves = 0;
  const accuracies: number[] = [];
  const estElos: number[] = [];

  const colorRaw: Record<Color, {games: number; wins: number; draws: number; losses: number; accs: number[]; blunders: number; timesMs: number[]}> = {
    w: {games: 0, wins: 0, draws: 0, losses: 0, accs: [], blunders: 0, timesMs: []},
    b: {games: 0, wins: 0, draws: 0, losses: 0, accs: [], blunders: 0, timesMs: []},
  };

  const classCounts = emptyClassCounts();
  const openingMap = new Map<string, {name: string; eco?: string; games: number; wins: number; draws: number; losses: number; accs: number[]; w: number; b: number}>();
  const phaseRaw: Record<'opening' | 'middlegame' | 'endgame', {moves: number; losses: number[]; err: number; blunders: number; timesMs: number[]}> = {
    opening: {moves: 0, losses: [], err: 0, blunders: 0, timesMs: []},
    middlegame: {moves: 0, losses: [], err: 0, blunders: 0, timesMs: []},
    endgame: {moves: 0, losses: [], err: 0, blunders: 0, timesMs: []},
  };
  const bracketRaw: Record<'lower' | 'similar' | 'higher', {games: number; wins: number; draws: number; losses: number}> = {
    lower: {games: 0, wins: 0, draws: 0, losses: 0},
    similar: {games: 0, wins: 0, draws: 0, losses: 0},
    higher: {games: 0, wins: 0, draws: 0, losses: 0},
  };
  const reasonMap = new Map<string, number>();

  const allMoveTimesMs: number[] = [];
  const goodTimesMs: number[] = [];
  const inaccTimesMs: number[] = [];
  const mistakeTimesMs: number[] = [];
  const blunderTimesMs: number[] = [];

  const problemMoves: AnalyzedMove[] = [];
  const accuracySeries: AccuracyPoint[] = [];

  for (const g of orderedOldestFirst) {
    const res = getGameResultForPlayer(g);
    const pColor: Color = g.playerColor ?? 'w';
    const cRaw = colorRaw[pColor];
    cRaw.games++;
    totalGameMoves += g.moveCount || 0;

    if (res === 'W') {
      wins++;
      cRaw.wins++;
    } else if (res === 'D') {
      draws++;
      cRaw.draws++;
    } else if (res === 'L') {
      losses++;
      cRaw.losses++;
    }

    // Result reasons
    if (g.resultReason) {
      const low = g.resultReason.toLowerCase();
      const bucket = low.includes('checkmate') || low.includes('mate')
        ? 'Checkmate'
        : low.includes('resign')
        ? 'Resignation'
        : low.includes('time')
        ? 'Time out'
        : low.includes('stalemate')
        ? 'Stalemate'
        : low.includes('repetition')
        ? 'Repetition'
        : low.includes('insufficient')
        ? 'Insufficient mat.'
        : 'Draw / Other';
      reasonMap.set(bucket, (reasonMap.get(bucket) ?? 0) + 1);
    }

    // Opponent Elo bracket
    if (g.engineElo && res) {
      const refRating = g.playerRatingAfter ? g.playerRatingAfter - (g.playerRatingDelta ?? 0) : playerRating.rating;
      const diff = g.engineElo - refRating;
      const bKey = diff <= -100 ? 'lower' : diff >= 100 ? 'higher' : 'similar';
      bracketRaw[bKey].games++;
      if (res === 'W') bracketRaw[bKey].wins++;
      else if (res === 'D') bracketRaw[bKey].draws++;
      else bracketRaw[bKey].losses++;
    }

    // Summary accuracy
    const myAcc = g.summary ? (pColor === 'b' ? g.summary.blackAccuracy : g.summary.whiteAccuracy) : null;
    const myEst = g.summary ? (pColor === 'b' ? g.summary.blackEstElo : g.summary.whiteEstElo) : null;
    if (myAcc !== null && Number.isFinite(myAcc) && myAcc > 0) {
      accuracies.push(myAcc);
      cRaw.accs.push(myAcc);
      accuracySeries.push({
        index: accuracySeries.length + 1,
        label: `G${accuracySeries.length + 1}`,
        accuracy: Math.round(myAcc * 10) / 10,
        result: res ?? '?',
        date: g.date,
      });
    }
    if (myEst !== null && Number.isFinite(myEst) && myEst > 0) estElos.push(myEst);

    // Openings
    if (g.openingName) {
      const key = `${g.eco ?? ''}|${g.openingName}`;
      const existing = openingMap.get(key) ?? {
        name: g.openingName,
        eco: g.eco,
        games: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        accs: [],
        w: 0,
        b: 0,
      };
      existing.games++;
      existing[pColor]++;
      if (res === 'W') existing.wins++;
      else if (res === 'D') existing.draws++;
      else if (res === 'L') existing.losses++;
      if (myAcc !== null && myAcc > 0) existing.accs.push(myAcc);
      openingMap.set(key, existing);
    }

    // Extract move-by-move times (either saved on analyzedMoves or parsed from PGN clock tags)
    const pgnTimes = extractMoveTimesFromPgn(g.pgn);

    if (g.analyzedMoves && g.analyzedMoves.length > 0) {
      for (let i = 0; i < g.analyzedMoves.length; i++) {
        const m = g.analyzedMoves[i];
        if (m.color !== pColor) continue;
        totalMovesPlayed++;
        const tMs = m.thinkTimeMs ?? pgnTimes[i];
        const phaseId = m.ply <= 20 ? 'opening' : m.ply <= 50 ? 'middlegame' : 'endgame';
        const pr = phaseRaw[phaseId];
        pr.moves++;
        if (typeof m.winProbLoss === 'number' && Number.isFinite(m.winProbLoss)) {
          pr.losses.push(m.winProbLoss);
        }
        if (tMs !== undefined && tMs > 0 && tMs < 600_000) {
          allMoveTimesMs.push(tMs);
          cRaw.timesMs.push(tMs);
          pr.timesMs.push(tMs);
        }
        if (m.classification) {
          classCounts[m.classification]++;
          if (m.classification === 'blunder') {
            cRaw.blunders++;
            pr.blunders++;
            pr.err++;
            if (tMs !== undefined && tMs > 0) blunderTimesMs.push(tMs);
            problemMoves.push(tMs !== undefined ? {...m, thinkTimeMs: tMs} : m);
          } else if (m.classification === 'mistake' || m.classification === 'miss') {
            pr.err++;
            if (tMs !== undefined && tMs > 0) mistakeTimesMs.push(tMs);
            problemMoves.push(tMs !== undefined ? {...m, thinkTimeMs: tMs} : m);
          } else if (m.classification === 'inaccuracy') {
            pr.err++;
            if (tMs !== undefined && tMs > 0) inaccTimesMs.push(tMs);
            problemMoves.push(tMs !== undefined ? {...m, thinkTimeMs: tMs} : m);
          } else if (m.classification === 'best' || m.classification === 'great' || m.classification === 'brilliant' || m.classification === 'good' || m.classification === 'excellent') {
            if (tMs !== undefined && tMs > 0) goodTimesMs.push(tMs);
          }
        }
      }
    } else {
      if (g.summary) {
        const counts = pColor === 'b' ? g.summary.blackCounts : g.summary.whiteCounts;
        for (const [k, v] of Object.entries(counts)) {
          classCounts[k as MoveClassification] = (classCounts[k as MoveClassification] ?? 0) + (v ?? 0);
        }
        cRaw.blunders += counts.blunder ?? 0;
      }
      if (pgnTimes.length > 0) {
        for (let i = 0; i < pgnTimes.length; i++) {
          const mvColor: Color = i % 2 === 0 ? 'w' : 'b';
          if (mvColor !== pColor) continue;
          totalMovesPlayed++;
          const ply = i + 1;
          const phaseId = ply <= 20 ? 'opening' : ply <= 50 ? 'middlegame' : 'endgame';
          const pr = phaseRaw[phaseId];
          pr.moves++;
          const tMs = pgnTimes[i];
          if (tMs !== undefined && tMs > 0 && tMs < 600_000) {
            allMoveTimesMs.push(tMs);
            cRaw.timesMs.push(tMs);
            pr.timesMs.push(tMs);
          }
        }
      } else if (g.moveCount > 0) {
        totalMovesPlayed += g.moveCount;
        phaseRaw.opening.moves += Math.min(10, g.moveCount);
        phaseRaw.middlegame.moves += Math.max(0, Math.min(25, g.moveCount) - 10);
        phaseRaw.endgame.moves += Math.max(0, g.moveCount - 25);
      }
    }
  }

  // Form & streaks (newest first)
  const newestFirstResults = games
    .map(getGameResultForPlayer)
    .filter((r): r is 'W' | 'D' | 'L' => r !== null);
  const recentForm = newestFirstResults.slice(0, 12);

  let curStreakType: 'W' | 'D' | 'L' | null = newestFirstResults[0] ?? null;
  let curStreakCount = 0;
  if (curStreakType) {
    for (const r of newestFirstResults) {
      if (r === curStreakType) curStreakCount++;
      else break;
    }
  }

  let longestWinStreak = 0;
  let runningWin = 0;
  for (const r of [...newestFirstResults].reverse()) {
    if (r === 'W') {
      runningWin++;
      if (runningWin > longestWinStreak) longestWinStreak = runningWin;
    } else {
      runningWin = 0;
    }
  }

  // Rating series: online scope charts online game ratings (not local Stockfish rating)
  const ratingSeries: RatingPoint[] = [];
  if (scope !== 'online' && playerRating.history && playerRating.history.length > 0) {
    playerRating.history.forEach((pt, idx) => {
      ratingSeries.push({
        index: idx + 1,
        label: `#${idx + 1}`,
        rating: pt.rating,
        date: pt.date,
        delta: pt.delta,
      });
    });
  } else {
    orderedOldestFirst.forEach((g) => {
      if (typeof g.playerRatingAfter === 'number' && g.playerRatingAfter > 0) {
        ratingSeries.push({
          index: ratingSeries.length + 1,
          label: `#${ratingSeries.length + 1}`,
          rating: g.playerRatingAfter,
          date: g.date,
          delta: g.playerRatingDelta,
        });
      }
    });
  }

  const ratingCurrent =
    scope === 'online'
      ? ratingSeries.length > 0
        ? ratingSeries[ratingSeries.length - 1].rating
        : options?.onlineRatingFallback ?? 0
      : playerRating.rating;

  if (ratingSeries.length === 0 && ratingCurrent > 0) {
    ratingSeries.push({index: 1, label: 'Now', rating: ratingCurrent});
  }

  const allRatingVals =
    scope === 'online'
      ? ratingSeries.map((r) => r.rating)
      : ratingSeries.map((r) => r.rating).concat(playerRating.rating);
  const ratingPeak = allRatingVals.length > 0 ? Math.max(...allRatingVals) : ratingCurrent;
  const ratingLow = allRatingVals.length > 0 ? Math.min(...allRatingVals) : ratingCurrent;

  // Average move time (ms) for blunder diagnosis
  const avgMoveMs = average(allMoveTimesMs);

  // Diagnose mistake / blunder categories (capped to 120 moves so Stats never freezes on large archives)
  const blunderBuckets = new Map<BlunderTypeId, {count: number; blunders: number; timesMs: number[]}>();
  const sampleProblems =
    problemMoves.length > 120 ? problemMoves.slice(problemMoves.length - 120) : problemMoves;
  for (const m of sampleProblems) {
    const id = diagnoseMistakeType(m, avgMoveMs);
    const cur = blunderBuckets.get(id) ?? {count: 0, blunders: 0, timesMs: []};
    cur.count++;
    if (m.classification === 'blunder') cur.blunders++;
    if (m.thinkTimeMs !== undefined && m.thinkTimeMs > 0) cur.timesMs.push(m.thinkTimeMs);
    blunderBuckets.set(id, cur);
  }

  const totalProblems = problemMoves.length;
  const blunderTypes: BlunderTypeStat[] = Array.from(blunderBuckets.entries())
    .map(([id, s]) => ({
      id,
      label: BLUNDER_META[id].label,
      desc: BLUNDER_META[id].desc,
      count: s.count,
      blunderCount: s.blunders,
      sharePct: totalProblems > 0 ? Math.round((s.count / totalProblems) * 100) : 0,
      avgTimeSec: s.timesMs.length > 0 ? Math.round(((average(s.timesMs) ?? 0) / 1000) * 10) / 10 : null,
    }))
    .sort((a, b) => b.count - a.count);

  const buildColorStat = (c: Color): ColorSplitStat => {
    const r = colorRaw[c];
    const done = r.wins + r.draws + r.losses;
    const avgT = average(r.timesMs);
    const avgA = average(r.accs);
    return {
      games: r.games,
      wins: r.wins,
      draws: r.draws,
      losses: r.losses,
      winRate: done > 0 ? Math.round((r.wins / done) * 100) : 0,
      avgAccuracy: avgA !== null ? Math.round(avgA * 10) / 10 : null,
      blundersPerGame: r.games > 0 ? Math.round((r.blunders / r.games) * 10) / 10 : 0,
      avgTimeSec: avgT !== null ? Math.round((avgT / 1000) * 10) / 10 : null,
    };
  };

  const allOpenings: OpeningStat[] = Array.from(openingMap.entries()).map(([key, o]) => {
    const done = o.wins + o.draws + o.losses;
    const avgA = average(o.accs);
    return {
      key,
      name: o.name,
      eco: o.eco,
      games: o.games,
      wins: o.wins,
      draws: o.draws,
      losses: o.losses,
      winRate: done > 0 ? Math.round((o.wins / done) * 100) : 0,
      scorePct: done > 0 ? Math.round(((o.wins + o.draws * 0.5) / done) * 100) : 0,
      avgAccuracy: avgA !== null ? Math.round(avgA * 10) / 10 : null,
      colors: {w: o.w, b: o.b},
    };
  });

  const topOpenings = [...allOpenings].sort((a, b) => b.games - a.games || b.scorePct - a.scorePct).slice(0, 8);
  const weakestOpenings = [...allOpenings]
    .filter((o) => o.wins + o.draws + o.losses >= 1 && o.scorePct < 55)
    .sort((a, b) => a.scorePct - b.scorePct || b.games - a.games)
    .slice(0, 5);

  const phases: PhaseStat[] = (['opening', 'middlegame', 'endgame'] as const).map((id) => {
    const pr = phaseRaw[id];
    const avgL = average(pr.losses);
    const avgT = average(pr.timesMs);
    return {
      id,
      label: id === 'opening' ? 'Opening (1–10)' : id === 'middlegame' ? 'Middlegame (11–25)' : 'Endgame (26+)',
      moves: pr.moves,
      avgLoss: avgL !== null ? Math.round(avgL * 10) / 10 : null,
      errorCount: pr.err,
      blunderCount: pr.blunders,
      errorRate: pr.moves > 0 ? Math.round((pr.err / pr.moves) * 100) : 0,
      avgTimeSec: avgT !== null ? Math.round((avgT / 1000) * 10) / 10 : null,
    };
  });

  const rushedBlunders = blunderTimesMs.filter((t) => t < 3500).length;
  const toSec = (ms: number | null) => (ms !== null ? Math.round((ms / 1000) * 10) / 10 : null);
  const timeStats: TimeManagementStats = {
    trackedMoves: allMoveTimesMs.length,
    avgMoveSec: toSec(avgMoveMs),
    medianMoveSec: toSec(median(allMoveTimesMs)),
    avgGoodSec: toSec(average(goodTimesMs)),
    avgInaccuracySec: toSec(average(inaccTimesMs)),
    avgMistakeSec: toSec(average(mistakeTimesMs)),
    avgBlunderSec: toSec(average(blunderTimesMs)),
    rushedBlunders,
    rushedBlunderPct: blunderTimesMs.length > 0 ? Math.round((rushedBlunders / blunderTimesMs.length) * 100) : 0,
    fastestBlunderSec: blunderTimesMs.length > 0 ? toSec(Math.min(...blunderTimesMs)) : null,
    slowestBlunderSec: blunderTimesMs.length > 0 ? toSec(Math.max(...blunderTimesMs)) : null,
  };

  const brackets: EloBracketStat[] = (
    [
      {id: 'lower', label: 'Lower rated (-100+)'},
      {id: 'similar', label: 'Similar (±100)'},
      {id: 'higher', label: 'Higher rated (+100+)'},
    ] as const
  ).map((b) => {
    const r = bracketRaw[b.id];
    const done = r.wins + r.draws + r.losses;
    return {
      id: b.id,
      label: b.label,
      games: r.games,
      wins: r.wins,
      draws: r.draws,
      losses: r.losses,
      winRate: done > 0 ? Math.round((r.wins / done) * 100) : 0,
    };
  });

  const totalReasons = Array.from(reasonMap.values()).reduce((a, b) => a + b, 0);
  const resultReasons: ResultReasonStat[] = Array.from(reasonMap.entries())
    .map(([label, count]) => ({
      label,
      count,
      pct: totalReasons > 0 ? Math.round((count / totalReasons) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count);

  const completedGames = wins + draws + losses;
  const winRate = completedGames > 0 ? Math.round((wins / completedGames) * 100) : 0;
  const scorePct = completedGames > 0 ? Math.round(((wins + draws * 0.5) / completedGames) * 100) : 0;
  const avgAcc = average(accuracies);
  const avgEst = average(estElos);

  // Build actionable personal insights from real stats
  const insights: ComprehensiveAnalytics['insights'] = [];
  if (blunderTypes.length > 0) {
    const top = blunderTypes[0];
    insights.push({
      title: `Main error pattern: ${top.label}`,
      detail: `${top.count} of ${totalProblems} inaccuracies/mistakes/blunders (${top.sharePct}%)${top.avgTimeSec !== null ? ` · avg ${top.avgTimeSec}s/move` : ''}. ${top.desc}`,
      tone: 'rose',
    });
  }
  if (timeStats.avgBlunderSec !== null && timeStats.avgGoodSec !== null && timeStats.avgBlunderSec < timeStats.avgGoodSec * 0.75) {
    insights.push({
      title: 'Blunders happen when rushing',
      detail: `Your blunders average ${timeStats.avgBlunderSec}s vs ${timeStats.avgGoodSec}s on strong moves (${timeStats.rushedBlunderPct}% of blunders under 3.5s).`,
      tone: 'amber',
    });
  }
  const byColorW = buildColorStat('w');
  const byColorB = buildColorStat('b');
  if (byColorW.games >= 2 && byColorB.games >= 2 && Math.abs(byColorW.winRate - byColorB.winRate) >= 15) {
    const stronger = byColorW.winRate > byColorB.winRate ? 'White' : 'Black';
    const weaker = stronger === 'White' ? 'Black' : 'White';
    insights.push({
      title: `Big color gap: stronger with ${stronger}`,
      detail: `Win rate is ${byColorW.winRate}% as White vs ${byColorB.winRate}% as Black. Focus extra opening & defense prep as ${weaker}.`,
      tone: 'amber',
    });
  }
  const worstPhase = [...phases].filter((p) => p.moves >= 5).sort((a, b) => b.errorRate - a.errorRate)[0];
  if (worstPhase && worstPhase.errorRate > 0) {
    insights.push({
      title: `Weakest phase: ${worstPhase.label}`,
      detail: `${worstPhase.errorRate}% error rate (${worstPhase.blunderCount} blunders across ${worstPhase.moves} moves).`,
      tone: 'rose',
    });
  }
  if (weakestOpenings.length > 0 && weakestOpenings[0].scorePct <= 40) {
    const wo = weakestOpenings[0];
    insights.push({
      title: `Opening to sharpen: ${wo.name}`,
      detail: `Scoring ${wo.scorePct}% across ${wo.games} ${wo.games === 1 ? 'game' : 'games'} (${wo.wins}W·${wo.draws}D·${wo.losses}L).`,
      tone: 'amber',
    });
  }
  if (accuracies.length >= 2) {
    const recent = accuracies.slice(-3);
    const early = accuracies.slice(0, Math.min(3, accuracies.length - 1));
    const recAvg = average(recent) ?? 0;
    const earAvg = average(early) ?? 0;
    if (recAvg - earAvg >= 3) {
      insights.push({
        title: 'Accuracy trending upward',
        detail: `Recent reviewed games average ${recAvg.toFixed(1)}% vs ${earAvg.toFixed(1)}% earlier.`,
        tone: 'emerald',
      });
    }
  }

  return {
    totalGames: games.length,
    completedGames,
    reviewedGames: accuracies.length,
    wins,
    draws,
    losses,
    winRate,
    scorePct,
    totalMovesPlayed,
    avgGameLengthMoves: games.length > 0 ? Math.round(totalGameMoves / games.length) : 0,
    avgAccuracy: avgAcc !== null ? Math.round(avgAcc * 10) / 10 : null,
    bestAccuracy: accuracies.length > 0 ? Math.round(Math.max(...accuracies) * 10) / 10 : null,
    worstAccuracy: accuracies.length > 0 ? Math.round(Math.min(...accuracies) * 10) / 10 : null,
    avgEstElo: avgEst !== null ? Math.round(avgEst) : null,
    currentStreak: {type: curStreakType, count: curStreakCount},
    longestWinStreak,
    recentForm,
    ratingCurrent,
    ratingPeak,
    ratingLow,
    ratingSeries,
    accuracySeries,
    byColor: {white: byColorW, black: byColorB},
    classificationCounts: classCounts,
    blunderTypes,
    topOpenings,
    weakestOpenings,
    phases,
    timeStats,
    brackets,
    resultReasons,
    insights,
  };
}
