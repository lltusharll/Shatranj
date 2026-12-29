import {Chess, Move, PieceSymbol, Square} from 'chess.js';
import {extractMoveTimesFromPgn} from './playerAnalytics';
import {AnalyzedMove, Color, EvalScore, MoveClassification, SavedGame} from './types';

export type MistakePatternId =
  | 'hanging-piece'
  | 'fork'
  | 'pin-skewer'
  | 'discovered-attack'
  | 'back-rank-mate'
  | 'missed-mate'
  | 'missed-tactic'
  | 'bad-trade'
  | 'king-safety'
  | 'opening-error'
  | 'endgame-error'
  | 'time-trouble'
  | 'positional-drift';

export type GamePhase = 'opening' | 'middlegame' | 'endgame';

export type MistakeSeverity = 'blunder' | 'mistake' | 'miss' | 'inaccuracy';

export interface MistakeFilters {
  source: 'all' | 'local' | 'chess.com' | 'lichess';
  color: 'all' | 'w' | 'b';
  phase: 'all' | GamePhase;
  severity: 'all' | MistakeSeverity;
  result: 'all' | 'W' | 'D' | 'L';
  recentLimit: 'all' | 10 | 25 | 50 | 100;
  ratingBucket: 'all' | 'lower' | 'similar' | 'higher';
  pattern: 'all' | MistakePatternId;
}

export const DEFAULT_MISTAKE_FILTERS: MistakeFilters = {
  source: 'all',
  color: 'all',
  phase: 'all',
  severity: 'all',
  result: 'all',
  recentLimit: 'all',
  ratingBucket: 'all',
  pattern: 'all',
};

export interface MistakePatternMeta {
  id: MistakePatternId;
  label: string;
  shortLabel: string;
  summary: string;
  drill: string;
  severityWeight: number;
}

export const MISTAKE_PATTERN_META: Record<MistakePatternId, MistakePatternMeta> = {
  'hanging-piece': {
    id: 'hanging-piece',
    label: 'Hanging piece',
    shortLabel: 'Hanging',
    summary: 'Moved a piece onto an undefended square or left a piece en prise.',
    drill: 'Before every move, run a 2-second blunder check: is anything I own attacked and undefended?',
    severityWeight: 1.25,
  },
  fork: {
    id: 'fork',
    label: 'Fork / double attack',
    shortLabel: 'Fork',
    summary: 'Allowed an opponent piece to attack two valuable targets at once.',
    drill: 'Watch knight jumps and queen/pawn checks — avoid lining up your king, queen, and rooks on the same color or fork squares.',
    severityWeight: 1.2,
  },
  'pin-skewer': {
    id: 'pin-skewer',
    label: 'Pin or skewer',
    shortLabel: 'Pin / Skewer',
    summary: 'Aligned a piece with your king or a higher-value piece along a file, rank, or diagonal.',
    drill: 'Whenever a bishop, rook, or queen eyes your king or queen, check every square between them before moving.',
    severityWeight: 1.15,
  },
  'discovered-attack': {
    id: 'discovered-attack',
    label: 'Discovered attack / check',
    shortLabel: 'Discovered',
    summary: 'Allowed an opponent to move one piece and unleash a hidden attack from behind.',
    drill: 'Look past the blocking piece whenever a slider faces your king or queen — expect the blocker to move with tempo.',
    severityWeight: 1.15,
  },
  'back-rank-mate': {
    id: 'back-rank-mate',
    label: 'Back-rank / mate allowed',
    shortLabel: 'Mate threat',
    summary: 'Allowed a forced checkmate, often with the king trapped behind its own pawns.',
    drill: 'In middlegames and rook endgames, create luft (h3/h6 or g3/g6) and scan all opponent checks first.',
    severityWeight: 1.4,
  },
  'missed-mate': {
    id: 'missed-mate',
    label: 'Missed checkmate',
    shortLabel: 'Missed mate',
    summary: 'Had a forced checkmate available and played a slower move instead.',
    drill: 'When your attack breaks through, stop and calculate every forcing check from deepest to quietest.',
    severityWeight: 1.2,
  },
  'missed-tactic': {
    id: 'missed-tactic',
    label: 'Missed win / tactic',
    shortLabel: 'Missed tactic',
    summary: 'Overlooked a sharp winning capture, check, or forcing line while holding the edge.',
    drill: 'Practice CCT (Checks, Captures, Threats) on every sharp position before settling for a solid move.',
    severityWeight: 1.05,
  },
  'bad-trade': {
    id: 'bad-trade',
    label: 'Bad exchange / trade',
    shortLabel: 'Bad trade',
    summary: 'Captured a lower-value defended piece and lost material immediately.',
    drill: 'Count attackers and defenders carefully before any capture, especially with queens and rooks.',
    severityWeight: 1.1,
  },
  'king-safety': {
    id: 'king-safety',
    label: 'King safety slip',
    shortLabel: 'King safety',
    summary: 'Weakened your pawn shield, delayed castling, or stepped into a dangerous attack.',
    drill: 'Castle early and keep pawns in front of your king unmoved unless there is a concrete reason.',
    severityWeight: 1.15,
  },
  'opening-error': {
    id: 'opening-error',
    label: 'Opening inaccuracy',
    shortLabel: 'Opening',
    summary: 'Lost advantage in moves 1–12 before completing minor-piece development.',
    drill: 'Stick to core opening principles: control the center, develop knights before bishops, and avoid moving the same piece twice.',
    severityWeight: 0.9,
  },
  'endgame-error': {
    id: 'endgame-error',
    label: 'Endgame slip',
    shortLabel: 'Endgame',
    summary: 'Precision error in simplified positions where every tempo and pawn matters.',
    drill: 'Activate your king immediately in endgames and calculate pawn races and opposition two moves deeper.',
    severityWeight: 1.05,
  },
  'time-trouble': {
    id: 'time-trouble',
    label: 'Rushed / time trouble',
    shortLabel: 'Rushed',
    summary: 'Blundered quickly before verifying captures, checks, and opponent replies.',
    drill: 'Slow down after opponent captures or checks — spend at least 3–5 seconds verifying tactical safety.',
    severityWeight: 1.0,
  },
  'positional-drift': {
    id: 'positional-drift',
    label: 'Positional drift',
    shortLabel: 'Positional',
    summary: 'Conceded activity, space, or pawn structure gradually without an immediate tactic.',
    drill: 'Ask: which of my pieces is least active, and what is my opponent’s main positional plan?',
    severityWeight: 0.75,
  },
};

export interface AnalyzedMistakeMoment {
  id: string;
  game: SavedGame;
  ply: number;
  moveNumber: number;
  color: Color;
  san: string;
  uci: string;
  bestMoveSan?: string;
  bestMoveUci?: string;
  classification: MistakeSeverity;
  pattern: MistakePatternId;
  secondaryTags: MistakePatternId[];
  winProbLoss: number;
  winProbBefore?: number;
  winProbAfter?: number;
  evalBefore?: EvalScore;
  evalAfter?: EvalScore;
  phase: GamePhase;
  piece: PieceSymbol;
  openingName?: string;
  opponentName: string;
  opponentRating?: number;
  result: 'W' | 'D' | 'L' | '?';
  thinkTimeMs?: number;
  fenBefore: string;
  fenAfter: string;
}

export interface PatternBreakdownRow {
  id: MistakePatternId;
  label: string;
  shortLabel: string;
  summary: string;
  drill: string;
  count: number;
  blunderCount: number;
  mistakeCount: number;
  missCount: number;
  inaccuracyCount: number;
  sharePct: number;
  totalWinLoss: number;
  avgWinLoss: number;
  priorityScore: number;
}

export interface PhaseBreakdownRow {
  phase: GamePhase;
  label: string;
  moves: number;
  errors: number;
  blunders: number;
  errorRate: number;
  totalWinLoss: number;
  avgWinLoss: number;
}

export interface PieceBreakdownRow {
  piece: PieceSymbol;
  label: string;
  errors: number;
  blunders: number;
  totalWinLoss: number;
  sharePct: number;
}

export interface OpeningLeakRow {
  key: string;
  name: string;
  eco?: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  scorePct: number;
  avgAccuracy: number | null;
  errorsPerGame: number;
  totalWinLoss: number;
  blunders: number;
}

export interface ColorMistakeSplit {
  games: number;
  errors: number;
  blunders: number;
  errorsPerGame: number;
  avgAccuracy: number | null;
  avgWinLossPerGame: number;
}

export interface ImprovementAction {
  rank: number;
  title: string;
  reason: string;
  drill: string;
  patternId?: MistakePatternId;
  metric: string;
}

export interface TrendComparison {
  available: boolean;
  earlierGames: number;
  recentGames: number;
  earlierErrorsPerGame: number;
  recentErrorsPerGame: number;
  earlierAvgAccuracy: number | null;
  recentAvgAccuracy: number | null;
  errorDelta: number; // negative = improved!
  accuracyDelta: number | null; // positive = improved!
}

export interface CombinedMistakeReport {
  totalGamesPool: number;
  reviewedGamesPool: number;
  unreviewedGamesPool: number;
  filteredGamesCount: number;
  filteredReviewedMoves: number;
  totalErrorsAllPatterns: number; // before pattern drill-down filter
  totalErrors: number;
  blunders: number;
  mistakes: number;
  misses: number;
  inaccuracies: number;
  avgAccuracy: number | null;
  avgWinLossPerGame: number;
  errorsPerGame: number;
  patternStats: PatternBreakdownRow[];
  phaseStats: PhaseBreakdownRow[];
  pieceStats: PieceBreakdownRow[];
  colorSplit: {white: ColorMistakeSplit; black: ColorMistakeSplit};
  openingLeaks: OpeningLeakRow[];
  trend: TrendComparison;
  actionPlan: ImprovementAction[];
  topMoments: AnalyzedMistakeMoment[];
  sourceCounts: {local: number; 'chess.com': number; lichess: number};
}

const PIECE_VAL: Record<PieceSymbol, number> = {p: 1, n: 3, b: 3, r: 5, q: 9, k: 0};
const PIECE_LABEL: Record<PieceSymbol, string> = {
  p: 'Pawn',
  n: 'Knight',
  b: 'Bishop',
  r: 'Rook',
  q: 'Queen',
  k: 'King',
};

const FILES = 'abcdefgh';

function sqToCoords(sq: string): [number, number] {
  return [FILES.indexOf(sq[0]), Number(sq[1]) - 1];
}

function coordsToSq(f: number, r: number): Square | null {
  if (f < 0 || f > 7 || r < 0 || r > 7) return null;
  return `${FILES[f]}${r + 1}` as Square;
}

function materialTotal(fen: string): number {
  const board = fen.split(' ')[0] ?? '';
  let sum = 0;
  for (const ch of board) {
    const low = ch.toLowerCase() as PieceSymbol;
    if (PIECE_VAL[low]) sum += PIECE_VAL[low];
  }
  return sum;
}

function detectPhase(fen: string, ply: number): GamePhase {
  const mat = materialTotal(fen);
  if (mat <= 22 || (ply >= 52 && mat <= 30)) return 'endgame';
  if (ply <= 24) return 'opening';
  return 'middlegame';
}

function getGameResult(g: SavedGame): 'W' | 'D' | 'L' | '?' {
  if (g.result === '1/2-1/2') return 'D';
  if (g.result !== '1-0' && g.result !== '0-1') return '?';
  const color = g.playerColor ?? 'w';
  if (color === 'w') return g.result === '1-0' ? 'W' : 'L';
  return g.result === '0-1' ? 'W' : 'L';
}

function normalizeSource(src: SavedGame['source']): 'local' | 'chess.com' | 'lichess' {
  if (src === 'chess.com') return 'chess.com';
  if (src === 'lichess') return 'lichess';
  return 'local';
}

function isErrorClassification(c?: MoveClassification): c is MistakeSeverity {
  return c === 'blunder' || c === 'mistake' || c === 'miss' || c === 'inaccuracy';
}

function findPlayerMate(score: EvalScore | undefined, color: Color): number | null {
  if (!score || score.mate === null || score.mate === undefined) return null;
  return color === 'w' ? score.mate : -score.mate;
}

/**
 * Counts how many valuable targets of `victimColor` are attacked from `fromSq`
 * on the given board state (for fork detection).
 */
function countForkTargets(chess: Chess, fromSq: Square, victimColor: Color): number {
  const opp: Color = victimColor === 'w' ? 'b' : 'w';
  const attackerPiece = chess.get(fromSq);
  if (!attackerPiece || attackerPiece.color !== opp) return 0;

  // Use a temporary board copy with turn = attacker to check all captures + king attacks from fromSq
  const fenParts = chess.fen().split(' ');
  fenParts[1] = opp;
  fenParts[3] = '-';
  let test: Chess;
  try {
    test = new Chess(fenParts.join(' '));
  } catch {
    return 0;
  }

  let valuableTargets = 0;
  const attVal = PIECE_VAL[attackerPiece.type];
  const board = test.board();

  // Check if attacker gives check to victim king
  for (let r = 0; r < 8; r += 1) {
    for (let f = 0; f < 8; f += 1) {
      const p = board[r][f];
      if (!p || p.color !== victimColor) continue;
      const sq = coordsToSq(f, r);
      if (!sq) continue;
      const attacks = test.attackers(sq, opp);
      if (!attacks.includes(fromSq)) continue;
      if (p.type === 'k') {
        valuableTargets += 1;
        continue;
      }
      const pVal = PIECE_VAL[p.type];
      if (pVal < 3) continue;
      const defended = test.isAttacked(sq, victimColor);
      if (pVal >= 9 || pVal > attVal || !defended) {
        valuableTargets += 1;
      }
    }
  }
  return valuableTargets;
}

/**
 * Checks whether a sliding piece at `sliderSq` creates a pin or skewer against `victimColor`
 * along one of the 8 ray directions.
 */
function detectsPinOrSkewer(chess: Chess, sliderSq: Square, victimColor: Color): boolean {
  const slider = chess.get(sliderSq);
  if (!slider) return false;
  if (slider.type !== 'b' && slider.type !== 'r' && slider.type !== 'q') return false;

  const dirs: Array<[number, number]> = [];
  if (slider.type === 'b' || slider.type === 'q') {
    dirs.push([1, 1], [1, -1], [-1, 1], [-1, -1]);
  }
  if (slider.type === 'r' || slider.type === 'q') {
    dirs.push([1, 0], [-1, 0], [0, 1], [0, -1]);
  }

  const [sf, sr] = sqToCoords(sliderSq);
  for (const [df, dr] of dirs) {
    let first: {type: PieceSymbol; sq: Square} | null = null;
    for (let step = 1; step < 8; step += 1) {
      const sq = coordsToSq(sf + df * step, sr + dr * step);
      if (!sq) break;
      const p = chess.get(sq);
      if (!p) continue;
      if (p.color !== victimColor) break;
      if (!first) {
        first = {type: p.type, sq};
      } else {
        const firstVal = first.type === 'k' ? 100 : PIECE_VAL[first.type];
        const secondVal = p.type === 'k' ? 100 : PIECE_VAL[p.type];
        const sliderVal = PIECE_VAL[slider.type];
        // Pin: smaller/medium piece in front of King or Queen/Rook
        // Skewer: King or Queen/Rook in front of another valuable piece
        if (
          (p.type === 'k' && firstVal >= 1) ||
          (secondVal >= 5 && firstVal >= 3 && secondVal > sliderVal) ||
          (firstVal >= 5 && secondVal >= 3 && firstVal > sliderVal)
        ) {
          return true;
        }
        break;
      }
    }
  }
  return false;
}

function classifyMistakePatterns(
  move: AnalyzedMove,
  playerAvgMoveMs: number | null
): {primary: MistakePatternId; secondary: MistakePatternId[]; phase: GamePhase; piece: PieceSymbol} {
  const phase = detectPhase(move.fenBefore, move.ply);
  const secondary: MistakePatternId[] = [];
  const winLoss = move.winProbLoss ?? 0;

  // Determine moved piece
  let piece: PieceSymbol = 'p';
  let wasCapture = false;
  let capturedVal = 0;
  try {
    const before = new Chess(move.fenBefore);
    const mp = before.get(move.from as Square);
    if (mp) piece = mp.type;
    const cap = before.get(move.to as Square);
    if (cap) {
      wasCapture = true;
      capturedVal = PIECE_VAL[cap.type];
    }
  } catch {
    // ignore invalid fen
  }

  // 1. Mate checks (highest priority)
  const mateBefore = findPlayerMate(move.evalBefore, move.color);
  const mateAfter = findPlayerMate(move.evalAfter, move.color);
  if (mateAfter !== null && mateAfter < 0) {
    // Check if it looks like a back-rank mate
    try {
      const after = new Chess(move.fenAfter);
      const backRank = move.color === 'w' ? '1' : '8';
      const kingSq = after
        .board()
        .flat()
        .find((p) => p && p.color === move.color && p.type === 'k')?.square;
      if (kingSq && kingSq.endsWith(backRank)) {
        secondary.push('king-safety');
      }
    } catch {
      // ignore
    }
    return {primary: 'back-rank-mate', secondary, phase, piece};
  }
  if (mateBefore !== null && mateBefore > 0 && (mateAfter === null || mateAfter <= 0)) {
    return {primary: 'missed-mate', secondary, phase, piece};
  }

  // 2. Time trouble / rushed check (tracked as primary only if sharp drop or secondary tag)
  const isRushed =
    move.thinkTimeMs !== undefined &&
    move.thinkTimeMs > 0 &&
    (move.thinkTimeMs < 2500 ||
      (playerAvgMoveMs !== null && playerAvgMoveMs > 5000 && move.thinkTimeMs < playerAvgMoveMs * 0.35));
  if (isRushed) secondary.push('time-trouble');

  // 3. Tactical board inspection on fenAfter
  const mover = move.color;
  const opp: Color = mover === 'w' ? 'b' : 'w';
  let hangingFound = false;
  let badTradeFound = false;
  let forkFound = false;
  let pinSkewerFound = false;
  let discoveredFound = false;
  let kingSafetyFound = false;

  try {
    const after = new Chess(move.fenAfter);
    const destSq = move.to as Square;
    const movedPiece = after.get(destSq);

    // Check bad trade directly
    if (wasCapture && movedPiece && movedPiece.type !== 'k' && PIECE_VAL[movedPiece.type] > capturedVal) {
      const defended = after.isAttacked(destSq, opp);
      if (defended && winLoss >= 6) {
        badTradeFound = true;
      }
    }

    // Check moved piece hanging
    if (movedPiece && movedPiece.color === mover && movedPiece.type !== 'k') {
      const attacked = after.isAttacked(destSq, opp);
      const defended = after.isAttacked(destSq, mover);
      const movedVal = PIECE_VAL[movedPiece.type];
      if (attacked && !defended && movedVal >= 3 && winLoss >= 5) {
        hangingFound = true;
      } else if (attacked && defended && movedVal >= 5 && winLoss >= 7) {
        // Rook/Queen attacked by potentially minor piece
        const oppAttackers = after.attackers(destSq, opp);
        const cheaperAttacker = oppAttackers.some((sq) => {
          const ap = after.get(sq);
          return ap && ap.type !== 'k' && PIECE_VAL[ap.type] < movedVal;
        });
        if (cheaperAttacker) hangingFound = true;
      }
    }

    // Check if any OTHER valuable piece was left hanging
    const oppLegalMoves = after.moves({verbose: true});
    if (!hangingFound && winLoss >= 5) {
      const leavesHanging = oppLegalMoves.some((om: Move) => {
        if (!om.captured) return false;
        const capVal = PIECE_VAL[om.captured];
        const attVal = PIECE_VAL[om.piece];
        if (capVal < 3) return false;
        return capVal > attVal || !after.isAttacked(om.to, mover);
      });
      if (leavesHanging) hangingFound = true;
    }

    // Check opponent's top forcing reply (prefer engine PV reply if available)
    const oppReplyCandidates: Array<Move> = [];
    const pvReplyUci = move.bestLinePvUci?.[1];
    if (pvReplyUci && pvReplyUci.length >= 4) {
      const found = oppLegalMoves.find(
        (om) => `${om.from}${om.to}${om.promotion ?? ''}` === pvReplyUci
      );
      if (found) oppReplyCandidates.push(found);
    }
    // Also check top captures/checks from opponent legal moves (capped for performance)
    for (const om of oppLegalMoves) {
      if (oppReplyCandidates.length >= 10) break;
      if (om.san.includes('+') || om.captured || om.piece === 'n' || om.piece === 'q' || om.piece === 'b' || om.piece === 'r') {
        if (!oppReplyCandidates.includes(om)) oppReplyCandidates.push(om);
      }
    }

    for (const om of oppReplyCandidates) {
      const sim = new Chess(after.fen());
      const played = sim.move({from: om.from, to: om.to, promotion: om.promotion});
      if (!played) continue;

      if (!forkFound && winLoss >= 6) {
        const targets = countForkTargets(sim, played.to, mover);
        if (targets >= 2) forkFound = true;
      }
      if (!pinSkewerFound && winLoss >= 6) {
        if (detectsPinOrSkewer(sim, played.to, mover)) pinSkewerFound = true;
      }
      if (!discoveredFound && winLoss >= 8 && played.san.includes('+')) {
        // Did check come from a DIFFERENT square than the piece that just moved?
        const kingSq = sim
          .board()
          .flat()
          .find((p) => p && p.color === mover && p.type === 'k')?.square;
        if (kingSq) {
          const checkAttackers = sim.attackers(kingSq, opp);
          if (checkAttackers.some((sq) => sq !== played.to)) {
            discoveredFound = true;
          }
        }
      }
      if (forkFound && (pinSkewerFound || discoveredFound)) break;
    }

    // Check king safety slips
    if (
      piece === 'k' ||
      (move.san !== 'O-O' &&
        move.san !== 'O-O-O' &&
        oppLegalMoves.some((om) => om.san.includes('+') || om.san.includes('#')) &&
        winLoss >= 9)
    ) {
      kingSafetyFound = true;
    }
  } catch {
    // ignore invalid FEN
  }

  // Record secondary tags
  if (hangingFound) secondary.push('hanging-piece');
  if (badTradeFound) secondary.push('bad-trade');
  if (forkFound) secondary.push('fork');
  if (pinSkewerFound) secondary.push('pin-skewer');
  if (discoveredFound) secondary.push('discovered-attack');
  if (kingSafetyFound) secondary.push('king-safety');

  // Choose most specific & actionable primary pattern
  let primary: MistakePatternId;
  if (badTradeFound) primary = 'bad-trade';
  else if (forkFound) primary = 'fork';
  else if (discoveredFound) primary = 'discovered-attack';
  else if (pinSkewerFound) primary = 'pin-skewer';
  else if (hangingFound) primary = 'hanging-piece';
  else if (
    (move.classification === 'miss' || ((move.winProbBefore ?? 50) >= 58 && winLoss >= 14)) &&
    move.bestMoveUci &&
    move.bestMoveUci !== move.uci
  ) {
    primary = 'missed-tactic';
  } else if (kingSafetyFound) primary = 'king-safety';
  else if (isRushed && winLoss >= 9) primary = 'time-trouble';
  else if (phase === 'opening' && move.ply <= 24 && winLoss >= 6) primary = 'opening-error';
  else if (phase === 'endgame' && winLoss >= 6) primary = 'endgame-error';
  else if (winLoss >= 14) primary = 'missed-tactic';
  else primary = 'positional-drift';

  const dedupSecondary = secondary.filter((t) => t !== primary);
  return {primary, secondary: dedupSecondary, phase, piece};
}

function getFilteredGamesBase(
  allGames: SavedGame[],
  filters: MistakeFilters,
  playerRating: number
): SavedGame[] {
  const withReview = allGames.filter(
    (g) => g.analyzedMoves && g.analyzedMoves.some((m) => isErrorClassification(m.classification) || m.classification === 'best' || m.classification === 'good')
  );

  // Sort newest first
  const sorted = [...withReview].sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const filtered = sorted.filter((g) => {
    const src = normalizeSource(g.source);
    if (filters.source !== 'all' && src !== filters.source) return false;

    const pColor: Color = g.playerColor ?? 'w';
    if (filters.color !== 'all' && pColor !== filters.color) return false;

    const res = getGameResult(g);
    if (filters.result !== 'all' && res !== filters.result) return false;

    if (filters.ratingBucket !== 'all' && g.engineElo) {
      const refRating = g.playerRatingAfter
        ? g.playerRatingAfter - (g.playerRatingDelta ?? 0)
        : playerRating;
      const diff = g.engineElo - refRating;
      if (filters.ratingBucket === 'lower' && diff >= -75) return false;
      if (filters.ratingBucket === 'similar' && (diff < -75 || diff > 75)) return false;
      if (filters.ratingBucket === 'higher' && diff <= 75) return false;
    } else if (filters.ratingBucket !== 'all' && !g.engineElo) {
      return false;
    }

    return true;
  });

  if (filters.recentLimit !== 'all') {
    return filtered.slice(0, filters.recentLimit);
  }
  return filtered;
}

export function buildCombinedMistakeReport(
  allGames: SavedGame[],
  filters: MistakeFilters,
  playerRating: number
): CombinedMistakeReport {
  const sourceCounts = {local: 0, 'chess.com': 0, lichess: 0};
  let reviewedGamesPool = 0;
  for (const g of allGames) {
    sourceCounts[normalizeSource(g.source)] += 1;
    const hasAnalyzed = Boolean(
      g.analyzedMoves?.some((m) => m.classification)
    );
    if (hasAnalyzed) reviewedGamesPool += 1;
  }

  const filteredGames = getFilteredGamesBase(allGames, filters, playerRating);
  const allMoments: AnalyzedMistakeMoment[] = [];
  let filteredReviewedMoves = 0;

  const phaseRaw: Record<GamePhase, {moves: number; errors: number; blunders: number; totalWinLoss: number}> = {
    opening: {moves: 0, errors: 0, blunders: 0, totalWinLoss: 0},
    middlegame: {moves: 0, errors: 0, blunders: 0, totalWinLoss: 0},
    endgame: {moves: 0, errors: 0, blunders: 0, totalWinLoss: 0},
  };

  const colorRaw: Record<Color, {games: number; errors: number; blunders: number; accs: number[]; totalWinLoss: number}> = {
    w: {games: 0, errors: 0, blunders: 0, accs: [], totalWinLoss: 0},
    b: {games: 0, errors: 0, blunders: 0, accs: [], totalWinLoss: 0},
  };

  const openingMap = new Map<
    string,
    {name: string; eco?: string; games: number; wins: number; draws: number; losses: number; accs: number[]; errors: number; blunders: number; totalWinLoss: number}
  >();

  const perGameStats: Array<{date: string; errors: number; acc: number | null}> = [];
  const allAccs: number[] = [];

  for (const g of filteredGames) {
    const pColor: Color = g.playerColor ?? 'w';
    const res = getGameResult(g);
    const opponentName = pColor === 'w' ? g.black : g.white;
    const moves = g.analyzedMoves ?? [];
    const pgnTimes = g.pgn ? extractMoveTimesFromPgn(g.pgn) : [];

    // Compute player's average move time for this game
    const myTimes: number[] = [];
    for (let i = 0; i < moves.length; i += 1) {
      const m = moves[i];
      if (m.color !== pColor) continue;
      const t = m.thinkTimeMs ?? pgnTimes[i];
      if (typeof t === 'number' && t > 0) myTimes.push(t);
    }
    const avgMoveMs =
      myTimes.length >= 4 ? myTimes.reduce((a, b) => a + b, 0) / myTimes.length : null;

    const myAcc = g.summary
      ? pColor === 'b'
        ? g.summary.blackAccuracy
        : g.summary.whiteAccuracy
      : null;
    if (myAcc !== null && Number.isFinite(myAcc) && myAcc > 0) {
      allAccs.push(myAcc);
      colorRaw[pColor].accs.push(myAcc);
    }
    colorRaw[pColor].games += 1;

    const opKey = (g.openingName || '').trim() || 'Unknown opening';
    const opEntry = openingMap.get(opKey) ?? {
      name: opKey,
      eco: g.eco,
      games: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      accs: [],
      errors: 0,
      blunders: 0,
      totalWinLoss: 0,
    };
    opEntry.games += 1;
    if (res === 'W') opEntry.wins += 1;
    else if (res === 'D') opEntry.draws += 1;
    else if (res === 'L') opEntry.losses += 1;
    if (myAcc !== null && myAcc > 0) opEntry.accs.push(myAcc);

    let gameErrors = 0;

    for (let i = 0; i < moves.length; i += 1) {
      const m = moves[i];
      if (m.color !== pColor || !m.classification) continue;
      const phase = detectPhase(m.fenBefore, m.ply);
      if (filters.phase !== 'all' && phase !== filters.phase) continue;

      filteredReviewedMoves += 1;
      phaseRaw[phase].moves += 1;

      if (!isErrorClassification(m.classification)) continue;
      if (filters.severity !== 'all' && m.classification !== filters.severity) continue;

      const thinkMs = m.thinkTimeMs ?? pgnTimes[i];
      const enrichedMove: AnalyzedMove =
        thinkMs !== undefined && m.thinkTimeMs === undefined ? {...m, thinkTimeMs: thinkMs} : m;

      const {primary, secondary, piece} = classifyMistakePatterns(enrichedMove, avgMoveMs);
      const loss = Math.max(0, m.winProbLoss ?? 0);

      phaseRaw[phase].errors += 1;
      phaseRaw[phase].totalWinLoss += loss;
      if (m.classification === 'blunder') phaseRaw[phase].blunders += 1;

      colorRaw[pColor].errors += 1;
      colorRaw[pColor].totalWinLoss += loss;
      if (m.classification === 'blunder') colorRaw[pColor].blunders += 1;

      opEntry.errors += 1;
      opEntry.totalWinLoss += loss;
      if (m.classification === 'blunder') opEntry.blunders += 1;

      gameErrors += 1;

      allMoments.push({
        id: `${g.id}:${m.ply}`,
        game: g,
        ply: m.ply,
        moveNumber: Math.ceil(m.ply / 2),
        color: m.color,
        san: m.san,
        uci: m.uci,
        bestMoveSan: m.bestMoveSan,
        bestMoveUci: m.bestMoveUci,
        classification: m.classification,
        pattern: primary,
        secondaryTags: secondary,
        winProbLoss: Math.round(loss * 10) / 10,
        winProbBefore: m.winProbBefore,
        winProbAfter: m.winProbAfter,
        evalBefore: m.evalBefore,
        evalAfter: m.evalAfter,
        phase,
        piece,
        openingName: g.openingName || m.openingName,
        opponentName,
        opponentRating: g.engineElo,
        result: res,
        thinkTimeMs: thinkMs,
        fenBefore: m.fenBefore,
        fenAfter: m.fenAfter,
      });
    }

    openingMap.set(opKey, opEntry);
    perGameStats.push({date: g.date || '', errors: gameErrors, acc: myAcc});
  }

  // Pattern aggregation across all moments (before pattern drill-down filter so the chart stays full)
  const patMap = new Map<
    MistakePatternId,
    {count: number; blunders: number; mistakes: number; misses: number; inaccuracies: number; winLoss: number}
  >();
  for (const m of allMoments) {
    const row = patMap.get(m.pattern) ?? {
      count: 0,
      blunders: 0,
      mistakes: 0,
      misses: 0,
      inaccuracies: 0,
      winLoss: 0,
    };
    row.count += 1;
    row.winLoss += m.winProbLoss;
    if (m.classification === 'blunder') row.blunders += 1;
    else if (m.classification === 'mistake') row.mistakes += 1;
    else if (m.classification === 'miss') row.misses += 1;
    else row.inaccuracies += 1;
    patMap.set(m.pattern, row);
  }

  const totalErrorsAll = allMoments.length;
  const patternStats: PatternBreakdownRow[] = Array.from(patMap.entries())
    .map(([id, st]) => {
      const meta = MISTAKE_PATTERN_META[id];
      const avgWinLoss = st.count > 0 ? st.winLoss / st.count : 0;
      const priorityScore = (st.winLoss + st.blunders * 8) * meta.severityWeight;
      return {
        id,
        label: meta.label,
        shortLabel: meta.shortLabel,
        summary: meta.summary,
        drill: meta.drill,
        count: st.count,
        blunderCount: st.blunders,
        mistakeCount: st.mistakes,
        missCount: st.misses,
        inaccuracyCount: st.inaccuracies,
        sharePct: totalErrorsAll > 0 ? Math.round((st.count / totalErrorsAll) * 100) : 0,
        totalWinLoss: Math.round(st.winLoss * 10) / 10,
        avgWinLoss: Math.round(avgWinLoss * 10) / 10,
        priorityScore,
      };
    })
    .sort((a, b) => b.totalWinLoss - a.totalWinLoss || b.count - a.count);

  // Apply pattern drill-down filter for moments & piece breakdown
  const scopedMoments =
    filters.pattern === 'all'
      ? allMoments
      : allMoments.filter(
          (m) => m.pattern === filters.pattern || m.secondaryTags.includes(filters.pattern as MistakePatternId)
        );

  let blunders = 0;
  let mistakes = 0;
  let misses = 0;
  let inaccuracies = 0;
  let totalWinLossScoped = 0;
  const pieceMap = new Map<PieceSymbol, {errors: number; blunders: number; winLoss: number}>();

  for (const m of scopedMoments) {
    totalWinLossScoped += m.winProbLoss;
    if (m.classification === 'blunder') blunders += 1;
    else if (m.classification === 'mistake') mistakes += 1;
    else if (m.classification === 'miss') misses += 1;
    else inaccuracies += 1;

    const pRow = pieceMap.get(m.piece) ?? {errors: 0, blunders: 0, winLoss: 0};
    pRow.errors += 1;
    pRow.winLoss += m.winProbLoss;
    if (m.classification === 'blunder') pRow.blunders += 1;
    pieceMap.set(m.piece, pRow);
  }

  const pieceStats: PieceBreakdownRow[] = (['q', 'r', 'b', 'n', 'p', 'k'] as PieceSymbol[])
    .map((p) => {
      const r = pieceMap.get(p) ?? {errors: 0, blunders: 0, winLoss: 0};
      return {
        piece: p,
        label: PIECE_LABEL[p],
        errors: r.errors,
        blunders: r.blunders,
        totalWinLoss: Math.round(r.winLoss * 10) / 10,
        sharePct: scopedMoments.length > 0 ? Math.round((r.errors / scopedMoments.length) * 100) : 0,
      };
    })
    .filter((p) => p.errors > 0)
    .sort((a, b) => b.totalWinLoss - a.totalWinLoss || b.errors - a.errors);

  const phaseStats: PhaseBreakdownRow[] = (['opening', 'middlegame', 'endgame'] as GamePhase[]).map(
    (ph) => {
      const r = phaseRaw[ph];
      return {
        phase: ph,
        label: ph === 'opening' ? 'Opening' : ph === 'middlegame' ? 'Middlegame' : 'Endgame',
        moves: r.moves,
        errors: r.errors,
        blunders: r.blunders,
        errorRate: r.moves > 0 ? Math.round((r.errors / r.moves) * 1000) / 10 : 0,
        totalWinLoss: Math.round(r.totalWinLoss * 10) / 10,
        avgWinLoss: r.errors > 0 ? Math.round((r.totalWinLoss / r.errors) * 10) / 10 : 0,
      };
    }
  );

  const mkColorSplit = (c: Color): ColorMistakeSplit => {
    const r = colorRaw[c];
    return {
      games: r.games,
      errors: r.errors,
      blunders: r.blunders,
      errorsPerGame: r.games > 0 ? Math.round((r.errors / r.games) * 10) / 10 : 0,
      avgAccuracy:
        r.accs.length > 0 ? Math.round((r.accs.reduce((a, b) => a + b, 0) / r.accs.length) * 10) / 10 : null,
      avgWinLossPerGame: r.games > 0 ? Math.round((r.totalWinLoss / r.games) * 10) / 10 : 0,
    };
  };

  const openingLeaks: OpeningLeakRow[] = Array.from(openingMap.entries())
    .filter(([name]) => name !== 'Unknown opening' || openingMap.size === 1)
    .map(([key, o]) => {
      const completed = o.wins + o.draws + o.losses;
      return {
        key,
        name: o.name,
        eco: o.eco,
        games: o.games,
        wins: o.wins,
        draws: o.draws,
        losses: o.losses,
        scorePct: completed > 0 ? Math.round(((o.wins + o.draws * 0.5) / completed) * 100) : 0,
        avgAccuracy:
          o.accs.length > 0 ? Math.round((o.accs.reduce((a, b) => a + b, 0) / o.accs.length) * 10) / 10 : null,
        errorsPerGame: o.games > 0 ? Math.round((o.errors / o.games) * 10) / 10 : 0,
        totalWinLoss: Math.round(o.totalWinLoss * 10) / 10,
        blunders: o.blunders,
      };
    })
    .sort((a, b) => b.totalWinLoss - a.totalWinLoss || b.errorsPerGame - a.errorsPerGame)
    .slice(0, 8);

  // Trend: compare recent half vs earlier half (perGameStats is newest-first)
  let trend: TrendComparison = {
    available: false,
    earlierGames: 0,
    recentGames: 0,
    earlierErrorsPerGame: 0,
    recentErrorsPerGame: 0,
    earlierAvgAccuracy: null,
    recentAvgAccuracy: null,
    errorDelta: 0,
    accuracyDelta: null,
  };
  if (perGameStats.length >= 6) {
    const mid = Math.floor(perGameStats.length / 2);
    const recent = perGameStats.slice(0, mid);
    const earlier = perGameStats.slice(mid);
    const recentErr = recent.reduce((s, x) => s + x.errors, 0) / recent.length;
    const earlierErr = earlier.reduce((s, x) => s + x.errors, 0) / earlier.length;
    const recentAccs = recent.map((x) => x.acc).filter((v): v is number => v !== null && v > 0);
    const earlierAccs = earlier.map((x) => x.acc).filter((v): v is number => v !== null && v > 0);
    const recentAvgAcc = recentAccs.length > 0 ? recentAccs.reduce((a, b) => a + b, 0) / recentAccs.length : null;
    const earlierAvgAcc = earlierAccs.length > 0 ? earlierAccs.reduce((a, b) => a + b, 0) / earlierAccs.length : null;
    trend = {
      available: true,
      earlierGames: earlier.length,
      recentGames: recent.length,
      earlierErrorsPerGame: Math.round(earlierErr * 10) / 10,
      recentErrorsPerGame: Math.round(recentErr * 10) / 10,
      earlierAvgAccuracy: earlierAvgAcc !== null ? Math.round(earlierAvgAcc * 10) / 10 : null,
      recentAvgAccuracy: recentAvgAcc !== null ? Math.round(recentAvgAcc * 10) / 10 : null,
      errorDelta: Math.round((recentErr - earlierErr) * 10) / 10,
      accuracyDelta:
        recentAvgAcc !== null && earlierAvgAcc !== null
          ? Math.round((recentAvgAcc - earlierAvgAcc) * 10) / 10
          : null,
    };
  }

  // Build prioritized Actionable Improvement Plan
  const actionPlan: ImprovementAction[] = [];
  const topPatterns = [...patternStats]
    .filter((p) => p.id !== 'positional-drift' || patternStats.length <= 2)
    .sort((a, b) => b.priorityScore - a.priorityScore)
    .slice(0, 3);

  topPatterns.forEach((p, idx) => {
    actionPlan.push({
      rank: idx + 1,
      title: `Cut down ${p.label.toLowerCase()}`,
      reason: `${p.count} error${p.count === 1 ? '' : 's'} (${p.sharePct}% of mistakes, ${p.blunderCount} blunder${p.blunderCount === 1 ? '' : 's'}) cost you ${p.totalWinLoss.toFixed(0)} win% points.`,
      drill: p.drill,
      patternId: p.id,
      metric: `-${p.totalWinLoss.toFixed(0)}% win`,
    });
  });

  // Add weakest phase or weakest color if significant
  const worstPhase = [...phaseStats]
    .filter((p) => p.moves >= 10 && p.errors >= 2)
    .sort((a, b) => b.errorRate - a.errorRate)[0];
  if (worstPhase && actionPlan.length < 4) {
    actionPlan.push({
      rank: actionPlan.length + 1,
      title: `Focus on your ${worstPhase.label.toLowerCase()}`,
      reason: `Your highest error rate is in the ${worstPhase.label.toLowerCase()} (${worstPhase.errorRate}% of moves, ${worstPhase.blunders} blunder${worstPhase.blunders === 1 ? '' : 's'}).`,
      drill:
        worstPhase.phase === 'opening'
          ? 'Review the first 10 moves of your weakest opening and memorize the main plan.'
          : worstPhase.phase === 'endgame'
          ? 'Drill basic king-and-pawn and rook endgames — calculate pawn races before moving.'
          : 'Pause before each move in complex middlegames to check opponent forcing threats.',
      metric: `${worstPhase.errorRate}% err`,
    });
  }

  const topMoments = [...scopedMoments]
    .sort((a, b) => b.winProbLoss - a.winProbLoss || (b.classification === 'blunder' ? 1 : 0) - (a.classification === 'blunder' ? 1 : 0))
    .slice(0, 60);

  return {
    totalGamesPool: allGames.length,
    reviewedGamesPool,
    unreviewedGamesPool: Math.max(0, allGames.length - reviewedGamesPool),
    filteredGamesCount: filteredGames.length,
    filteredReviewedMoves,
    totalErrorsAllPatterns: totalErrorsAll,
    totalErrors: scopedMoments.length,
    blunders,
    mistakes,
    misses,
    inaccuracies,
    avgAccuracy:
      allAccs.length > 0 ? Math.round((allAccs.reduce((a, b) => a + b, 0) / allAccs.length) * 10) / 10 : null,
    avgWinLossPerGame:
      filteredGames.length > 0 ? Math.round((totalWinLossScoped / filteredGames.length) * 10) / 10 : 0,
    errorsPerGame:
      filteredGames.length > 0 ? Math.round((scopedMoments.length / filteredGames.length) * 10) / 10 : 0,
    patternStats,
    phaseStats,
    pieceStats,
    colorSplit: {white: mkColorSplit('w'), black: mkColorSplit('b')},
    openingLeaks,
    trend,
    actionPlan,
    topMoments,
    sourceCounts,
  };
}
