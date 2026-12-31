import {extractMoveTimesFromPgn} from './playerAnalytics';
import {AnalyzedMove, Color, EvalScore, MoveClassification, PieceSymbol, SavedGame} from './types';

export type MistakePatternId =
  | 'hanging-piece'
  | 'fork'
  | 'pin-skewer'
  | 'discovered-attack'
  | 'overloaded-defender'
  | 'deflection'
  | 'decoy'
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
  'overloaded-defender': {
    id: 'overloaded-defender',
    label: 'Overloaded defender',
    shortLabel: 'Overloaded',
    summary: 'One piece was asked to defend two threatened targets at once, letting the opponent overwhelm it.',
    drill: 'Count how many key squares each defender protects — reinforce or trade before a single piece carries two duties.',
    severityWeight: 1.15,
  },
  deflection: {
    id: 'deflection',
    label: 'Deflection',
    shortLabel: 'Deflection',
    summary: 'An opponent forcing move lured a critical defender away from your king, back rank, or another piece.',
    drill: 'Before recapturing or chasing a piece, ask: what square or piece am I leaving unguarded?',
    severityWeight: 1.15,
  },
  decoy: {
    id: 'decoy',
    label: 'Decoy / attraction',
    shortLabel: 'Decoy',
    summary: 'A check or bait move pulled your king or queen onto a vulnerable tactical square.',
    drill: 'Check every follow-up fork, pin, or mate before accepting a free-looking sacrifice with your king or queen.',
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
  summaryOnlyGamesPool: number;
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

type CellPiece = {type: PieceSymbol; color: Color} | null;
type FastBoard = CellPiece[]; // 64 squares: idx = rank * 8 + file (rank 0 = '1', rank 7 = '8')

function sqToIdx(sq: string): number {
  if (sq.length < 2) return -1;
  const f = sq.charCodeAt(0) - 97;
  const r = sq.charCodeAt(1) - 49;
  if (f < 0 || f > 7 || r < 0 || r > 7) return -1;
  return r * 8 + f;
}

function parseFastBoard(fen: string): {board: FastBoard; wKing: number; bKing: number} {
  const board: FastBoard = new Array(64).fill(null);
  let wKing = -1;
  let bKing = -1;
  const placement = fen.split(' ')[0] ?? '';
  let r = 7;
  let f = 0;
  for (let i = 0; i < placement.length; i += 1) {
    const ch = placement[i];
    if (ch === '/') {
      r -= 1;
      f = 0;
    } else if (ch >= '1' && ch <= '8') {
      f += ch.charCodeAt(0) - 48;
    } else {
      const isUpper = ch >= 'A' && ch <= 'Z';
      const low = ch.toLowerCase() as PieceSymbol;
      if (r >= 0 && r < 8 && f >= 0 && f < 8 && (low === 'p' || low === 'n' || low === 'b' || low === 'r' || low === 'q' || low === 'k')) {
        const idx = r * 8 + f;
        const color: Color = isUpper ? 'w' : 'b';
        board[idx] = {type: low, color};
        if (low === 'k') {
          if (color === 'w') wKing = idx;
          else bKing = idx;
        }
      }
      f += 1;
    }
  }
  return {board, wKing, bKing};
}

const KNIGHT_DELTAS: Array<[number, number]> = [
  [-2, -1], [-2, 1], [-1, -2], [-1, 2],
  [1, -2], [1, 2], [2, -1], [2, 1],
];
const DIAG_DIRS: Array<[number, number]> = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const ORTH_DIRS: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/**
 * Finds the lowest-value piece of `attackerColor` that attacks `targetIdx` (or -1 if unattacked).
 */
function minAttackerVal(board: FastBoard, targetIdx: number, attackerColor: Color): number {
  const tf = targetIdx & 7;
  const tr = targetIdx >> 3;
  let best = Infinity;

  // Pawn attacks
  const pr = attackerColor === 'w' ? tr - 1 : tr + 1;
  if (pr >= 0 && pr < 8) {
    if (tf > 0) {
      const p = board[pr * 8 + tf - 1];
      if (p && p.color === attackerColor && p.type === 'p') return 1;
    }
    if (tf < 7) {
      const p = board[pr * 8 + tf + 1];
      if (p && p.color === attackerColor && p.type === 'p') return 1;
    }
  }

  // Knight attacks
  for (let i = 0; i < 8; i += 1) {
    const f = tf + KNIGHT_DELTAS[i][0];
    const r = tr + KNIGHT_DELTAS[i][1];
    if (f < 0 || f > 7 || r < 0 || r > 7) continue;
    const p = board[r * 8 + f];
    if (p && p.color === attackerColor && p.type === 'n') best = Math.min(best, 3);
  }

  // Diagonal sliders (bishop/queen)
  for (let d = 0; d < 4; d += 1) {
    const df = DIAG_DIRS[d][0];
    const dr = DIAG_DIRS[d][1];
    for (let step = 1; step < 8; step += 1) {
      const f = tf + df * step;
      const r = tr + dr * step;
      if (f < 0 || f > 7 || r < 0 || r > 7) break;
      const p = board[r * 8 + f];
      if (!p) continue;
      if (p.color === attackerColor) {
        if (p.type === 'b') best = Math.min(best, 3);
        else if (p.type === 'q') best = Math.min(best, 9);
        else if (p.type === 'k' && step === 1) best = Math.min(best, 100);
      }
      break;
    }
  }

  // Orthogonal sliders (rook/queen)
  for (let d = 0; d < 4; d += 1) {
    const df = ORTH_DIRS[d][0];
    const dr = ORTH_DIRS[d][1];
    for (let step = 1; step < 8; step += 1) {
      const f = tf + df * step;
      const r = tr + dr * step;
      if (f < 0 || f > 7 || r < 0 || r > 7) break;
      const p = board[r * 8 + f];
      if (!p) continue;
      if (p.color === attackerColor) {
        if (p.type === 'r') best = Math.min(best, 5);
        else if (p.type === 'q') best = Math.min(best, 9);
        else if (p.type === 'k' && step === 1) best = Math.min(best, 100);
      }
      break;
    }
  }

  // King adjacency (if not caught above)
  for (let df = -1; df <= 1; df += 1) {
    for (let dr = -1; dr <= 1; dr += 1) {
      if (df === 0 && dr === 0) continue;
      const f = tf + df;
      const r = tr + dr;
      if (f < 0 || f > 7 || r < 0 || r > 7) continue;
      const p = board[r * 8 + f];
      if (p && p.color === attackerColor && p.type === 'k') best = Math.min(best, 100);
    }
  }

  return best === Infinity ? -1 : best;
}

function isAttackedFast(board: FastBoard, targetIdx: number, attackerColor: Color): boolean {
  return minAttackerVal(board, targetIdx, attackerColor) !== -1;
}

/**
 * Counts valuable targets of `victimColor` attacked from `fromIdx` (direct O(1) ray/knight check).
 */
function countForkTargetsFast(board: FastBoard, fromIdx: number, victimColor: Color): number {
  const att = board[fromIdx];
  if (!att) return 0;
  const attVal = PIECE_VAL[att.type];
  const sf = fromIdx & 7;
  const sr = fromIdx >> 3;
  let targets = 0;

  const evalTarget = (idx: number) => {
    const p = board[idx];
    if (!p || p.color !== victimColor) return;
    if (p.type === 'k') {
      targets += 1;
      return;
    }
    const pv = PIECE_VAL[p.type];
    if (pv < 3) return;
    const defended = isAttackedFast(board, idx, victimColor);
    if (pv >= 9 || pv > attVal || !defended) targets += 1;
  };

  if (att.type === 'n') {
    for (let i = 0; i < 8; i += 1) {
      const f = sf + KNIGHT_DELTAS[i][0];
      const r = sr + KNIGHT_DELTAS[i][1];
      if (f >= 0 && f < 8 && r >= 0 && r < 8) evalTarget(r * 8 + f);
    }
  } else if (att.type === 'p') {
    const nr = att.color === 'w' ? sr + 1 : sr - 1;
    if (nr >= 0 && nr < 8) {
      if (sf > 0) evalTarget(nr * 8 + sf - 1);
      if (sf < 7) evalTarget(nr * 8 + sf + 1);
    }
  } else if (att.type === 'b' || att.type === 'r' || att.type === 'q') {
    const dirs =
      att.type === 'b'
        ? DIAG_DIRS
        : att.type === 'r'
        ? ORTH_DIRS
        : [...DIAG_DIRS, ...ORTH_DIRS];
    for (let d = 0; d < dirs.length; d += 1) {
      const df = dirs[d][0];
      const dr = dirs[d][1];
      for (let step = 1; step < 8; step += 1) {
        const f = sf + df * step;
        const r = sr + dr * step;
        if (f < 0 || f > 7 || r < 0 || r > 7) break;
        const idx = r * 8 + f;
        if (!board[idx]) continue;
        evalTarget(idx);
        break;
      }
    }
  }
  return targets;
}

/**
 * Checks whether a slider at `sliderIdx` creates a pin or skewer against `victimColor`.
 */
function detectsPinOrSkewerFast(board: FastBoard, sliderIdx: number, victimColor: Color): boolean {
  const slider = board[sliderIdx];
  if (!slider || (slider.type !== 'b' && slider.type !== 'r' && slider.type !== 'q')) return false;
  const dirs =
    slider.type === 'b'
      ? DIAG_DIRS
      : slider.type === 'r'
      ? ORTH_DIRS
      : [...DIAG_DIRS, ...ORTH_DIRS];
  const sf = sliderIdx & 7;
  const sr = sliderIdx >> 3;
  const sliderVal = PIECE_VAL[slider.type];

  for (let d = 0; d < dirs.length; d += 1) {
    const df = dirs[d][0];
    const dr = dirs[d][1];
    let firstType: PieceSymbol | null = null;
    for (let step = 1; step < 8; step += 1) {
      const f = sf + df * step;
      const r = sr + dr * step;
      if (f < 0 || f > 7 || r < 0 || r > 7) break;
      const p = board[r * 8 + f];
      if (!p) continue;
      if (p.color !== victimColor) break;
      if (!firstType) {
        firstType = p.type;
      } else {
        const firstVal = firstType === 'k' ? 100 : PIECE_VAL[firstType];
        const secondVal = p.type === 'k' ? 100 : PIECE_VAL[p.type];
        if (
          p.type === 'k' ||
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

function materialTotal(fen: string): number {
  const board = fen.split(' ')[0] ?? '';
  let sum = 0;
  for (let i = 0; i < board.length; i += 1) {
    const low = board[i].toLowerCase() as PieceSymbol;
    const v = PIECE_VAL[low];
    if (v) sum += v;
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

interface DiagnosisResult {
  primary: MistakePatternId;
  secondary: MistakePatternId[];
  phase: GamePhase;
  piece: PieceSymbol;
}

// Memoize tactical diagnosis per AnalyzedMove object so changing filters is sub-millisecond
const diagnosisCache = new WeakMap<AnalyzedMove, DiagnosisResult>();

export function diagnoseMovePattern(
  move: AnalyzedMove,
  playerAvgMoveMs: number | null = null
): DiagnosisResult {
  return classifyMistakePatterns(move, playerAvgMoveMs);
}

function classifyMistakePatterns(
  move: AnalyzedMove,
  playerAvgMoveMs: number | null
): DiagnosisResult {
  const cached = diagnosisCache.get(move);
  if (cached && move.thinkTimeMs === undefined) return cached;

  const phase = detectPhase(move.fenBefore, move.ply);
  const secondary: MistakePatternId[] = [];
  const winLoss = move.winProbLoss ?? 0;
  const mover = move.color;
  const opp: Color = mover === 'w' ? 'b' : 'w';

  const beforeParsed = parseFastBoard(move.fenBefore);
  const afterParsed = parseFastBoard(move.fenAfter);
  const fromIdx = sqToIdx(move.from);
  const toIdx = sqToIdx(move.to);
  const movedBefore = fromIdx >= 0 ? beforeParsed.board[fromIdx] : null;
  const capBefore = toIdx >= 0 ? beforeParsed.board[toIdx] : null;
  const piece: PieceSymbol = movedBefore?.type ?? 'p';
  const wasCapture = Boolean(capBefore);
  const capturedVal = capBefore ? PIECE_VAL[capBefore.type] : 0;

  // 1. Mate checks (highest priority)
  const mateBefore = findPlayerMate(move.evalBefore, mover);
  const mateAfter = findPlayerMate(move.evalAfter, mover);
  if (mateAfter !== null && mateAfter < 0) {
    const kIdx = mover === 'w' ? afterParsed.wKing : afterParsed.bKing;
    const kRank = kIdx >= 0 ? kIdx >> 3 : -1;
    if ((mover === 'w' && kRank === 0) || (mover === 'b' && kRank === 7)) {
      secondary.push('king-safety');
    }
    const res: DiagnosisResult = {primary: 'back-rank-mate', secondary, phase, piece};
    if (move.thinkTimeMs === undefined) diagnosisCache.set(move, res);
    return res;
  }
  if (mateBefore !== null && mateBefore > 0 && (mateAfter === null || mateAfter <= 0)) {
    const res: DiagnosisResult = {primary: 'missed-mate', secondary, phase, piece};
    if (move.thinkTimeMs === undefined) diagnosisCache.set(move, res);
    return res;
  }

  // 2. Time trouble / rushed check
  const isRushed =
    move.thinkTimeMs !== undefined &&
    move.thinkTimeMs > 0 &&
    (move.thinkTimeMs < 2500 ||
      (playerAvgMoveMs !== null && playerAvgMoveMs > 5000 && move.thinkTimeMs < playerAvgMoveMs * 0.35));
  if (isRushed) secondary.push('time-trouble');

  // 3. Direct O(1) board-array tactical checks
  let hangingFound = false;
  let badTradeFound = false;
  let forkFound = false;
  let pinSkewerFound = false;
  let discoveredFound = false;
  let overloadedFound = false;
  let deflectionFound = false;
  let decoyFound = false;
  let kingSafetyFound = false;

  const movedAfter = toIdx >= 0 ? afterParsed.board[toIdx] : null;
  if (movedAfter && movedAfter.color === mover && movedAfter.type !== 'k') {
    const movedVal = PIECE_VAL[movedAfter.type];
    const minOppAtt = minAttackerVal(afterParsed.board, toIdx, opp);
    const defended = isAttackedFast(afterParsed.board, toIdx, mover);

    if (wasCapture && movedVal > capturedVal && minOppAtt !== -1 && winLoss >= 6) {
      badTradeFound = true;
    }
    if (minOppAtt !== -1 && winLoss >= 5) {
      if ((!defended && movedVal >= 3) || (minOppAtt < movedVal && movedVal >= 3)) {
        hangingFound = true;
      }
    }
  }

  // Check if any OTHER valuable piece of mover was left hanging after this move
  if (!hangingFound && winLoss >= 5) {
    for (let idx = 0; idx < 64; idx += 1) {
      const p = afterParsed.board[idx];
      if (!p || p.color !== mover || p.type === 'k' || idx === toIdx) continue;
      const pv = PIECE_VAL[p.type];
      if (pv < 3) continue;
      const minOppAtt = minAttackerVal(afterParsed.board, idx, opp);
      if (minOppAtt === -1) continue;
      if (minOppAtt < pv || !isAttackedFast(afterParsed.board, idx, mover)) {
        hangingFound = true;
        break;
      }
    }
  }

  // Helper: check whether piece at `defIdx` is the sole defender of `targetIdx`
  const isSoleDefender = (board: FastBoard, defIdx: number, targetIdx: number, color: Color): boolean => {
    const saved = board[defIdx];
    if (!saved || saved.color !== color) return false;
    const target = board[targetIdx];
    if (!target || target.color !== color) return false;
    const wasDefended = isAttackedFast(board, targetIdx, color);
    if (!wasDefended) return false;
    board[defIdx] = null;
    const stillDefended = isAttackedFast(board, targetIdx, color);
    board[defIdx] = saved;
    return !stillDefended;
  };

  // Detect overloaded defenders: one friendly piece uniquely defending 2+ attacked valuable pieces
  const moverKingIdx = mover === 'w' ? afterParsed.wKing : afterParsed.bKing;
  if (winLoss >= 7) {
    const attackedValuable: number[] = [];
    for (let idx = 0; idx < 64; idx += 1) {
      const p = afterParsed.board[idx];
      if (!p || p.color !== mover) continue;
      if (p.type !== 'k' && PIECE_VAL[p.type] < 3) continue;
      if (isAttackedFast(afterParsed.board, idx, opp)) {
        attackedValuable.push(idx);
      }
    }
    if (attackedValuable.length >= 2) {
      const tempBoard = afterParsed.board.slice();
      for (let dIdx = 0; dIdx < 64; dIdx += 1) {
        const dp = tempBoard[dIdx];
        if (!dp || dp.color !== mover) continue;
        let soleCount = 0;
        for (let t = 0; t < attackedValuable.length; t += 1) {
          const tIdx = attackedValuable[t];
          if (tIdx !== dIdx && isSoleDefender(tempBoard, dIdx, tIdx, mover)) {
            soleCount += 1;
            if (soleCount >= 2) {
              overloadedFound = true;
              break;
            }
          }
        }
        if (overloadedFound) break;
      }
    }
  }

  // Check if any existing opponent slider pins/skewers mover's pieces or exposes a discovered check
  if (winLoss >= 6) {
    for (let idx = 0; idx < 64; idx += 1) {
      const p = afterParsed.board[idx];
      if (!p || p.color !== opp) continue;
      if ((p.type === 'b' || p.type === 'r' || p.type === 'q') && !pinSkewerFound) {
        if (detectsPinOrSkewerFast(afterParsed.board, idx, mover)) {
          pinSkewerFound = true;
        }
      }
      if (!forkFound && (p.type === 'n' || p.type === 'q' || p.type === 'r' || p.type === 'b')) {
        if (countForkTargetsFast(afterParsed.board, idx, mover) >= 2) {
          forkFound = true;
        }
      }
      if (pinSkewerFound && forkFound) break;
    }
  }

  // Check engine's top opponent reply (`bestLinePvUci[1]`) simulated directly on a 64-element slice
  const pvReply = move.bestLinePvUci?.[1];
  if (pvReply && pvReply.length >= 4 && winLoss >= 6) {
    const rFrom = sqToIdx(pvReply.slice(0, 2));
    const rTo = sqToIdx(pvReply.slice(2, 4));
    if (rFrom >= 0 && rTo >= 0 && afterParsed.board[rFrom]?.color === opp) {
      const simBoard = afterParsed.board.slice();
      const rp = simBoard[rFrom]!;
      const capturedByReply = simBoard[rTo];
      simBoard[rFrom] = null;
      simBoard[rTo] = rp;
      if (!forkFound && countForkTargetsFast(simBoard, rTo, mover) >= 2) {
        forkFound = true;
      }
      if (!pinSkewerFound && detectsPinOrSkewerFast(simBoard, rTo, mover)) {
        pinSkewerFound = true;
      }
      // Discovered check: after opponent moves rp from rFrom to rTo, a DIFFERENT opponent piece checks mover's king
      if (!discoveredFound && moverKingIdx >= 0 && isAttackedFast(simBoard, moverKingIdx, opp)) {
        const directCheck = countForkTargetsFast(simBoard, rTo, mover);
        if (directCheck === 0) discoveredFound = true;
      }
      // Deflection: reply captures or attacks a piece that was uniquely defending a high-value friendly target
      if (!deflectionFound && winLoss >= 8 && capturedByReply && capturedByReply.color === mover && capturedByReply.type !== 'k') {
        const prevBoard = afterParsed.board.slice();
        for (let tIdx = 0; tIdx < 64; tIdx += 1) {
          const tp = afterParsed.board[tIdx];
          if (!tp || tp.color !== mover || tIdx === rTo) continue;
          if (tp.type !== 'k' && PIECE_VAL[tp.type] < 5) continue;
          if (isAttackedFast(simBoard, tIdx, opp) && isSoleDefender(prevBoard, rTo, tIdx, mover)) {
            deflectionFound = true;
            break;
          }
        }
      }
      // Decoy: opponent checks/offers a piece onto `rTo` that is capturable by mover's king/queen and leads to a tactic
      const pvFollowUp = move.bestLinePvUci?.[2];
      if (!decoyFound && winLoss >= 9 && pvFollowUp && pvFollowUp.length >= 4 && rp.type !== 'k') {
        const fFrom = sqToIdx(pvFollowUp.slice(0, 2));
        const fTo = sqToIdx(pvFollowUp.slice(2, 4));
        const attractor = fFrom >= 0 ? simBoard[fFrom] : null;
        if (attractor && attractor.color === mover && fTo === rTo && (attractor.type === 'k' || attractor.type === 'q')) {
          const lureBoard = simBoard.slice();
          lureBoard[fFrom] = null;
          lureBoard[fTo] = attractor;
          for (let idx = 0; idx < 64; idx += 1) {
            const opPiece = lureBoard[idx];
            if (!opPiece || opPiece.color !== opp) continue;
            if (countForkTargetsFast(lureBoard, idx, mover) >= 2 || detectsPinOrSkewerFast(lureBoard, idx, mover)) {
              decoyFound = true;
              break;
            }
          }
        }
      }
    }
  }

  // Check king safety slips
  if (
    piece === 'k' ||
    (moverKingIdx >= 0 &&
      move.san !== 'O-O' &&
      move.san !== 'O-O-O' &&
      winLoss >= 9 &&
      isAttackedFast(afterParsed.board, moverKingIdx, opp))
  ) {
    kingSafetyFound = true;
  }

  // Record secondary tags
  if (hangingFound) secondary.push('hanging-piece');
  if (badTradeFound) secondary.push('bad-trade');
  if (forkFound) secondary.push('fork');
  if (pinSkewerFound) secondary.push('pin-skewer');
  if (discoveredFound) secondary.push('discovered-attack');
  if (overloadedFound) secondary.push('overloaded-defender');
  if (deflectionFound) secondary.push('deflection');
  if (decoyFound) secondary.push('decoy');
  if (kingSafetyFound) secondary.push('king-safety');

  // Choose most specific & actionable primary pattern
  let primary: MistakePatternId;
  if (badTradeFound) primary = 'bad-trade';
  else if (forkFound) primary = 'fork';
  else if (discoveredFound) primary = 'discovered-attack';
  else if (decoyFound) primary = 'decoy';
  else if (deflectionFound) primary = 'deflection';
  else if (overloadedFound) primary = 'overloaded-defender';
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
  const res: DiagnosisResult = {primary, secondary: dedupSecondary, phase, piece};
  if (move.thinkTimeMs === undefined) diagnosisCache.set(move, res);
  return res;
}

function getFilteredGamesBase(
  allGames: SavedGame[],
  filters: MistakeFilters,
  playerRating: number
): SavedGame[] {
  const withReview = allGames.filter(
    (g) => Boolean(g.analyzedMoves?.some((m) => Boolean(m.classification)))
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
  let summaryOnlyGamesPool = 0;
  for (const g of allGames) {
    sourceCounts[normalizeSource(g.source)] += 1;
    const hasAnalyzed = Boolean(g.analyzedMoves?.some((m) => Boolean(m.classification)));
    if (hasAnalyzed) {
      reviewedGamesPool += 1;
    } else if (g.summary) {
      summaryOnlyGamesPool += 1;
    }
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
    summaryOnlyGamesPool,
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
