import {DEFAULT_PLAYER_RATING, PlayerRating} from './rating';
import {
  DEFAULT_TRAINING_PROGRESS,
  EndgameDrillResult,
  loadEndgameResults,
  loadRepertoireMastery,
  loadTrainingProgress,
  loadWoodpeckerState,
  RepertoireMasteryEntry,
  saveEndgameResults,
  saveRepertoireMastery,
  saveTrainingProgress,
  saveWoodpeckerState,
  TrainingProgress,
  WoodpeckerState,
} from './drillsStorage';
import {loadAcceptedAlternatives, saveAcceptedAlternatives} from './repertoireRepair';
import {
  loadPersonalRepertoire,
  PersonalRepertoireLine,
  savePersonalRepertoire,
} from './personalRepertoire';
import {ChessStudy, loadStudies, saveStudies} from './studiesStorage';
import {JournalEntry, loadJournalEntries, saveJournalEntries} from './performanceJournal';
import {DEFAULT_SETTINGS, EngineSettings, FollowedPlayer, PartialGameState, PuzzleItem, SavedGame} from './types';

const KEYS = {
  settings: 'shatranj_settings_v1',
  partial: 'shatranj_partial_v1',
  games: 'shatranj_saved_games_v1',
  puzzleStreak: 'shatranj_puzzle_streak_v1',
  cachedPuzzles: 'shatranj_cached_puzzles_v1',
  lastSyncAt: 'shatranj_last_sync_v1',
  rating: 'shatranj_rating_v1',
  blindfoldStats: 'shatranj_blindfold_stats_v1',
  followedPlayers: 'shatranj_followed_players_v1',
  userProfile: 'shatranj_user_profile_v1',
  blunderPuzzles: 'shatranj_blunder_puzzles_v1',
};

// Backward-compatible fallback keys from earlier Apex Chess naming
const LEGACY_KEYS = {
  settings: 'apex_chess_settings_v1',
  partial: 'apex_chess_partial_v1',
  games: 'apex_chess_saved_games_v1',
  puzzleStreak: 'apex_chess_puzzle_streak_v1',
};

export interface PuzzleStats {
  streak: number;
  bestStreak: number;
  solvedCount: number;
  solvedIds: string[];
  rating?: number;
  rd?: number;
  volatility?: number;
  lastDelta?: number;
  attempts?: number;
}

export interface UserProfile {
  username: string;
  chessComUsername?: string;
  lichessUsername?: string;
  country?: string;
  bio?: string;
  avatarDataUrl?: string;
  preferredMode?: 'online' | 'offline';
  setupCompleted: boolean;
  updatedAt: string;
}

export const DEFAULT_USER_PROFILE: UserProfile = {
  username: '',
  preferredMode: 'online',
  setupCompleted: false,
  updatedAt: '',
};

export interface BlindfoldSessionEntry {
  date: string;
  kind: 'rush' | 'memory' | 'quiz';
  label: string;
  scoreText: string;
}

export interface BlindfoldStats {
  coordRush: {
    games: number;
    bestScore: number;
    totalCorrect: number;
    totalAttempts: number;
  };
  memoryFlash: {
    rounds: number;
    correct: number;
    streak: number;
    bestStreak: number;
  };
  quizzes: {
    answered: number;
    correct: number;
    streak: number;
    bestStreak: number;
    byKind: Record<string, {answered: number; correct: number}>;
  };
  recentSessions: BlindfoldSessionEntry[];
}

export const DEFAULT_BLINDFOLD_STATS: BlindfoldStats = {
  coordRush: {games: 0, bestScore: 0, totalCorrect: 0, totalAttempts: 0},
  memoryFlash: {rounds: 0, correct: 0, streak: 0, bestStreak: 0},
  quizzes: {answered: 0, correct: 0, streak: 0, bestStreak: 0, byKind: {}},
  recentSessions: [],
};

function readWithFallback(key: string, legacyKey?: string): string | null {
  try {
    return localStorage.getItem(key) ?? (legacyKey ? localStorage.getItem(legacyKey) : null);
  } catch {
    return null;
  }
}

export function loadSettings(): EngineSettings {
  try {
    const raw = readWithFallback(KEYS.settings, LEGACY_KEYS.settings);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<EngineSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      homeMode: parsed.homeModeUserSelected ? parsed.homeMode ?? DEFAULT_SETTINGS.homeMode : DEFAULT_SETTINGS.homeMode,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: EngineSettings): void {
  try {
    localStorage.setItem(KEYS.settings, JSON.stringify(settings));
  } catch {
    // ignore quota errors
  }
}

export function loadPlayerRating(): PlayerRating {
  try {
    const raw = localStorage.getItem(KEYS.rating);
    if (!raw) return DEFAULT_PLAYER_RATING;
    const parsed = JSON.parse(raw) as Partial<PlayerRating>;
    const merged: PlayerRating = {...DEFAULT_PLAYER_RATING, ...parsed};
    // Migrate untouched profiles that defaulted to 1500 before any rated game was played
    if (merged.gamesPlayed === 0 && merged.rating === 1500 && (!merged.history || merged.history.length === 0)) {
      return DEFAULT_PLAYER_RATING;
    }
    return merged;
  } catch {
    return DEFAULT_PLAYER_RATING;
  }
}

export function savePlayerRating(rating: PlayerRating): void {
  try {
    localStorage.setItem(KEYS.rating, JSON.stringify(rating));
  } catch {
    // ignore quota errors
  }
}

export function loadUserProfile(): UserProfile {
  try {
    const raw = localStorage.getItem(KEYS.userProfile);
    if (!raw) return DEFAULT_USER_PROFILE;
    return {...DEFAULT_USER_PROFILE, ...(JSON.parse(raw) as Partial<UserProfile>)};
  } catch {
    return DEFAULT_USER_PROFILE;
  }
}

export function saveUserProfile(profile: UserProfile): void {
  try {
    localStorage.setItem(KEYS.userProfile, JSON.stringify(profile));
  } catch {
    // ignore quota errors (e.g. if avatar was unexpectedly large)
    try {
      const {avatarDataUrl: _drop, ...slim} = profile;
      localStorage.setItem(KEYS.userProfile, JSON.stringify(slim));
    } catch {
      // ignore
    }
  }
}

export function loadPartialGame(): PartialGameState | null {
  try {
    const raw = readWithFallback(KEYS.partial, LEGACY_KEYS.partial);
    if (!raw) return null;
    return JSON.parse(raw) as PartialGameState;
  } catch {
    return null;
  }
}

export function savePartialGame(state: PartialGameState | null): void {
  try {
    if (!state) {
      localStorage.removeItem(KEYS.partial);
      return;
    }
    localStorage.setItem(KEYS.partial, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

export function loadSavedGames(): SavedGame[] {
  try {
    const raw = readWithFallback(KEYS.games, LEGACY_KEYS.games);
    if (!raw) return [];
    const list = JSON.parse(raw) as SavedGame[];
    if (!Array.isArray(list)) return [];
    // Strictly exclude incomplete/partial games and strip bulky per-move review arrays
    return list
      .filter((g) => g && g.result && g.result !== '*')
      .map(({analyzedMoves: _drop, ...slim}) => slim);
  } catch {
    return [];
  }
}

export function saveGamesList(games: SavedGame[]): void {
  // Store only what the history table displays plus PGN so reviews regenerate cleanly on demand
  const slimList = games
    .filter((g) => g && g.result && g.result !== '*')
    .slice(0, 250)
    .map(({analyzedMoves: _drop, ...slim}) => slim);
  try {
    localStorage.setItem(KEYS.games, JSON.stringify(slimList));
  } catch {
    try {
      localStorage.setItem(KEYS.games, JSON.stringify(slimList.slice(0, 120)));
    } catch {
      // ignore
    }
  }
}

export function loadPuzzleStats(): PuzzleStats {
  try {
    const raw = readWithFallback(KEYS.puzzleStreak, LEGACY_KEYS.puzzleStreak);
    if (!raw) return {streak: 0, bestStreak: 0, solvedCount: 0, solvedIds: [], rating: 1200, rd: 350, volatility: 0.06, attempts: 0};
    const parsed = JSON.parse(raw) as PuzzleStats;
    return {
      streak: Number(parsed.streak) || 0,
      bestStreak: Number(parsed.bestStreak) || 0,
      solvedCount: Number(parsed.solvedCount) || 0,
      solvedIds: Array.isArray(parsed.solvedIds) ? parsed.solvedIds : [],
      rating: typeof parsed.rating === 'number' ? parsed.rating : 1200,
      rd: typeof parsed.rd === 'number' ? parsed.rd : 350,
      volatility: typeof parsed.volatility === 'number' ? parsed.volatility : 0.06,
      lastDelta: typeof parsed.lastDelta === 'number' ? parsed.lastDelta : undefined,
      attempts: Number(parsed.attempts) || 0,
    };
  } catch {
    return {streak: 0, bestStreak: 0, solvedCount: 0, solvedIds: [], rating: 1200, rd: 350, volatility: 0.06, attempts: 0};
  }
}

export function savePuzzleStats(stats: PuzzleStats): void {
  try {
    localStorage.setItem(
      KEYS.puzzleStreak,
      JSON.stringify({...stats, solvedIds: stats.solvedIds.slice(-200)})
    );
  } catch {
    // ignore
  }
}

export function loadBlunderPuzzles(): PuzzleItem[] {
  try {
    const raw = localStorage.getItem(KEYS.blunderPuzzles);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PuzzleItem[];
    return Array.isArray(parsed)
      ? parsed.filter((p) => p && typeof p.id === 'string' && typeof p.fen === 'string' && Array.isArray(p.solutionUci) && p.solutionUci.length > 0)
      : [];
  } catch {
    return [];
  }
}

export function saveBlunderPuzzles(items: PuzzleItem[]): void {
  try {
    localStorage.setItem(KEYS.blunderPuzzles, JSON.stringify(items.slice(0, 60)));
  } catch {
    // ignore quota errors
  }
}

export function loadCachedPuzzles(): PuzzleItem[] {
  try {
    const raw = localStorage.getItem(KEYS.cachedPuzzles);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PuzzleItem[];
    return Array.isArray(parsed)
      ? parsed.filter((p) => p && typeof p.id === 'string' && typeof p.fen === 'string' && Array.isArray(p.solutionUci) && p.solutionUci.length > 0)
      : [];
  } catch {
    return [];
  }
}

export function saveCachedPuzzles(puzzles: PuzzleItem[]): void {
  try {
    // Store up to 240 most recently pulled rated online puzzles cleanly
    localStorage.setItem(KEYS.cachedPuzzles, JSON.stringify(puzzles.slice(0, 240)));
  } catch {
    try {
      localStorage.setItem(KEYS.cachedPuzzles, JSON.stringify(puzzles.slice(0, 100)));
    } catch {
      // ignore
    }
  }
}

export function loadLastSyncTime(): string | null {
  try {
    return localStorage.getItem(KEYS.lastSyncAt);
  } catch {
    return null;
  }
}

export function saveLastSyncTime(iso: string): void {
  try {
    localStorage.setItem(KEYS.lastSyncAt, iso);
  } catch {
    // ignore
  }
}

export function loadBlindfoldStats(): BlindfoldStats {
  try {
    const raw = localStorage.getItem(KEYS.blindfoldStats);
    const legacyBest = Number(localStorage.getItem('shatranj_coord_rush_best_v1') || 0);
    if (!raw) {
      return {
        ...DEFAULT_BLINDFOLD_STATS,
        coordRush: {...DEFAULT_BLINDFOLD_STATS.coordRush, bestScore: legacyBest},
      };
    }
    const parsed = JSON.parse(raw) as Partial<BlindfoldStats>;
    return {
      coordRush: {
        ...DEFAULT_BLINDFOLD_STATS.coordRush,
        ...parsed.coordRush,
        bestScore: Math.max(parsed.coordRush?.bestScore ?? 0, legacyBest),
      },
      memoryFlash: {...DEFAULT_BLINDFOLD_STATS.memoryFlash, ...parsed.memoryFlash},
      quizzes: {
        ...DEFAULT_BLINDFOLD_STATS.quizzes,
        ...parsed.quizzes,
        byKind: parsed.quizzes?.byKind ?? {},
      },
      recentSessions: Array.isArray(parsed.recentSessions) ? parsed.recentSessions.slice(0, 15) : [],
    };
  } catch {
    return DEFAULT_BLINDFOLD_STATS;
  }
}

export function saveBlindfoldStats(stats: BlindfoldStats): void {
  try {
    localStorage.setItem(
      KEYS.blindfoldStats,
      JSON.stringify({...stats, recentSessions: stats.recentSessions.slice(0, 15)})
    );
  } catch {
    // ignore
  }
}

export function loadFollowedPlayers(): FollowedPlayer[] {
  try {
    const raw = localStorage.getItem(KEYS.followedPlayers);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as FollowedPlayer[];
    return Array.isArray(parsed)
      ? parsed.filter((p) => p && typeof p.id === 'string' && typeof p.displayName === 'string')
      : [];
  } catch {
    return [];
  }
}

export function saveFollowedPlayers(players: FollowedPlayer[]): void {
  try {
    localStorage.setItem(KEYS.followedPlayers, JSON.stringify(players.slice(0, 60)));
  } catch {
    // ignore quota errors
  }
}

export interface ProfileBackup {
  app: 'shatranj';
  version: 1;
  exportedAt: string;
  settings: EngineSettings;
  rating: PlayerRating;
  games: SavedGame[];
  puzzleStats: PuzzleStats;
  blindfoldStats: BlindfoldStats;
  followedPlayers?: FollowedPlayer[];
  userProfile?: UserProfile;
  trainingProgress?: TrainingProgress;
  woodpeckerState?: WoodpeckerState | null;
  repertoireMastery?: Record<string, RepertoireMasteryEntry>;
  endgameResults?: EndgameDrillResult[];
  blunderPuzzles?: PuzzleItem[];
  acceptedRepertoireLines?: string[];
  personalRepertoireLines?: PersonalRepertoireLine[];
  studies?: ChessStudy[];
  journalEntries?: JournalEntry[];
}

export function exportProfileBackup(): ProfileBackup {
  return {
    app: 'shatranj',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: loadSettings(),
    rating: loadPlayerRating(),
    games: loadSavedGames().filter((g) => g.source === 'local' && g.result && g.result !== '*'),
    puzzleStats: loadPuzzleStats(),
    blindfoldStats: loadBlindfoldStats(),
    followedPlayers: loadFollowedPlayers(),
    userProfile: loadUserProfile(),
    trainingProgress: loadTrainingProgress(),
    woodpeckerState: loadWoodpeckerState(),
    repertoireMastery: loadRepertoireMastery(),
    endgameResults: loadEndgameResults(),
    blunderPuzzles: loadBlunderPuzzles(),
    acceptedRepertoireLines: loadAcceptedAlternatives(),
    personalRepertoireLines: loadPersonalRepertoire(),
    studies: loadStudies(),
    journalEntries: loadJournalEntries(),
  };
}

export function importProfileBackup(
  rawJson: string
): {ok: true; backup: ProfileBackup} | {ok: false; error: string} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {ok: false, error: 'Invalid JSON backup file.'};
  }
  if (!parsed || typeof parsed !== 'object') {
    return {ok: false, error: 'Invalid profile backup format.'};
  }

  const obj = parsed as Partial<ProfileBackup>;
  if (obj.app !== 'shatranj' && !obj.settings && !obj.rating && !obj.games) {
    return {ok: false, error: 'This file does not look like a Shatranj profile backup.'};
  }

  const nextSettings: EngineSettings = {
    ...DEFAULT_SETTINGS,
    ...(obj.settings && typeof obj.settings === 'object' ? obj.settings : {}),
  };
  const nextRating: PlayerRating = {
    ...DEFAULT_PLAYER_RATING,
    ...(obj.rating && typeof obj.rating === 'object' ? obj.rating : {}),
  };
  const nextGames: SavedGame[] = Array.isArray(obj.games)
    ? obj.games
        .filter((g) => g && g.id && g.pgn && g.source === 'local' && g.result && g.result !== '*')
        .map(({analyzedMoves: _drop, ...slim}) => slim)
    : loadSavedGames();
  const nextPuzzleStats: PuzzleStats =
    obj.puzzleStats && typeof obj.puzzleStats === 'object'
      ? {
          streak: Number(obj.puzzleStats.streak) || 0,
          bestStreak: Number(obj.puzzleStats.bestStreak) || 0,
          solvedCount: Number(obj.puzzleStats.solvedCount) || 0,
          solvedIds: Array.isArray(obj.puzzleStats.solvedIds) ? obj.puzzleStats.solvedIds : [],
          ...(typeof obj.puzzleStats.rating === 'number' ? {rating: obj.puzzleStats.rating} : {}),
          ...(typeof obj.puzzleStats.rd === 'number' ? {rd: obj.puzzleStats.rd} : {}),
          ...(typeof obj.puzzleStats.volatility === 'number' ? {volatility: obj.puzzleStats.volatility} : {}),
          ...(typeof obj.puzzleStats.lastDelta === 'number' ? {lastDelta: obj.puzzleStats.lastDelta} : {}),
          ...(typeof obj.puzzleStats.attempts === 'number' ? {attempts: obj.puzzleStats.attempts} : {}),
        }
      : loadPuzzleStats();
  const nextBlindfoldStats: BlindfoldStats =
    obj.blindfoldStats && typeof obj.blindfoldStats === 'object'
      ? {
          coordRush: {...DEFAULT_BLINDFOLD_STATS.coordRush, ...obj.blindfoldStats.coordRush},
          memoryFlash: {...DEFAULT_BLINDFOLD_STATS.memoryFlash, ...obj.blindfoldStats.memoryFlash},
          quizzes: {
            ...DEFAULT_BLINDFOLD_STATS.quizzes,
            ...obj.blindfoldStats.quizzes,
            byKind: obj.blindfoldStats.quizzes?.byKind ?? {},
          },
          recentSessions: Array.isArray(obj.blindfoldStats.recentSessions)
            ? obj.blindfoldStats.recentSessions.slice(0, 15)
            : [],
        }
      : loadBlindfoldStats();

  const nextFollowedPlayers: FollowedPlayer[] = Array.isArray(obj.followedPlayers)
    ? obj.followedPlayers.filter((p) => p && typeof p.id === 'string' && typeof p.displayName === 'string')
    : loadFollowedPlayers();

  const nextUserProfile: UserProfile | undefined =
    obj.userProfile && typeof obj.userProfile === 'object'
      ? {...DEFAULT_USER_PROFILE, ...obj.userProfile}
      : undefined;

  const nextTrainingProgress: TrainingProgress =
    obj.trainingProgress && typeof obj.trainingProgress === 'object'
      ? {
          ...DEFAULT_TRAINING_PROGRESS,
          calcSolvedIds: Array.isArray(obj.trainingProgress.calcSolvedIds)
            ? obj.trainingProgress.calcSolvedIds
            : [],
          calcAttempts: Number(obj.trainingProgress.calcAttempts) || 0,
          calcStreak: Number(obj.trainingProgress.calcStreak) || 0,
          calcBestDepth: Number(obj.trainingProgress.calcBestDepth) || 0,
          quizSolvedIds: Array.isArray(obj.trainingProgress.quizSolvedIds)
            ? obj.trainingProgress.quizSolvedIds
            : [],
          quizAttempts: Number(obj.trainingProgress.quizAttempts) || 0,
          trapExecutedIds: Array.isArray(obj.trainingProgress.trapExecutedIds)
            ? obj.trainingProgress.trapExecutedIds
            : [],
          trapRefutedIds: Array.isArray(obj.trainingProgress.trapRefutedIds)
            ? obj.trainingProgress.trapRefutedIds
            : [],
        }
      : loadTrainingProgress();

  const nextWoodpeckerState =
    obj.woodpeckerState &&
    typeof obj.woodpeckerState === 'object' &&
    Array.isArray(obj.woodpeckerState.puzzleIds)
      ? obj.woodpeckerState
      : obj.woodpeckerState === null
      ? null
      : loadWoodpeckerState();

  const nextRepertoireMastery: Record<string, RepertoireMasteryEntry> =
    obj.repertoireMastery && typeof obj.repertoireMastery === 'object'
      ? obj.repertoireMastery
      : loadRepertoireMastery();

  const nextEndgameResults: EndgameDrillResult[] = Array.isArray(obj.endgameResults)
    ? obj.endgameResults
        .filter((r) => r && typeof r.endgameId === 'string' && typeof r.succeeded === 'boolean')
        .slice(0, 120)
    : loadEndgameResults();

  const nextBlunderPuzzles: PuzzleItem[] = Array.isArray(obj.blunderPuzzles)
    ? obj.blunderPuzzles.slice(0, 60)
    : loadBlunderPuzzles();

  const nextAcceptedRepertoireLines: string[] = Array.isArray(obj.acceptedRepertoireLines)
    ? obj.acceptedRepertoireLines.filter((v): v is string => typeof v === 'string').slice(-200)
    : loadAcceptedAlternatives();

  const nextPersonalRepertoireLines: PersonalRepertoireLine[] = Array.isArray(obj.personalRepertoireLines)
    ? obj.personalRepertoireLines
        .filter(
          (l) =>
            l &&
            typeof l.id === 'string' &&
            (l.color === 'w' || l.color === 'b') &&
            Array.isArray(l.movesSan) &&
            l.movesSan.length > 0
        )
        .slice(0, 120)
    : loadPersonalRepertoire();

  const nextStudies: ChessStudy[] = Array.isArray(obj.studies)
    ? obj.studies
        .filter((s) => s && typeof s.id === 'string' && typeof s.title === 'string' && Array.isArray(s.movesSan))
        .slice(0, 60)
    : loadStudies();

  const nextJournalEntries: JournalEntry[] = Array.isArray(obj.journalEntries)
    ? obj.journalEntries
        .filter((j) => j && typeof j.id === 'string' && typeof j.keyLesson === 'string')
        .slice(0, 120)
    : loadJournalEntries();

  saveSettings(nextSettings);
  savePlayerRating(nextRating);
  saveGamesList(nextGames);
  savePuzzleStats(nextPuzzleStats);
  saveBlindfoldStats(nextBlindfoldStats);
  saveFollowedPlayers(nextFollowedPlayers);
  saveTrainingProgress(nextTrainingProgress);
  saveWoodpeckerState(nextWoodpeckerState);
  saveRepertoireMastery(nextRepertoireMastery);
  saveEndgameResults(nextEndgameResults);
  saveBlunderPuzzles(nextBlunderPuzzles);
  saveAcceptedAlternatives(nextAcceptedRepertoireLines);
  savePersonalRepertoire(nextPersonalRepertoireLines);
  saveStudies(nextStudies);
  saveJournalEntries(nextJournalEntries);
  if (nextUserProfile) {
    saveUserProfile(nextUserProfile);
  }

  return {
    ok: true,
    backup: {
      app: 'shatranj',
      version: 1,
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
      settings: nextSettings,
      rating: nextRating,
      games: nextGames,
      puzzleStats: nextPuzzleStats,
      blindfoldStats: nextBlindfoldStats,
      followedPlayers: nextFollowedPlayers,
      userProfile: nextUserProfile ?? loadUserProfile(),
      trainingProgress: nextTrainingProgress,
      woodpeckerState: nextWoodpeckerState,
      repertoireMastery: nextRepertoireMastery,
      endgameResults: nextEndgameResults,
      blunderPuzzles: nextBlunderPuzzles,
      acceptedRepertoireLines: nextAcceptedRepertoireLines,
      personalRepertoireLines: nextPersonalRepertoireLines,
      studies: nextStudies,
      journalEntries: nextJournalEntries,
    },
  };
}

