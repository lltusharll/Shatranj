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

export type BoardThemeId =
  | 'match'
  | 'emerald'
  | 'walnut'
  | 'slate'
  | 'ocean'
  | 'indigo'
  | 'sandstone'
  | 'olive'
  | 'rosewood';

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
  darkPalette?: {
    light: string;
    dark: string;
    lastLight: string;
    lastDark: string;
    coordLight: string;
    coordDark: string;
  };
}

export const BOARD_THEMES: Record<BoardThemeId, BoardTheme> = {
  match: {
    id: 'match',
    name: 'Match Theme',
    light: 'var(--board-light, #e6ebe7)',
    dark: 'var(--board-dark, #4f7a65)',
    lastLight: 'var(--board-last-light, #d8d5c2)',
    lastDark: 'var(--board-last-dark, #7c8462)',
    selected: 'var(--board-selected, rgba(79, 122, 101, 0.45))',
    coordLight: 'var(--board-coord-light, #3a5a4a)',
    coordDark: 'var(--board-coord-dark, #eef3ef)',
  },
  emerald: {
    id: 'emerald',
    name: 'Classic Green',
    light: '#eeeed2',
    dark: '#769656',
    lastLight: '#f6f682',
    lastDark: '#baca44',
    selected: 'rgba(246, 246, 105, 0.52)',
    coordLight: '#56703c',
    coordDark: '#eeeed2',
    darkPalette: {
      light: '#b4bea6',
      dark: '#526d42',
      lastLight: '#c9d17b',
      lastDark: '#7b8f42',
      coordLight: '#28381e',
      coordDark: '#e4ecd8',
    },
  },
  walnut: {
    id: 'walnut',
    name: 'Warm Walnut',
    light: '#f0d9b5',
    dark: '#b58863',
    lastLight: '#f7e58d',
    lastDark: '#c9b452',
    selected: 'rgba(20, 140, 90, 0.38)',
    coordLight: '#7c5634',
    coordDark: '#f5e6cc',
    darkPalette: {
      light: '#c2ab8e',
      dark: '#79573c',
      lastLight: '#d4ba72',
      lastDark: '#9c8241',
      coordLight: '#3c291b',
      coordDark: '#eee0cd',
    },
  },
  slate: {
    id: 'slate',
    name: 'Obsidian Slate',
    light: '#e2e6ec',
    dark: '#64748b',
    lastLight: '#cfd9b8',
    lastDark: '#869c77',
    selected: 'rgba(16, 185, 129, 0.4)',
    coordLight: '#475569',
    coordDark: '#f1f5f9',
    darkPalette: {
      light: '#a4b0c0',
      dark: '#4a5769',
      lastLight: '#a6ba9b',
      lastDark: '#637c66',
      coordLight: '#202936',
      coordDark: '#dce4ef',
    },
  },
  ocean: {
    id: 'ocean',
    name: 'Arctic Blue',
    light: '#e6eef5',
    dark: '#4e799e',
    lastLight: '#bfe0ee',
    lastDark: '#639ec0',
    selected: 'rgba(14, 165, 233, 0.42)',
    coordLight: '#355978',
    coordDark: '#eef4fa',
    darkPalette: {
      light: '#a2b7ca',
      dark: '#3d6180',
      lastLight: '#9cc1d6',
      lastDark: '#5280a1',
      coordLight: '#1c3042',
      coordDark: '#ddeaf5',
    },
  },
  indigo: {
    id: 'indigo',
    name: 'Royal Indigo',
    light: '#e8eaf2',
    dark: '#586592',
    lastLight: '#d4d6ee',
    lastDark: '#7a83b2',
    selected: 'rgba(99, 102, 241, 0.38)',
    coordLight: '#414c70',
    coordDark: '#f0f2f8',
    darkPalette: {
      light: '#a8afc9',
      dark: '#454e75',
      lastLight: '#b0b5db',
      lastDark: '#5e6694',
      coordLight: '#21263d',
      coordDark: '#e1e4f3',
    },
  },
  sandstone: {
    id: 'sandstone',
    name: 'Sandstone Clay',
    light: '#f2e6d8',
    dark: '#a67458',
    lastLight: '#f2d9a8',
    lastDark: '#c49a5d',
    selected: 'rgba(194, 118, 66, 0.4)',
    coordLight: '#754e38',
    coordDark: '#f6ede3',
    darkPalette: {
      light: '#c4ae9c',
      dark: '#78523e',
      lastLight: '#d4b581',
      lastDark: '#997449',
      coordLight: '#3d271c',
      coordDark: '#efe2d8',
    },
  },
  olive: {
    id: 'olive',
    name: 'Sage Linen',
    light: '#ecefe4',
    dark: '#748466',
    lastLight: '#e3e4b2',
    lastDark: '#9fa86a',
    selected: 'rgba(116, 132, 102, 0.45)',
    coordLight: '#505e44',
    coordDark: '#f1f4ea',
    darkPalette: {
      light: '#b2bba7',
      dark: '#58664b',
      lastLight: '#c4c887',
      lastDark: '#7d884f',
      coordLight: '#2a3222',
      coordDark: '#e4e9dc',
    },
  },
  rosewood: {
    id: 'rosewood',
    name: 'Rosewood',
    light: '#efe3e1',
    dark: '#8f5e5c',
    lastLight: '#ebd0b8',
    lastDark: '#b38172',
    selected: 'rgba(180, 96, 92, 0.4)',
    coordLight: '#69403e',
    coordDark: '#f5ecea',
    darkPalette: {
      light: '#bfa6a4',
      dark: '#6d4543',
      lastLight: '#cfa990',
      lastDark: '#946256',
      coordLight: '#38201f',
      coordDark: '#efe1e0',
    },
  },
};

export function resolveBoardTheme(themeId: BoardThemeId, isDark: boolean): BoardTheme {
  const base = BOARD_THEMES[themeId] ?? BOARD_THEMES.slate;
  if (!isDark || !base.darkPalette) return base;
  return {
    ...base,
    ...base.darkPalette,
  };
}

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
  /** Milliseconds the player spent thinking before playing this move */
  thinkTimeMs?: number;
}

export type AppMode = 'play' | 'analyze';
export type RightPanelTab = 'analysis' | 'moves' | 'lines' | 'games' | 'puzzles' | 'practice';
export type EngineBackend = 'auto' | 'local-stockfish' | 'full-stockfish' | 'custom-uci' | 'builtin';
export type EngineEvalSource = 'local' | 'cloud-first';

export type TimeControlCategory = 'untimed' | 'bullet' | 'blitz' | 'rapid' | 'classical' | 'custom';

export interface TimeControlConfig {
  id: string;
  label: string;
  category: TimeControlCategory;
  /** Starting clock per side in seconds (0 = untimed) */
  baseSeconds: number;
  /** Fischer increment added per move in seconds */
  incrementSeconds: number;
}

export const TIME_CONTROL_PRESETS: TimeControlConfig[] = [
  {id: 'untimed', label: 'Untimed', category: 'untimed', baseSeconds: 0, incrementSeconds: 0},
  {id: '1+0', label: '1+0', category: 'bullet', baseSeconds: 60, incrementSeconds: 0},
  {id: '1+1', label: '1+1', category: 'bullet', baseSeconds: 60, incrementSeconds: 1},
  {id: '2+1', label: '2+1', category: 'bullet', baseSeconds: 120, incrementSeconds: 1},
  {id: '3+0', label: '3+0', category: 'blitz', baseSeconds: 180, incrementSeconds: 0},
  {id: '3+2', label: '3+2', category: 'blitz', baseSeconds: 180, incrementSeconds: 2},
  {id: '5+0', label: '5+0', category: 'blitz', baseSeconds: 300, incrementSeconds: 0},
  {id: '5+3', label: '5+3', category: 'blitz', baseSeconds: 300, incrementSeconds: 3},
  {id: '10+0', label: '10+0', category: 'rapid', baseSeconds: 600, incrementSeconds: 0},
  {id: '10+5', label: '10+5', category: 'rapid', baseSeconds: 600, incrementSeconds: 5},
  {id: '15+10', label: '15+10', category: 'rapid', baseSeconds: 900, incrementSeconds: 10},
  {id: '30+0', label: '30+0', category: 'classical', baseSeconds: 1800, incrementSeconds: 0},
];

export interface EngineSettings {
  playerName: string;
  adaptiveEngine: boolean;
  showEvalDuringPlay: boolean;
  backend: EngineBackend;
  evalSource?: EngineEvalSource;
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
  coachEnabled: boolean;
  soundEnabled: boolean;
  boardTheme: BoardThemeId;
  darkMode: boolean;
  themeMode?: 'light' | 'dark' | 'system';
  autoQueen?: boolean;
  showCoordinates?: boolean;
  showLegalMoves?: boolean;
  keepScreenAwake?: boolean;
  lowTimeSound?: boolean;
  reviewViewMode?: 'simple' | 'advanced' | 'auto';
  preMoveChecklist?: boolean;
  homeMode?: 'classic' | 'goal';
  homeModeUserSelected?: boolean;
  showLiveTournaments: boolean;
  timeControl?: TimeControlConfig;
  board3dEnabled?: boolean;
  board3dPolarDeg?: number;
  board3dAzimuthDeg?: number;
  board3dDistance?: number;
}

export const DEFAULT_SETTINGS: EngineSettings = {
  playerName: 'Player',
  adaptiveEngine: true,
  showEvalDuringPlay: false,
  backend: 'auto',
  evalSource: 'local',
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
  coachEnabled: false,
  soundEnabled: true,
  boardTheme: 'match',
  darkMode: true,
  themeMode: 'dark',
  autoQueen: false,
  showCoordinates: true,
  showLegalMoves: true,
  keepScreenAwake: true,
  lowTimeSound: true,
  reviewViewMode: 'auto',
  preMoveChecklist: false,
  homeMode: 'goal',
  showLiveTournaments: true,
  timeControl: TIME_CONTROL_PRESETS[0],
  board3dEnabled: false,
  board3dPolarDeg: 44,
  board3dAzimuthDeg: 0,
  board3dDistance: 12.6,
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
  fen?: string;
  startFen?: string;
  moveCount: number;
  source: 'local' | 'lichess' | 'chess.com' | 'pgn' | 'study';
  playerColor?: Color;
  engineElo?: number;
  playerRatingAfter?: number;
  playerRatingDelta?: number;
  engineRatingAfter?: number;
  engineRatingDelta?: number;
  openingName?: string;
  eco?: string;
  summary?: GameSummaryStats;
  analyzedMoves?: AnalyzedMove[];
  clocksMs?: {w: number; b: number};
  clockConfig?: {baseSeconds: number; incrementSeconds: number};
  isLive?: boolean;
  liveGameId?: string;
  liveRoundId?: string;
  lastMoveAt?: number;
  moveClocksMs?: Array<number | null>;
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
  opponentType?: 'engine' | 'pass_and_play';
  passAndPlayViewMode?: 'tabletop' | 'auto_flip' | 'fixed';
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
  source: 'lichess' | 'chesscom' | 'curated';
}

export interface BroadcastRoundSummary {
  id: string;
  name: string;
  ongoing?: boolean;
  finished?: boolean;
  startsAt?: number;
  url?: string;
}

export interface LiveBroadcastTournament {
  id: string;
  name: string;
  location?: string;
  tc?: string;
  playersSummary?: string;
  url?: string;
  tier?: number;
  defaultRoundId?: string;
  dates?: number[];
  latestDateMs?: number;
  isUpcoming?: boolean;
  rounds: BroadcastRoundSummary[];
}

export interface LiveArenaTournament {
  id: string;
  name: string;
  status: 'created' | 'started' | 'finished';
  perfName: string;
  variantKey: string;
  clockLabel: string;
  nbPlayers: number;
  startsAt?: number;
  finishesAt?: number;
  rated: boolean;
}

export interface LiveBoardGame {
  id: string;
  roundId?: string;
  roundLabel?: string;
  white: string;
  black: string;
  whiteRating?: number;
  blackRating?: number;
  whiteTitle?: string;
  blackTitle?: string;
  result: string;
  status?: string;
  speed?: string;
  openingName?: string;
  pgn: string;
  lastFen?: string;
  lastMove?: {from: string; to: string};
  moveCount: number;
  isLive: boolean;
  turn?: Color;
  lastMoveAt?: number;
  sourceUrl?: string;
  clocksMs?: {w: number; b: number};
  clockConfig?: {baseSeconds: number; incrementSeconds: number};
  moveClocksMs?: Array<number | null>;
}

export interface BroadcastStandingRow {
  rank: number;
  name: string;
  title?: string;
  rating?: number;
  ratingDiff?: number;
  fed?: string;
  team?: string;
  score: number;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  hasWdl?: boolean;
  performance?: number;
  tiebreak?: number;
  tiebreakCode?: string;
  fideId?: string;
}

export interface EngineStatus {
  state: 'idle' | 'loading' | 'ready' | 'analyzing' | 'error';
  name: string;
  detail?: string;
  depth?: number;
  nodes?: number;
  nps?: number;
}

export interface FollowedPlayer {
  id: string;
  displayName: string;
  title?: string;
  federation?: string;
  fideId?: string;
  chessComUsername?: string;
  lichessUsername?: string;
  avatarUrl?: string;
  ratingsSnapshot?: {
    fideStandard?: number;
    fideRapid?: number;
    fideBlitz?: number;
    chessComBlitz?: number;
    chessComRapid?: number;
    chessComBullet?: number;
    lichessBlitz?: number;
    lichessRapid?: number;
    lichessBullet?: number;
  };
  aliases: string[];
  followedAt: string;
}
