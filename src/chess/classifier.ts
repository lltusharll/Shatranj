import {Chess, Color, PieceSymbol, Square} from 'chess.js';
import {isBookPosition} from './openings';
import {AnalyzedMove, EvalScore, GameSummaryStats, MoveClassification} from './types';

const PIECE_VALUE: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

/**
 * Convert an EvalScore (from WHITE's perspective) to a normalized centipawn number
 * for sorting, graphing, and win-probability math.
 */
export function evalToNumericCp(score?: EvalScore): number {
  if (!score) return 0;
  if (score.mate !== null) {
    if (score.mate === 0) {
      return score.cp && score.cp !== 0 ? (score.cp > 0 ? 10000 : -10000) : 0;
    }
    const sign = score.mate > 0 ? 1 : -1;
    // Closer mates score higher
    return sign * (10000 - Math.min(Math.abs(score.mate), 50) * 100);
  }
  return score.cp ?? 0;
}

/**
 * Format EvalScore from WHITE's perspective for display (e.g. "+1.4", "-0.3", "M3", "-M2", "1-0", "0-1").
 */
export function formatEval(score?: EvalScore): string {
  if (!score) return '0.0';
  if (score.mate !== null) {
    if (score.mate === 0) {
      if (score.cp !== null && score.cp !== 0) return score.cp > 0 ? '1-0' : '0-1';
      return '#';
    }
    return score.mate > 0 ? `M${score.mate}` : `-M${Math.abs(score.mate)}`;
  }
  const pawns = (score.cp ?? 0) / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

/**
 * Lichess sigmoid winning probability formula (0..100) from WHITE's perspective.
 */
export function winProbWhite(score?: EvalScore): number {
  if (!score) return 50;
  if (score.mate !== null) {
    if (score.mate === 0) {
      return score.cp && score.cp !== 0 ? (score.cp > 0 ? 100 : 0) : 50;
    }
    return score.mate > 0 ? 100 : 0;
  }
  const cp = Math.max(-1500, Math.min(1500, score.cp ?? 0));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

/**
 * Winning probability (0..100) from the given player's perspective.
 */
export function winProbFor(score: EvalScore | undefined, color: Color): number {
  const w = winProbWhite(score);
  return color === 'w' ? w : 100 - w;
}

/**
 * Clamped -10..+10 value for eval bar fill percentage (0 = 100% black, 100 = 100% white).
 */
export function evalToBarPercent(score?: EvalScore): number {
  if (score?.mate === 0 && score.cp !== null && score.cp !== 0) {
    return score.cp > 0 ? 100 : 0;
  }
  const w = winProbWhite(score);
  return Math.max(4, Math.min(96, w));
}

export function getMaterialCount(chess: Chess, color: Color): number {
  let total = 0;
  const board = chess.board();
  for (const row of board) {
    for (const sq of row) {
      if (sq && sq.color === color) {
        total += PIECE_VALUE[sq.type];
      }
    }
  }
  return total;
}

/**
 * Detect whether a move genuinely offers a piece sacrifice (for Brilliant `!!` detection).
 * True when:
 * - A non-pawn piece is moved to a square attacked by an enemy piece of lower value (or undefended)
 * - OR the player leaves a higher/equal non-pawn piece newly hanging while making a forcing move
 * - AND the move is NOT already recapturing a piece of equal or higher value safely
 */
export function isPieceSacrifice(fenBefore: string, uci: string): boolean {
  try {
    const before = new Chess(fenBefore);
    const from = uci.slice(0, 2) as Square;
    const to = uci.slice(2, 4) as Square;
    const promo = uci.length > 4 ? (uci[4] as PieceSymbol) : undefined;
    const movingPiece = before.get(from);
    if (!movingPiece) return false;
    const mover = movingPiece.color;
    const enemy: Color = mover === 'w' ? 'b' : 'w';
    const captured = before.get(to);

    const movedVal = PIECE_VALUE[movingPiece.type];
    const capVal = captured ? PIECE_VALUE[captured.type] : 0;

    // Only consider knight/bishop/rook/queen sacrifices (or capturing pawn with piece onto attacked square)
    if (movedVal < 3) return false;

    const after = new Chess(fenBefore);
    const mv = after.move({from, to, promotion: promo});
    if (!mv) return false;

    // If the move is checkmate, it's not a sacrifice
    if (after.isCheckmate()) return false;

    const attackers = after.attackers(to, enemy);
    const defenders = after.attackers(to, mover);

    if (attackers.length > 0) {
      const lowestAttackerVal = Math.min(
        ...attackers.map((sq) => {
          const p = after.get(sq);
          return p ? PIECE_VALUE[p.type] : 9;
        })
      );
      // Attacked by a cheaper piece and didn't capture something of equal/higher value
      if (lowestAttackerVal < movedVal && capVal < movedVal - 0.5) {
        return true;
      }
      // Completely undefended on destination square
      if (defenders.length === 0 && capVal < movedVal - 0.5) {
        return true;
      }
    }

    // Check if player intentionally left another minor/major piece en prise (discovered sac / counter-sacrifice)
    const boardBefore = before.board();
    for (const row of boardBefore) {
      for (const sq of row) {
        if (!sq || sq.color !== mover || PIECE_VALUE[sq.type] < 3 || sq.square === from) continue;
        const wasAttacked = before.isAttacked(sq.square, enemy);
        const isNowAttacked = after.isAttacked(sq.square, enemy);
        const isNowDefended = after.isAttacked(sq.square, mover);
        if (isNowAttacked && !isNowDefended && !wasAttacked && capVal < PIECE_VALUE[sq.type]) {
          return true;
        }
      }
    }

    return false;
  } catch {
    return false;
  }
}

export interface ClassifyInput {
  color: Color;
  fenBefore: string;
  uci: string;
  sanHistoryUpToMove: string[];
  evalBefore: EvalScore;
  evalAfter: EvalScore;
  bestMoveUci?: string;
  secondBestEval?: EvalScore;
  prevMoveWasBlunderOrMistake?: boolean;
}

export function classifyMove(input: ClassifyInput): {
  classification: MoveClassification;
  winProbBefore: number;
  winProbAfter: number;
  winProbLoss: number;
  isOnlyMove: boolean;
  isForced: boolean;
} {
  const {
    color,
    fenBefore,
    uci,
    sanHistoryUpToMove,
    evalBefore,
    evalAfter,
    bestMoveUci,
    secondBestEval,
    prevMoveWasBlunderOrMistake,
  } = input;

  const wpBefore = winProbFor(evalBefore, color);
  const wpAfter = winProbFor(evalAfter, color);
  const loss = Math.max(0, wpBefore - wpAfter);

  let legalCount = 2;
  try {
    legalCount = new Chess(fenBefore).moves().length;
  } catch {
    legalCount = 2;
  }
  const isForced = legalCount === 1;

  // Opening book check (known opening theory)
  if (sanHistoryUpToMove.length <= 14 && isBookPosition(sanHistoryUpToMove) && loss < 8.5) {
    return {
      classification: 'book',
      winProbBefore: wpBefore,
      winProbAfter: wpAfter,
      winProbLoss: loss,
      isOnlyMove: false,
      isForced,
    };
  }

  const isTopMove = bestMoveUci && uci.slice(0, 4) === bestMoveUci.slice(0, 4) &&
    (uci.length <= 4 || bestMoveUci.length <= 4 || uci[4] === bestMoveUci[4]);

  // Gap between best and second-best move (for Great `!` / Only move detection)
  const secondWp = secondBestEval ? winProbFor(secondBestEval, color) : undefined;
  const isOnlyGoodMove = !isForced && secondWp !== undefined && wpBefore - secondWp >= 11 && wpAfter >= 42;

  // Brilliant `!!`: Real sacrifice that is best/near-best and keeps/builds a strong position (not already losing badly or up +12 easily)
  const sac = isPieceSacrifice(fenBefore, uci);
  if (
    sac &&
    (isTopMove || loss <= 2.5) &&
    wpAfter >= 48 &&
    wpBefore <= 92 &&
    !(evalBefore.mate !== null && Math.sign(evalBefore.mate) === (color === 'w' ? 1 : -1) && Math.abs(evalBefore.mate) <= 1)
  ) {
    return {
      classification: 'brilliant',
      winProbBefore: wpBefore,
      winProbAfter: wpAfter,
      winProbLoss: loss,
      isOnlyMove: isOnlyGoodMove,
      isForced,
    };
  }

  // Great `!`: Only winning/saving move with big gap over 2nd best
  if ((isTopMove || loss <= 1.8) && isOnlyGoodMove && wpBefore <= 93) {
    return {
      classification: 'great',
      winProbBefore: wpBefore,
      winProbAfter: wpAfter,
      winProbLoss: loss,
      isOnlyMove: true,
      isForced,
    };
  }

  // Check for forced mate blunders / missed mates
  const sign = color === 'w' ? 1 : -1;
  const hadForcedMate = evalBefore.mate !== null && Math.sign(evalBefore.mate) === sign;
  const alreadyGettingMated = evalBefore.mate !== null && Math.sign(evalBefore.mate) === -sign;
  const allowedForcedMate = evalAfter.mate !== null && Math.sign(evalAfter.mate) === -sign;
  if (allowedForcedMate && !hadForcedMate && !alreadyGettingMated) {
    return {
      classification: 'blunder',
      winProbBefore: wpBefore,
      winProbAfter: wpAfter,
      winProbLoss: Math.max(loss, 30),
      isOnlyMove: false,
      isForced,
    };
  }

  if (isTopMove || loss <= 1.0) {
    return {
      classification: 'best',
      winProbBefore: wpBefore,
      winProbAfter: wpAfter,
      winProbLoss: loss,
      isOnlyMove: isOnlyGoodMove,
      isForced,
    };
  }

  // Lichess Advice.scala thresholds on winningChances [-1, +1] (povDiff 0.10 / 0.20 / 0.30 = 5% / 10% / 15% win% loss)
  if (loss >= 15.0) {
    return {classification: 'blunder', winProbBefore: wpBefore, winProbAfter: wpAfter, winProbLoss: loss, isOnlyMove: false, isForced};
  }
  if (loss >= 10.0) {
    return {classification: 'mistake', winProbBefore: wpBefore, winProbAfter: wpAfter, winProbLoss: loss, isOnlyMove: false, isForced};
  }
  if (loss >= 5.0) {
    return {classification: 'inaccuracy', winProbBefore: wpBefore, winProbAfter: wpAfter, winProbLoss: loss, isOnlyMove: false, isForced};
  }
  if (loss <= 2.5) {
    return {classification: 'excellent', winProbBefore: wpBefore, winProbAfter: wpAfter, winProbLoss: loss, isOnlyMove: false, isForced};
  }
  return {classification: 'good', winProbBefore: wpBefore, winProbAfter: wpAfter, winProbLoss: loss, isOnlyMove: false, isForced};
}

/**
 * Exact Lichess per-move accuracy % from win-prob loss (AccuracyPercent.scala).
 * Includes the +1 uncertainty offset Lichess applies before clamping to [0, 100].
 */
function moveAccuracy(winProbLoss: number): number {
  const loss = Math.max(0, winProbLoss);
  const acc = 103.1668 * Math.exp(-0.04354 * loss) - 3.1669 + 1;
  return Math.max(0, Math.min(100, acc));
}

function stdDev(values: number[]): number {
  if (values.length <= 1) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((sum, v) => sum + (v - mean) * (v - mean), 0) / values.length;
  return Math.sqrt(variance);
}

/**
 * Lichess game accuracy: average of volatility-weighted mean and harmonic mean.
 */
function lichessAggregateAccuracy(pairs: Array<{acc: number; weight: number}>): number {
  if (pairs.length === 0) return 100;
  let weightedSum = 0;
  let totalWeight = 0;
  let invSum = 0;
  for (const {acc, weight} of pairs) {
    weightedSum += acc * weight;
    totalWeight += weight;
    invSum += 1 / Math.max(acc, 0.01);
  }
  const weightedMean = totalWeight > 0 ? weightedSum / totalWeight : 0;
  const harmonicMean = invSum > 0 ? pairs.length / invSum : 0;
  return Math.round(((weightedMean + harmonicMean) / 2) * 10) / 10;
}

export function computeGameSummary(moves: AnalyzedMove[]): GameSummaryStats {
  const whiteCounts: Partial<Record<MoveClassification, number>> = {};
  const blackCounts: Partial<Record<MoveClassification, number>> = {};

  // Build position win% series (White perspective) across the game for sliding volatility windows
  const winPercents: number[] = [];
  if (moves.length > 0) {
    winPercents.push(winProbWhite(moves[0].evalBefore));
    for (const m of moves) {
      winPercents.push(winProbWhite(m.evalAfter));
    }
  }

  const windowSize = Math.max(2, Math.min(8, Math.floor(winPercents.length / 10)));
  const rawWeights: number[] = [];
  if (winPercents.length >= windowSize) {
    for (let i = 0; i <= winPercents.length - windowSize; i++) {
      const sd = stdDev(winPercents.slice(i, i + windowSize));
      rawWeights.push(Math.max(0.5, Math.min(12, sd)));
    }
  } else if (winPercents.length > 0) {
    const sd = stdDev(winPercents);
    rawWeights.push(Math.max(0.5, Math.min(12, sd)));
  }

  const headWeight = rawWeights[0] ?? 1;
  const padCount = Math.max(0, moves.length - rawWeights.length);
  const moveWeights = [...Array(padCount).fill(headWeight), ...rawWeights];

  const whitePairs: Array<{acc: number; weight: number}> = [];
  const blackPairs: Array<{acc: number; weight: number}> = [];

  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    if (!m.classification) continue;
    const target = m.color === 'w' ? whiteCounts : blackCounts;
    target[m.classification] = (target[m.classification] ?? 0) + 1;

    if (m.winProbLoss !== undefined) {
      const acc = moveAccuracy(m.winProbLoss);
      const weight = moveWeights[i] ?? 1;
      if (m.color === 'w') whitePairs.push({acc, weight});
      else blackPairs.push({acc, weight});
    }
  }

  const whiteAccuracy = lichessAggregateAccuracy(whitePairs);
  const blackAccuracy = lichessAggregateAccuracy(blackPairs);

  const estElo = (acc: number) => Math.round(Math.max(400, Math.min(3100, 350 + acc * 24)));

  return {
    whiteAccuracy,
    blackAccuracy,
    whiteEstElo: estElo(whiteAccuracy),
    blackEstElo: estElo(blackAccuracy),
    whiteCounts,
    blackCounts,
  };
}

export const CLASSIFICATION_META: Record<
  MoveClassification,
  {label: string; symbol: string; color: string; bg: string; shortDesc: string}
> = {
  brilliant: {
    label: 'Brilliant',
    symbol: '!!',
    color: '#1baca6',
    bg: 'rgba(27, 172, 166, 0.16)',
    shortDesc: 'A sound piece sacrifice that stays winning or best.',
  },
  great: {
    label: 'Great',
    symbol: '!',
    color: '#5c8bb0',
    bg: 'rgba(92, 139, 176, 0.18)',
    shortDesc: 'The only move that saves or wins the position.',
  },
  best: {
    label: 'Best',
    symbol: '★',
    color: '#22c55e',
    bg: 'rgba(34, 197, 94, 0.16)',
    shortDesc: 'The engine’s top-recommended move.',
  },
  excellent: {
    label: 'Excellent',
    symbol: '✓',
    color: '#4ade80',
    bg: 'rgba(74, 222, 128, 0.14)',
    shortDesc: 'Nearly as strong as the best engine move.',
  },
  good: {
    label: 'Good',
    symbol: '○',
    color: '#94a3b8',
    bg: 'rgba(148, 163, 184, 0.14)',
    shortDesc: 'Solid and playable, keeping a fair position.',
  },
  book: {
    label: 'Book',
    symbol: 'B',
    color: '#a88865',
    bg: 'rgba(168, 136, 101, 0.18)',
    shortDesc: 'Known opening theory.',
  },
  inaccuracy: {
    label: 'Inaccuracy',
    symbol: '?!',
    color: '#eab308',
    bg: 'rgba(234, 179, 8, 0.16)',
    shortDesc: 'A slight slip that concedes some advantage.',
  },
  mistake: {
    label: 'Mistake',
    symbol: '?',
    color: '#f97316',
    bg: 'rgba(249, 115, 22, 0.16)',
    shortDesc: 'A clear error that worsens the position.',
  },
  miss: {
    label: 'Miss',
    symbol: '×',
    color: '#f43f5e',
    bg: 'rgba(244, 63, 94, 0.16)',
    shortDesc: 'Missed a winning tactical opportunity.',
  },
  blunder: {
    label: 'Blunder',
    symbol: '??',
    color: '#ef4444',
    bg: 'rgba(239, 68, 68, 0.18)',
    shortDesc: 'A decisive mistake losing material or the game.',
  },
};
