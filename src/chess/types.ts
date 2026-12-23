export type Color = 'w' | 'b';

export type PieceSymbol = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export type MoveClassification =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

export type BoardThemeId = 'slate' | 'emerald' | 'walnut' | 'ocean';

export interface BoardTheme {
  id: BoardThemeId;
  name: string;
  light: string;
  dark: string;
  lastLight: string;
  lastDark: string;
  selected: string;
  coordLight: string;
  coordDark: string;
}

export const BOARD_THEMES: Record<BoardThemeId, BoardTheme> = {
  slate: {
    id: 'slate',
    name: 'Studio Slate',
    light: '#dee3ea',
    dark: '#7b8fa6',
    lastLight: '#cdd8b1',
    lastDark: '#92a878',
    selected: 'rgba(16, 185, 129, 0.42)',
    coordLight: '#475569',
    coordDark: '#f1f5f9',
  },
  emerald: {
    id: 'emerald',
    name: 'Classic Green',
    light: '#ebecd0',
    dark: '#739552',
    lastLight: '#f5f682',
    lastDark: '#b9ca43',
    selected: 'rgba(246, 246, 105, 0.55)',
    coordLight: '#5a783d',
    coordDark: '#ebecd0',
  },
  walnut: {
    id: 'walnut',
    name: 'Warm Walnut',
    light: '#f0d9b5',
    dark: '#b58863',
    lastLight: '#f7e58d',
    lastDark: '#c9b452',
    selected: 'rgba(20, 140, 90, 0.38)',
    coordLight: '#8c6239',
    coordDark: '#f0d9b5',
  },
  ocean: {
    id: 'ocean',
    name: 'Arctic Ice',
    light: '#e8eef5',
    dark: '#5d84a8',
    lastLight: '#b9dceb',
    lastDark: '#69a5c7',
    selected: 'rgba(14, 165, 233, 0.42)',
    coordLight: '#3c5e7d',
    coordDark: '#e8eef5',
  },
};

export interface EvalScore {
  /** Score in centipawns from WHITE's perspective. Null when mate is found. */
  cp: number | null;
  /** Moves to mate from WHITE's perspective (positive = white mates, negative = black mates). */
  mate: number | null;
}

export interface EngineLine {
  multipv: number;
  depth: number;
  score: EvalScore;
  /** UCI moves e.g. ["e2e4", "e7e5"] */
  pvUci: string[];
  /** SAN moves e.g. ["e4", "e5"] */
  pvSan: string[];
  nodes?: number;
  nps?: number;
  source?: string;
}

export interface AnalyzedMove {
  ply: number; // 1-indexed half-move
  color: Color;
  san: string;
  uci: string;
  from: string;
  to: string;
  fenBefore: string;
  fenAfter: string;
  classification?: MoveClassification;
  evalBefore?: EvalScore;
  evalAfter?: EvalScore;
  bestMoveUci?: string;
  bestMoveSan?: string;
  winProbBefore?: number; // from mover's perspective 0..100
  winProbAfter?: number;  // from mover's perspective 0..100
  winProbLoss?: number;
  bestLinePvSan?: string[];
  bestLinePvUci?: string[];
  bestLineScore?: EvalScore;
  openingName?: string;
  eco?: string;
  isOnlyMove?: boolean;
  isForced?: boolean;
  tacticalTags?: string[];
}

export type AppMode = 'play' | 'analyze';
export type RightPanelTab = 'analysis' | 'moves' | 'lines' | 'games' | 'puzzles';
export type EngineBackend = 'auto' | 'local-stockfish' | 'full-stockfish' | 'custom-uci' | 'builtin';

export interface EngineSettings {
  playerName: string;
  adaptiveEngine: boolean;
  showEvalDuringPlay: boolean;
  backend: EngineBackend;
  customUrl: string;
  multiPv: number; // 1..5
  analysisDepth: number; // 8..22
  reviewDepth: number; // 8..16
  engineSkill: number; // 0..20
  engineElo: number; // 800..3000 (approximate)
  limitByElo: boolean;
  showArrows: boolean;
  showBadges: boolean;
  autoAnalyze: boolean;
  soundEnabled: boolean;
  boardTheme: BoardThemeId;
  darkMode: boolean;
}

export const DEFAULT_SETTINGS: EngineSettings = {
  playerName: 'Player',
  adaptiveEngine: true,
  showEvalDuringPlay: false,
  backend: 'auto',
  customUrl: '',
  multiPv: 3,
  analysisDepth: 14,
  reviewDepth: 10,
  engineSkill: 0,
  engineElo: 700,
  limitByElo: true,
  showArrows: true,
  showBadges: true,
  autoAnalyze: true,
  soundEnabled: true,
  boardTheme: 'slate',
  darkMode: true,
};

export interface GameSummaryStats {
  whiteAccuracy: number;
  blackAccuracy: number;
  whiteEstElo: number;
  blackEstElo: number;
  whiteCounts: Partial<Record<MoveClassification, number>>;
  blackCounts: Partial<Record<MoveClassification, number>>;
}

export interface SavedGame {
  id: string;
  title: string;
  white: string;
  black: string;
  result: string; // '1-0' | '0-1' | '1/2-1/2' | '*'
  resultReason?: string;
  date: string;
  pgn: string;
  startFen?: string;
  moveCount: number;
  source: 'local' | 'lichess' | 'chess.com' | 'pgn';
  playerColor?: Color;
  engineElo?: number;
  openingName?: string;
  eco?: string;
  summary?: GameSummaryStats;
  analyzedMoves?: AnalyzedMove[];
}

export interface PartialGameState {
  pgn: string;
  fen: string;
  startFen?: string;
  orientation: Color;
  playerColor: Color;
  mode: AppMode;
  currentPly: number;
  white: string;
  black: string;
  result: string;
  resultReason?: string;
  updatedAt: string;
  isComplete: boolean;
  analyzedMoves?: AnalyzedMove[];
  summary?: GameSummaryStats;
}

export interface PuzzleItem {
  id: string;
  fen: string;
  /** UCI moves starting with the opponent's blunder move (to animate/apply) or the solution directly if setupMove is empty */
  setupMoveUci?: string;
  solutionUci: string[];
  rating: number;
  themes: string[];
  title: string;
  explanation: string;
  source: 'lichess' | 'curated';
}

export interface EngineStatus {
  state: 'idle' | 'loading' | 'ready' | 'analyzing' | 'error';
  name: string;
  detail?: string;
  depth?: number;
  nodes?: number;
  nps?: number;
}
