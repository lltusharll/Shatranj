import React, {Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Capacitor} from '@capacitor/core';
import {App as CapApp} from '@capacitor/app';
import {Chess, PieceSymbol, Square} from 'chess.js';
import {
  hasActiveBackTraps,
  runTopBackTrap,
  subscribeBackTraps,
  useBackTrap,
} from './hooks/backManager';
import {useKeyboardShortcuts} from './hooks/useKeyboardShortcuts';
import {
  ArrowLeft,
  BookOpen,
  Bot,
  Box,
  Check,
  ChevronDown,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Clock,
  Copy,
  Crown,
  Download,
  EyeOff,
  Flag,
  GitBranch,
  GraduationCap,
  Grid3X3,
  Handshake,
  Lightbulb,
  List,
  Newspaper,
  Palette,
  PenLine,
  Play,
  Plus,
  Puzzle,
  Radio,
  RefreshCw,
  RotateCcw,
  Settings,
  Shield,
  Shuffle,
  Sliders,
  Sparkles,
  Swords,
  Undo2,
  Upload,
  User,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  AnalyzedMove,
  Color,
  EngineLine,
  EngineSettings,
  FollowedPlayer,
  GameSummaryStats,
  PartialGameState,
  PuzzleItem,
  SavedGame,
  TIME_CONTROL_PRESETS,
  TimeControlConfig,
} from './chess/types';
import {
  ANNOTATION_COLOR_HEX,
  AnnotationColor,
  BoardArrow,
  ChessBoard,
  PremoveMove,
} from './components/ChessBoard';
import {Board3DControlsBar} from './components/Board3DControlsBar';
import {Board3dViewState, DEFAULT_BOARD_3D_VIEW} from './components/chess3d/board3dView';
import {EvalBar} from './components/EvalBar';
import {EvalChart} from './components/EvalChart';
import type {PuzzleThemeFilter} from './components/PuzzlesTab';
import {
  loadTrainingProgress,
  loadWoodpeckerState,
  recordEndgameResult,
  saveTrainingProgress,
  saveWoodpeckerState,
  TrainingProgress,
  WoodpeckerState,
} from './chess/drillsStorage';
import {
  BLIND_CALC_DRILLS,
  OPENING_TRAPS,
  QuizCategory,
  STRATEGY_QUIZZES,
  TrapLine,
} from './chess/trainingData';
import {
  STUDY_GAMES,
  StudyGameCategory,
  studyGameToSavedGame,
} from './chess/studyGamesData';
import {
  saveUserDataToCloud,
  saveGameToCloud,
  saveGamesBatchToCloud,
  deleteGameFromCloud,
  deleteAllGamesFromCloud,
  deleteAccountAndCloudData,
  fetchUserDataFromCloud,
  setActiveRoomIdInCloud,
  shouldPreferLocalGame,
  toSafeGameDocId,
  subscribeToAuth,
  consumeGoogleRedirectResult,
  recordUserPresence,
  subscribeToRoom,
  createMultiplayerRoom,
  joinMultiplayerRoom,
  makeMultiplayerMove,
  resignMultiplayerRoom,
  timeoutMultiplayerRoom,
  abortMultiplayerRoom,
  offerDrawInRoom,
  acceptDrawInRoom,
  setRoomRematchId,
  subscribeToIncomingChallenges,
  subscribeToChallengeStatus,
  acceptDirectChallenge,
  declineDirectChallenge,
  MultiplayerRoom,
  DirectChallenge,
  RoomTimeControl,
} from './chess/firebaseSync';
import {User as FirebaseUser} from 'firebase/auth';
import {ShatranjIcon} from './components/ShatranjIcon';
import {ClassificationBadge} from './components/ClassificationBadge';
import {sharedEngine} from './chess/engine';
import {CLASSIFICATION_META, classifyMove, computeGameSummary, evalToNumericCp, formatEval} from './chess/classifier';
import {
  buildBlunderPuzzlesFromReview,
  buildPgnFromMoves,
  buildToughestMistakePuzzlesFromGames,
  enrichReviewedMove,
  parseGameOverDisplay,
} from './chess/reviewHelpers';
import {hydrateGamesFromReviewCache} from './chess/batchGameReview';
import {buildMoveCoachReport, explainPvLine} from './chess/explainer';
import {detectOpening, POPULAR_OPENINGS, PopularOpening} from './chess/openings';
import {ENDGAME_LIBRARY, EndgameItem} from './chess/endgames';
import {CURATED_PUZZLE_LIST, pullLatestOnlinePuzzles, uciMoveLegal} from './chess/puzzles';
import {
  buildReviewCacheKey,
  clearCachedReviews,
  deleteCachedReview,
  loadCachedReview,
  saveCachedReview,
} from './chess/reviewCache';
import {parsePgnToSavedGame} from './chess/importer';
import {
  extractMoveClocksMs,
  formatLiveClock,
  LiveStreamStatus,
  replayPgnSafely,
} from './chess/liveClockUtils';
import {useChessEngine} from './hooks/useChessEngine';
import {type MoreTool, useNavigation} from './hooks/useNavigation';
import {playChessSound} from './chess/sound';
import {isGenericPlayerLabel} from './chess/playerLabelUtils';
import {
  exportProfileBackup,
  importProfileBackup,
  loadBlindfoldStats,
  loadBlunderPuzzles,
  loadCachedPuzzles,
  loadFollowedPlayers,
  loadLastSyncTime,
  loadPartialGame,
  loadPlayerRating,
  loadPuzzleStats,
  loadSavedGames,
  loadSettings,
  loadUserProfile,
  PuzzleStats,
  saveBlindfoldStats,
  saveBlunderPuzzles,
  saveCachedPuzzles,
  saveFollowedPlayers,
  saveGamesList,
  saveLastSyncTime,
  savePartialGame,
  savePlayerRating,
  savePuzzleStats,
  saveSettings,
  saveUserProfile,
  UserProfile,
} from './chess/storage';
import {DEFAULT_PLAYER_RATING, formatLichessRating, PlayerRating, updateGlicko2} from './chess/rating';
import {hexToRgba, ThemeStudioPopover, useAppTheme, AppThemeProvider} from './components/AppTheme';
import {AppDock, AppTab} from './components/AppDock';
import type {FeedTab} from './components/GamesPanel';
import type {MistakeOpenContext} from './components/GameMistakeReport';
import type {InsightsSubTab} from './components/InsightsView';
import type {TrainingSubTab, TrapMode} from './components/TrainingPanel';
import {
  AnalyzedMistakeMoment,
  buildCombinedMistakeReport,
  DEFAULT_MISTAKE_FILTERS,
  MISTAKE_PATTERN_META,
  MistakeFilters,
} from './chess/mistakeAnalyzer';
import {
  buildDailyPlanSteps,
  DailyPlanState,
  DailyPlanStepId,
  loadDailyPlanState,
  markDailyPlanStepDone,
  saveDailyPlanState,
} from './chess/dailyPlan';
import {
  LiveCoachFeedback,
  RepertoireDrillBoardStatus,
  BoardCoachBar,
} from './components/BoardCoachBar';
import {BOT_PROFILES, BotProfile, pickRandomBotNearRating} from './chess/bots';

const BlindfoldView = lazy(() =>
  import('./components/BlindfoldView').then((m) => ({default: m.BlindfoldView}))
);
const BoardEditorView = lazy(() =>
  import('./components/BoardEditorView').then((m) => ({default: m.BoardEditorView}))
);
const ChessClockView = lazy(() =>
  import('./components/ChessClockView').then((m) => ({default: m.ChessClockView}))
);
const PlayerFinderPanel = lazy(() =>
  import('./components/PlayerFinderPanel').then((m) => ({default: m.PlayerFinderPanel}))
);
const PlayerProfileView = lazy(() =>
  import('./components/PlayerProfileView').then((m) => ({default: m.PlayerProfileView}))
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({default: m.SettingsModal}))
);
const GamesPanel = lazy(() =>
  import('./components/GamesPanel').then((m) => ({default: m.GamesPanel}))
);
const MyProfileView = lazy(() =>
  import('./components/MyProfileView').then((m) => ({default: m.MyProfileView}))
);
const ProfileEditorModal = lazy(() =>
  import('./components/MyProfileView').then((m) => ({default: m.ProfileEditorModal}))
);
const LoginModal = lazy(() =>
  import('./components/LoginModal').then((m) => ({default: m.LoginModal}))
);
const OnlinePlayersLobbyModal = lazy(() =>
  import('./components/OnlinePlayersLobbyModal').then((m) => ({default: m.OnlinePlayersLobbyModal}))
);
const BotSelectModal = lazy(() =>
  import('./components/BotSelectModal').then((m) => ({default: m.BotSelectModal}))
);
const PracticePanel = lazy(() =>
  import('./components/PracticePanel').then((m) => ({default: m.PracticePanel}))
);
const TrainingPanel = lazy(() =>
  import('./components/TrainingPanel').then((m) => ({default: m.TrainingPanel}))
);
const PuzzlesTab = lazy(() =>
  import('./components/PuzzlesTab').then((m) => ({default: m.PuzzlesTab}))
);
const InsightsView = lazy(() =>
  import('./components/InsightsView').then((m) => ({default: m.InsightsView}))
);
const MistakeQuizModal = lazy(() =>
  import('./components/MistakeQuizModal').then((m) => ({default: m.MistakeQuizModal}))
);
import {PassAndPlayViewMode, QuickStartModal} from './components/QuickStartModal';
import {SwipeableSheet} from './components/SwipeableSheet';
import {MobileTabSwipeWrapper} from './components/MobileTabSwipeWrapper';
import {GoalHomeCard} from './components/GoalHomeCard';
import {ThinkingChecklistCard} from './components/ThinkingChecklistCard';
import {
  buildPersonalCoachInsight,
  buildProgressiveCoachHint,
  type CoachPlanAction,
} from './chess/coachPlan';
import {
  loadPersonalRepertoire,
  matchPersonalRepertoire,
  type PersonalRepertoireLine,
} from './chess/personalRepertoire';
import {
  JOURNAL_MOOD_META,
  type JournalMood,
  upsertJournalEntry,
} from './chess/performanceJournal';
import {
  addStudyBranch,
  type ChessStudy,
  createStudyFromPosition,
  deleteStudy,
  loadStudies,
  setStudyNote,
  type StudyBranch,
  studyToAnnotatedPgn,
  studyToSavedGame,
  upsertStudy,
} from './chess/studiesStorage';
import type {ScheduledTrainingTask} from './chess/trainingScheduler';


interface VariationState {
  branchPly: number;
  moves: AnalyzedMove[];
  ply: number;
  source: 'manual' | 'engine';
  label?: string;
}

const PanelSuspenseFallback: React.FC = () => (
  <div className="py-12 text-center text-xs" style={{color: 'var(--app-muted)'}}>
    Loading…
  </div>
);

const START_FEN = new Chess().fen();
const QUICK_TCS = [
  TIME_CONTROL_PRESETS[0],
  TIME_CONTROL_PRESETS[1],
  TIME_CONTROL_PRESETS[4],
  TIME_CONTROL_PRESETS[5],
  TIME_CONTROL_PRESETS[6],
  TIME_CONTROL_PRESETS[8],
];

function computeMaterialDiff(fen: string): {white: number; black: number} {
  const vals: Record<string, number> = {p: 1, n: 3, b: 3, r: 5, q: 9, k: 0};
  const board = fen.split(' ')[0] ?? '';
  let white = 0;
  let black = 0;
  for (const ch of board) {
    if (ch >= 'A' && ch <= 'Z') white += vals[ch.toLowerCase()] ?? 0;
    else if (ch >= 'a' && ch <= 'z') black += vals[ch] ?? 0;
  }
  return {white, black};
}

function formatClock(ms: number): string {
  return formatLiveClock(ms);
}

interface WatchedLiveMeta {
  gameId: string;
  roundId?: string;
  isLive: boolean;
  source: 'broadcast' | 'lichess';
  clocksMs?: {w: number; b: number};
  clockConfig?: {baseSeconds: number; incrementSeconds: number};
  lastMoveAt?: number;
  moveClocksMs?: Array<number | null>;
  result: string;
  streamStatus: LiveStreamStatus;
}

function resolveInitialPuzzleState(puzzle: PuzzleItem): {
  fen: string;
  lastMove?: {from: string; to: string};
  turnColor: 'w' | 'b';
  solutionSanPreview: string[];
  autoExplanation?: string;
} {
  let fen = puzzle.fen;
  let lastMove: {from: string; to: string} | undefined;
  if (puzzle.setupMoveUci) {
    const parsed = uciMoveLegal(puzzle.fen, puzzle.setupMoveUci);
    if (parsed) {
      const g = new Chess(puzzle.fen);
      const mv = g.move(parsed);
      if (mv) {
        fen = g.fen();
        lastMove = {from: mv.from, to: mv.to};
      }
    }
  }
  const turnColor: 'w' | 'b' = fen.split(' ')[1] === 'b' ? 'b' : 'w';
  const solutionSanPreview: string[] = [];
  try {
    const sim = new Chess(fen);
    for (const uci of puzzle.solutionUci) {
      const parsed = uciMoveLegal(sim.fen(), uci);
      if (!parsed) break;
      const mv = sim.move(parsed);
      if (!mv) break;
      solutionSanPreview.push(mv.san);
    }
  } catch {
    // ignore malformed fen
  }
  let autoExplanation = puzzle.explanation;
  if (puzzle.solutionUci.length > 0) {
    try {
      const narrative = explainPvLine(fen, puzzle.solutionUci, undefined, 4);
      if (narrative.paragraph) {
        autoExplanation = puzzle.explanation
          ? `${puzzle.explanation} ${narrative.paragraph}`
          : narrative.paragraph;
      }
    } catch {
      // keep existing explanation fallback
    }
  }
  return {fen, lastMove, turnColor, solutionSanPreview, autoExplanation};
}

export const App: React.FC = () => {
  const [settings, setSettings] = useState<EngineSettings>(loadSettings);
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : true
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const effectiveDarkMode =
    settings.themeMode === 'system' ? systemPrefersDark : settings.darkMode;

  useEffect(() => {
    saveSettings(settings);
    document.documentElement.classList.toggle('dark', effectiveDarkMode);
  }, [settings, effectiveDarkMode]);

  return (
    <AppThemeProvider
      darkMode={effectiveDarkMode}
      onToggleDark={() =>
        setSettings((s) => {
          const nextDark = !(s.themeMode === 'system' ? systemPrefersDark : s.darkMode);
          return {...s, darkMode: nextDark, themeMode: nextDark ? 'dark' : 'light'};
        })
      }
    >
      <AppWorkspace settings={settings} setSettings={setSettings} />
    </AppThemeProvider>
  );
};

interface AppWorkspaceProps {
  settings: EngineSettings;
  setSettings: React.Dispatch<React.SetStateAction<EngineSettings>>;
}

const AppWorkspace: React.FC<AppWorkspaceProps> = ({settings, setSettings}) => {
  const {theme, darkMode, cssVars} = useAppTheme();

  // ---- Navigation & modals ----
  const {
    activeTab,
    setActiveTab,
    moreTool,
    setMoreTool,
    analyzeSub,
    setAnalyzeSub,
    playPositionMode,
    setPlayPositionMode,
    showStartPosPicker,
    setShowStartPosPicker,
    boardEditorReturnToPlay,
    setBoardEditorReturnToPlay,
    mobileSheetOpen,
    setMobileSheetOpen,
    moreQuickGroup,
    setMoreQuickGroup,
  } = useNavigation();
  const [themeStudioOpen, setThemeStudioOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [exportPgnOpen, setExportPgnOpen] = useState(false);

  // ---- Profiles & social ----
  const [userProfile, setUserProfile] = useState<UserProfile>(loadUserProfile);
  const [myProfileOpen, setMyProfileOpen] = useState(false);
  const [profileEditorOpen, setProfileEditorOpen] = useState(false);
  const [followedPlayers, setFollowedPlayers] = useState<FollowedPlayer[]>(loadFollowedPlayers);
  const [selectedProfilePlayer, setSelectedProfilePlayer] = useState<FollowedPlayer | null>(null);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [lobbyModalOpen, setLobbyModalOpen] = useState(false);
  const [quickStartOpen, setQuickStartOpen] = useState<boolean>(false);
  const [boardIdleDismissed, setBoardIdleDismissed] = useState<boolean>(false);

  const [myProfileInitialTab, setMyProfileInitialTab] = useState<
    'games' | 'online' | 'following'
  >('games');
  const [insightsSubTab, setInsightsSubTab] = useState<InsightsSubTab>('mistakes');
  const [insightsStatsScope, setInsightsStatsScope] = useState<'app' | 'online' | 'all'>('app');
  const [mistakeFilters, setMistakeFilters] = useState<MistakeFilters>(DEFAULT_MISTAKE_FILTERS);
  const [mistakeMomentsLimit, setMistakeMomentsLimit] = useState<number>(15);
  const [mistakeShowFilters, setMistakeShowFilters] = useState<boolean>(true);
  const [lastOpenedMomentId, setLastOpenedMomentId] = useState<string | null>(null);
  const [activeMistakeSession, setActiveMistakeSession] = useState<{
    queue: AnalyzedMistakeMoment[];
    index: number;
  } | null>(null);
  const [mistakeQuizOpen, setMistakeQuizOpen] = useState(false);
  const [mistakeQuizMoments, setMistakeQuizMoments] = useState<AnalyzedMistakeMoment[]>([]);
  const [dailyPlan, setDailyPlan] = useState<DailyPlanState>(loadDailyPlanState);
  useEffect(() => {
    saveDailyPlanState(dailyPlan);
  }, [dailyPlan]);
  const completeDailyPlanStep = useCallback((stepId: DailyPlanStepId) => {
    setDailyPlan((prev) => markDailyPlanStepDone(prev, stepId));
  }, []);
  const [feedSubTab, setFeedSubTab] = useState<FeedTab>('top25');
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const tabScrollPositionsRef = useRef<Record<string, number>>({});
  const profilePlayerStackRef = useRef<FollowedPlayer[]>([]);

  const [backExitHintVisible, setBackExitHintVisible] = useState(false);
  const backExitTimerRef = useRef<number | null>(null);
  const lastBackExitPressRef = useRef<number>(0);
  const pushedSentinelDepthRef = useRef<number>(0);
  const ignorePopCountRef = useRef<number>(0);
  const hasUserInteractedRef = useRef<boolean>(false);
  const returnStackRef = useRef<
    Array<{
      tab: AppTab;
      moreTool?: MoreTool;
      reopenProfileTab?: 'games' | 'online' | 'following';
      reopenPlayer?: FollowedPlayer;
      reopenInsightsSubTab?: InsightsSubTab;
    }>
  >([]);
  const [trapCountTick, setTrapCountTick] = useState(0);

  useEffect(() => {
    return subscribeBackTraps(() => setTrapCountTick((t) => t + 1));
  }, []);
  const [navigatorOnline, setNavigatorOnline] = useState<boolean>(
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const preferredOnline = (userProfile.preferredMode ?? 'online') === 'online';
  const isOnline = navigatorOnline && preferredOnline;
  const [syncingData, setSyncingData] = useState(false);
  const [syncingCloud, setSyncingCloud] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(loadLastSyncTime);
  const [blindfoldSyncTick, setBlindfoldSyncTick] = useState(0);
  const [copiedPgn, setCopiedPgn] = useState(false);
  const [moveErrorMsg, setMoveErrorMsg] = useState<string | null>(null);
  const handleBlindfoldStatsChange = useCallback(() => {
    setBlindfoldSyncTick((t) => t + 1);
  }, []);
  const [isLoggedIn, setIsLoggedIn] = useState(
    () => localStorage.getItem('shatranj_auth_logged_in') === 'true'
  );
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [incomingChallenges, setIncomingChallenges] = useState<DirectChallenge[]>([]);
  const [pendingChallengeId, setPendingChallengeId] = useState<string | null>(null);
  const [pendingChallengeLabel, setPendingChallengeLabel] = useState<string | null>(null);
  const [inviteJoinCode, setInviteJoinCode] = useState<string | undefined>(undefined);
  const [rejoinRoomId, setRejoinRoomId] = useState<string | null>(
    () => localStorage.getItem('shatranj_active_room_id') || null
  );

  // ---- Multiplayer room state ----
  const [multiplayerRoomId, setMultiplayerRoomId] = useState<string | null>(null);
  const [multiplayerRoom, setMultiplayerRoom] = useState<MultiplayerRoom | null>(null);
  const [myMultiplayerSide, setMyMultiplayerSide] = useState<Color>('w');
  const [isMultiplayerGame, setIsMultiplayerGame] = useState<boolean>(false);
  const [isPassAndPlayGame, setIsPassAndPlayGame] = useState<boolean>(false);
  const [passAndPlayViewMode, setPassAndPlayViewMode] = useState<PassAndPlayViewMode>('tabletop');
  const [rematchBusy, setRematchBusy] = useState<boolean>(false);

  // ---- Opponent & time control modes ----
  const [opponentType, setOpponentType] = useState<'engine' | 'human_online' | 'pass_and_play'>('engine');
  const [customTcActive, setCustomTcActive] = useState<boolean>(false);
  const [customBaseMinutes, setCustomBaseMinutes] = useState<number>(5);
  const [customIncrementSeconds, setCustomIncrementSeconds] = useState<number>(3);

  // ---- Core chess state ----
  const [initialFen, setInitialFen] = useState<string>(START_FEN);
  const [moves, setMoves] = useState<AnalyzedMove[]>([]);
  const [currentPly, setCurrentPly] = useState<number>(0);
  const [variation, setVariation] = useState<VariationState | null>(null);
  const variationRef = useRef<VariationState | null>(null);
  variationRef.current = variation;
  const [orientation, setOrientation] = useState<Color>('w');
  const [isPlayingVsCpu, setIsPlayingVsCpu] = useState<boolean>(false);
  const isActiveMatch = isPlayingVsCpu || isMultiplayerGame || isPassAndPlayGame;
  const [playerSide, setPlayerSide] = useState<Color>('w');
  const [gameOverText, setGameOverText] = useState<string | null>(null);
  const [cpuThinking, setCpuThinking] = useState<boolean>(false);
  const [resignConfirming, setResignConfirming] = useState<boolean>(false);
  const [drawOfferBusy, setDrawOfferBusy] = useState<boolean>(false);
  const [drawOfferStatusMsg, setDrawOfferStatusMsg] = useState<string | null>(null);
  const [appToast, setAppToast] = useState<{
    message: string;
    kind: 'info' | 'success' | 'error';
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);
  const appToastTimerRef = useRef<number | null>(null);
  const pendingDeleteTimersRef = useRef<Map<string, number>>(new Map());
  const [abandonConfirmOpen, setAbandonConfirmOpen] = useState<boolean>(false);
  const pendingQuickStartRef = useRef<{
    opponentMode: 'slider' | 'bot' | 'pass_and_play';
    elo: number;
    botId?: string;
    timeControl: TimeControlConfig;
    side: Color | 'random';
    passAndPlayView?: PassAndPlayViewMode;
  } | null>(null);
  const showAppToast = useCallback(
    (
      message: string,
      kind: 'info' | 'success' | 'error' = 'info',
      opts?: {durationMs?: number; actionLabel?: string; onAction?: () => void}
    ) => {
      if (appToastTimerRef.current) {
        window.clearTimeout(appToastTimerRef.current);
      }
      setAppToast({
        message,
        kind,
        actionLabel: opts?.actionLabel,
        onAction: opts?.onAction,
      });
      appToastTimerRef.current = window.setTimeout(() => {
        setAppToast(null);
        appToastTimerRef.current = null;
      }, opts?.durationMs ?? (opts?.actionLabel ? 5000 : 3200));
    },
    []
  );
  const dismissAppToast = useCallback(() => {
    if (appToastTimerRef.current) {
      window.clearTimeout(appToastTimerRef.current);
      appToastTimerRef.current = null;
    }
    setAppToast(null);
  }, []);
  const [penMode, setPenMode] = useState<boolean>(false);
  const [penColor, setPenColor] = useState<AnnotationColor>('orange');
  const [clearAnnotationsSignal, setClearAnnotationsSignal] = useState<number>(0);
  const [coachChecking, setCoachChecking] = useState<boolean>(false);
  const [coachNudge, setCoachNudge] = useState<LiveCoachFeedback | null>(null);
  const coachApprovedPlyRef = useRef<number>(0);
  const coachEvalCacheRef = useRef<Map<string, LiveCoachFeedback>>(new Map());
  const [repertoireDrill, setRepertoireDrill] = useState<RepertoireDrillBoardStatus | null>(null);
  const [boardFeedback, setBoardFeedback] = useState<{
    square: Square;
    status: 'correct' | 'wrong' | 'warning';
    symbol: string;
    title?: string;
  } | null>(null);
  const boardFeedbackTimerRef = useRef<number | null>(null);
  const flashBoardFeedback = useCallback(
    (
      fb: {square: Square; status: 'correct' | 'wrong' | 'warning'; symbol: string; title?: string},
      autoClearMs = 2400
    ) => {
      if (boardFeedbackTimerRef.current) {
        window.clearTimeout(boardFeedbackTimerRef.current);
      }
      setBoardFeedback(fb);
      if (autoClearMs > 0) {
        boardFeedbackTimerRef.current = window.setTimeout(() => {
          setBoardFeedback(null);
          boardFeedbackTimerRef.current = null;
        }, autoClearMs);
      }
    },
    []
  );
  const [premoves, setPremoves] = useState<PremoveMove[]>([]);
  const [hintUci, setHintUci] = useState<string | null>(null);
  const [autoAiAnalyze, setAutoAiAnalyze] = useState<boolean>(false);
  const [analysisWaitForAi, setAnalysisWaitForAi] = useState<boolean>(false);
  const [analysisAiThinking, setAnalysisAiThinking] = useState<boolean>(false);
  const [selectedLineIdx, setSelectedLineIdx] = useState<number>(0);
  const [gameTitle, setGameTitle] = useState<string>('Free board');
  const [gameRated, setGameRated] = useState<boolean>(true);
  const [setupRated, setSetupRated] = useState<boolean>(true);
  const [whiteLabel, setWhiteLabel] = useState<string>('White');
  const [blackLabel, setBlackLabel] = useState<string>('Black');

  // Fair play is enforced in active Rated AI games AND active Human games (Online / Pass & Play),
  // but NOT in Analyze (including AI play in Analysis), Casual AI games, or post-game inspection.
  const isFairPlayActive =
    !gameOverText &&
    (isMultiplayerGame || isPassAndPlayGame || (isPlayingVsCpu && gameRated));
  const coachSettingEnabled = Boolean(settings.coachEnabled);
  const coachEnabled = coachSettingEnabled && !isFairPlayActive;

  // ---- 3D Over-The-Board Perspective State ----
  const [board3dCameraMode, setBoard3dCameraMode] = useState<'move' | 'orbit'>('move');
  const [board3dWarning, setBoard3dWarning] = useState<string | null>(null);
  const board3dView = useMemo<Board3dViewState>(
    () => ({
      polarDeg: settings.board3dPolarDeg ?? DEFAULT_BOARD_3D_VIEW.polarDeg,
      azimuthDeg: settings.board3dAzimuthDeg ?? DEFAULT_BOARD_3D_VIEW.azimuthDeg,
      distance: settings.board3dDistance ?? DEFAULT_BOARD_3D_VIEW.distance,
    }),
    [settings.board3dAzimuthDeg, settings.board3dDistance, settings.board3dPolarDeg]
  );
  const handleBoard3dViewChange = useCallback((next: Board3dViewState) => {
    setSettings((prev) => ({
      ...prev,
      board3dPolarDeg: next.polarDeg,
      board3dAzimuthDeg: next.azimuthDeg,
      board3dDistance: next.distance,
    }));
  }, []);
  const handleToggleBoard3d = useCallback(() => {
    setBoard3dWarning(null);
    setSettings((prev) => {
      const nextEnabled = !prev.board3dEnabled;
      if (nextEnabled) setBoardIdleDismissed(true);
      return {
        ...prev,
        board3dEnabled: nextEnabled,
      };
    });
  }, []);
  const handleWebglUnavailable = useCallback(() => {
    setBoard3dWarning('3D WebGL view is unavailable on this browser/device — using 2D board.');
    setSettings((prev) => ({...prev, board3dEnabled: false}));
  }, []);

  // ---- Setup preferences ----
  const [playerRating, setPlayerRating] = useState<PlayerRating>(loadPlayerRating);
  const [setupTc, setSetupTc] = useState<TimeControlConfig>(TIME_CONTROL_PRESETS[8]);
  const [setupElo, setSetupElo] = useState<number>(settings.engineElo);
  const [botSelectionMode, setBotSelectionMode] = useState<'random' | 'custom'>('random');
  const [selectedBotId, setSelectedBotId] = useState<string>(
    () => pickRandomBotNearRating(loadPlayerRating().rating).id
  );
  const [opponentEngineMode, setOpponentEngineMode] = useState<'bot' | 'slider'>('bot');
  const [botSelectModalOpen, setBotSelectModalOpen] = useState<boolean>(false);
  const activeBot = useMemo(
    () => BOT_PROFILES.find((b) => b.id === selectedBotId) ?? BOT_PROFILES[0],
    [selectedBotId]
  );
  const handleSelectBot = useCallback((bot: BotProfile, mode: 'random' | 'custom' = 'custom') => {
    setBotSelectionMode(mode);
    setSelectedBotId(bot.id);
    setSetupElo(bot.rating);
    setBlackLabel(`${bot.avatar} ${bot.name} (${bot.rating})`);
  }, []);
  const [setupSide, setSetupSide] = useState<Color | 'random'>('random');
  const [activeTc, setActiveTc] = useState<TimeControlConfig>(TIME_CONTROL_PRESETS[0]);
  const [whiteClockMs, setWhiteClockMs] = useState<number>(0);
  const [blackClockMs, setBlackClockMs] = useState<number>(0);

  const effectiveSetupTc = useMemo<TimeControlConfig>(() => {
    if (customTcActive) {
      const safeMin = Math.max(0, Math.min(180, Math.floor(customBaseMinutes) || 0));
      const safeInc = Math.max(0, Math.min(120, Math.floor(customIncrementSeconds) || 0));
      // If both base and increment are 0, treat as 1+0 minimum timed game rather than silently untimed
      const effectiveBaseSec = safeMin === 0 && safeInc === 0 ? 60 : safeMin * 60;
      const labelMin = safeMin === 0 && safeInc === 0 ? 1 : safeMin;
      return {
        id: `custom-${labelMin}-${safeInc}`,
        label: `${labelMin} | ${safeInc}`,
        category: 'custom' as const,
        baseSeconds: effectiveBaseSec,
        incrementSeconds: safeInc,
      };
    }
    return setupTc;
  }, [customBaseMinutes, customIncrementSeconds, customTcActive, setupTc]);

  // ---- Play starting position state (Standard / Openings / Endgames / Custom) ----
  const [selectedOpening, setSelectedOpening] = useState<PopularOpening | null>(null);
  const [selectedEndgame, setSelectedEndgame] = useState<EndgameItem | null>(null);
  const [playOpeningMoves, setPlayOpeningMoves] = useState<AnalyzedMove[]>([]);
  const [customPlayFen, setCustomPlayFen] = useState<string>('');
  const [customFenInput, setCustomFenInput] = useState<string>('');
  const [customFenError, setCustomFenError] = useState<string | null>(null);

  // ---- Review ----
  const [reviewSummary, setReviewSummary] = useState<GameSummaryStats | null>(null);
  const [reviewing, setReviewing] = useState<boolean>(false);
  const [reviewProgress, setReviewProgress] = useState<{done: number; total: number}>({done: 0, total: 0});
  const cancelReviewRef = useRef<boolean>(false);

  // ---- Persistence ----
  const [savedGames, setSavedGames] = useState<SavedGame[]>(loadSavedGames);
  const [partialGame, setPartialGame] = useState(() => loadPartialGame());

  // ---- Puzzles ----
  const [cachedPuzzles, setCachedPuzzles] = useState<PuzzleItem[]>(loadCachedPuzzles);
  const [blunderPuzzles, setBlunderPuzzles] = useState<PuzzleItem[]>(loadBlunderPuzzles);
  const [puzzleMode, setPuzzleMode] = useState<'tactics' | 'mistakes' | 'woodpecker'>('tactics');
  const [puzzleThemeFilter, setPuzzleThemeFilter] = useState<PuzzleThemeFilter>('all');
  const [woodpeckerState, setWoodpeckerState] = useState<WoodpeckerState | null>(loadWoodpeckerState);
  const [woodpeckerElapsedMs, setWoodpeckerElapsedMs] = useState(0);
  const [puzzleStats, setPuzzleStats] = useState<PuzzleStats>(loadPuzzleStats);

  // Build toughest-first personal puzzles from ALL reviewed games (local + Chess.com + Lichess),
  // merged with any single-game Analyze reviews that aren't already in savedGames.
  const allMistakePuzzles = useMemo<PuzzleItem[]>(() => {
    const fromReviewedGames = buildToughestMistakePuzzlesFromGames(
      savedGames,
      playerRating.rating,
      60
    );
    const seen = new Set(
      fromReviewedGames.map(
        (p) => `${p.fen.split(' ').slice(0, 4).join(' ')}|${(p.solutionUci[0] ?? '').slice(0, 4)}`
      )
    );
    const merged = [...fromReviewedGames];
    for (const bp of blunderPuzzles) {
      const key = `${bp.fen.split(' ').slice(0, 4).join(' ')}|${(bp.solutionUci[0] ?? '').slice(0, 4)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(bp);
    }
    return merged;
  }, [savedGames, blunderPuzzles, playerRating.rating]);

  // Auto-hydrate cached IndexedDB reviews when opening Puzzles -> Mistakes
  const hydratedPuzzlesReviewsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (puzzleMode !== 'mistakes' || savedGames.length === 0) return;
    const needsCheck = savedGames.some(
      (g) =>
        !hydratedPuzzlesReviewsRef.current.has(g.id) &&
        (!g.analyzedMoves || !g.analyzedMoves.some((m) => Boolean(m.classification)))
    );
    if (!needsCheck) return;
    let cancelled = false;
    void hydrateGamesFromReviewCache(savedGames).then(({matchedUpdates}) => {
      if (cancelled) return;
      for (const g of savedGames) hydratedPuzzlesReviewsRef.current.add(g.id);
      if (matchedUpdates.length === 0) return;
      const byId = new Map(matchedUpdates.map((u) => [u.game.id, u]));
      setSavedGames((prev) =>
        prev.map((g) => {
          const u = byId.get(g.id);
          return u ? {...g, summary: u.summary, analyzedMoves: u.analyzedMoves} : g;
        })
      );
    });
    return () => {
      cancelled = true;
    };
  }, [puzzleMode, savedGames]);

  const allPuzzles = useMemo(
    () => (cachedPuzzles.length > 0 ? [...cachedPuzzles, ...CURATED_PUZZLE_LIST] : CURATED_PUZZLE_LIST),
    [cachedPuzzles]
  );
  const filteredTacticsPuzzles = useMemo(() => {
    if (puzzleThemeFilter === 'all') return allPuzzles;
    const matches = allPuzzles.filter((p) =>
      (p.themes ?? []).some((t) => t.toLowerCase() === puzzleThemeFilter.toLowerCase())
    );
    return matches.length > 0 ? matches : allPuzzles;
  }, [allPuzzles, puzzleThemeFilter]);
  const activePuzzlePool = useMemo(() => {
    if (puzzleMode === 'mistakes' && allMistakePuzzles.length > 0) return allMistakePuzzles;
    if (puzzleMode === 'woodpecker' && woodpeckerState) {
      const byId = new Map(allPuzzles.map((p) => [p.id, p]));
      const list = woodpeckerState.puzzleIds.map((id) => byId.get(id)).filter(Boolean) as PuzzleItem[];
      if (list.length > 0) return list;
    }
    return filteredTacticsPuzzles;
  }, [puzzleMode, allMistakePuzzles, woodpeckerState, allPuzzles, filteredTacticsPuzzles]);
  const [puzzleIndex, setPuzzleIndex] = useState(0);
  const activePuzzle =
    puzzleMode === 'woodpecker' && woodpeckerState
      ? activePuzzlePool[woodpeckerState.currentIndex % activePuzzlePool.length] ?? CURATED_PUZZLE_LIST[0]
      : activePuzzlePool[puzzleIndex % activePuzzlePool.length] ?? CURATED_PUZZLE_LIST[0];
  const initialPuzzleState = useMemo(() => resolveInitialPuzzleState(activePuzzle), [activePuzzle]);
  const puzzleScoredIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    saveWoodpeckerState(woodpeckerState);
  }, [woodpeckerState]);

  useEffect(() => {
    if (
      activeTab !== 'puzzles' ||
      puzzleMode !== 'woodpecker' ||
      !woodpeckerState ||
      woodpeckerState.currentIndex >= woodpeckerState.puzzleIds.length
    ) {
      return;
    }
    const tick = () => setWoodpeckerElapsedMs(Math.max(0, Date.now() - woodpeckerState.cycleStartedAt));
    tick();
    const t = window.setInterval(tick, 1000);
    return () => window.clearInterval(t);
  }, [activeTab, puzzleMode, woodpeckerState]);
  const [puzzleFen, setPuzzleFen] = useState<string>(initialPuzzleState.fen);
  const [puzzleStep, setPuzzleStep] = useState(0);
  const [puzzleStatus, setPuzzleStatus] = useState<'playing' | 'solved' | 'wrong'>('playing');
  const [puzzleHintLevel, setPuzzleHintLevel] = useState<0 | 1 | 2>(0);
  const [puzzleLastMove, setPuzzleLastMove] = useState<{from: string; to: string} | undefined>(
    initialPuzzleState.lastMove
  );
  const puzzleWrongAttemptedRef = useRef<boolean>(false);
  const [loadingDailyPuzzle, setLoadingDailyPuzzle] = useState(false);

  // ---- Training Hub state (Blind Calculation, Topic Quizzes, Opening Traps) ----
  const [trainingSubTab, setTrainingSubTab] = useState<TrainingSubTab>('quizzes');
  const [trainingProgress, setTrainingProgress] = useState<TrainingProgress>(loadTrainingProgress);

  const [calcIndex, setCalcIndex] = useState<number>(0);
  const [calcUserSans, setCalcUserSans] = useState<string[]>([]);
  const [calcPendingFrom, setCalcPendingFrom] = useState<Square | null>(null);
  const [calcErrorMsg, setCalcErrorMsg] = useState<string | null>(null);
  const [calcStatus, setCalcStatus] = useState<'composing' | 'solved' | 'wrong'>('composing');
  const [calcReplayStep, setCalcReplayStep] = useState<number | null>(null);

  const [quizCategory, setQuizCategory] = useState<QuizCategory | 'All'>('All');
  const [quizIndex, setQuizIndex] = useState<number>(0);
  const [quizStatus, setQuizStatus] = useState<'playing' | 'correct' | 'wrong'>('playing');
  const [quizSelectedChoice, setQuizSelectedChoice] = useState<number | null>(null);
  const [quizShowIdeas, setQuizShowIdeas] = useState<boolean>(false);
  const [quizBoardFen, setQuizBoardFen] = useState<string | null>(null);
  const [quizLastMove, setQuizLastMove] = useState<{from: string; to: string} | undefined>(undefined);

  const [trapIndex, setTrapIndex] = useState<number>(0);
  const [trapMode, setTrapMode] = useState<TrapMode>('execute');
  const [trapLineId, setTrapLineId] = useState<string>(() => OPENING_TRAPS[0]?.lines[0]?.id ?? 'legal-main');
  const [trapPlayPly, setTrapPlayPly] = useState<number>(() => OPENING_TRAPS[0]?.lines[0]?.drillStartPly ?? 9);
  const [trapViewPly, setTrapViewPly] = useState<number>(() => OPENING_TRAPS[0]?.lines[0]?.drillStartPly ?? 9);
  const [trapStatus, setTrapStatus] = useState<'playing' | 'solved' | 'wrong'>('playing');
  const [trapShowHint, setTrapShowHint] = useState<boolean>(false);

  // Study Games (All-Time Classics, Mikhail Tal, Samay Raina, plus Personal Studies)
  const [studyCategory, setStudyCategory] = useState<'all' | 'personal' | StudyGameCategory>('all');
  const [studyGameId, setStudyGameId] = useState<string>(STUDY_GAMES[0].id);
  const [studyViewPly, setStudyViewPly] = useState<number>(0);
  const [studies, setStudies] = useState<ChessStudy[]>(loadStudies);
  const [activeStudyId, setActiveStudyId] = useState<string | null>(() => loadStudies()[0]?.id ?? null);
  const [studyNoteOpen, setStudyNoteOpen] = useState<boolean>(false);
  const [studyNoteDraft, setStudyNoteDraft] = useState<string>('');
  const [studyCopiedFeedback, setStudyCopiedFeedback] = useState<boolean>(false);
  const [reviewJournalOpen, setReviewJournalOpen] = useState<boolean>(false);
  const [reviewJournalMood, setReviewJournalMood] = useState<JournalMood>('steady');
  const [reviewJournalLesson, setReviewJournalLesson] = useState<string>('');
  const [reviewJournalSaved, setReviewJournalSaved] = useState<boolean>(false);

  useEffect(() => {
    saveTrainingProgress(trainingProgress);
  }, [trainingProgress]);

  const turnStartRef = useRef<number>(Date.now());
  const activeSavedGameIdRef = useRef<string | null>(null);
  const [watchedLiveMeta, setWatchedLiveMeta] = useState<WatchedLiveMeta | null>(null);
  const [liveNowTick, setLiveNowTick] = useState<number>(() => Date.now());
  const [dismissedResultKey, setDismissedResultKey] = useState<string | null>(null);
  const currentPlyRef = useRef<number>(currentPly);
  currentPlyRef.current = currentPly;
  const movesRef = useRef<AnalyzedMove[]>(moves);
  movesRef.current = moves;
  const initialFenRef = useRef<string>(initialFen);
  initialFenRef.current = initialFen;

  const openPlayerProfile = useCallback((nextPlayer: FollowedPlayer) => {
    setSelectedProfilePlayer((prev) => {
      if (prev && prev.id !== nextPlayer.id) {
        profilePlayerStackRef.current = [...profilePlayerStackRef.current.slice(-6), prev];
      }
      return nextPlayer;
    });
  }, []);

  const closePlayerProfile = useCallback(() => {
    const prev = profilePlayerStackRef.current.pop();
    setSelectedProfilePlayer(prev ?? null);
  }, []);

  const restoreReturnEntry = useCallback(
    (prev: {
      tab: AppTab;
      moreTool?: MoreTool;
      reopenProfileTab?: 'games' | 'online' | 'following';
      reopenPlayer?: FollowedPlayer;
      reopenInsightsSubTab?: InsightsSubTab;
    }) => {
      setActiveTab(prev.tab);
      setMoreTool(prev.moreTool ?? 'menu');
      if (prev.reopenInsightsSubTab) {
        setInsightsSubTab(prev.reopenInsightsSubTab);
      }
      if (prev.reopenProfileTab) {
        setMyProfileInitialTab(prev.reopenProfileTab);
        setMyProfileOpen(true);
      }
      if (prev.reopenPlayer) {
        setSelectedProfilePlayer(prev.reopenPlayer);
      }
      if (prev.tab !== 'analyze') {
        setActiveMistakeSession(null);
      }
    },
    []
  );

  // Register App-level modal / drawer / sub-view traps in exact visual stacking order
  // (Higher priority always closes first: 100 fullscreen clock, 95 tournament picker, 92 quick start,
  //  90 modals, 82 player profile, 78 MyProfile inner tabs/drawer, 70 mobile sheet, 65 result popup,
  //  60 pen mode, 58 variation sideline, 55 opening detail, 50 More tool menu, 30 return stack -> Play home)
  useBackTrap(quickStartOpen, 92, () => {
    setQuickStartOpen(false);
    return true;
  });
  useBackTrap(botSelectModalOpen, 90, () => {
    setBotSelectModalOpen(false);
    return true;
  });
  useBackTrap(profileEditorOpen && userProfile.setupCompleted, 90, () => {
    setProfileEditorOpen(false);
    return true;
  });
  useBackTrap(importOpen, 90, () => {
    setImportOpen(false);
    return true;
  });
  useBackTrap(exportPgnOpen, 90, () => {
    setExportPgnOpen(false);
    return true;
  });
  useBackTrap(settingsOpen, 90, () => {
    setSettingsOpen(false);
    return true;
  });
  useBackTrap(themeStudioOpen, 90, () => {
    setThemeStudioOpen(false);
    return true;
  });
  useBackTrap(loginModalOpen, 90, () => {
    setLoginModalOpen(false);
    return true;
  });
  useBackTrap(lobbyModalOpen, 90, () => {
    setLobbyModalOpen(false);
    return true;
  });
  useBackTrap(Boolean(pendingChallengeId), 90, () => {
    setPendingChallengeId(null);
    setPendingChallengeLabel(null);
    return true;
  });
  useBackTrap(Boolean(selectedProfilePlayer), 82, () => {
    closePlayerProfile();
    return true;
  });
  const currentResultOverlayKey =
    gameOverText && activeTab === 'play'
      ? `play|${gameOverText}|${moves.length}`
      : watchedLiveMeta && !watchedLiveMeta.isLive && watchedLiveMeta.result && watchedLiveMeta.result !== '*' && activeTab === 'analyze'
      ? `watch|${watchedLiveMeta.gameId}|${watchedLiveMeta.result}`
      : null;
  const isResultPopupVisible = Boolean(
    currentResultOverlayKey && dismissedResultKey !== currentResultOverlayKey
  );
  useBackTrap(isResultPopupVisible, 65, () => {
    if (!currentResultOverlayKey) return false;
    setDismissedResultKey(currentResultOverlayKey);
    return true;
  });
  const isPenActiveOnBoard =
    penMode &&
    (activeTab === 'play' ||
      activeTab === 'analyze' ||
      activeTab === 'puzzles' ||
      activeTab === 'training');
  useBackTrap(isPenActiveOnBoard, 60, () => {
    setPenMode(false);
    return true;
  });
  useBackTrap(
    Boolean(variation) && (activeTab === 'play' || activeTab === 'analyze'),
    58,
    () => {
      setVariation(null);
      return true;
    }
  );
  useBackTrap(Boolean(selectedOpening && activeTab === 'training'), 55, () => {
    setSelectedOpening(null);
    return true;
  });
  useBackTrap(activeTab === 'more' && moreTool !== 'menu', 50, () => {
    if (moreTool === 'editor' && boardEditorReturnToPlay) {
      setBoardEditorReturnToPlay(false);
      setMoreTool('menu');
      setActiveTab('play');
      return true;
    }
    if (moreTool === 'players' && returnStackRef.current.length > 0) {
      const prev = returnStackRef.current.pop();
      if (prev) {
        restoreReturnEntry(prev);
        return true;
      }
    }
    setMoreTool('menu');
    return true;
  });
  useBackTrap(activeTab !== 'play', 30, () => {
    const prev = returnStackRef.current.pop();
    if (prev) {
      restoreReturnEntry(prev);
      return true;
    }
    setActiveMistakeSession(null);
    setActiveTab('play');
    setMoreTool('menu');
    return true;
  });

  const desiredSentinelDepth = (() => {
    const layers =
      (quickStartOpen && hasUserInteractedRef.current ? 1 : 0) +
      (botSelectModalOpen ? 1 : 0) +
      (profileEditorOpen && userProfile.setupCompleted ? 1 : 0) +
      (importOpen ? 1 : 0) +
      (exportPgnOpen ? 1 : 0) +
      (settingsOpen ? 1 : 0) +
      (themeStudioOpen ? 1 : 0) +
      (loginModalOpen ? 1 : 0) +
      (lobbyModalOpen ? 1 : 0) +
      (pendingChallengeId ? 1 : 0) +
      (selectedProfilePlayer ? 1 + profilePlayerStackRef.current.length : 0) +
      (myProfileOpen ? 1 : 0) +
      (mobileSheetOpen ? 1 : 0) +
      (isResultPopupVisible ? 1 : 0) +
      (isPenActiveOnBoard ? 1 : 0) +
      (Boolean(variation) && (activeTab === 'play' || activeTab === 'analyze') ? 1 : 0) +
      (Boolean(selectedOpening && activeTab === 'training') ? 1 : 0) +
      (activeTab === 'more' && moreTool !== 'menu' ? 1 : 0) +
      (activeTab !== 'play' ? 1 + returnStackRef.current.length : 0);
    return Math.min(
      12,
      Math.max(hasActiveBackTraps() && hasUserInteractedRef.current ? 1 : 0, layers)
    );
  })();
  const desiredSentinelDepthRef = useRef(desiredSentinelDepth);
  desiredSentinelDepthRef.current = desiredSentinelDepth;

  const pushWebHistoryToTarget = useCallback((targetDepth: number) => {
    if (typeof window === 'undefined' || Capacitor.isNativePlatform()) return;
    if (!hasUserInteractedRef.current) return;
    while (pushedSentinelDepthRef.current < targetDepth) {
      try {
        window.history.pushState(
          {__apexBack: true, d: pushedSentinelDepthRef.current + 1},
          ''
        );
        pushedSentinelDepthRef.current += 1;
      } catch {
        break;
      }
    }
  }, []);

  // Capture user activation immediately so Chromium / Android WebView trusts pushed back entries
  useEffect(() => {
    if (typeof window === 'undefined' || Capacitor.isNativePlatform()) return;
    const onUserActivate = () => {
      hasUserInteractedRef.current = true;
      pushWebHistoryToTarget(
        Math.max(
          desiredSentinelDepthRef.current,
          hasActiveBackTraps() ? 1 : 0
        )
      );
    };
    window.addEventListener('pointerdown', onUserActivate, {capture: true, passive: true});
    window.addEventListener('keydown', onUserActivate, {capture: true, passive: true});
    return () => {
      window.removeEventListener('pointerdown', onUserActivate, true);
      window.removeEventListener('keydown', onUserActivate, true);
    };
  }, [pushWebHistoryToTarget]);

  // Synchronize Web History stack depth with active in-app overlays & navigation stack
  useEffect(() => {
    if (typeof window === 'undefined' || Capacitor.isNativePlatform()) return;
    const ua = (navigator as Navigator & {userActivation?: {hasBeenActive?: boolean}})
      .userActivation;
    if (ua?.hasBeenActive) {
      hasUserInteractedRef.current = true;
    }
    if (!hasUserInteractedRef.current) return;

    if (pushedSentinelDepthRef.current < desiredSentinelDepth) {
      pushWebHistoryToTarget(desiredSentinelDepth);
    } else if (
      pushedSentinelDepthRef.current > desiredSentinelDepth &&
      (window.history.state as {__apexBack?: boolean} | null)?.__apexBack
    ) {
      // Unwind excess entries when user closed a view via an in-app button instead of phone Back
      const excess = pushedSentinelDepthRef.current - desiredSentinelDepth;
      if (excess > 0) {
        ignorePopCountRef.current += excess;
        pushedSentinelDepthRef.current -= excess;
        try {
          window.history.go(-excess);
        } catch {
          ignorePopCountRef.current = Math.max(0, ignorePopCountRef.current - excess);
        }
      }
    }
  }, [desiredSentinelDepth, trapCountTick, pushWebHistoryToTarget]);

  useEffect(() => {
    if (typeof window === 'undefined' || Capacitor.isNativePlatform()) return;
    const onPopState = () => {
      if (ignorePopCountRef.current > 0) {
        ignorePopCountRef.current -= 1;
        return;
      }
      pushedSentinelDepthRef.current = Math.max(0, pushedSentinelDepthRef.current - 1);
      const handled = runTopBackTrap();
      if (!handled) return;
      window.setTimeout(() => {
        if (
          hasActiveBackTraps() &&
          pushedSentinelDepthRef.current === 0 &&
          hasUserInteractedRef.current
        ) {
          pushWebHistoryToTarget(Math.max(1, desiredSentinelDepthRef.current));
        }
      }, 0);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [pushWebHistoryToTarget]);

  // Android native hardware/edge-swipe back button with 2s double-back exit guard at Play home
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let removeListener: (() => Promise<void>) | null = null;
    void CapApp.addListener('backButton', () => {
      if (runTopBackTrap()) {
        setBackExitHintVisible(false);
        return;
      }
      const now = Date.now();
      if (now - lastBackExitPressRef.current < 2000) {
        if (backExitTimerRef.current) {
          window.clearTimeout(backExitTimerRef.current);
          backExitTimerRef.current = null;
        }
        setBackExitHintVisible(false);
        void CapApp.exitApp();
      } else {
        lastBackExitPressRef.current = now;
        setBackExitHintVisible(true);
        if (backExitTimerRef.current) window.clearTimeout(backExitTimerRef.current);
        backExitTimerRef.current = window.setTimeout(() => {
          setBackExitHintVisible(false);
          backExitTimerRef.current = null;
        }, 2000);
      }
    }).then((handle) => {
      removeListener = () => handle.remove();
    });
    return () => {
      if (removeListener) void removeListener();
      if (backExitTimerRef.current) {
        window.clearTimeout(backExitTimerRef.current);
        backExitTimerRef.current = null;
      }
    };
  }, []);

  // ---- Network listeners & Top 25 preload ----
  useEffect(() => {
    const onOnline = () => setNavigatorOnline(true);
    const onOffline = () => setNavigatorOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (isOnline && (activeTab === 'feed' || (activeTab === 'more' && moreTool === 'players'))) {
      void import('./chess/playerProfileCache')
        .then(({preloadTop25Profiles}) => preloadTop25Profiles(true))
        .catch(() => {});
    }
  }, [activeTab, isOnline, moreTool]);

  useEffect(() => {
    saveUserProfile(userProfile);
  }, [userProfile]);

  useEffect(() => {
    saveFollowedPlayers(followedPlayers);
  }, [followedPlayers]);

  useEffect(() => {
    saveGamesList(savedGames);
  }, [savedGames]);

  useEffect(() => {
    savePlayerRating(playerRating);
  }, [playerRating]);

  useEffect(() => {
    savePuzzleStats(puzzleStats);
  }, [puzzleStats]);

  useEffect(() => {
    saveCachedPuzzles(cachedPuzzles);
  }, [cachedPuzzles]);

  // Auto-load a batch from Lichess 6.2M+ rated puzzle DB once when entering Puzzles online
  const autoPulledPuzzlesRef = useRef(false);
  useEffect(() => {
    if (!isOnline || activeTab !== 'puzzles') return;
    if (autoPulledPuzzlesRef.current || cachedPuzzles.length >= 30 || loadingDailyPuzzle) return;
    autoPulledPuzzlesRef.current = true;
    setLoadingDailyPuzzle(true);
    const targetRating = Math.round(puzzleStats.rating ?? 1200);
    pullLatestOnlinePuzzles(targetRating)
      .then((fresh) => {
        if (fresh.length === 0) return;
        setCachedPuzzles((prev) => {
          const seen = new Set<string>();
          const merged: PuzzleItem[] = [];
          for (const p of [...fresh, ...prev]) {
            if (seen.has(p.id)) continue;
            seen.add(p.id);
            merged.push(p);
            if (merged.length >= 240) break;
          }
          return merged;
        });
      })
      .catch(() => {})
      .finally(() => setLoadingDailyPuzzle(false));
  }, [activeTab, cachedPuzzles.length, isOnline, loadingDailyPuzzle, puzzleStats.rating]);

  useEffect(() => {
    saveBlunderPuzzles(blunderPuzzles);
  }, [blunderPuzzles]);

  const cloudUserId = firebaseUser ? firebaseUser.uid : null;
  const skipNextCloudSaveRef = useRef(false);
  const hasFetchedCloudForUidRef = useRef<string | null>(null);
  const syncedGameIdsRef = useRef<Set<string>>(new Set());
  const latestPresenceCtxRef = useRef({isMultiplayerGame, playerRating, userProfile});
  useEffect(() => {
    latestPresenceCtxRef.current = {isMultiplayerGame, playerRating, userProfile};
  }, [isMultiplayerGame, playerRating, userProfile]);

  const latestLocalStateRef = useRef({savedGames, playerRating, puzzleStats, followedPlayers, userProfile, settings});
  useEffect(() => {
    latestLocalStateRef.current = {savedGames, playerRating, puzzleStats, followedPlayers, userProfile, settings};
  }, [savedGames, playerRating, puzzleStats, followedPlayers, userProfile, settings]);

  // Auto-open Join Code tab if arriving via ?room=CODE invite link
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const roomParam = params.get('room')?.trim().toUpperCase();
      if (roomParam && /^[A-Z0-9]{4,16}$/.test(roomParam)) {
        setInviteJoinCode(roomParam);
        setLobbyModalOpen(true);
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete('room');
        window.history.replaceState({}, '', cleanUrl.toString());
      }
    } catch {
      // ignore invalid URL
    }
  }, []);

  // Subscribe to Firebase Google Auth state (once on mount)
  useEffect(() => {
    void consumeGoogleRedirectResult();
    const unsub = subscribeToAuth((user) => {
      setFirebaseUser(user);
      if (user) {
        setIsLoggedIn(true);
        localStorage.setItem('shatranj_auth_logged_in', 'true');
        setUserProfile((prev) => {
          const nextName = prev.username?.trim() ? prev.username : user.displayName || 'Player';
          const nextAvatar = prev.avatarDataUrl || user.photoURL || undefined;
          if (prev.setupCompleted && prev.username === nextName && prev.avatarDataUrl === nextAvatar) {
            return prev;
          }
          return {
            ...prev,
            username: nextName,
            avatarDataUrl: nextAvatar,
            setupCompleted: true,
          };
        });
        const ctx = latestPresenceCtxRef.current;
        void recordUserPresence(user, ctx.isMultiplayerGame ? 'in-game' : 'online', {
          displayName: ctx.userProfile.username || user.displayName || 'Player',
          rating: ctx.playerRating.rating,
          rd: ctx.playerRating.rd,
        });
      } else {
        setIsLoggedIn(false);
        hasFetchedCloudForUidRef.current = null;
        localStorage.removeItem('shatranj_auth_logged_in');
      }
    });
    return () => unsub();
  }, []);

  // Cleanup toast & pending cloud-delete timers on unmount
  useEffect(() => {
    const timers = pendingDeleteTimersRef.current;
    return () => {
      if (appToastTimerRef.current) window.clearTimeout(appToastTimerRef.current);
      timers.forEach((id) => window.clearTimeout(id));
      timers.clear();
    };
  }, []);

  // Warn before accidental refresh/tab close during an active match, and mark presence offline
  useEffect(() => {
    const shouldWarnUnload = isActiveMatch && !gameOverText && moves.length > 0;
    if (!firebaseUser && !shouldWarnUnload) return;
    const onUnload = (e: BeforeUnloadEvent) => {
      if (firebaseUser) {
        try {
          void recordUserPresence(firebaseUser, 'offline', {
            displayName: latestPresenceCtxRef.current.userProfile.username || firebaseUser.displayName || 'Player',
            rating: latestPresenceCtxRef.current.playerRating.rating,
            rd: latestPresenceCtxRef.current.playerRating.rd,
          });
        } catch {
          // ignore
        }
      }
      if (shouldWarnUnload) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [firebaseUser, gameOverText, isActiveMatch, moves.length]);

  // Close Import PGN/FEN modal & Abandon dialog on Escape
  useEffect(() => {
    if (!importOpen && !abandonConfirmOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (abandonConfirmOpen) {
          setAbandonConfirmOpen(false);
          pendingQuickStartRef.current = null;
        } else if (importOpen) {
          setImportOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [importOpen, abandonConfirmOpen]);

  // Incoming challenges subscription (with subtle chime on new arrival)
  const prevChallengeCountRef = useRef(0);
  useEffect(() => {
    if (!firebaseUser) {
      setIncomingChallenges([]);
      prevChallengeCountRef.current = 0;
      return;
    }
    const unsub = subscribeToIncomingChallenges(firebaseUser.uid, (list) => {
      if (list.length > prevChallengeCountRef.current && soundEnabledRef.current) {
        playChessSound('check');
      }
      prevChallengeCountRef.current = list.length;
      setIncomingChallenges(list);
    });
    return () => unsub();
  }, [firebaseUser]);

  // Fetch & MERGE user data from cloud once per sign-in session (preserves offline games!)
  useEffect(() => {
    if (!cloudUserId || !isOnline) return;
    if (hasFetchedCloudForUidRef.current === cloudUserId) return;
    let cancelled = false;
    hasFetchedCloudForUidRef.current = cloudUserId;

    void fetchUserDataFromCloud(cloudUserId).then((cloudData) => {
      if (cancelled || !cloudData) return;
      const local = latestLocalStateRef.current;
      skipNextCloudSaveRef.current = true;

      // Merge saved games by safe ID (keeps both offline & cloud games)
      const gameMap = new Map<string, SavedGame>();
      for (const g of cloudData.savedGames) {
        if (g?.id) {
          const safeId = toSafeGameDocId(g.id);
          gameMap.set(safeId, {...g, id: safeId});
          syncedGameIdsRef.current.add(safeId);
        }
      }
      const gamesToPushUp: SavedGame[] = [];
      for (const g of local.savedGames) {
        if (g?.id) {
          const safeId = toSafeGameDocId(g.id);
          const existingCloud = gameMap.get(safeId);
          if (!existingCloud) {
            gameMap.set(safeId, {...g, id: safeId});
            gamesToPushUp.push(g);
          } else if (shouldPreferLocalGame(g, existingCloud)) {
            gameMap.set(safeId, {...existingCloud, ...g, id: safeId});
            gamesToPushUp.push(g);
          }
        }
      }
      const mergedGames = Array.from(gameMap.values()).sort((a, b) =>
        (b.date || '').localeCompare(a.date || '')
      );
      setSavedGames(mergedGames);
      saveGamesList(mergedGames);

      // Batch-push any offline games (and migrate legacy inline games if any) into /users/{uid}/games subcollection
      const seenBatch = new Set<string>();
      const toMigrate: SavedGame[] = [];
      for (const g of [...gamesToPushUp, ...(cloudData.legacySavedGames ?? []).slice(0, 50)]) {
        if (!g?.id || !g?.pgn) continue;
        const safeId = toSafeGameDocId(g.id);
        if (seenBatch.has(safeId)) continue;
        if (!syncedGameIdsRef.current.has(safeId) || gamesToPushUp.includes(g)) {
          seenBatch.add(safeId);
          toMigrate.push(g);
        }
      }
      if (toMigrate.length > 0) {
        void saveGamesBatchToCloud(cloudUserId, toMigrate.slice(0, 200)).then(({syncedIds}) => {
          for (const id of syncedIds) syncedGameIdsRef.current.add(id);
        });
      }

      // Prefer whichever Glicko-2 rating has more games played (never lose progress on either device)
      if (cloudData.playerRating) {
        const cloudGames = cloudData.playerRating.gamesPlayed ?? 0;
        const localGames = local.playerRating.gamesPlayed ?? 0;
        if (cloudGames >= localGames) {
          setPlayerRating(cloudData.playerRating);
          savePlayerRating(cloudData.playerRating);
        }
      }

      // Union puzzle stats so no solved puzzles are lost on either device
      if (cloudData.puzzleStats) {
        const solvedSet = new Set<string>([
          ...(cloudData.puzzleStats.solvedIds ?? []),
          ...(local.puzzleStats.solvedIds ?? []),
        ]);
        const preferCloudPuzzleRating =
          (cloudData.puzzleStats.attempts ?? 0) >= (local.puzzleStats.attempts ?? 0);
        const mergedPuzzle: PuzzleStats = {
          streak: Math.max(cloudData.puzzleStats.streak ?? 0, local.puzzleStats.streak ?? 0),
          bestStreak: Math.max(cloudData.puzzleStats.bestStreak ?? 0, local.puzzleStats.bestStreak ?? 0),
          solvedCount: Math.max(
            solvedSet.size,
            cloudData.puzzleStats.solvedCount ?? 0,
            local.puzzleStats.solvedCount ?? 0
          ),
          solvedIds: Array.from(solvedSet),
          rating: preferCloudPuzzleRating
            ? cloudData.puzzleStats.rating ?? local.puzzleStats.rating ?? 1200
            : local.puzzleStats.rating ?? 1200,
          rd: preferCloudPuzzleRating
            ? cloudData.puzzleStats.rd ?? local.puzzleStats.rd ?? 350
            : local.puzzleStats.rd ?? 350,
          volatility: preferCloudPuzzleRating
            ? cloudData.puzzleStats.volatility ?? local.puzzleStats.volatility ?? 0.06
            : local.puzzleStats.volatility ?? 0.06,
          lastDelta: preferCloudPuzzleRating
            ? cloudData.puzzleStats.lastDelta ?? local.puzzleStats.lastDelta
            : local.puzzleStats.lastDelta,
          attempts: Math.max(cloudData.puzzleStats.attempts ?? 0, local.puzzleStats.attempts ?? 0),
        };
        setPuzzleStats(mergedPuzzle);
        savePuzzleStats(mergedPuzzle);
      }

      // Merge blindfold stats
      if (cloudData.blindfoldStats) {
        const lb = loadBlindfoldStats();
        const cb = cloudData.blindfoldStats;
        saveBlindfoldStats({
          coordRush: {
            games: Math.max(cb.coordRush?.games ?? 0, lb.coordRush.games),
            bestScore: Math.max(cb.coordRush?.bestScore ?? 0, lb.coordRush.bestScore),
            totalCorrect: Math.max(cb.coordRush?.totalCorrect ?? 0, lb.coordRush.totalCorrect),
            totalAttempts: Math.max(cb.coordRush?.totalAttempts ?? 0, lb.coordRush.totalAttempts),
          },
          memoryFlash: {
            rounds: Math.max(cb.memoryFlash?.rounds ?? 0, lb.memoryFlash.rounds),
            correct: Math.max(cb.memoryFlash?.correct ?? 0, lb.memoryFlash.correct),
            streak: Math.max(cb.memoryFlash?.streak ?? 0, lb.memoryFlash.streak),
            bestStreak: Math.max(cb.memoryFlash?.bestStreak ?? 0, lb.memoryFlash.bestStreak),
          },
          quizzes: {
            answered: Math.max(cb.quizzes?.answered ?? 0, lb.quizzes.answered),
            correct: Math.max(cb.quizzes?.correct ?? 0, lb.quizzes.correct),
            streak: Math.max(cb.quizzes?.streak ?? 0, lb.quizzes.streak),
            bestStreak: Math.max(cb.quizzes?.bestStreak ?? 0, lb.quizzes.bestStreak),
            byKind: {...(cb.quizzes?.byKind ?? {}), ...lb.quizzes.byKind},
          },
          recentSessions: (cb.recentSessions?.length ?? 0) >= lb.recentSessions.length ? cb.recentSessions : lb.recentSessions,
        });
      }

      // Merge followed players using modification timestamps so unfollows aren't resurrected across devices
      if (cloudData.followedPlayers && Array.isArray(cloudData.followedPlayers)) {
        const cloudTs = cloudData.updatedAt ? Date.parse(cloudData.updatedAt) : 0;
        let localFollowTs = 0;
        try {
          localFollowTs = Number(localStorage.getItem('shatranj_followed_updated_at') || '0') || 0;
        } catch {
          localFollowTs = 0;
        }
        let nextFollows: FollowedPlayer[];
        if (localFollowTs > 0 && cloudTs > 0) {
          if (cloudTs > localFollowTs) {
            nextFollows = cloudData.followedPlayers.filter((p: FollowedPlayer) => Boolean(p?.id));
            try {
              localStorage.setItem('shatranj_followed_updated_at', String(cloudTs));
            } catch {
              // ignore
            }
          } else {
            nextFollows = local.followedPlayers;
          }
        } else {
          // One-time fallback union when neither side has a timestamp yet
          const fMap = new Map<string, FollowedPlayer>();
          for (const p of cloudData.followedPlayers) if (p?.id) fMap.set(p.id, p);
          for (const p of local.followedPlayers) if (p?.id) fMap.set(p.id, p);
          nextFollows = Array.from(fMap.values());
        }
        setFollowedPlayers(nextFollows);
        saveFollowedPlayers(nextFollows);
      }

      // Apply synced settings (preserving local boardTheme if cloud doesn't have one)
      if (cloudData.settings && typeof cloudData.settings === 'object') {
        const mergedSettings: EngineSettings = {...local.settings, ...cloudData.settings};
        if (!cloudData.settings.homeModeUserSelected && !local.settings.homeModeUserSelected) {
          mergedSettings.homeMode = 'goal';
        } else if (!cloudData.settings.homeModeUserSelected && local.settings.homeModeUserSelected) {
          mergedSettings.homeMode = local.settings.homeMode;
          mergedSettings.homeModeUserSelected = true;
        }
        setSettings(mergedSettings);
        saveSettings(mergedSettings);
      }

      if (cloudData.profile) {
        setUserProfile((prev) => ({
          ...prev,
          ...cloudData.profile,
          avatarDataUrl: prev.avatarDataUrl || cloudData.profile.avatarDataUrl,
          setupCompleted: true,
        }));
      }

      if (cloudData.activeRoomId && !isMultiplayerGame) {
        setRejoinRoomId(cloudData.activeRoomId);
        localStorage.setItem('shatranj_active_room_id', cloudData.activeRoomId);
      }

      const nowStr = new Date().toISOString();
      setLastSyncAt(nowStr);
      saveLastSyncTime(nowStr);
    });
    return () => {
      cancelled = true;
    };
  }, [cloudUserId, isOnline, isMultiplayerGame]);

  // Sync user data & settings to cloud (compact doc — games live in subcollection!)
  useEffect(() => {
    if (!cloudUserId || !isOnline) return;
    if (skipNextCloudSaveRef.current) {
      skipNextCloudSaveRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      void saveUserDataToCloud(cloudUserId, {
        email: firebaseUser?.email || undefined,
        profile: userProfile,
        settings,
        playerRating,
        puzzleStats,
        blindfoldStats: loadBlindfoldStats(),
        followedPlayers,
      }).then(() => {
        const nowStr = new Date().toISOString();
        setLastSyncAt(nowStr);
        saveLastSyncTime(nowStr);
      });
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [
    cloudUserId,
    isOnline,
    firebaseUser?.email,
    userProfile,
    settings,
    playerRating,
    puzzleStats,
    followedPlayers,
    blindfoldSyncTick,
  ]);

  // Batch-push unsynced completed/imported local games to /users/{uid}/games subcollection
  const batchSyncInFlightRef = useRef(false);
  useEffect(() => {
    if (!cloudUserId || !isOnline || batchSyncInFlightRef.current) return;
    const unsynced = savedGames.filter((g) => {
      if (!g?.id || !g?.pgn || g.result === '*') return false;
      return !syncedGameIdsRef.current.has(toSafeGameDocId(g.id));
    });
    if (unsynced.length === 0) return;
    const toPush = unsynced.slice(0, 200);
    const timer = window.setTimeout(() => {
      batchSyncInFlightRef.current = true;
      void saveGamesBatchToCloud(cloudUserId, toPush)
        .then(({syncedIds}) => {
          for (const id of syncedIds) syncedGameIdsRef.current.add(id);
        })
        .finally(() => {
          batchSyncInFlightRef.current = false;
        });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [cloudUserId, isOnline, savedGames]);

  // Reset puzzle board whenever puzzle changes (applying setupMoveUci when present, e.g. Lichess Daily)
  useEffect(() => {
    setPuzzleFen(initialPuzzleState.fen);
    setPuzzleStep(0);
    setPuzzleStatus('playing');
    setPuzzleHintLevel(0);
    setPuzzleLastMove(initialPuzzleState.lastMove);
    puzzleWrongAttemptedRef.current = false;
    setBoardFeedback(null);
  }, [initialPuzzleState]);

  useEffect(() => {
    setBoardFeedback(null);
  }, [activeTab, trainingSubTab]);

  // ---- Derived board state ----
  const isInVariation = variation !== null && variation.ply > 0;
  const activeDisplayedMove = isInVariation
    ? variation.moves[variation.ply - 1]
    : currentPly > 0
    ? moves[currentPly - 1]
    : undefined;

  const currentFen = useMemo(() => {
    if (variation && variation.ply > 0) {
      return variation.moves[variation.ply - 1]?.fenAfter ?? initialFen;
    }
    if (currentPly <= 0) return initialFen;
    return moves[currentPly - 1]?.fenAfter ?? initialFen;
  }, [currentPly, initialFen, moves, variation]);

  const currentChess = useMemo(() => {
    try {
      return new Chess(currentFen);
    } catch {
      return new Chess();
    }
  }, [currentFen]);
  const currentChessRef = useRef(currentChess);
  useEffect(() => {
    currentChessRef.current = currentChess;
  }, [currentChess]);

  const lastMove = useMemo(() => {
    if (variation && variation.ply > 0) {
      const m = variation.moves[variation.ply - 1];
      return m ? {from: m.from, to: m.to} : undefined;
    }
    if (currentPly <= 0) return undefined;
    const m = moves[currentPly - 1];
    return m ? {from: m.from, to: m.to} : undefined;
  }, [currentPly, moves, variation]);

  // Screen-reader aria-live announcement for latest move / game outcome
  const moveAnnouncement = useMemo(() => {
    if (gameOverText) return gameOverText;
    const activeEntry =
      variation && variation.ply > 0
        ? variation.moves[variation.ply - 1]
        : currentPly > 0
        ? moves[currentPly - 1]
        : undefined;
    if (!activeEntry) return '';
    const actor = activeEntry.color === 'w' ? 'White' : 'Black';
    const extras: string[] = [];
    if (activeEntry.san.includes('x')) extras.push('capture');
    if (activeEntry.san.includes('#')) extras.push('checkmate');
    else if (activeEntry.san.includes('+')) extras.push('check');
    return `${actor} played ${activeEntry.san}${extras.length > 0 ? `, ${extras.join(', ')}` : ''}.`;
  }, [currentPly, gameOverText, moves, variation]);

  // Daily 3-Minute Plan steps & spoiler-free quiz moments (only computes when reviewed games exist)
  const hasAnyReviewedGame = useMemo(
    () => savedGames.some((g) => Boolean(g.analyzedMoves?.some((m) => Boolean(m.classification)))),
    [savedGames]
  );

  const dailyQuizMoments = useMemo(() => {
    if (!hasAnyReviewedGame) return [];
    if (activeTab !== 'insights' && !mistakeQuizOpen) return [];
    const rep = buildCombinedMistakeReport(savedGames, DEFAULT_MISTAKE_FILTERS, playerRating.rating);
    return rep.topMoments.filter((m) => Boolean(m.fenBefore && m.bestMoveUci)).slice(0, 10);
  }, [activeTab, hasAnyReviewedGame, mistakeQuizOpen, playerRating.rating, savedGames]);

  const dailyPlanSteps = useMemo(
    () =>
      buildDailyPlanSteps(dailyPlan, {
        mistakeCount: dailyQuizMoments.length,
        puzzleStreak: puzzleStats.streak,
      }),
    [dailyPlan, dailyQuizMoments.length, puzzleStats.streak]
  );

  const currentOpening = useMemo(() => {
    if (initialFen !== START_FEN) return null;
    if (variation && variation.ply > 0) {
      const combined = [
        ...moves.slice(0, variation.branchPly),
        ...variation.moves.slice(0, variation.ply),
      ];
      return combined.length > 0 ? detectOpening(combined.map((m) => m.san)) : null;
    }
    return currentPly > 0 ? detectOpening(moves.slice(0, currentPly).map((m) => m.san)) : null;
  }, [currentPly, initialFen, moves, variation]);

  const jumpToMainPly = useCallback(
    (ply: number) => {
      setVariation(null);
      setCurrentPly(Math.max(0, Math.min(moves.length, ply)));
    },
    [moves.length]
  );

  const stepBack = useCallback(() => {
    const v = variationRef.current;
    if (v) {
      if (v.ply <= 1) {
        setVariation(null);
      } else {
        setVariation({...v, ply: v.ply - 1});
      }
      return;
    }
    setCurrentPly((p) => Math.max(0, p - 1));
  }, []);

  const stepForward = useCallback(() => {
    const v = variationRef.current;
    if (v) {
      if (v.ply < v.moves.length) {
        setVariation({...v, ply: v.ply + 1});
      }
      return;
    }
    setCurrentPly((p) => Math.min(moves.length, p + 1));
  }, [moves.length]);

  // ---- Derived Training Hub state & handlers ----
  const activeCalcDrill = BLIND_CALC_DRILLS[calcIndex % BLIND_CALC_DRILLS.length];

  const calcSimChess = useMemo(() => {
    const g = new Chess(activeCalcDrill.fen);
    for (const san of calcUserSans) {
      try {
        g.move(san);
      } catch {
        break;
      }
    }
    return g;
  }, [activeCalcDrill.fen, calcUserSans]);

  const calcDisplayFen = useMemo(() => {
    if (calcReplayStep !== null && calcReplayStep > 0) {
      const g = new Chess(activeCalcDrill.fen);
      for (const san of activeCalcDrill.solutionSan.slice(0, calcReplayStep)) {
        try {
          g.move(san);
        } catch {
          break;
        }
      }
      return g.fen();
    }
    return activeCalcDrill.fen;
  }, [activeCalcDrill.fen, activeCalcDrill.solutionSan, calcReplayStep]);

  const resetCalcDrill = useCallback((nextIdx: number) => {
    const bounded = ((nextIdx % BLIND_CALC_DRILLS.length) + BLIND_CALC_DRILLS.length) % BLIND_CALC_DRILLS.length;
    setCalcIndex(bounded);
    setCalcUserSans([]);
    setCalcPendingFrom(null);
    setCalcErrorMsg(null);
    setCalcStatus('composing');
    setCalcReplayStep(null);
  }, []);

  const handleAddCalcSan = useCallback(
    (raw: string) => {
      if (calcStatus !== 'composing') return;
      const clean = raw.trim().replace(/^\d+\.+\s*/, '');
      if (!clean) return;
      const stripped = clean.replace(/[+#]/g, '').toLowerCase();
      const legalMoves = calcSimChess.moves({verbose: true});
      const match = legalMoves.find(
        (m) => m.san.replace(/[+#]/g, '').toLowerCase() === stripped || m.san.toLowerCase() === clean.toLowerCase()
      );
      if (!match) {
        setCalcErrorMsg(`"${clean}" is not a legal move at ply ${calcUserSans.length + 1}.`);
        return;
      }
      setCalcErrorMsg(null);
      setCalcPendingFrom(null);
      setCalcUserSans((prev) => [...prev, match.san]);
    },
    [calcSimChess, calcStatus, calcUserSans.length]
  );

  const handleInspectCalcSquare = useCallback(
    (sq: Square) => {
      if (activeTab !== 'training' || trainingSubTab !== 'calc' || calcStatus !== 'composing' || calcReplayStep !== null) {
        return;
      }
      if (!calcPendingFrom) {
        setCalcPendingFrom(sq);
        setCalcErrorMsg(null);
        return;
      }
      if (calcPendingFrom === sq) {
        setCalcPendingFrom(null);
        return;
      }
      const legalMoves = calcSimChess.moves({verbose: true});
      const match =
        legalMoves.find((m) => m.from === calcPendingFrom && m.to === sq && m.promotion === 'q') ??
        legalMoves.find((m) => m.from === calcPendingFrom && m.to === sq);
      if (match) {
        setCalcErrorMsg(null);
        setCalcPendingFrom(null);
        setCalcUserSans((prev) => [...prev, match.san]);
        if (settings.soundEnabled) playChessSound('move');
      } else {
        const sqPiece = calcSimChess.get(sq);
        if (sqPiece && sqPiece.color === calcSimChess.turn()) {
          setCalcPendingFrom(sq);
          setCalcErrorMsg(null);
        } else {
          setCalcErrorMsg(`Illegal in mental variation: ${calcPendingFrom} → ${sq}`);
          setCalcPendingFrom(null);
        }
      }
    },
    [activeTab, calcPendingFrom, calcReplayStep, calcSimChess, calcStatus, settings.soundEnabled, trainingSubTab]
  );

  const handleVerifyCalc = useCallback(() => {
    const norm = (s: string) => s.replace(/[+#]/g, '');
    const target = activeCalcDrill.solutionSan;
    const isMatch =
      calcUserSans.length === target.length &&
      calcUserSans.every((s, idx) => norm(s) === norm(target[idx]));
    try {
      const g = new Chess(activeCalcDrill.fen);
      const firstMv = target[0] ? g.move(target[0]) : null;
      if (firstMv) {
        flashBoardFeedback(
          {
            square: firstMv.to,
            status: isMatch ? 'correct' : 'wrong',
            symbol: isMatch ? '✓' : '✗',
            title: isMatch ? 'Calculation verified!' : `Expected ${target.join(' ')}`,
          },
          2600
        );
      }
    } catch {
      // ignore
    }
    if (isMatch) {
      setCalcStatus('solved');
      setCalcReplayStep(0);
      if (settings.soundEnabled) playChessSound('puzzle-ok');
      setTrainingProgress((prev) => ({
        ...prev,
        calcAttempts: prev.calcAttempts + 1,
        calcStreak: prev.calcStreak + 1,
        calcBestDepth: Math.max(prev.calcBestDepth ?? 0, activeCalcDrill.solutionSan.length),
        calcSolvedIds: prev.calcSolvedIds.includes(activeCalcDrill.id)
          ? prev.calcSolvedIds
          : [...prev.calcSolvedIds, activeCalcDrill.id],
      }));
    } else {
      setCalcStatus('wrong');
      setCalcReplayStep(0);
      if (settings.soundEnabled) playChessSound('puzzle-fail');
      setTrainingProgress((prev) => ({
        ...prev,
        calcAttempts: prev.calcAttempts + 1,
        calcStreak: 0,
      }));
    }
  }, [activeCalcDrill, calcUserSans, flashBoardFeedback, settings.soundEnabled]);

  const filteredQuizzes = useMemo(() => {
    if (quizCategory === 'All') return STRATEGY_QUIZZES;
    return STRATEGY_QUIZZES.filter((q) => q.category === quizCategory);
  }, [quizCategory]);
  const activeQuiz = filteredQuizzes[quizIndex % filteredQuizzes.length] ?? STRATEGY_QUIZZES[0];

  const resetQuizState = useCallback((nextIndex: number) => {
    setQuizIndex(Math.max(0, nextIndex));
    setQuizStatus('playing');
    setQuizSelectedChoice(null);
    setQuizShowIdeas(false);
    setQuizBoardFen(null);
    setQuizLastMove(undefined);
  }, []);

  const handleSelectQuizChoice = useCallback(
    (idx: number) => {
      if (quizStatus !== 'playing' || activeQuiz.kind !== 'choice') return;
      setQuizSelectedChoice(idx);
      const ok = idx === activeQuiz.correctChoiceIndex;
      setQuizStatus(ok ? 'correct' : 'wrong');
      setQuizShowIdeas(true);
      if (settings.soundEnabled) playChessSound(ok ? 'puzzle-ok' : 'puzzle-fail');
      setTrainingProgress((prev) => ({
        ...prev,
        quizAttempts: prev.quizAttempts + 1,
        quizSolvedIds:
          ok && !prev.quizSolvedIds.includes(activeQuiz.id)
            ? [...prev.quizSolvedIds, activeQuiz.id]
            : prev.quizSolvedIds,
      }));
    },
    [activeQuiz, quizStatus, settings.soundEnabled]
  );

  const handleQuizMove = useCallback(
    (from: Square, to: Square, promotion?: PieceSymbol): boolean => {
      if (quizStatus !== 'playing' || activeQuiz.kind !== 'move') return false;
      const g = new Chess(activeQuiz.fen);
      let mv;
      try {
        mv = g.move({from, to, promotion});
      } catch {
        return false;
      }
      if (!mv) return false;
      const played = `${from}${to}`;
      const ok = (activeQuiz.acceptedMovesUci ?? []).some((u) => u.slice(0, 4) === played);
      setQuizBoardFen(g.fen());
      setQuizLastMove({from, to});
      setQuizStatus(ok ? 'correct' : 'wrong');
      setQuizShowIdeas(true);
      flashBoardFeedback(
        {
          square: to,
          status: ok ? 'correct' : 'wrong',
          symbol: ok ? '✓' : '✗',
          title: ok ? 'Correct concept!' : `Best was ${activeQuiz.solutionSan ?? ''}`,
        },
        3400
      );
      if (settings.soundEnabled) playChessSound(ok ? 'puzzle-ok' : 'puzzle-fail');
      setTrainingProgress((prev) => ({
        ...prev,
        quizAttempts: prev.quizAttempts + 1,
        quizSolvedIds:
          ok && !prev.quizSolvedIds.includes(activeQuiz.id)
            ? [...prev.quizSolvedIds, activeQuiz.id]
            : prev.quizSolvedIds,
      }));
      return true;
    },
    [activeQuiz, flashBoardFeedback, quizStatus, settings.soundEnabled]
  );

  const activeTrap = OPENING_TRAPS[trapIndex % OPENING_TRAPS.length];
  const activeTrapLine: TrapLine = useMemo(() => {
    const exact = activeTrap.lines.find((l) => l.id === trapLineId);
    if (exact) return exact;
    return (
      activeTrap.lines.find((l) => l.kind === trapMode) ??
      activeTrap.lines[0] ?? {
        id: `${activeTrap.id}-fallback`,
        name: activeTrap.name,
        kind: trapMode,
        movesSan:
          trapMode === 'execute'
            ? [...activeTrap.setupMovesSan, ...activeTrap.executeMovesSan]
            : [...activeTrap.setupMovesSan, ...activeTrap.executeMovesSan]
                .slice(0, activeTrap.refuteBranchAt)
                .concat(activeTrap.refuteMovesSan),
        drillStartPly:
          trapMode === 'execute' ? activeTrap.setupMovesSan.length : activeTrap.refuteBranchAt,
        summary: trapMode === 'execute' ? activeTrap.summary : activeTrap.keyIdea,
      }
    );
  }, [activeTrap, trapLineId, trapMode]);

  const trapUserSide: Color =
    activeTrapLine.kind === 'execute'
      ? activeTrap.trapSide
      : activeTrap.trapSide === 'w'
      ? 'b'
      : 'w';

  // Full move-by-move history starting from standard starting position (Move 0 / START_FEN)
  const trapHistory = useMemo(() => {
    const g = new Chess();
    const list: Array<{
      ply: number;
      san: string;
      from: Square;
      to: Square;
      color: Color;
      fenBefore: string;
      fenAfter: string;
    }> = [];
    for (let i = 0; i < activeTrapLine.movesSan.length; i++) {
      const fenBefore = g.fen();
      try {
        const mv = g.move(activeTrapLine.movesSan[i]);
        if (!mv) break;
        list.push({
          ply: i + 1,
          san: mv.san,
          from: mv.from,
          to: mv.to,
          color: mv.color,
          fenBefore,
          fenAfter: g.fen(),
        });
      } catch {
        break;
      }
    }
    return list;
  }, [activeTrapLine]);

  const boundedTrapViewPly = Math.max(0, Math.min(trapHistory.length, trapViewPly));
  const boundedTrapPlayPly = Math.max(0, Math.min(trapHistory.length, trapPlayPly));

  const trapDisplayFen =
    boundedTrapViewPly <= 0
      ? START_FEN
      : trapHistory[boundedTrapViewPly - 1]?.fenAfter ?? START_FEN;

  const trapLastMove =
    boundedTrapViewPly <= 0
      ? undefined
      : {
          from: trapHistory[boundedTrapViewPly - 1].from,
          to: trapHistory[boundedTrapViewPly - 1].to,
        };

  const trapTotalSteps = Math.max(1, trapHistory.length - activeTrapLine.drillStartPly);
  const trapStepProgress = Math.max(0, boundedTrapPlayPly - activeTrapLine.drillStartPly);

  const initTrapLine = useCallback((idx: number, mode: TrapMode, preferredLineId?: string) => {
    const t = OPENING_TRAPS[((idx % OPENING_TRAPS.length) + OPENING_TRAPS.length) % OPENING_TRAPS.length];
    const pickedLine =
      (preferredLineId ? t.lines.find((l) => l.id === preferredLineId) : undefined) ??
      t.lines.find((l) => l.kind === mode) ??
      t.lines[0];
    if (pickedLine) {
      setTrapLineId(pickedLine.id);
      if (pickedLine.kind !== mode) setTrapMode(pickedLine.kind);
      setTrapPlayPly(pickedLine.drillStartPly);
      setTrapViewPly(pickedLine.drillStartPly);
    } else {
      setTrapPlayPly(0);
      setTrapViewPly(0);
    }
    setTrapStatus('playing');
    setTrapShowHint(false);
    setBoardFeedback(null);
  }, []);

  const handleSelectTrapIndex = useCallback(
    (idx: number) => {
      setTrapIndex(idx);
      initTrapLine(idx, trapMode);
    },
    [initTrapLine, trapMode]
  );

  const handleTrapModeChange = useCallback(
    (mode: TrapMode) => {
      setTrapMode(mode);
      initTrapLine(trapIndex, mode);
    },
    [initTrapLine, trapIndex]
  );

  const handleSelectTrapLine = useCallback(
    (lineId: string) => {
      const target = activeTrap.lines.find((l) => l.id === lineId);
      if (!target) return;
      initTrapLine(trapIndex, target.kind, target.id);
    },
    [activeTrap.lines, initTrapLine, trapIndex]
  );

  const handleSelectTrapPly = useCallback((ply: number) => {
    setTrapViewPly(Math.max(0, Math.min(trapHistory.length, ply)));
    setTrapShowHint(false);
  }, [trapHistory.length]);

  // Auto-play opponent replies when viewing the active trap drill ply
  useEffect(() => {
    if (activeTab !== 'training' || trainingSubTab !== 'traps' || trapStatus !== 'playing') return;
    if (boundedTrapViewPly !== boundedTrapPlayPly) return;
    if (boundedTrapPlayPly >= trapHistory.length) return;
    const nextEntry = trapHistory[boundedTrapPlayPly];
    if (!nextEntry || nextEntry.color === trapUserSide) return;

    const timer = window.setTimeout(() => {
      const nextPly = boundedTrapPlayPly + 1;
      setTrapPlayPly(nextPly);
      setTrapViewPly(nextPly);
      if (settings.soundEnabled) playChessSound(nextEntry.san.includes('x') ? 'capture' : 'move');
      if (nextPly >= trapHistory.length) {
        setTrapStatus('solved');
      }
    }, 420);
    return () => window.clearTimeout(timer);
  }, [
    activeTab,
    boundedTrapPlayPly,
    boundedTrapViewPly,
    settings.soundEnabled,
    trainingSubTab,
    trapHistory,
    trapStatus,
    trapUserSide,
  ]);

  const trapExpectedHintUci = useMemo(() => {
    if (!trapShowHint || trapStatus === 'solved') return null;
    const entry = trapHistory[boundedTrapViewPly];
    if (!entry) return null;
    if (boundedTrapViewPly >= activeTrapLine.drillStartPly && entry.color !== trapUserSide) return null;
    return `${entry.from}${entry.to}`;
  }, [
    activeTrapLine.drillStartPly,
    boundedTrapViewPly,
    trapHistory,
    trapShowHint,
    trapStatus,
    trapUserSide,
  ]);

  const handleTrapMove = useCallback(
    (from: Square, to: Square, promotion?: PieceSymbol): boolean => {
      if (trapStatus === 'solved' || boundedTrapViewPly >= trapHistory.length) return false;
      const expected = trapHistory[boundedTrapViewPly];
      if (!expected) return false;

      const gPlayed = new Chess(trapDisplayFen);
      let mv;
      try {
        mv = gPlayed.move({from, to, promotion});
      } catch {
        return false;
      }
      if (!mv) return false;

      if (mv.from !== expected.from || mv.to !== expected.to) {
        setTrapStatus('wrong');
        flashBoardFeedback(
          {
            square: to,
            status: 'wrong',
            symbol: '✗',
            title: `Expected ${expected.san} in this line`,
          },
          2200
        );
        if (settings.soundEnabled) playChessSound('puzzle-fail');
        return false;
      }

      const nextPly = boundedTrapViewPly + 1;
      setTrapViewPly(nextPly);
      setTrapPlayPly((prev) => Math.max(prev, nextPly));
      setTrapShowHint(false);
      if (settings.soundEnabled) playChessSound(mv.captured ? 'capture' : 'move');
      const isDone = nextPly >= trapHistory.length;
      setTrapStatus(isDone ? 'solved' : 'playing');
      flashBoardFeedback(
        {
          square: to,
          status: 'correct',
          symbol: '✓',
          title: isDone ? (trapMode === 'execute' ? 'Trap complete!' : 'Trap refuted!') : 'Correct move',
        },
        isDone ? 3000 : 1400
      );
      if (isDone) {
        if (settings.soundEnabled) playChessSound('puzzle-ok');
        setTrainingProgress((prev) => ({
          ...prev,
          trapExecutedIds:
            activeTrapLine.kind === 'execute' && !prev.trapExecutedIds.includes(activeTrap.id)
              ? [...prev.trapExecutedIds, activeTrap.id]
              : prev.trapExecutedIds,
          trapRefutedIds:
            activeTrapLine.kind === 'refute' && !prev.trapRefutedIds.includes(activeTrap.id)
              ? [...prev.trapRefutedIds, activeTrap.id]
              : prev.trapRefutedIds,
        }));
      }
      return true;
    },
    [
      activeTrap.id,
      activeTrapLine.kind,
      boundedTrapViewPly,
      flashBoardFeedback,
      settings.soundEnabled,
      trapDisplayFen,
      trapHistory,
      trapMode,
      trapStatus,
    ]
  );

  const trapPromptText =
    trapStatus === 'solved'
      ? activeTrapLine.kind === 'execute'
        ? 'Trap complete!'
        : 'Trap refuted safely!'
      : trapStatus === 'wrong'
      ? 'Wrong continuation — try another move or Hint'
      : boundedTrapViewPly < activeTrapLine.drillStartPly
      ? `Opening move ${Math.floor(boundedTrapViewPly / 2) + 1} (Setup)`
      : (() => {
          const next = trapHistory[boundedTrapViewPly];
          if (!next) return 'Line complete';
          return next.color === trapUserSide
            ? `Play ${trapUserSide === 'w' ? 'White' : 'Black'}'s ${activeTrapLine.kind === 'execute' ? 'trap' : 'refutation'} move`
            : 'Opponent moving…';
        })();

  // ---- Study Games (All-Time Classics, Mikhail Tal, Samay Raina, Personal Studies) ----
  const filteredStudyGames = useMemo(
    () =>
      studyCategory === 'all' || studyCategory === 'personal'
        ? STUDY_GAMES
        : STUDY_GAMES.filter((g) => g.category === studyCategory),
    [studyCategory]
  );

  const activeStudyGame = useMemo(
    () =>
      filteredStudyGames.find((g) => g.id === studyGameId) ??
      STUDY_GAMES.find((g) => g.id === studyGameId) ??
      filteredStudyGames[0] ??
      STUDY_GAMES[0],
    [filteredStudyGames, studyGameId]
  );

  const activePersonalStudy = useMemo(
    () => studies.find((s) => s.id === activeStudyId) ?? studies[0] ?? null,
    [studies, activeStudyId]
  );

  const isViewingPersonalStudy = studyCategory === 'personal' && Boolean(activePersonalStudy);
  const studyStartFen =
    isViewingPersonalStudy && activePersonalStudy?.initialFen
      ? activePersonalStudy.initialFen
      : START_FEN;
  const studyMovesList =
    studyCategory === 'personal'
      ? activePersonalStudy?.movesSan ?? []
      : activeStudyGame.movesSan;

  const studyHistory = useMemo(() => {
    const g = new Chess(studyStartFen === START_FEN ? undefined : studyStartFen);
    const out: Array<{fenAfter: string; from: string; to: string; san: string}> = [];
    for (const san of studyMovesList) {
      try {
        const res = g.move(san);
        if (!res) break;
        out.push({fenAfter: g.fen(), from: res.from, to: res.to, san: res.san});
      } catch {
        break;
      }
    }
    return out;
  }, [studyStartFen, studyMovesList]);

  const boundedStudyPly = Math.max(0, Math.min(studyHistory.length, studyViewPly));
  const studyDisplayFen =
    boundedStudyPly === 0 ? studyStartFen : studyHistory[boundedStudyPly - 1]?.fenAfter ?? studyStartFen;
  const studyLastMove =
    boundedStudyPly > 0
      ? {
          from: studyHistory[boundedStudyPly - 1].from,
          to: studyHistory[boundedStudyPly - 1].to,
        }
      : undefined;

  const studyBarGame = useMemo(() => {
    if (isViewingPersonalStudy && activePersonalStudy) {
      return {
        ...activeStudyGame,
        id: activePersonalStudy.id,
        title: activePersonalStudy.title,
        white: 'Study',
        black: 'Notes',
        event: 'Personal Study',
        date: activePersonalStudy.updatedAt.slice(0, 10),
        result: '1-0' as const,
        opening: `${activePersonalStudy.branches.length} branches`,
        summary: `${activePersonalStudy.movesSan.length} moves · ${Object.keys(activePersonalStudy.notesByPly).length} notes`,
        movesSan: activePersonalStudy.movesSan,
        moveNotes: activePersonalStudy.notesByPly,
      };
    }
    return activeStudyGame;
  }, [isViewingPersonalStudy, activePersonalStudy, activeStudyGame]);

  const handleSelectStudyGame = useCallback((gameId: string) => {
    setStudyGameId(gameId);
    setStudyViewPly(0);
  }, []);

  const handleSelectStudyPly = useCallback(
    (ply: number) => {
      setStudyViewPly(Math.max(0, Math.min(studyHistory.length, ply)));
    },
    [studyHistory.length]
  );

  const material = useMemo(() => computeMaterialDiff(currentFen), [currentFen]);
  const matDiffW = material.white - material.black;

  const isInlineToolView =
    activeTab === 'insights' ||
    (activeTab === 'more' && (moreTool === 'clock' || moreTool === 'editor' || moreTool === 'blindfold'));

  // ---- Save partial game automatically while playing CPU or local Pass & Play (debounced) ----
  const partialPgnCacheRef = useRef<{movesLen: number; initialFen: string; lastSan: string; pgn: string}>({
    movesLen: -1,
    initialFen: '',
    lastSan: '',
    pgn: '',
  });
  useEffect(() => {
    if ((!isPlayingVsCpu && !isPassAndPlayGame) || gameOverText || moves.length === 0) return;
    const timer = window.setTimeout(() => {
      const lastSan = moves[moves.length - 1]?.san ?? '';
      const cached = partialPgnCacheRef.current;
      let pgn = cached.pgn;
      if (cached.movesLen !== moves.length || cached.initialFen !== initialFen || cached.lastSan !== lastSan) {
        const g = new Chess(initialFen === START_FEN ? undefined : initialFen);
        for (const m of moves) {
          try {
            g.move(m.san);
          } catch {
            break;
          }
        }
        pgn = g.pgn();
        partialPgnCacheRef.current = {movesLen: moves.length, initialFen, lastSan, pgn};
      }
      const next: PartialGameState = {
        pgn,
        fen: currentFen,
        startFen: initialFen === START_FEN ? undefined : initialFen,
        orientation,
        playerColor: playerSide,
        mode: 'play' as const,
        currentPly,
        white: whiteLabel,
        black: blackLabel,
        result: '*',
        updatedAt: new Date().toISOString(),
        isComplete: false,
        opponentType: isPassAndPlayGame ? 'pass_and_play' : 'engine',
        passAndPlayViewMode: isPassAndPlayGame ? passAndPlayViewMode : undefined,
        analyzedMoves: moves,
      };
      setPartialGame(next);
      savePartialGame(next);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [
    blackLabel,
    currentFen,
    currentPly,
    gameOverText,
    initialFen,
    isPassAndPlayGame,
    isPlayingVsCpu,
    moves,
    orientation,
    passAndPlayViewMode,
    playerSide,
    whiteLabel,
  ]);

  const movesLengthRef = useRef(moves.length);
  useEffect(() => {
    movesLengthRef.current = moves.length;
  }, [moves.length]);
  const soundEnabledRef = useRef(settings.soundEnabled);
  useEffect(() => {
    soundEnabledRef.current = settings.soundEnabled;
  }, [settings.soundEnabled]);
  const lowTimeSoundRef = useRef(settings.lowTimeSound ?? true);
  useEffect(() => {
    lowTimeSoundRef.current = settings.lowTimeSound ?? true;
  }, [settings.lowTimeSound]);
  const lastLowTimeKeyRef = useRef<string | null>(null);

  const finalizedRoomIdRef = useRef<string | null>(null);
  const timeoutSentRef = useRef<string | null>(null);
  const lastClockTickRef = useRef<number>(performance.now());
  const whiteClockMsRef = useRef<number>(whiteClockMs);
  const blackClockMsRef = useRef<number>(blackClockMs);
  whiteClockMsRef.current = whiteClockMs;
  blackClockMsRef.current = blackClockMs;
  const clockHistoryRef = useRef<Array<{w: number; b: number}>>([]);
  const finalizeGameRef = useRef<
    ((result: '1-0' | '0-1' | '1/2-1/2', reason: string, finalMoves?: AnalyzedMove[]) => void) | null
  >(null);

  // ---- Multiplayer Room sync ----
  useEffect(() => {
    if (!multiplayerRoomId || !isMultiplayerGame) return;
    const unsub = subscribeToRoom(multiplayerRoomId, (room) => {
      if (!room) return;
      setMultiplayerRoom(room);
      if (room.whiteName) setWhiteLabel(room.whiteName);
      if (room.blackName) setBlackLabel(room.blackName);

      if (room.whiteTimeMs != null && room.blackTimeMs != null) {
        let wMs = room.whiteTimeMs;
        let bMs = room.blackTimeMs;
        if (room.status === 'active' && (room.moves?.length ?? 0) > 0 && room.lastMoveTimestamp) {
          const elapsed = Math.max(0, Date.now() - room.lastMoveTimestamp);
          if (room.turn === 'w') wMs = Math.max(0, wMs - elapsed);
          else bMs = Math.max(0, bMs - elapsed);
        }
        setWhiteClockMs(wMs);
        setBlackClockMs(bMs);
        lastClockTickRef.current = performance.now();
      }

      // Apply any moves from opponent / rejoin before finalizing
      if (room.moves && room.moves.length > movesLengthRef.current) {
        try {
          const replay = new Chess();
          const syncedMoves: AnalyzedMove[] = [];
          for (let i = 0; i < room.moves.length; i++) {
            const m = room.moves[i];
            const fenB = replay.fen();
            const mv = replay.move(
              typeof m === 'string'
                ? m
                : m.from && m.to
                ? {from: m.from, to: m.to, ...(m.promotion ? {promotion: m.promotion} : {})}
                : m.san
            );
            if (!mv) break;
            syncedMoves.push({
              ply: i + 1,
              san: mv.san,
              uci: `${mv.from}${mv.to}${mv.promotion ?? ''}`,
              from: mv.from,
              to: mv.to,
              color: mv.color,
              fenBefore: fenB,
              fenAfter: replay.fen(),
            });
          }
          setMoves(syncedMoves);
          setCurrentPly(syncedMoves.length);
          if (soundEnabledRef.current) {
            if (replay.isCheckmate()) playChessSound('end');
            else if (replay.inCheck()) playChessSound('check');
            else playChessSound('move');
          }
        } catch (e) {
          console.error('Error applying opponent move from room', e);
        }
      }

      // If room completed or aborted, finalize locally once (updating Glicko-2 rating!)
      if (room.status === 'completed' && room.winner && finalizedRoomIdRef.current !== room.roomId) {
        finalizedRoomIdRef.current = room.roomId;
        const result =
          room.winner === '1-0' || room.winner === '0-1' || room.winner === '1/2-1/2'
            ? room.winner
            : '1/2-1/2';
        finalizeGameRef.current?.(result, room.reason || 'Game over');
        if (firebaseUser) {
          const ctx = latestPresenceCtxRef.current;
          void recordUserPresence(firebaseUser, 'online', {
            displayName: ctx.userProfile.username || firebaseUser.displayName || 'Player',
            rating: ctx.playerRating.rating,
            rd: ctx.playerRating.rd,
          });
          void setActiveRoomIdInCloud(firebaseUser.uid, '');
        }
        setRejoinRoomId(null);
        localStorage.removeItem('shatranj_active_room_id');
      } else if (room.status === 'aborted' && finalizedRoomIdRef.current !== room.roomId) {
        finalizedRoomIdRef.current = room.roomId;
        setGameOverText('Game aborted');
        setIsMultiplayerGame(false);
        setRejoinRoomId(null);
        localStorage.removeItem('shatranj_active_room_id');
        if (firebaseUser) {
          void setActiveRoomIdInCloud(firebaseUser.uid, '');
        }
      }
    });
    return () => unsub();
  }, [multiplayerRoomId, isMultiplayerGame, firebaseUser]);

  // ---- Accurate performance.now() delta clock (zero drift when backgrounded; pauses only when Coach blocks for mistake review) ----
  useEffect(() => {
    if (gameOverText || activeTc.baseSeconds <= 0 || currentPly === 0) return;
    if (!isActiveMatch) return;
    if (isMultiplayerGame && multiplayerRoom?.status !== 'active') return;
    if (coachChecking || coachNudge?.blocking) return;
    lastClockTickRef.current = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.max(0, now - lastClockTickRef.current);
      const turn = currentChessRef.current.turn();
      const isLow =
        turn === 'w' ? whiteClockMsRef.current < 12_000 : blackClockMsRef.current < 12_000;
      // Display shows tenths only below 10s; tick at ~1s otherwise to cut full-app re-renders.
      if (!isLow && dt < 950) return;
      lastClockTickRef.current = now;
      if (turn === 'w') {
        const nextMs = Math.max(0, whiteClockMsRef.current - dt);
        const wholeSec = Math.ceil(nextMs / 1000);
        if (wholeSec > 0 && wholeSec < 10) {
          const key = `w-${wholeSec}`;
          if (lastLowTimeKeyRef.current !== key) {
            lastLowTimeKeyRef.current = key;
            if (soundEnabledRef.current && lowTimeSoundRef.current) {
              playChessSound('low-time');
            }
          }
        } else if (lastLowTimeKeyRef.current?.startsWith('w-')) {
          lastLowTimeKeyRef.current = null;
        }
        setWhiteClockMs((prev) => {
          const next = Math.max(0, prev - dt);
          whiteClockMsRef.current = next;
          return next;
        });
      } else {
        const nextMs = Math.max(0, blackClockMsRef.current - dt);
        const wholeSec = Math.ceil(nextMs / 1000);
        if (wholeSec > 0 && wholeSec < 10) {
          const key = `b-${wholeSec}`;
          if (lastLowTimeKeyRef.current !== key) {
            lastLowTimeKeyRef.current = key;
            if (soundEnabledRef.current && lowTimeSoundRef.current) {
              playChessSound('low-time');
            }
          }
        } else if (lastLowTimeKeyRef.current?.startsWith('b-')) {
          lastLowTimeKeyRef.current = null;
        }
        setBlackClockMs((prev) => {
          const next = Math.max(0, prev - dt);
          blackClockMsRef.current = next;
          return next;
        });
      }
    }, 100);
    return () => {
      window.clearInterval(timer);
      lastLowTimeKeyRef.current = null;
    };
  }, [activeTc.baseSeconds, coachChecking, coachNudge?.blocking, currentPly, gameOverText, isActiveMatch, isMultiplayerGame, multiplayerRoom?.status]);

  // ---- Screen Wake Lock during active matches and standalone Chess Clock ----
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    const shouldStayAwake =
      (settings.keepScreenAwake ?? true) &&
      ((isActiveMatch && !gameOverText && moves.length > 0) ||
        (activeTab === 'more' && moreTool === 'clock'));
    if (!shouldStayAwake) return;

    type SentinelLike = {
      release: () => Promise<void>;
      addEventListener: (type: string, listener: () => void) => void;
    };
    let cancelled = false;
    let sentinel: SentinelLike | null = null;

    const acquire = async () => {
      try {
        if (document.hidden || cancelled) return;
        const wl = (navigator as Navigator & {
          wakeLock?: {request: (type: 'screen') => Promise<SentinelLike>};
        }).wakeLock;
        if (!wl) return;
        sentinel = await wl.request('screen');
        sentinel.addEventListener('release', () => {
          sentinel = null;
        });
      } catch {
        // Silently ignore unsupported or denied wake lock requests
      }
    };

    const onVisibility = () => {
      if (!document.hidden && !sentinel) {
        void acquire();
      }
    };

    void acquire();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (sentinel) {
        void sentinel.release().catch(() => {});
        sentinel = null;
      }
    };
  }, [activeTab, gameOverText, isActiveMatch, moreTool, moves.length, settings.keepScreenAwake]);

  // ---- visibilitychange clock re-sync + tab title turn indicator ----
  useEffect(() => {
    const baseTitle = 'Shatranj — Chess Analysis & Play';
    const updateTitle = () => {
      if (
        typeof document !== 'undefined' &&
        document.hidden &&
        isMultiplayerGame &&
        multiplayerRoom?.status === 'active' &&
        !gameOverText &&
        currentChess.turn() === myMultiplayerSide
      ) {
        document.title = '● Your turn! — Shatranj';
      } else if (typeof document !== 'undefined') {
        document.title = baseTitle;
      }
    };
    const onVisibility = () => {
      updateTitle();
      if (!document.hidden && isMultiplayerGame && multiplayerRoom?.status === 'active') {
        if (multiplayerRoom.whiteTimeMs != null && multiplayerRoom.blackTimeMs != null) {
          let wMs = multiplayerRoom.whiteTimeMs;
          let bMs = multiplayerRoom.blackTimeMs;
          if ((multiplayerRoom.moves?.length ?? 0) > 0 && multiplayerRoom.lastMoveTimestamp) {
            const elapsed = Math.max(0, Date.now() - multiplayerRoom.lastMoveTimestamp);
            if (multiplayerRoom.turn === 'w') wMs = Math.max(0, wMs - elapsed);
            else bMs = Math.max(0, bMs - elapsed);
          }
          setWhiteClockMs(wMs);
          setBlackClockMs(bMs);
        }
        lastClockTickRef.current = performance.now();
      }
    };
    updateTitle();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (typeof document !== 'undefined') document.title = baseTitle;
    };
  }, [currentChess, gameOverText, isMultiplayerGame, multiplayerRoom, myMultiplayerSide]);

  // ---- Live Stockfish / Cloud engine lifecycle ----
  const {engineLines, setEngineLines, engineStatus} = useChessEngine({
    activeTab,
    analysisAiThinking,
    analysisWaitForAi,
    coachChecking,
    currentFen,
    currentPly,
    isFairPlayActive,
    isOnline,
    reviewing,
    settings,
    onLiveEval: (score, evalPly) => {
      if (variationRef.current) return;
      setMoves((prev) => {
        if (evalPly <= 0 || evalPly > prev.length) return prev;
        const target = prev[evalPly - 1];
        if (!target || target.classification) return prev;
        const copy = [...prev];
        copy[evalPly - 1] = {...target, evalAfter: score};
        return copy;
      });
    },
  });

  // Enforce Fair Play by clearing active hints, engine lines, and Coach overlays whenever a Fair Play match starts
  useEffect(() => {
    if (!isFairPlayActive) return;
    setHintUci(null);
    setCoachChecking(false);
    setCoachNudge(null);
    setEngineLines([]);
  }, [isFairPlayActive, setEngineLines]);

  // ---- Keyboard navigation for board, move list & desktop Escape modal dismissal ----
  useKeyboardShortcuts({
    activeTab,
    movesLength: moves.length,
    stepBack,
    stepForward,
    jumpToMainPly,
    setOrientation,
  });

  // ---- Finalize game helper ----
  const finalizeGame = useCallback(
    (result: '1-0' | '0-1' | '1/2-1/2', reason: string, finalMoves?: AnalyzedMove[]) => {
      const wasVsCpu = isPlayingVsCpu;
      const wasMultiplayer = isMultiplayerGame;
      const roomSnapshot = multiplayerRoom;
      const mySideSnapshot = myMultiplayerSide;
      if (wasMultiplayer && roomSnapshot?.roomId) {
        finalizedRoomIdRef.current = roomSnapshot.roomId;
      }
      setGameOverText(`${reason} · ${result}`);
      setIsPlayingVsCpu(false);
      setIsPassAndPlayGame(false);
      setIsMultiplayerGame(false);
      setCpuThinking(false);
      setCoachChecking(false);
      setCoachNudge(null);
      setPremoves([]);
      savePartialGame(null);
      setPartialGame(null);
      setRejoinRoomId(null);
      localStorage.removeItem('shatranj_active_room_id');
      if (firebaseUser && wasMultiplayer) {
        void setActiveRoomIdInCloud(firebaseUser.uid, '');
      }

      const usedMoves = finalMoves ?? moves;
      const g = new Chess(initialFen === START_FEN ? undefined : initialFen);
      for (const m of usedMoves) {
        try {
          g.move(m.san);
        } catch {
          break;
        }
      }
      const pgn = g.pgn();
      const op = initialFen === START_FEN ? detectOpening(usedMoves.map((m) => m.san)) : null;
      const id = wasMultiplayer && roomSnapshot?.roomId ? `mp-${roomSnapshot.roomId}` : `app-${Date.now()}`;
      activeSavedGameIdRef.current = id;

      const saved: SavedGame = {
        id,
        title: `${whiteLabel} vs ${blackLabel}`,
        white: whiteLabel,
        black: blackLabel,
        result,
        resultReason: reason,
        date: new Date().toISOString().slice(0, 10),
        pgn,
        moveCount: usedMoves.length,
        source: 'local',
        openingName: op?.name,
        playerColor: wasMultiplayer ? mySideSnapshot : playerSide,
        engineElo: wasVsCpu ? settings.engineElo : undefined,
        analyzedMoves: usedMoves,
      };
      setSavedGames((prev) => [saved, ...prev.filter((x) => x.id !== id)]);

      if (wasVsCpu && selectedEndgame && initialFen === selectedEndgame.fen) {
        const won =
          (result === '1-0' && playerSide === 'w') || (result === '0-1' && playerSide === 'b');
        const drew = result === '1/2-1/2';
        const succeeded = selectedEndgame.goal === 'Hold Draw' ? won || drew : won;
        recordEndgameResult({
          endgameId: selectedEndgame.id,
          goal: selectedEndgame.goal,
          succeeded,
          elo: settings.engineElo,
        });
      }

      // Lichess Glicko-2 update for BOTH Stockfish games AND Online Human games!
      if (wasVsCpu && gameRated) {
        const outcome: 1 | 0.5 | 0 =
          result === '1/2-1/2'
            ? 0.5
            : (result === '1-0' && playerSide === 'w') || (result === '0-1' && playerSide === 'b')
            ? 1
            : 0;
        setPlayerRating((prev) => updateGlicko2(prev, settings.engineElo, outcome, 60));
      } else if (wasMultiplayer && usedMoves.length >= 2) {
        const oppRating =
          mySideSnapshot === 'w'
            ? roomSnapshot?.blackRating ?? 1200
            : roomSnapshot?.whiteRating ?? 1200;
        const oppRd =
          mySideSnapshot === 'w'
            ? roomSnapshot?.blackRd ?? 350
            : roomSnapshot?.whiteRd ?? 350;
        const outcome: 1 | 0.5 | 0 =
          result === '1/2-1/2'
            ? 0.5
            : (result === '1-0' && mySideSnapshot === 'w') || (result === '0-1' && mySideSnapshot === 'b')
            ? 1
            : 0;
        setPlayerRating((prev) => updateGlicko2(prev, oppRating, outcome, oppRd));
      }
    },
    [
      blackLabel,
      firebaseUser,
      gameRated,
      initialFen,
      isMultiplayerGame,
      isPlayingVsCpu,
      moves,
      multiplayerRoom,
      myMultiplayerSide,
      playerSide,
      selectedEndgame,
      settings.engineElo,
      whiteLabel,
    ]
  );

  useEffect(() => {
    finalizeGameRef.current = finalizeGame;
  }, [finalizeGame]);

  // ---- Detect clock timeout outside state updaters (race-safe for multiplayer!) ----
  useEffect(() => {
    if (gameOverText || activeTc.baseSeconds <= 0 || currentPly === 0) return;
    if (!isActiveMatch) return;
    if (isMultiplayerGame && multiplayerRoom?.status !== 'active') return;
    if (whiteClockMs === 0) {
      if (isMultiplayerGame && multiplayerRoomId) {
        if (timeoutSentRef.current !== `${multiplayerRoomId}-w`) {
          timeoutSentRef.current = `${multiplayerRoomId}-w`;
          void timeoutMultiplayerRoom(multiplayerRoomId, 'w');
        }
        return;
      }
      finalizeGame('0-1', 'Time out');
    } else if (blackClockMs === 0) {
      if (isMultiplayerGame && multiplayerRoomId) {
        if (timeoutSentRef.current !== `${multiplayerRoomId}-b`) {
          timeoutSentRef.current = `${multiplayerRoomId}-b`;
          void timeoutMultiplayerRoom(multiplayerRoomId, 'b');
        }
        return;
      }
      finalizeGame('1-0', 'Time out');
    }
  }, [
    activeTc.baseSeconds,
    blackClockMs,
    currentPly,
    finalizeGame,
    gameOverText,
    isActiveMatch,
    isMultiplayerGame,
    multiplayerRoom?.status,
    multiplayerRoomId,
    whiteClockMs,
  ]);

  // ---- Apply a move onto the board ----
  const commitMove = useCallback(
    (from: Square, to: Square, promotion?: PieceSymbol, isCpuMove = false): boolean => {
      if (isPlayingVsCpu && !isCpuMove && currentPly !== moves.length) return false;
      if (isMultiplayerGame) {
        if (multiplayerRoom?.status !== 'active') return false; // Lock board until opponent joins!
        if (currentPly !== moves.length) return false;
        if (currentChess.turn() !== myMultiplayerSide) return false;
      }
      const baseChess = new Chess(currentFen);
      let mv;
      try {
        mv = baseChess.move({from, to, promotion});
      } catch {
        return false;
      }
      if (!mv) return false;

      const activeVar = variationRef.current;
      const playedUci = `${mv.from}${mv.to}${mv.promotion ?? ''}`;
      const canBranchVariation =
        !isActiveMatch &&
        !isCpuMove &&
        (activeVar !== null ||
          currentPly < moves.length ||
          reviewSummary !== null ||
          activeSavedGameIdRef.current !== null);

      if (canBranchVariation || (activeVar !== null && !isActiveMatch)) {
        // Sound effect for the explored move
        if (settings.soundEnabled) {
          if (baseChess.isCheckmate()) playChessSound('end');
          else if (baseChess.inCheck()) playChessSound('check');
          else if (mv.captured) playChessSound('capture');
          else playChessSound('move');
        }
        setHintUci(null);
        setCoachNudge(null);

        if (activeVar !== null) {
          // If replaying the next move of the active variation, just step forward
          const existingNext = activeVar.moves[activeVar.ply];
          if (existingNext && existingNext.uci === playedUci) {
            setVariation({...activeVar, ply: activeVar.ply + 1});
          } else {
            const nextVarPly = activeVar.branchPly + activeVar.ply + 1;
            const entry: AnalyzedMove = {
              ply: nextVarPly,
              san: mv.san,
              uci: playedUci,
              from: mv.from,
              to: mv.to,
              color: mv.color,
              fenBefore: currentFen,
              fenAfter: baseChess.fen(),
            };
            const nextVarMoves = [...activeVar.moves.slice(0, activeVar.ply), entry];
            setVariation({
              ...activeVar,
              moves: nextVarMoves,
              ply: nextVarMoves.length,
            });
          }
        } else {
          // On main line: if the move matches the actual game move, simply step forward along main line!
          const mainNext = moves[currentPly];
          if (mainNext && mainNext.uci === playedUci) {
            setCurrentPly(currentPly + 1);
          } else {
            const entry: AnalyzedMove = {
              ply: currentPly + 1,
              san: mv.san,
              uci: playedUci,
              from: mv.from,
              to: mv.to,
              color: mv.color,
              fenBefore: currentFen,
              fenAfter: baseChess.fen(),
            };
            setVariation({
              branchPly: currentPly,
              moves: [entry],
              ply: 1,
              source: 'manual',
              label: 'Sideline',
            });
          }
        }

        if (!isCpuMove && !isPlayingVsCpu && activeTab === 'analyze' && autoAiAnalyze && !baseChess.isGameOver()) {
          setAnalysisWaitForAi(true);
        }
        return true;
      }

      const thinkTimeMs = !isCpuMove ? Math.max(250, Date.now() - turnStartRef.current) : undefined;
      turnStartRef.current = Date.now();

      const nextPly = currentPly + 1;
      const newEntry: AnalyzedMove = {
        ply: nextPly,
        san: mv.san,
        uci: playedUci,
        from: mv.from,
        to: mv.to,
        color: mv.color,
        fenBefore: currentFen,
        fenAfter: baseChess.fen(),
        thinkTimeMs,
      };

      const prevMoves = moves;
      const prevPly = currentPly;
      const prevWhiteClockMs = whiteClockMs;
      const prevBlackClockMs = blackClockMs;
      clockHistoryRef.current = [
        ...clockHistoryRef.current.slice(0, currentPly),
        {w: prevWhiteClockMs, b: prevBlackClockMs},
      ];

      const nextMoves = [...moves.slice(0, currentPly), newEntry];
      setMoves(nextMoves);
      setCurrentPly(nextPly);
      setHintUci(null);
      setCoachNudge(null);
      setReviewSummary(null);

      if (!isCpuMove && !isPlayingVsCpu && activeTab === 'analyze' && autoAiAnalyze && !baseChess.isGameOver()) {
        setAnalysisWaitForAi(true);
      }

      if (settings.soundEnabled) {
        if (baseChess.isCheckmate()) playChessSound('end');
        else if (baseChess.inCheck()) playChessSound('check');
        else if (mv.captured) playChessSound('capture');
        else playChessSound('move');
      }

      const hasClockInc = (isPlayingVsCpu || isMultiplayerGame || isPassAndPlayGame) && activeTc.incrementSeconds > 0;
      let nextWhiteTime = whiteClockMs;
      let nextBlackTime = blackClockMs;
      if (hasClockInc) {
        if (mv.color === 'w') {
          nextWhiteTime = whiteClockMs + activeTc.incrementSeconds * 1000;
          setWhiteClockMs(nextWhiteTime);
        } else {
          nextBlackTime = blackClockMs + activeTc.incrementSeconds * 1000;
          setBlackClockMs(nextBlackTime);
        }
      }

      // Sync move to multiplayer room if online — roll back & alert if rejected/failed!
      if (isMultiplayerGame && multiplayerRoomId) {
        const nextTurn = baseChess.turn();
        const isOver = baseChess.isGameOver();
        const winner = isOver ? (baseChess.isCheckmate() ? (mv.color === 'w' ? '1-0' : '0-1') : '1/2-1/2') : undefined;
        const reason = isOver ? (baseChess.isCheckmate() ? 'Checkmate' : baseChess.isStalemate() ? 'Stalemate' : 'Draw') : undefined;
        void makeMultiplayerMove(multiplayerRoomId, {
          ply: nextPly,
          san: mv.san,
          uci: `${mv.from}${mv.to}${mv.promotion ?? ''}`,
          from: mv.from,
          to: mv.to,
          promotion: mv.promotion,
          color: mv.color,
          nextFen: baseChess.fen(),
          nextTurn,
          whiteTimeMs: nextWhiteTime,
          blackTimeMs: nextBlackTime,
          isGameOver: isOver,
          winner,
          reason,
        }).then((ok) => {
          if (!ok) {
            setMoves(prevMoves);
            setCurrentPly(prevPly);
            setWhiteClockMs(prevWhiteClockMs);
            setBlackClockMs(prevBlackClockMs);
            clockHistoryRef.current = clockHistoryRef.current.slice(0, prevPly);
            if (soundEnabledRef.current) playChessSound('puzzle-fail');
            setMoveErrorMsg('Move could not be saved. Re-synced with the room — please try again.');
            window.setTimeout(() => setMoveErrorMsg(null), 3500);
          }
        });
      }

      if (isPassAndPlayGame && passAndPlayViewMode === 'auto_flip' && !baseChess.isGameOver()) {
        setOrientation(baseChess.turn());
      }

      if (baseChess.isGameOver()) {
        const winner = baseChess.isCheckmate() ? (mv.color === 'w' ? '1-0' : '0-1') : '1/2-1/2';
        const reason = baseChess.isCheckmate() ? 'Checkmate' : baseChess.isStalemate() ? 'Stalemate' : 'Draw';
        if (isPlayingVsCpu || isMultiplayerGame || isPassAndPlayGame) {
          finalizeGame(winner, reason, nextMoves);
        }
      }
      return true;
    },
    [
      activeTab,
      activeTc.incrementSeconds,
      autoAiAnalyze,
      blackClockMs,
      currentChess,
      currentFen,
      currentPly,
      finalizeGame,
      isActiveMatch,
      isMultiplayerGame,
      isPassAndPlayGame,
      isPlayingVsCpu,
      moves,
      multiplayerRoom?.status,
      multiplayerRoomId,
      myMultiplayerSide,
      passAndPlayViewMode,
      reviewSummary,
      settings.soundEnabled,
      whiteClockMs,
    ]
  );

  const handleOpenPlayerByName = useCallback(
    (
      rawName: string,
      hints?: {fideId?: string; title?: string; federation?: string; rating?: number}
    ) => {
      const clean = rawName.trim();
      if (!clean) return;
      if (
        userProfile.username &&
        clean.toLowerCase() === userProfile.username.trim().toLowerCase()
      ) {
        setSelectedProfilePlayer(null);
        setMyProfileOpen(true);
        return;
      }
      void import('./chess/playerProfileCache')
        .then(({resolveFollowedPlayerByName}) => {
          const resolved = resolveFollowedPlayerByName(clean, followedPlayers, hints);
          if (resolved) {
            openPlayerProfile(resolved);
          }
        })
        .catch(() => {});
    },
    [followedPlayers, openPlayerProfile, userProfile.username]
  );

  // Clear square hint when stepping to another move
  useEffect(() => {
    setHintUci(null);
  }, [currentPly, currentFen]);

  const handleToggleCoach = useCallback(() => {
    if (isFairPlayActive) return;
    setSettings((prev) => {
      const next = !prev.coachEnabled;
      if (!next) {
        coachApprovedPlyRef.current = currentPly;
        setCoachChecking(false);
        setCoachNudge(null);
        setHintUci(null);
      } else {
        // Allow Coach to evaluate the viewed move or position immediately when switched ON
        coachApprovedPlyRef.current = -1;
      }
      return {...prev, coachEnabled: next};
    });
  }, [currentPly, isFairPlayActive, setSettings]);

  // ---- Universal Coach: inspects ANY viewed move (including stepping < / >) & Move 0 / loaded positions ----
  useEffect(() => {
    if (!coachEnabled || (activeTab !== 'play' && activeTab !== 'analyze')) {
      setCoachChecking(false);
      setCoachNudge(null);
      return;
    }
    // In Analyze mode, let Auto-AI reply finish immediately before running Coach checks
    if (activeTab === 'analyze' && (analysisWaitForAi || analysisAiThinking)) {
      return;
    }

    const fullStrength = {...settings, limitByElo: false, engineSkill: 20};
    let cancelled = false;

    // Case 1: Starting position or loaded FEN at Move 0 (ply === 0)
    if (currentPly === 0 && !variationRef.current) {
      if (currentChess.isGameOver()) {
        setCoachChecking(false);
        setCoachNudge(null);
        return;
      }
      const posKey = `pos|${currentFen}`;
      const cachedPos = coachEvalCacheRef.current.get(posKey);
      if (cachedPos) {
        setCoachChecking(false);
        setCoachNudge(cachedPos);
        return;
      }
      setCoachChecking(true);
      const coachDepth = settings.backend === 'builtin' ? 2 : 9;
      sharedEngine
        .evaluateOnce(currentFen, coachDepth, 2, fullStrength)
        .then((lines) => {
          if (cancelled) return;
          const top = lines[0];
          if (!top || (settings.backend !== 'builtin' && top.source === 'Built-in Fallback')) {
            setCoachNudge(null);
            return;
          }
          const evalStr = formatEval(top.score);
          const bestMoveUci = top.pvUci?.[0] ?? '';
          const bestMoveSan = top.pvSan?.[0] ?? '';
          const bestLinePvSan = top.pvSan ?? [];
          let summary = bestLinePvSan.length
            ? `Best plan from here: ${bestLinePvSan.slice(0, 4).join(' ')}.`
            : 'Balanced starting / loaded position.';
          if (top.pvUci?.length) {
            try {
              const nar = explainPvLine(currentFen, top.pvUci, top.score, 4);
              if (nar.paragraph) summary = nar.paragraph;
            } catch {
              // keep summary fallback
            }
          }
          const fb: LiveCoachFeedback = {
            kind: 'position',
            ply: 0,
            fenBefore: currentFen,
            fenAfter: currentFen,
            userSan: '',
            userUci: '',
            bestMoveSan,
            bestMoveUci,
            bestLinePvSan,
            evalBeforeStr: evalStr,
            evalAfterStr: evalStr,
            dropCp: 0,
            classification: 'best',
            severity: 'good',
            blocking: false,
            summary,
          };
          coachEvalCacheRef.current.set(posKey, fb);
          setCoachNudge(fb);
        })
        .catch(() => {
          if (!cancelled) setCoachNudge(null);
        })
        .finally(() => {
          if (!cancelled) setCoachChecking(false);
        });

      return () => {
        cancelled = true;
      };
    }

    // Case 2: Viewing any move (ply > 0) — works live AND when stepping backward/forward (< / >)
    const activeVar = variationRef.current;
    const isExploringVar = activeVar !== null && activeVar.ply > 0;
    const targetMv = isExploringVar ? activeVar.moves[activeVar.ply - 1] : moves[currentPly - 1];
    if (!targetMv) return;

    const isLatestPlayVsCpu =
      !isExploringVar &&
      activeTab === 'play' &&
      isPlayingVsCpu &&
      !gameOverText &&
      currentPly === moves.length &&
      targetMv.color === playerSide &&
      !currentChess.isGameOver();

    const moveKey = `${currentPly}|${targetMv.fenBefore}|${targetMv.uci}`;
    const cachedFb = coachEvalCacheRef.current.get(moveKey);

    // If this move already has review evaluations (or is in coach cache), show it immediately!
    if (cachedFb || (targetMv.evalBefore && targetMv.evalAfter && targetMv.classification)) {
      let fb = cachedFb;
      if (!fb) {
        const evalBefore = targetMv.evalBefore!;
        const evalAfter = targetMv.evalAfter!;
        const beforeCp = evalToNumericCp(evalBefore);
        const afterCp = evalToNumericCp(evalAfter);
        const dropCp = targetMv.color === 'w' ? beforeCp - afterCp : afterCp - beforeCp;
        const bestMoveUci = targetMv.bestMoveUci ?? targetMv.uci;
        const bestMoveSan = targetMv.bestMoveSan ?? targetMv.san;
        const bestLinePvSan = targetMv.bestLinePvSan ?? [];
        const playedBase = targetMv.uci.slice(0, 4);
        const bestBase = bestMoveUci.slice(0, 4);
        const clsType = targetMv.classification!;
        const severity: 'good' | 'inaccuracy' | 'mistake' | 'blunder' =
          clsType === 'blunder'
            ? 'blunder'
            : clsType === 'mistake' || clsType === 'miss'
            ? 'mistake'
            : clsType === 'inaccuracy'
            ? 'inaccuracy'
            : 'good';
        const report = buildMoveCoachReport(
          {
            ...targetMv,
            classification: clsType,
            evalBefore,
            evalAfter,
            bestMoveUci,
            bestMoveSan,
            bestLinePvSan,
          },
          []
        );
        fb = {
          kind: 'move',
          ply: currentPly,
          fenBefore: targetMv.fenBefore,
          fenAfter: targetMv.fenAfter,
          userSan: targetMv.san,
          userUci: targetMv.uci,
          bestMoveSan,
          bestMoveUci,
          bestLinePvSan,
          evalBeforeStr: formatEval(evalBefore),
          evalAfterStr: formatEval(evalAfter),
          dropCp,
          classification: clsType,
          severity,
          blocking: false,
          summary: report.summary,
        };
        coachEvalCacheRef.current.set(moveKey, fb);
      }

      const isMistake =
        fb.bestMoveUci.slice(0, 4) !== targetMv.uci.slice(0, 4) &&
        (fb.severity === 'blunder' || fb.severity === 'mistake');
      const shouldBlock = isLatestPlayVsCpu && isMistake && coachApprovedPlyRef.current !== currentPly;
      if (isLatestPlayVsCpu && !shouldBlock) {
        coachApprovedPlyRef.current = currentPly;
      }
      setCoachChecking(false);
      setCoachNudge({...fb, blocking: shouldBlock});
      return;
    }

    // Otherwise run accurate apples-to-apples Stockfish Coach analysis on targetMv
    const evaluatedPly = currentPly;
    const coachDepth = settings.backend === 'builtin' ? 2 : 10;
    setCoachChecking(true);
    sharedEngine
      .evaluateMove(targetMv.fenBefore, targetMv.fenAfter, targetMv.uci, coachDepth, fullStrength)
      .then((res) => {
        if (cancelled) return;
        if (!res) {
          if (isLatestPlayVsCpu) coachApprovedPlyRef.current = evaluatedPly;
          return;
        }
        const {beforeLines, afterLines} = res;
        const beforeSource = beforeLines[0]?.source;
        const afterSource = afterLines[0]?.source;
        if (
          settings.backend !== 'builtin' &&
          (beforeSource === 'Built-in Fallback' || afterSource === 'Built-in Fallback')
        ) {
          if (isLatestPlayVsCpu) coachApprovedPlyRef.current = evaluatedPly;
          return;
        }
        const evalBefore = beforeLines[0]?.score;
        const evalAfter = afterLines[0]?.score;
        const bestMoveUci = beforeLines[0]?.pvUci?.[0] ?? targetMv.uci;
        const bestMoveSan = beforeLines[0]?.pvSan?.[0] ?? targetMv.san;
        const bestLinePvSan = beforeLines[0]?.pvSan ?? [];

        if (!evalBefore || !evalAfter) {
          if (isLatestPlayVsCpu) coachApprovedPlyRef.current = evaluatedPly;
          return;
        }

        const beforeCp = evalToNumericCp(evalBefore);
        const afterCp = evalToNumericCp(evalAfter);
        const moverSide = targetMv.color;
        const dropCp = moverSide === 'w' ? beforeCp - afterCp : afterCp - beforeCp;
        const cls = classifyMove({
          color: targetMv.color,
          fenBefore: targetMv.fenBefore,
          uci: targetMv.uci,
          sanHistoryUpToMove: moves.slice(0, evaluatedPly).map((m) => m.san),
          evalBefore,
          evalAfter,
          bestMoveUci,
          secondBestEval: beforeLines[1]?.score,
        });

        const playedBase = targetMv.uci.slice(0, 4);
        const bestBase = bestMoveUci.slice(0, 4);
        const isMistakeOrWorse =
          playedBase !== bestBase &&
          (cls.classification === 'blunder' ||
            cls.classification === 'mistake' ||
            cls.classification === 'miss');

        const severity: 'good' | 'inaccuracy' | 'mistake' | 'blunder' =
          cls.classification === 'blunder'
            ? 'blunder'
            : cls.classification === 'mistake' || cls.classification === 'miss'
            ? 'mistake'
            : cls.classification === 'inaccuracy'
            ? 'inaccuracy'
            : 'good';

        const report = buildMoveCoachReport(
          {
            ...targetMv,
            classification: cls.classification,
            evalBefore,
            evalAfter,
            bestMoveUci,
            bestMoveSan,
            bestLinePvSan,
          },
          beforeLines
        );

        // Stamp live classification onto the main-line move only (never overwrite when exploring a sideline)
        if (!isExploringVar) {
          setMoves((prev) => {
            const target = prev[evaluatedPly - 1];
            if (!target || target.uci !== targetMv.uci) return prev;
            const next = [...prev];
            next[evaluatedPly - 1] = {
              ...target,
              classification: cls.classification,
              evalBefore,
              evalAfter,
              bestMoveUci,
              bestMoveSan,
              bestLinePvSan,
            };
            return next;
          });
        }

        if (!isExploringVar && isMistakeOrWorse && evaluatedPly === moves.length && (!isPlayingVsCpu || targetMv.color === playerSide)) {
          flashBoardFeedback(
            {
              square: targetMv.to as Square,
              status: 'wrong',
              symbol: severity === 'blunder' ? '??' : '?',
              title: `${CLASSIFICATION_META[cls.classification]?.label ?? 'Mistake'} · Best was ${bestMoveSan}`,
            },
            2600
          );
        }

        const shouldBlock = isLatestPlayVsCpu && isMistakeOrWorse && coachApprovedPlyRef.current !== evaluatedPly;
        if (isLatestPlayVsCpu && !shouldBlock) {
          coachApprovedPlyRef.current = evaluatedPly;
        }

        const fb: LiveCoachFeedback = {
          kind: 'move',
          ply: evaluatedPly,
          fenBefore: targetMv.fenBefore,
          fenAfter: targetMv.fenAfter,
          userSan: targetMv.san,
          userUci: targetMv.uci,
          bestMoveSan,
          bestMoveUci,
          bestLinePvSan,
          evalBeforeStr: formatEval(evalBefore),
          evalAfterStr: formatEval(evalAfter),
          dropCp,
          classification: cls.classification,
          severity,
          blocking: shouldBlock,
          summary: report.summary,
        };
        coachEvalCacheRef.current.set(moveKey, fb);
        setCoachNudge(fb);
      })
      .catch(() => {
        if (!cancelled && isLatestPlayVsCpu) {
          coachApprovedPlyRef.current = evaluatedPly;
        }
      })
      .finally(() => {
        if (!cancelled) setCoachChecking(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activeTab,
    analysisAiThinking,
    analysisWaitForAi,
    coachEnabled,
    currentChess,
    currentFen,
    currentPly,
    gameOverText,
    isMultiplayerGame,
    isPlayingVsCpu,
    moves.length,
    playerSide,
    variation,
  ]);

  // ---- Auto CPU move when playing vs Stockfish ----
  useEffect(() => {
    if (!isPlayingVsCpu || gameOverText || currentPly !== moves.length) return;
    if (currentChess.turn() === playerSide || currentChess.isGameOver()) return;
    if (coachEnabled && (coachChecking || coachNudge?.blocking || coachApprovedPlyRef.current !== currentPly)) {
      return;
    }

    let cancelled = false;
    setCpuThinking(true);
    const clockCtx =
      activeTc.baseSeconds > 0
        ? {
            wtimeMs: whiteClockMs,
            btimeMs: blackClockMs,
            wincMs: activeTc.incrementSeconds * 1000,
            bincMs: activeTc.incrementSeconds * 1000,
            plyCount: moves.length,
          }
        : undefined;

    sharedEngine
      .getBestMove(currentFen, settings, clockCtx)
      .then((uci) => {
        if (cancelled || !uci) return;
        const parsed = uciMoveLegal(currentFen, uci);
        if (parsed) {
          commitMove(parsed.from, parsed.to, parsed.promotion, true);
        }
      })
      .finally(() => {
        if (!cancelled) setCpuThinking(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coachChecking, coachEnabled, coachNudge, currentFen, currentPly, gameOverText, isPlayingVsCpu, moves.length, playerSide]);

  // Execute queued premove when turn returns to user (supports both vs Stockfish and Online Human games!)
  useEffect(() => {
    const activeOnline = isMultiplayerGame && multiplayerRoom?.status === 'active';
    if ((!isPlayingVsCpu && !activeOnline) || gameOverText || premoves.length === 0) return;
    const myColor = isPlayingVsCpu ? playerSide : myMultiplayerSide;
    if (currentChess.turn() !== myColor || currentPly !== moves.length) return;
    const [first, ...rest] = premoves;
    setPremoves(rest);
    if (!commitMove(first.from, first.to, first.promotion)) {
      setPremoves([]);
    }
  }, [
    commitMove,
    currentChess,
    currentPly,
    gameOverText,
    isMultiplayerGame,
    isPlayingVsCpu,
    moves.length,
    multiplayerRoom?.status,
    myMultiplayerSide,
    playerSide,
    premoves,
  ]);

  // Continuous AI reply in Analyze mode when "AI Play" is toggled on
  useEffect(() => {
    if (activeTab !== 'analyze' || isPlayingVsCpu || !autoAiAnalyze || !analysisWaitForAi || reviewing) {
      return;
    }
    const atLineEnd = variation ? variation.ply === variation.moves.length : currentPly === moves.length;
    if (!atLineEnd || currentChess.isGameOver()) {
      setAnalysisWaitForAi(false);
      return;
    }
    let cancelled = false;
    setAnalysisAiThinking(true);
    sharedEngine
      .getBestMove(currentFen, settings, undefined, {maxThinkMs: 420})
      .then((uci) => {
        if (cancelled || !uci) return;
        const parsed = uciMoveLegal(currentFen, uci);
        if (parsed) {
          commitMove(parsed.from, parsed.to, parsed.promotion, true);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setAnalysisAiThinking(false);
          setAnalysisWaitForAi(false);
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, analysisWaitForAi, autoAiAnalyze, currentFen, currentPly, isPlayingVsCpu, moves.length, reviewing, variation]);

  // ---- Multiplayer room and challenge handlers ----
  const enterMultiplayerRoomGame = useCallback(
    (roomId: string, side: Color, tc: RoomTimeControl | any) => {
      const cleanId = roomId.trim().toUpperCase();
      finalizedRoomIdRef.current = null;
      timeoutSentRef.current = null;
      setMultiplayerRoomId(cleanId);
      setMultiplayerRoom(null);
      setIsMultiplayerGame(true);
      setIsPassAndPlayGame(false);
      setOpponentType('human_online');
      setMyMultiplayerSide(side);
      setOrientation(side);
      setPlayerSide(side);
      setIsPlayingVsCpu(false);
      setMoves([]);
      setCurrentPly(0);
      setVariation(null);
      setGameOverText(null);
      setPremoves([]);
      setHintUci(null);
      setReviewSummary(null);
      setInitialFen(START_FEN);
      const baseSec = (tc?.baseMinutes ?? 5) * 60;
      const incSec = tc?.incrementSeconds ?? 3;
      const roomTc: TimeControlConfig = {
        id: `room-${cleanId}`,
        label: `${tc?.baseMinutes ?? 5} | ${incSec}`,
        category: 'custom' as const,
        baseSeconds: baseSec,
        incrementSeconds: incSec,
      };
      setActiveTc(roomTc);
      clockHistoryRef.current = [];
      setWhiteClockMs(baseSec * 1000);
      setBlackClockMs(baseSec * 1000);
      const myName = firebaseUser?.displayName || userProfile.username || 'You';
      setWhiteLabel(side === 'w' ? myName : 'Waiting…');
      setBlackLabel(side === 'b' ? myName : 'Waiting…');
      setGameTitle(`Online match (${cleanId})`);
      turnStartRef.current = Date.now();
      activeSavedGameIdRef.current = null;
      setRejoinRoomId(cleanId);
      localStorage.setItem('shatranj_active_room_id', cleanId);
      setActiveTab('play');
      setMoreTool('menu');
      setAutoAiAnalyze(false);
      setAnalysisWaitForAi(false);
      setMobileSheetOpen(false);
      if (firebaseUser) {
        void recordUserPresence(firebaseUser, 'in-game', {
          displayName: userProfile.username || firebaseUser.displayName || 'Player',
          rating: playerRating.rating,
          rd: playerRating.rd,
        });
        void setActiveRoomIdInCloud(firebaseUser.uid, cleanId);
      }
    },
    [firebaseUser, playerRating.rating, playerRating.rd, userProfile.username]
  );

  // Keep watching sent challenge status even if user closes the lobby modal!
  useEffect(() => {
    if (!pendingChallengeId) return;
    const unsub = subscribeToChallengeStatus(pendingChallengeId, (ch) => {
      if (!ch) return;
      if (ch.status === 'accepted' && ch.roomId) {
        setPendingChallengeId(null);
        setPendingChallengeLabel(null);
        setLobbyModalOpen(false);
        enterMultiplayerRoomGame(ch.roomId, 'w', ch.timeControl);
      } else if (ch.status === 'declined' || ch.status === 'cancelled') {
        setPendingChallengeId(null);
        setPendingChallengeLabel(null);
      }
    });
    return () => unsub();
  }, [pendingChallengeId, enterMultiplayerRoomGame]);

  const handleAcceptChallenge = async (ch: DirectChallenge) => {
    if (!firebaseUser) return;
    try {
      const roomId = await acceptDirectChallenge(ch, firebaseUser, {
        displayName: userProfile.username || firebaseUser.displayName || 'Player',
        rating: playerRating.rating,
        rd: playerRating.rd,
      });
      if (roomId) {
        enterMultiplayerRoomGame(roomId, 'b', ch.timeControl);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleDeclineChallenge = async (ch: DirectChallenge) => {
    try {
      await declineDirectChallenge(ch.id);
    } catch (e) {
      console.error(e);
    }
  };

  const handleRejoinActiveRoom = async () => {
    if (!rejoinRoomId || !firebaseUser) {
      setLoginModalOpen(true);
      return;
    }
    try {
      const res = await joinMultiplayerRoom(rejoinRoomId, firebaseUser, {
        displayName: userProfile.username || firebaseUser.displayName || 'Player',
        rating: playerRating.rating,
        rd: playerRating.rd,
      });
      if (res) {
        enterMultiplayerRoomGame(rejoinRoomId, res.side, res.timeControl);
      } else {
        setRejoinRoomId(null);
        localStorage.removeItem('shatranj_active_room_id');
        void setActiveRoomIdInCloud(firebaseUser.uid, '');
      }
    } catch {
      // ignore
    }
  };

  const handleRematchRoom = async () => {
    if (!multiplayerRoom || !firebaseUser) return;
    if (multiplayerRoom.rematchRoomId) {
      const joined = await joinMultiplayerRoom(multiplayerRoom.rematchRoomId, firebaseUser, {
        displayName: userProfile.username || firebaseUser.displayName || 'Player',
        rating: playerRating.rating,
        rd: playerRating.rd,
      });
      if (joined) {
        enterMultiplayerRoomGame(multiplayerRoom.rematchRoomId, joined.side, joined.timeControl);
      }
      return;
    }
    setRematchBusy(true);
    try {
      const nextSide: 'w' | 'b' = myMultiplayerSide === 'w' ? 'b' : 'w';
      const {roomId} = await createMultiplayerRoom({
        creator: firebaseUser,
        creatorDisplayName: userProfile.username || firebaseUser.displayName || 'Player',
        creatorRating: playerRating.rating,
        creatorRd: playerRating.rd,
        timeControl: multiplayerRoom.timeControl,
        creatorSide: nextSide,
      });
      await setRoomRematchId(multiplayerRoom.roomId, roomId);
      enterMultiplayerRoomGame(roomId, nextSide, multiplayerRoom.timeControl);
    } finally {
      setRematchBusy(false);
    }
  };

  // ---- Actions ----
  const startNewGame = useCallback(
    (opts?: {
      fen?: string;
      moves?: AnalyzedMove[];
      side?: Color | 'random';
      elo?: number;
      rated?: boolean;
      title?: string;
      timeControl?: TimeControlConfig;
      botId?: string;
      opponentMode?: 'bot' | 'slider';
      opponentTypeOverride?: 'engine' | 'pass_and_play';
      passAndPlayViewOverride?: PassAndPlayViewMode;
    }) => {
      const effectiveOpponentType = opts?.opponentTypeOverride ?? opponentType;
      if (effectiveOpponentType === 'human_online') {
        setLobbyModalOpen(true);
        return;
      }

      let targetFen = opts?.fen ?? START_FEN;
      let startingMoves: AnalyzedMove[] = opts?.moves ? [...opts.moves] : [];
      let defaultTitle: string | undefined = opts?.title;
      let defaultRated: boolean = opts?.rated ?? (effectiveOpponentType === 'engine' ? setupRated : true);

      if (opts?.fen && !opts?.moves && playPositionMode === 'openings' && initialFen === START_FEN && moves.length > 0) {
        targetFen = START_FEN;
        startingMoves = moves.slice(0, currentPly);
      } else if (!opts?.fen) {
        if (playPositionMode === 'openings') {
          const previewOpeningMoves =
            !isActiveMatch && !gameOverText && initialFen === START_FEN && moves.length > 0
              ? moves.slice(0, currentPly)
              : playOpeningMoves;
          if (previewOpeningMoves.length > 0) {
            targetFen = START_FEN;
            startingMoves = [...previewOpeningMoves];
            setPlayOpeningMoves(startingMoves);
          }
          if (!defaultTitle && selectedOpening) {
            defaultTitle = `${selectedOpening.eco} · ${selectedOpening.name}`;
          }
        } else if (playPositionMode === 'endgames' && selectedEndgame) {
          targetFen = selectedEndgame.fen;
          startingMoves = [];
          defaultTitle = defaultTitle ?? selectedEndgame.name;
          defaultRated = opts?.rated ?? false;
        } else if (playPositionMode === 'custom' && customPlayFen) {
          targetFen = customPlayFen;
          startingMoves = [];
          defaultTitle = defaultTitle ?? 'Custom position';
          defaultRated = opts?.rated ?? false;
        }
      }

      const startingPly = startingMoves.length;
      const chosenSideRaw = opts?.side ?? setupSide;
      const resolvedSide: Color =
        chosenSideRaw === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : chosenSideRaw;
      const effectiveOpponentMode = opts?.opponentMode ?? opponentEngineMode;
      const effectivePassView = opts?.passAndPlayViewOverride ?? passAndPlayViewMode;
      const matchBot = opts?.botId
        ? BOT_PROFILES.find((b) => b.id === opts.botId) ?? activeBot
        : effectiveOpponentType === 'engine' && effectiveOpponentMode === 'bot' && botSelectionMode === 'random' && !opts?.elo && gameOverText
          ? pickRandomBotNearRating(playerRating.rating, selectedBotId)
          : activeBot;
      if (matchBot.id !== selectedBotId) {
        setSelectedBotId(matchBot.id);
      }
      const targetElo =
        opts?.elo ?? (effectiveOpponentType === 'engine' && effectiveOpponentMode === 'bot' ? matchBot.rating : setupElo);
      const chosenTc = opts?.timeControl ?? effectiveSetupTc;

      let passStartOrient: Color = chosenSideRaw === 'b' ? 'b' : 'w';
      if (effectiveOpponentType === 'pass_and_play' && effectivePassView === 'auto_flip') {
        try {
          const preview = new Chess(targetFen === START_FEN ? undefined : targetFen);
          for (const m of startingMoves) preview.move(m.san);
          passStartOrient = preview.turn();
        } catch {
          passStartOrient = 'w';
        }
      }

      setSettings((s) => ({...s, engineElo: targetElo}));
      setInitialFen(targetFen);
      setMoves(startingMoves);
      setCurrentPly(startingPly);
      setVariation(null);
      setOrientation(effectiveOpponentType === 'pass_and_play' ? passStartOrient : resolvedSide);
      setPlayerSide(resolvedSide);
      setIsMultiplayerGame(false);
      setMultiplayerRoomId(null);
      setGameOverText(null);
      setCpuThinking(false);
      setCoachChecking(false);
      setCoachNudge(null);
      coachApprovedPlyRef.current = startingPly;
      setPremoves([]);
      setHintUci(null);
      setReviewSummary(null);
      setActiveTc(chosenTc);
      clockHistoryRef.current = [];
      setWhiteClockMs(chosenTc.baseSeconds * 1000);
      setBlackClockMs(chosenTc.baseSeconds * 1000);
      setGameRated(defaultRated);
      setBoardIdleDismissed(false);

      const me = firebaseUser?.displayName || userProfile.username || 'You';
      const opponentDisplayName =
        effectiveOpponentMode === 'bot'
          ? `${matchBot.avatar} ${matchBot.name} (${matchBot.rating})`
          : `Stockfish (${targetElo} Elo)`;

      if (effectiveOpponentType === 'pass_and_play') {
        setIsPlayingVsCpu(false);
        setIsPassAndPlayGame(true);
        setGameTitle(defaultTitle ?? 'Pass & Play');
        setWhiteLabel('Player 1 (White)');
        setBlackLabel('Player 2 (Black)');
      } else {
        // Stockfish engine or bot opponent
        setIsPassAndPlayGame(false);
        setIsPlayingVsCpu(true);
        setGameTitle(defaultTitle ?? (effectiveOpponentMode === 'bot' ? `vs ${matchBot.name}` : `vs Stockfish ${targetElo}`));
        setWhiteLabel(resolvedSide === 'w' ? me : opponentDisplayName);
        setBlackLabel(resolvedSide === 'b' ? me : opponentDisplayName);
      }

      turnStartRef.current = Date.now();
      activeSavedGameIdRef.current = null;
      setWatchedLiveMeta(null);
      setActiveMistakeSession(null);
      setActiveTab('play');
      setMoreTool('menu');
      setAnalysisWaitForAi(false);
      setMobileSheetOpen(false);
    },
    [
      activeBot,
      botSelectionMode,
      currentPly,
      customPlayFen,
      effectiveSetupTc,
      firebaseUser?.displayName,
      gameOverText,
      initialFen,
      isActiveMatch,
      moves,
      opponentEngineMode,
      opponentType,
      passAndPlayViewMode,
      playOpeningMoves,
      playPositionMode,
      playerRating.rating,
      selectedBotId,
      selectedEndgame,
      selectedOpening,
      setSettings,
      setupElo,
      setupRated,
      setupSide,
      userProfile.username,
    ]
  );

  const executeQuickStartGame = useCallback(
    (params: {
      opponentMode: 'slider' | 'bot' | 'pass_and_play';
      elo: number;
      botId?: string;
      timeControl: TimeControlConfig;
      side: Color | 'random';
      passAndPlayView?: PassAndPlayViewMode;
    }) => {
      setSetupTc(params.timeControl);
      setCustomTcActive(false);
      setSetupSide(params.side);
      setPlayPositionMode('standard');
      setSelectedOpening(null);
      setSelectedEndgame(null);
      setCustomPlayFen('');
      completeDailyPlanStep('play');

      if (params.opponentMode === 'pass_and_play') {
        const nextView = params.passAndPlayView ?? passAndPlayViewMode;
        setOpponentType('pass_and_play');
        setPassAndPlayViewMode(nextView);
        startNewGame({
          side: params.side === 'b' ? 'b' : 'w',
          rated: false,
          timeControl: params.timeControl,
          opponentTypeOverride: 'pass_and_play',
          passAndPlayViewOverride: nextView,
        });
        setQuickStartOpen(false);
        return;
      }

      setOpponentType('engine');
      setOpponentEngineMode(params.opponentMode);
      setSetupElo(params.elo);
      if (params.botId) {
        setSelectedBotId(params.botId);
        const b = BOT_PROFILES.find((p) => p.id === params.botId);
        if (b) {
          setBotSelectionMode('custom');
          setBlackLabel(`${b.avatar} ${b.name} (${b.rating})`);
        }
      }
      startNewGame({
        side: params.side,
        elo: params.elo,
        rated: true,
        timeControl: params.timeControl,
        botId: params.botId,
        opponentMode: params.opponentMode,
        opponentTypeOverride: 'engine',
      });
      setQuickStartOpen(false);
    },
    [passAndPlayViewMode, startNewGame]
  );

  const handleQuickStartGame = useCallback(
    (params: {
      opponentMode: 'slider' | 'bot' | 'pass_and_play';
      elo: number;
      botId?: string;
      timeControl: TimeControlConfig;
      side: Color | 'random';
      passAndPlayView?: PassAndPlayViewMode;
    }) => {
      // Warn before silently abandoning an active in-progress match
      if (isActiveMatch && !gameOverText && moves.length > 0) {
        pendingQuickStartRef.current = params;
        setQuickStartOpen(false);
        setAbandonConfirmOpen(true);
        return;
      }
      executeQuickStartGame(params);
    },
    [executeQuickStartGame, gameOverText, isActiveMatch, moves.length]
  );

  const openFreeAnalysis = (fen = START_FEN, title = 'Analysis board') => {
    setIsPlayingVsCpu(false);
    setAnalysisWaitForAi(false);
    setGameOverText(null);
    setWatchedLiveMeta(null);
    setActiveMistakeSession(null);
    setInitialFen(fen);
    setMoves([]);
    setCurrentPly(0);
    setVariation(null);
    setReviewSummary(null);
    setGameTitle(title);
    setWhiteLabel('White');
    setBlackLabel('Black');
    setActiveTab('analyze');
    setMoreTool('menu');
    setMobileSheetOpen(false);
  };

  const loadSavedGame = (
    game: SavedGame,
    targetPly?: number,
    fromProfileTab?: 'games' | 'online' | 'following',
    options?: {
      pushReturnStack?: boolean;
      preserveMistakeSession?: boolean;
    }
  ) => {
    hasUserInteractedRef.current = true;
    if (mainScrollRef.current && (activeTab === 'insights' || activeTab === 'feed')) {
      tabScrollPositionsRef.current[activeTab] = mainScrollRef.current.scrollTop;
    }
    if (!options?.preserveMistakeSession) {
      setActiveMistakeSession(null);
    }
    if (options?.pushReturnStack !== false) {
      // Remember where the user came from so Back returns straight there (Insights -> Mistakes, Player Profile, Feed, etc.)
      if (fromProfileTab || selectedProfilePlayer) {
        returnStackRef.current.push({
          tab: activeTab,
          moreTool,
          reopenProfileTab: fromProfileTab ?? (myProfileOpen ? 'following' : undefined),
          reopenPlayer: selectedProfilePlayer ?? undefined,
        });
      } else if (activeTab === 'insights') {
        returnStackRef.current.push({
          tab: 'insights',
          reopenInsightsSubTab: insightsSubTab,
        });
      } else if (activeTab !== 'analyze') {
        returnStackRef.current.push({tab: activeTab, moreTool});
      }
      if (returnStackRef.current.length > 8) {
        returnStackRef.current = returnStackRef.current.slice(-8);
      }
    }
    setIsPlayingVsCpu(false);
    setAnalysisWaitForAi(false);
    setGameOverText(null);
    setDismissedResultKey(null);
    setCpuThinking(false);
    setPremoves([]);
    activeSavedGameIdRef.current = game.id;

    try {
      const replayed = replayPgnSafely(game.pgn || '', game.startFen || game.fen);
      if (!replayed) {
        throw new Error('Unable to parse game PGN');
      }
      const history = replayed.history;
      const startFen =
        history.length === 0
          ? game.fen || (replayed.startFen !== START_FEN ? replayed.startFen : game.startFen || START_FEN)
          : replayed.startFen || game.startFen || START_FEN;
      const built: AnalyzedMove[] = history.map((h, i) => {
        const existing = game.analyzedMoves?.[i];
        return {
          ply: i + 1,
          san: h.san,
          uci: `${h.from}${h.to}${h.promotion ?? ''}`,
          from: h.from,
          to: h.to,
          color: h.color,
          fenBefore: h.before,
          fenAfter: h.after,
          evalBefore: existing?.evalBefore,
          evalAfter: existing?.evalAfter,
          bestMoveUci: existing?.bestMoveUci,
          bestMoveSan: existing?.bestMoveSan,
          classification: existing?.classification,
          winProbBefore: existing?.winProbBefore,
          winProbAfter: existing?.winProbAfter,
          winProbLoss: existing?.winProbLoss,
          isOnlyMove: existing?.isOnlyMove,
          isForced: existing?.isForced,
          bestLinePvSan: existing?.bestLinePvSan,
          bestLinePvUci: existing?.bestLinePvUci,
          bestLineScore: existing?.bestLineScore,
          openingName: existing?.openingName,
          eco: existing?.eco,
          thinkTimeMs: existing?.thinkTimeMs,
        };
      });
      setInitialFen(startFen);
      setMoves(built);
      setVariation(null);
      setCurrentPly(
        typeof targetPly === 'number'
          ? Math.max(0, Math.min(built.length, targetPly))
          : built.length
      );
      setWhiteLabel(game.white);
      setBlackLabel(game.black);
      setGameTitle(game.title || `${game.white} vs ${game.black}`);
      setOrientation(game.playerColor ?? 'w');
      setReviewSummary(
        built.some((m) => m.classification) ? computeGameSummary(built) : null
      );

      // Hydrate live stream / clock metadata when watching live broadcasts or games with clocks
      const extractedMoveClocks =
        game.moveClocksMs ??
        (replayed.moveClocksMs.length > 0 ? replayed.moveClocksMs : extractMoveClocksMs(game.pgn));
      const hasClockData = Boolean(game.clocksMs) || extractedMoveClocks.length > 0;
      if (game.isLive || game.liveRoundId || hasClockData) {
        const inferredId = game.liveGameId || game.id.replace(/^(fide-live-|follow-|otb-)/, '');
        setWatchedLiveMeta({
          gameId: inferredId,
          roundId: game.liveRoundId,
          isLive: Boolean(game.isLive),
          source: game.liveRoundId ? 'broadcast' : 'lichess',
          clocksMs: game.clocksMs,
          clockConfig: game.clockConfig,
          lastMoveAt: game.isLive ? game.lastMoveAt ?? Date.now() : undefined,
          moveClocksMs: extractedMoveClocks.length > 0 ? extractedMoveClocks : undefined,
          result: game.result || '*',
          streamStatus: 'closed',
        });
      } else {
        setWatchedLiveMeta(null);
      }

      // Hydrate from IndexedDB review cache instantly if saved game didn't embed analyzedMoves
      if (!built.some((m) => m.classification) && replayed.cleanPgn && !game.isLive) {
        const cacheKey = buildReviewCacheKey(replayed.cleanPgn, startFen);
        const targetId = game.id;
        void loadCachedReview(cacheKey).then((cached) => {
          if (!cached || activeSavedGameIdRef.current !== targetId) return;
          if (cached.analyzedMoves.length !== built.length) return;
          setMoves(cached.analyzedMoves);
          setReviewSummary(cached.summary);
        });
      }
      setMyProfileOpen(false);
      setSelectedProfilePlayer(null);
      setActiveTab('analyze');
      setAnalyzeSub('moves');
      setMoreTool('menu');
    } catch {
      openFreeAnalysis(
        game.fen || game.startFen || START_FEN,
        game.title || `${game.white} vs ${game.black}`
      );
      setWhiteLabel(game.white);
      setBlackLabel(game.black);
      setOrientation(game.playerColor ?? 'w');
    }
  };

  // Real-time stream subscription when watching a live broadcast or Lichess game on the board
  const watchedLiveActive = Boolean(watchedLiveMeta?.isLive && activeTab === 'analyze' && isOnline);
  const watchedLiveSource = watchedLiveMeta?.source;
  const watchedLiveRoundId = watchedLiveMeta?.roundId;
  const watchedLiveGameId = watchedLiveMeta?.gameId;

  useEffect(() => {
    if (!watchedLiveActive || !watchedLiveSource || !watchedLiveGameId) {
      setWatchedLiveMeta((prev) =>
        prev && prev.streamStatus !== 'closed' ? {...prev, streamStatus: 'closed'} : prev
      );
      return;
    }

    const rebuildMovesFromPgn = (pgnText: string): {startFen: string; built: AnalyzedMove[]; moveClocksMs: Array<number | null>} | null => {
      const replayed = replayPgnSafely(pgnText);
      if (!replayed) return null;
      const startFen = replayed.startFen || START_FEN;
      const replay = new Chess(startFen === START_FEN ? undefined : startFen);
      const built: AnalyzedMove[] = replayed.history.map((h, i) => {
        const before = replay.fen();
        replay.move(h.san);
        return {
          ply: i + 1,
          san: h.san,
          uci: `${h.from}${h.to}${h.promotion ?? ''}`,
          from: h.from,
          to: h.to,
          color: h.color,
          fenBefore: before,
          fenAfter: replay.fen(),
        };
      });
      return {startFen, built, moveClocksMs: replayed.moveClocksMs};
    };

    if (watchedLiveSource === 'broadcast' && watchedLiveRoundId) {
      let cancelled = false;
      let stopStream: (() => void) | null = null;
      import('./chess/liveTournaments')
        .then(({streamBroadcastRound}) => {
          if (cancelled) return;
          stopStream = streamBroadcastRound(watchedLiveRoundId, {
            onStatus: (status) => {
              setWatchedLiveMeta((prev) =>
                prev && prev.roundId === watchedLiveRoundId ? {...prev, streamStatus: status} : prev
              );
            },
            onGame: (incoming) => {
              if (incoming.id !== watchedLiveGameId) return;
              const rebuilt = rebuildMovesFromPgn(incoming.pgn);
              const receivedAt = Date.now();
              if (rebuilt) {
                const wasAtLatest = currentPlyRef.current >= movesRef.current.length;
                const prevLen = movesRef.current.length;
                setInitialFen(rebuilt.startFen);
                setMoves(rebuilt.built);
                if (wasAtLatest) {
                  setCurrentPly(rebuilt.built.length);
                }
                const moved = rebuilt.built.length !== prevLen;
                if (moved && settings.soundEnabled) {
                  const lastMv = rebuilt.built[rebuilt.built.length - 1];
                  if (lastMv) playChessSound(lastMv.san.includes('x') ? 'capture' : 'move');
                }
                setWatchedLiveMeta((prev) => {
                  if (!prev || prev.gameId !== watchedLiveGameId) return prev;
                  return {
                    ...prev,
                    isLive: incoming.isLive,
                    result: incoming.result || prev.result,
                    clocksMs: incoming.clocksMs ?? prev.clocksMs,
                    clockConfig: incoming.clockConfig ?? prev.clockConfig,
                    moveClocksMs:
                      incoming.moveClocksMs ?? (rebuilt.moveClocksMs.length > 0 ? rebuilt.moveClocksMs : prev.moveClocksMs),
                    lastMoveAt:
                      incoming.isLive && (incoming.clocksMs ?? prev.clocksMs)
                        ? moved
                          ? receivedAt
                          : prev.lastMoveAt ?? receivedAt
                        : undefined,
                  };
                });
              } else {
                setWatchedLiveMeta((prev) =>
                  prev && prev.gameId === watchedLiveGameId
                    ? {
                        ...prev,
                        isLive: incoming.isLive,
                        result: incoming.result || prev.result,
                        clocksMs: incoming.clocksMs ?? prev.clocksMs,
                        lastMoveAt: incoming.isLive ? prev.lastMoveAt ?? receivedAt : undefined,
                      }
                    : prev
                );
              }
            },
          });
        })
        .catch(() => {});
      return () => {
        cancelled = true;
        stopStream?.();
      };
    }

    if (watchedLiveSource === 'lichess') {
      let cancelled = false;
      let stopStream: (() => void) | null = null;
      import('./chess/liveTournaments')
        .then(({streamLichessGame}) => {
          if (cancelled) return;
          stopStream = streamLichessGame(watchedLiveGameId, {
            onStatus: (status) => {
              setWatchedLiveMeta((prev) =>
                prev && prev.gameId === watchedLiveGameId ? {...prev, streamStatus: status} : prev
              );
            },
            onUpdate: (upd) => {
              const receivedAt = Date.now();
              let moved = false;

              if (upd.moves && upd.moves.trim()) {
                const c = new Chess();
                const built: AnalyzedMove[] = [];
                const tokens = upd.moves.trim().split(/\s+/);
                for (let i = 0; i < tokens.length; i++) {
                  const before = c.fen();
                  try {
                    const mv = c.move(tokens[i]);
                    if (!mv) break;
                    built.push({
                      ply: i + 1,
                      san: mv.san,
                      uci: `${mv.from}${mv.to}${mv.promotion ?? ''}`,
                      from: mv.from,
                      to: mv.to,
                      color: mv.color,
                      fenBefore: before,
                      fenAfter: c.fen(),
                    });
                  } catch {
                    break;
                  }
                }
                const wasAtLatest = currentPlyRef.current >= movesRef.current.length;
                moved = built.length > movesRef.current.length;
                if (built.length >= movesRef.current.length) {
                  setMoves(built);
                  if (wasAtLatest) setCurrentPly(built.length);
                }
              } else if (upd.lm && upd.lm.length >= 4) {
                const prevMoves = movesRef.current;
                const lastExisting = prevMoves[prevMoves.length - 1];
                if (!lastExisting || lastExisting.uci !== upd.lm) {
                  const baseFen = lastExisting?.fenAfter ?? initialFenRef.current;
                  try {
                    const c = new Chess(baseFen === START_FEN ? undefined : baseFen);
                    const mv = c.move({
                      from: upd.lm.slice(0, 2) as Square,
                      to: upd.lm.slice(2, 4) as Square,
                      promotion: upd.lm[4] as PieceSymbol | undefined,
                    });
                    if (mv) {
                      const nextMove: AnalyzedMove = {
                        ply: prevMoves.length + 1,
                        san: mv.san,
                        uci: `${mv.from}${mv.to}${mv.promotion ?? ''}`,
                        from: mv.from,
                        to: mv.to,
                        color: mv.color,
                        fenBefore: baseFen,
                        fenAfter: c.fen(),
                      };
                      const wasAtLatest = currentPlyRef.current >= prevMoves.length;
                      setMoves((cur) => {
                        const tail = cur[cur.length - 1];
                        if (tail && tail.uci === nextMove.uci && cur.length === prevMoves.length) return cur;
                        return [...cur, nextMove];
                      });
                      if (wasAtLatest) setCurrentPly(prevMoves.length + 1);
                      moved = true;
                      if (settings.soundEnabled) {
                        playChessSound(mv.captured ? 'capture' : 'move');
                      }
                    }
                  } catch {
                    // ignore out-of-sync move chunk
                  }
                }
              }

              setWatchedLiveMeta((prev) => {
                if (!prev || prev.gameId !== watchedLiveGameId) return prev;
                const nextClocks =
                  typeof upd.wc === 'number' || typeof upd.bc === 'number'
                    ? {
                        w: typeof upd.wc === 'number' ? Math.round(upd.wc * 1000) : prev.clocksMs?.w ?? 0,
                        b: typeof upd.bc === 'number' ? Math.round(upd.bc * 1000) : prev.clocksMs?.b ?? 0,
                      }
                    : prev.clocksMs;
                const nextIsLive = upd.isFinished ? false : prev.isLive;
                const nextResult = upd.isFinished
                  ? upd.winner === 'white'
                    ? '1-0'
                    : upd.winner === 'black'
                    ? '0-1'
                    : '1/2-1/2'
                  : prev.result;
                return {
                  ...prev,
                  isLive: nextIsLive,
                  result: nextResult,
                  clocksMs: nextClocks,
                  lastMoveAt: nextIsLive && nextClocks ? receivedAt : undefined,
                  streamStatus: upd.isFinished ? 'closed' : prev.streamStatus,
                  moveClocksMs:
                    moved && nextClocks
                      ? [
                          ...(prev.moveClocksMs ?? []),
                          movesRef.current.length % 2 === 0 ? nextClocks.w : nextClocks.b,
                        ]
                      : prev.moveClocksMs,
                };
              });
            },
          });
        })
        .catch(() => {});
      return () => {
        cancelled = true;
        stopStream?.();
      };
    }
  }, [watchedLiveActive, watchedLiveSource, watchedLiveRoundId, watchedLiveGameId, settings.soundEnabled]);

  // Lightweight 1s ticker for live watched game clocks (only when viewing latest ply and tab visible)
  useEffect(() => {
    if (
      activeTab !== 'analyze' ||
      !watchedLiveMeta?.isLive ||
      !watchedLiveMeta.clocksMs ||
      currentPly < moves.length
    ) {
      return;
    }
    const tick = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setLiveNowTick(Date.now());
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [activeTab, currentPly, moves.length, watchedLiveMeta?.isLive, watchedLiveMeta?.clocksMs]);

  const watchedLiveClocks = useMemo((): {w: number; b: number} | null => {
    if (activeTab !== 'analyze' || !watchedLiveMeta) return null;
    const atLatest = currentPly >= moves.length;
    if (atLatest && watchedLiveMeta.clocksMs) {
      let w = watchedLiveMeta.clocksMs.w;
      let b = watchedLiveMeta.clocksMs.b;
      if (watchedLiveMeta.isLive && watchedLiveMeta.lastMoveAt) {
        const elapsed = Math.max(0, Math.min(3_600_000, liveNowTick - watchedLiveMeta.lastMoveAt));
        const turn = currentChess.turn();
        if (turn === 'w') w = Math.max(0, w - elapsed);
        else b = Math.max(0, b - elapsed);
      }
      return {w, b};
    }
    const perPly = watchedLiveMeta.moveClocksMs;
    if (perPly && perPly.length > 0) {
      const startsWithBlack = initialFen !== START_FEN && initialFen.split(/\s+/)[1] === 'b';
      let wMs: number | null = null;
      let bMs: number | null = null;
      for (let i = 0; i < Math.min(currentPly, perPly.length); i++) {
        const val = perPly[i];
        if (val === null || val === undefined) continue;
        const isWhiteMove = startsWithBlack ? i % 2 === 1 : i % 2 === 0;
        if (isWhiteMove) wMs = val;
        else bMs = val;
      }
      const baseMs = watchedLiveMeta.clockConfig ? watchedLiveMeta.clockConfig.baseSeconds * 1000 : null;
      if (wMs === null && bMs === null) {
        return baseMs !== null ? {w: baseMs, b: baseMs} : null;
      }
      return {w: wMs ?? baseMs ?? bMs ?? 0, b: bMs ?? baseMs ?? wMs ?? 0};
    }
    if (watchedLiveMeta.clocksMs) return watchedLiveMeta.clocksMs;
    return null;
  }, [activeTab, watchedLiveMeta, currentPly, moves.length, liveNowTick, currentChess, initialFen]);

  const handleLoadEngineLine = (line: EngineLine, lineLabel = 'Best line') => {
    const activeVar = variationRef.current;
    const basePly = activeVar ? activeVar.branchPly + activeVar.ply : currentPly;
    const baseChess = new Chess(currentFen);
    const added: AnalyzedMove[] = [];
    let ply = basePly;
    for (const san of line.pvSan) {
      const before = baseChess.fen();
      try {
        const mv = baseChess.move(san);
        if (!mv) break;
        ply += 1;
        added.push({
          ply,
          san: mv.san,
          uci: `${mv.from}${mv.to}${mv.promotion ?? ''}`,
          from: mv.from,
          to: mv.to,
          color: mv.color,
          fenBefore: before,
          fenAfter: baseChess.fen(),
        });
      } catch {
        break;
      }
    }
    if (added.length === 0) return;

    const shouldUseVariation =
      !isActiveMatch &&
      (activeVar !== null ||
        currentPly < moves.length ||
        reviewSummary !== null ||
        activeSavedGameIdRef.current !== null);

    if (shouldUseVariation) {
      if (activeVar !== null) {
        const merged = [...activeVar.moves.slice(0, activeVar.ply), ...added];
        setVariation({
          ...activeVar,
          moves: merged,
          ply: Math.min(merged.length, activeVar.ply + 1),
          source: 'engine',
          label: lineLabel,
        });
      } else {
        setVariation({
          branchPly: currentPly,
          moves: added,
          ply: 1,
          source: 'engine',
          label: lineLabel,
        });
      }
      return;
    }

    setMoves((prev) => [...prev.slice(0, currentPly), ...added]);
    setCurrentPly((p) => p + 1);
    setIsPlayingVsCpu(false);
  };

  const handleRequestHint = async () => {
    // Fair-play rule: strictly disable engine hints during Rated AI & Human games
    if (isFairPlayActive) return;
    const uci = await sharedEngine.getBestMove(
      currentFen,
      {...settings, limitByElo: false, engineSkill: 20},
      undefined,
      {maxThinkMs: 450}
    );
    if (uci) setHintUci(uci);
  };

  const handleUndo = () => {
    const activeVar = variationRef.current;
    if (activeVar !== null) {
      if (activeVar.ply <= 1) {
        setVariation(null);
      } else {
        const nextVarMoves = activeVar.moves.slice(0, activeVar.ply - 1);
        setVariation({
          ...activeVar,
          moves: nextVarMoves,
          ply: nextVarMoves.length,
        });
      }
      setHintUci(null);
      setBoardFeedback(null);
      setCoachChecking(false);
      setCoachNudge(null);
      return;
    }
    if (isMultiplayerGame || (isPlayingVsCpu && gameRated && !gameOverText) || moves.length === 0) return;
    const step = isPlayingVsCpu && moves.length >= 2 && currentChess.turn() === playerSide ? 2 : 1;
    const nextPly = Math.max(0, currentPly - step);
    const snap = clockHistoryRef.current[nextPly];
    if (snap && isActiveMatch && activeTc.baseSeconds > 0) {
      setWhiteClockMs(snap.w);
      setBlackClockMs(snap.b);
      lastClockTickRef.current = performance.now();
    }
    clockHistoryRef.current = clockHistoryRef.current.slice(0, nextPly);
    setMoves((prev) => prev.slice(0, nextPly));
    setCurrentPly(nextPly);
    setHintUci(null);
    setBoardFeedback(null);
    setCoachChecking(false);
    setCoachNudge(null);
    coachApprovedPlyRef.current = nextPly;
    if (isPassAndPlayGame && passAndPlayViewMode === 'auto_flip') {
      const g = new Chess(initialFen === START_FEN ? undefined : initialFen);
      for (const m of moves.slice(0, nextPly)) {
        try {
          g.move(m.san);
        } catch {
          break;
        }
      }
      setOrientation(g.turn());
    }
  };

  useEffect(() => {
    if (!resignConfirming) return;
    const t = window.setTimeout(() => setResignConfirming(false), 3200);
    return () => window.clearTimeout(t);
  }, [resignConfirming]);

  useEffect(() => {
    if (!drawOfferStatusMsg) return;
    const t = window.setTimeout(() => setDrawOfferStatusMsg(null), 3200);
    return () => window.clearTimeout(t);
  }, [drawOfferStatusMsg]);

  const handleResignOrAbort = () => {
    if (isMultiplayerGame && multiplayerRoomId) {
      if (multiplayerRoom?.status === 'waiting' || moves.length === 0) {
        void abortMultiplayerRoom(multiplayerRoomId);
        setGameOverText('Game aborted');
        setIsMultiplayerGame(false);
        setRejoinRoomId(null);
        localStorage.removeItem('shatranj_active_room_id');
        setResignConfirming(false);
      } else {
        if (!resignConfirming) {
          setResignConfirming(true);
          return;
        }
        setResignConfirming(false);
        void resignMultiplayerRoom(multiplayerRoomId, myMultiplayerSide);
      }
      return;
    }

    if (!resignConfirming) {
      setResignConfirming(true);
      return;
    }
    setResignConfirming(false);
    finalizeGame(
      (isPassAndPlayGame ? currentChess.turn() : playerSide) === 'w' ? '0-1' : '1-0',
      'Resigned'
    );
  };

  const handleOfferDraw = async () => {
    if (!isActiveMatch || gameOverText || drawOfferBusy) return;
    if (isMultiplayerGame && multiplayerRoomId) {
      if (multiplayerRoom?.status !== 'active') return;
      if (multiplayerRoom.drawOfferBy === myMultiplayerSide) {
        void offerDrawInRoom(multiplayerRoomId, '');
      } else {
        void offerDrawInRoom(multiplayerRoomId, myMultiplayerSide);
      }
      return;
    }
    if (isPassAndPlayGame) {
      finalizeGame('1/2-1/2', 'Draw agreed');
      return;
    }
    if (isPlayingVsCpu) {
      if (currentChess.isDraw()) {
        finalizeGame('1/2-1/2', 'Draw claimed');
        return;
      }
      if (moves.length < 10) {
        setDrawOfferStatusMsg('Play at least 5 moves before offering a draw.');
        return;
      }
      setDrawOfferBusy(true);
      try {
        const lines = await sharedEngine.evaluateOnce(currentFen, 10, 1, settings);
        const cp = evalToNumericCp(lines[0]?.score);
        const cpuIsWhite = playerSide === 'b';
        // Stockfish accepts if dead equal (|cp| <= 20) OR if Stockfish is clearly worse (>150 cp down for CPU)
        const cpuAdvantage = cpuIsWhite ? cp : -cp;
        if (cpuAdvantage <= 20) {
          finalizeGame('1/2-1/2', 'Draw agreed');
        } else {
          setDrawOfferStatusMsg('Stockfish declined the draw.');
        }
      } catch {
        setDrawOfferStatusMsg('Could not evaluate draw offer right now.');
      } finally {
        setDrawOfferBusy(false);
      }
    }
  };

  const handleRunReview = async () => {
    if (moves.length === 0 || reviewing) return;
    setVariation(null);
    cancelReviewRef.current = false;
    setReviewing(true);
    setAnalyzeSub('review');
    setReviewProgress({done: 0, total: moves.length});

    const depth = Math.max(8, Math.min(16, settings.reviewDepth || 10));
    const fullStrength = {...settings, limitByElo: false, engineSkill: 20};
    const isStandardStart = initialFen === START_FEN;
    const updated = moves.map((m) => ({...m}));
    const sanHistory: string[] = [];
    coachEvalCacheRef.current.clear();
    try {
      for (let i = 0; i < updated.length; i += 1) {
        if (cancelReviewRef.current) break;
        const m = updated[i];
        sanHistory.push(m.san);
        const pair = await sharedEngine.evaluateMove(
          m.fenBefore,
          m.fenAfter,
          m.uci,
          depth,
          fullStrength
        );
        if (cancelReviewRef.current) break;

        updated[i] = enrichReviewedMove({
          move: m,
          beforeLines: pair?.beforeLines ?? [],
          afterLines: pair?.afterLines ?? [],
          sanHistoryUpToMove: sanHistory.slice(),
          isStandardStart,
        });
        setMoves([...updated]);
        setReviewProgress({done: i + 1, total: updated.length});
      }

      if (!cancelReviewRef.current) {
        const sum = computeGameSummary(updated);
        setReviewSummary(sum);
        // Save completed review into IndexedDB so reloading this game is instant
        try {
          const pgn = buildPgnFromMoves(updated, initialFen, START_FEN);
          const cacheKey = buildReviewCacheKey(pgn, initialFen);
          void saveCachedReview(cacheKey, updated, sum, depth);
        } catch {
          // ignore cache write failure
        }
        if (activeSavedGameIdRef.current) {
          const targetId = activeSavedGameIdRef.current;
          const existingGame = savedGames.find((g) => g.id === targetId);
          setSavedGames((prev) =>
            prev.map((g) => (g.id === targetId ? {...g, analyzedMoves: updated, summary: sum} : g))
          );
          if (existingGame && cloudUserId && isOnline) {
            const updatedGame: SavedGame = {...existingGame, analyzedMoves: updated, summary: sum};
            syncedGameIdsRef.current.add(toSafeGameDocId(updatedGame.id));
            void saveGameToCloud(cloudUserId, updatedGame);
          }
        }
        // Extract personal blunders & mistakes for the Blunder Trainer
        const newMistakes = buildBlunderPuzzlesFromReview(updated, settings.engineElo || 1200);
        if (newMistakes.length > 0) {
          setBlunderPuzzles((prev) => {
            const seen = new Set(prev.map((p) => p.fen));
            const merged = [...newMistakes.filter((p) => !seen.has(p.fen)), ...prev];
            return merged.slice(0, 60);
          });
        }
      }
    } finally {
      setReviewing(false);
    }
  };

  // ---- Puzzle handlers (with Glicko-2 Adaptive Rating!) ----
  const applyPuzzleRatingUpdate = (puzzle: PuzzleItem, outcome: 1 | 0) => {
    if (puzzleMode !== 'tactics') return;
    if (puzzleScoredIdsRef.current.has(puzzle.id)) return;
    puzzleScoredIdsRef.current.add(puzzle.id);
    setPuzzleStats((s) => {
      const curRating = s.rating ?? 1200;
      const curRd = s.rd ?? 350;
      const curVol = s.volatility ?? 0.06;
      const updated = updateGlicko2(
        {
          rating: curRating,
          rd: curRd,
          volatility: curVol,
          gamesPlayed: s.attempts ?? 0,
          wins: 0,
          losses: 0,
          draws: 0,
          peakRating: curRating,
          history: [],
        },
        puzzle.rating || 1200,
        outcome,
        80
      );
      return {
        ...s,
        rating: updated.rating,
        rd: updated.rd,
        volatility: updated.volatility,
        lastDelta: updated.rating - curRating,
        attempts: (s.attempts ?? 0) + 1,
        streak: outcome === 0 ? 0 : s.streak,
      };
    });
  };

  const handlePuzzleMove = (from: Square, to: Square, promotion?: PieceSymbol): boolean => {
    if (puzzleStatus === 'solved') return false;
    const expected = activePuzzle.solutionUci[puzzleStep];
    if (!expected) return false;
    const played = `${from}${to}${promotion ?? ''}`;
    const g = new Chess(puzzleFen);
    let mv;
    try {
      mv = g.move({from, to, promotion});
    } catch {
      return false;
    }
    if (!mv) return false;
    if (played.slice(0, 4) !== expected.slice(0, 4)) {
      setPuzzleStatus('wrong');
      flashBoardFeedback(
        {
          square: to,
          status: 'wrong',
          symbol: '✗',
          title: 'Not quite — try another move on the board',
        },
        2200
      );
      if (settings.soundEnabled) playChessSound('puzzle-fail');
      if (!puzzleWrongAttemptedRef.current) {
        puzzleWrongAttemptedRef.current = true;
        applyPuzzleRatingUpdate(activePuzzle, 0);
        setPuzzleStats((s) => ({...s, streak: 0}));
        if (puzzleMode === 'woodpecker' && woodpeckerState) {
          setWoodpeckerState((prev) => (prev ? {...prev, wrongCount: prev.wrongCount + 1} : prev));
        }
      }
      return false;
    }
    setPuzzleFen(g.fen());
    setPuzzleLastMove({from, to});
    if (settings.soundEnabled) playChessSound('move');
    const nextStep = puzzleStep + 1;
    const isSolvedNow = nextStep >= activePuzzle.solutionUci.length;
    setPuzzleStatus(isSolvedNow ? 'solved' : 'playing');
    flashBoardFeedback(
      {
        square: to,
        status: 'correct',
        symbol: '✓',
        title: isSolvedNow ? 'Puzzle solved!' : 'Good move!',
      },
      isSolvedNow ? 2800 : 1400
    );
    if (isSolvedNow) {
      if (settings.soundEnabled) playChessSound('puzzle-ok');
      completeDailyPlanStep('puzzle');
      applyPuzzleRatingUpdate(activePuzzle, 1);
      setPuzzleStats((s) => ({
        ...s,
        solvedCount: s.solvedIds.includes(activePuzzle.id) ? s.solvedCount : s.solvedCount + 1,
        solvedIds: s.solvedIds.includes(activePuzzle.id)
          ? s.solvedIds
          : [...s.solvedIds, activePuzzle.id],
        streak: s.streak + 1,
        bestStreak: Math.max(s.bestStreak, s.streak + 1),
      }));
      if (puzzleMode === 'woodpecker' && woodpeckerState) {
        setWoodpeckerState((prev) => {
          if (!prev) return prev;
          const nextSolved = prev.solvedCount + 1;
          const nextIdx = prev.currentIndex;
          const isLast = nextIdx + 1 >= prev.puzzleIds.length;
          if (!isLast) return {...prev, solvedCount: nextSolved};
          const elapsed = Math.max(1000, Date.now() - prev.cycleStartedAt);
          const totalAttempts = Math.max(1, nextSolved + prev.wrongCount);
          const accuracy = Math.round((nextSolved / totalAttempts) * 100);
          return {
            ...prev,
            solvedCount: nextSolved,
            bestCycleMs: prev.bestCycleMs == null ? elapsed : Math.min(prev.bestCycleMs, elapsed),
            history: [
              {cycle: prev.cycle, elapsedMs: elapsed, accuracy, completedAt: new Date().toISOString()},
              ...prev.history,
            ].slice(0, 12),
          };
        });
      }
    } else {
      setPuzzleStep(nextStep);
      const replyUci = activePuzzle.solutionUci[nextStep];
      window.setTimeout(() => {
        const parsed = uciMoveLegal(g.fen(), replyUci);
        if (!parsed) return;
        const g2 = new Chess(g.fen());
        const r = g2.move(parsed);
        if (r) {
          setPuzzleFen(g2.fen());
          setPuzzleLastMove({from: r.from, to: r.to});
          setPuzzleStep(nextStep + 1);
        }
      }, 360);
    }
    return true;
  };

  const handlePullPuzzles = async () => {
    if (!isOnline) return;
    setLoadingDailyPuzzle(true);
    try {
      const targetRating = Math.round(puzzleStats.rating ?? 1200);
      const fresh = await pullLatestOnlinePuzzles(targetRating);
      if (fresh.length > 0) {
        setCachedPuzzles((prev) => {
          const seen = new Set<string>();
          const merged: PuzzleItem[] = [];
          for (const p of [...fresh, ...prev]) {
            if (seen.has(p.id)) continue;
            seen.add(p.id);
            merged.push(p);
            if (merged.length >= 240) break;
          }
          return merged;
        });
      }
    } finally {
      setLoadingDailyPuzzle(false);
    }
  };

  // ---- Play Starting Position handlers (Openings, Endgames, Custom) ----
  const handleResetLoadedPosition = (nextMode: 'standard' | 'openings' | 'endgames' | 'custom' = 'standard') => {
    setPlayPositionMode(nextMode);
    setSelectedOpening(null);
    setSelectedEndgame(null);
    setPlayOpeningMoves([]);
    if (nextMode === 'standard') {
      setCustomPlayFen('');
      setCustomFenError(null);
    }
    setInitialFen(START_FEN);
    setMoves([]);
    setCurrentPly(0);
    setVariation(null);
    setIsPlayingVsCpu(false);
    setIsPassAndPlayGame(false);
    setGameOverText(null);
    setHintUci(null);
    setReviewSummary(null);
    setGameTitle('Free board');
  };

  const handleSelectOpening = (op: PopularOpening) => {
    setPlayPositionMode('openings');
    setSelectedOpening(op);
    setSelectedEndgame(null);
    setCustomPlayFen('');
    setCustomFenError(null);
    const replay = new Chess();
    const tokens = op.moves.trim().split(/\s+/).filter(Boolean);
    const built: AnalyzedMove[] = [];
    tokens.forEach((san, i) => {
      const before = replay.fen();
      try {
        const mv = replay.move(san);
        if (mv) {
          built.push({
            ply: i + 1,
            san: mv.san,
            uci: `${mv.from}${mv.to}${mv.promotion ?? ''}`,
            from: mv.from,
            to: mv.to,
            color: mv.color,
            fenBefore: before,
            fenAfter: replay.fen(),
          });
        }
      } catch {
        // ignore invalid token
      }
    });
    setPlayOpeningMoves(built);
    setInitialFen(START_FEN);
    setMoves(built);
    setCurrentPly(built.length);
    setVariation(null);
    setIsPlayingVsCpu(false);
    setIsPassAndPlayGame(false);
    setGameOverText(null);
    setHintUci(null);
    setReviewSummary(null);
    setOrientation(op.side === 'b' ? 'b' : 'w');
    if (op.side === 'w' || op.side === 'b') {
      setSetupSide(op.side);
    }
    setGameTitle(`${op.eco} · ${op.name}`);
  };

  const handleSelectPersonalRepertoireLine = (line: PersonalRepertoireLine) => {
    setPlayPositionMode('openings');
    const sourceOp = line.sourceOpeningId
      ? POPULAR_OPENINGS.find((o) => o.id === line.sourceOpeningId) ?? null
      : null;
    setSelectedOpening(sourceOp);
    setSelectedEndgame(null);
    setCustomPlayFen('');
    setCustomFenError(null);
    const replay = new Chess();
    const built: AnalyzedMove[] = [];
    line.movesSan.forEach((san, i) => {
      const before = replay.fen();
      try {
        const mv = replay.move(san);
        if (mv) {
          built.push({
            ply: i + 1,
            san: mv.san,
            uci: `${mv.from}${mv.to}${mv.promotion ?? ''}`,
            from: mv.from,
            to: mv.to,
            color: mv.color,
            fenBefore: before,
            fenAfter: replay.fen(),
          });
        }
      } catch {
        // ignore invalid token
      }
    });
    setPlayOpeningMoves(built);
    setInitialFen(START_FEN);
    setMoves(built);
    setCurrentPly(built.length);
    setVariation(null);
    setIsPlayingVsCpu(false);
    setIsPassAndPlayGame(false);
    setGameOverText(null);
    setHintUci(null);
    setReviewSummary(null);
    setOrientation(line.color);
    setSetupSide(line.color);
    setGameTitle(line.name);
  };

  const resolveActiveAnalysisStudy = (): ChessStudy => {
    const matched =
      studies.find(
        (s) =>
          s.id === activeStudyId ||
          (activeSavedGameIdRef.current && s.sourceGameId === activeSavedGameIdRef.current)
      ) ?? null;
    if (matched) return matched;
    return createStudyFromPosition({
      title: gameTitle && gameTitle !== 'Free board' ? gameTitle : 'Analysis Study',
      initialFen,
      movesSan: moves.map((m) => m.san),
      sourceGameId: activeSavedGameIdRef.current || undefined,
    });
  };

  const handleSaveCurrentStudy = () => {
    const existing =
      studies.find(
        (s) =>
          s.id === activeStudyId ||
          (activeSavedGameIdRef.current && s.sourceGameId === activeSavedGameIdRef.current)
      ) ?? null;
    const study: ChessStudy = existing
      ? {
          ...existing,
          title:
            gameTitle && gameTitle !== 'Free board' ? gameTitle : existing.title,
          initialFen,
          movesSan: moves.map((m) => m.san),
        }
      : createStudyFromPosition({
          title: gameTitle && gameTitle !== 'Free board' ? gameTitle : 'Analysis Study',
          initialFen,
          movesSan: moves.map((m) => m.san),
          sourceGameId: activeSavedGameIdRef.current || undefined,
        });
    const next = upsertStudy(study);
    setStudies(next);
    setActiveStudyId(study.id);
  };

  const handleSaveStudyNoteAtPly = (note: string) => {
    const base = resolveActiveAnalysisStudy();
    const updated = setStudyNote(
      {
        ...base,
        initialFen,
        movesSan: moves.map((m) => m.san),
      },
      currentPly,
      note
    );
    const next = upsertStudy(updated);
    setStudies(next);
    setActiveStudyId(updated.id);
    setStudyNoteOpen(false);
  };

  const handleSaveCurrentVariationBranch = () => {
    if (!variation || variation.moves.length === 0) return;
    const base = resolveActiveAnalysisStudy();
    const updated = addStudyBranch(
      {
        ...base,
        initialFen,
        movesSan: moves.map((m) => m.san),
      },
      variation.branchPly,
      variation.label || `Line at ${Math.ceil(Math.max(1, variation.branchPly) / 2)}`,
      variation.moves.map((m) => m.san)
    );
    const next = upsertStudy(updated);
    setStudies(next);
    setActiveStudyId(updated.id);
  };

  const handleLoadStudyBranch = (branch: StudyBranch) => {
    const anchorFen =
      branch.anchorPly <= 0
        ? initialFen
        : moves[branch.anchorPly - 1]?.fenAfter ?? initialFen;
    const g = new Chess(anchorFen === START_FEN ? undefined : anchorFen);
    const built: AnalyzedMove[] = [];
    let ply = branch.anchorPly;
    for (const san of branch.movesSan) {
      const before = g.fen();
      try {
        const mv = g.move(san);
        if (!mv) break;
        ply += 1;
        built.push({
          ply,
          san: mv.san,
          uci: `${mv.from}${mv.to}${mv.promotion ?? ''}`,
          from: mv.from,
          to: mv.to,
          color: mv.color,
          fenBefore: before,
          fenAfter: g.fen(),
        });
      } catch {
        break;
      }
    }
    if (built.length === 0) return;
    setCurrentPly(branch.anchorPly);
    setVariation({
      branchPly: branch.anchorPly,
      moves: built,
      ply: 1,
      source: 'manual',
      label: branch.label,
    });
  };

  const handleSelectScheduledTask = (task: ScheduledTrainingTask) => {
    if (task.target === 'mistakes') {
      if (dailyQuizMoments.length > 0) {
        setMistakeQuizMoments(dailyQuizMoments);
        setMistakeQuizOpen(true);
      } else {
        handleSelectDockTab('training');
      }
    } else if (task.target === 'puzzles') {
      setPuzzleMode('tactics');
      setPuzzleThemeFilter(task.puzzleTheme ?? 'all');
      setPuzzleIndex(0);
      handleSelectDockTab('puzzles');
    } else if (task.target === 'practice-openings') {
      if (task.repertoireLineId) {
        const line = loadPersonalRepertoire().find((l) => l.id === task.repertoireLineId);
        if (line) handleSelectPersonalRepertoireLine(line);
      } else if (task.openingId) {
        const op = POPULAR_OPENINGS.find((o) => o.id === task.openingId);
        if (op) handleSelectOpening(op);
      } else {
        setPlayPositionMode('openings');
      }
      handleSelectDockTab('play');
    } else if (task.target === 'practice-endgames') {
      const eg = ENDGAME_LIBRARY.find((e) => e.id === task.endgameId) ?? ENDGAME_LIBRARY[0];
      if (eg) handleSelectEndgame(eg);
      handleSelectDockTab('play');
    } else if (task.target === 'training-calc') {
      setTrainingSubTab('calc');
      handleSelectDockTab('training');
    } else if (task.target === 'training-traps') {
      setTrainingSubTab('traps');
      handleSelectDockTab('training');
    }
  };

  const handleSelectEndgame = (eg: EndgameItem) => {
    setPlayPositionMode('endgames');
    setSelectedEndgame(eg);
    setSelectedOpening(null);
    setPlayOpeningMoves([]);
    setCustomPlayFen('');
    setCustomFenError(null);
    setInitialFen(eg.fen);
    setMoves([]);
    setCurrentPly(0);
    setVariation(null);
    setIsPlayingVsCpu(false);
    setIsPassAndPlayGame(false);
    setGameOverText(null);
    setHintUci(null);
    setReviewSummary(null);
    setOrientation(eg.playerSide);
    setSetupSide(eg.playerSide);
    setSetupElo(eg.recommendedElo);
    setGameTitle(eg.name);
  };

  const handleApplyCustomPlayFen = (rawFen: string) => {
    const trimmed = rawFen.trim();
    if (!trimmed) {
      setCustomFenError('Paste a FEN string first, or open Visual Board Editor.');
      return;
    }
    try {
      const check = new Chess(trimmed);
      if (check.isGameOver()) {
        setCustomFenError('That position is already checkmate or stalemate.');
        return;
      }
      const cleanFen = check.fen();
      setPlayPositionMode('custom');
      setSelectedOpening(null);
      setSelectedEndgame(null);
      setPlayOpeningMoves([]);
      setCustomPlayFen(cleanFen);
      setCustomFenInput(cleanFen);
      setCustomFenError(null);
      setInitialFen(cleanFen);
      setMoves([]);
      setCurrentPly(0);
      setVariation(null);
      setIsPlayingVsCpu(false);
      setIsPassAndPlayGame(false);
      setGameOverText(null);
      setHintUci(null);
      setReviewSummary(null);
      setOrientation(check.turn());
      setSetupSide(check.turn());
      setGameTitle('Custom position');
    } catch {
      setCustomFenError('Invalid FEN string. Check piece placement and turn.');
    }
  };

  // ---- Follow toggle (stamped so cloud sync respects unfollows) ----
  const handleToggleFollow = (player: FollowedPlayer) => {
    try {
      localStorage.setItem('shatranj_followed_updated_at', String(Date.now()));
    } catch {
      // ignore
    }
    setFollowedPlayers((prev) => {
      const key = player.displayName.toLowerCase();
      const exists = prev.some((p) => p.id === player.id || p.displayName.toLowerCase() === key);
      if (exists) return prev.filter((p) => p.id !== player.id && p.displayName.toLowerCase() !== key);
      return [player, ...prev];
    });
  };

  const handleImportSubmit = () => {
    setImportError(null);
    const raw = importText.trim();
    if (!raw) return;
    if (/^[1-8pnbrqkPNBRQK/]+\s+[wb]\s+/.test(raw)) {
      try {
        new Chess(raw);
        openFreeAnalysis(raw, 'Imported FEN');
        setImportOpen(false);
        setImportText('');
        return;
      } catch {
        setImportError('Invalid FEN string.');
        return;
      }
    }
    const parsed = parsePgnToSavedGame(raw);
    if (!parsed.game) {
      setImportError(parsed.error || 'Could not parse that PGN. Paste a valid PGN or FEN.');
      return;
    }
    const game = parsed.game;
    setSavedGames((prev) => [game, ...prev]);
    loadSavedGame(game);
    setImportOpen(false);
    setImportText('');
  };

  const buildCurrentPgn = () => {
    const g = new Chess(initialFen === START_FEN ? undefined : initialFen);
    for (const m of moves) {
      try {
        g.move(m.san);
      } catch {
        break;
      }
    }
    return g.pgn();
  };

  const handleDownloadCurrentPgn = () => {
    const blob = new Blob([buildCurrentPgn()], {type: 'text/plain;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shatranj-${new Date().toISOString().slice(0, 10)}.pgn`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCurrentPgn = () => {
    setExportPgnOpen(true);
  };

  const handleCopyCurrentPgn = () => {
    const pgn = buildCurrentPgn();
    if (!pgn) return;
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(pgn).then(() => {
        setCopiedPgn(true);
        window.setTimeout(() => setCopiedPgn(false), 2000);
      });
    } else {
      const ta = document.createElement('textarea');
      ta.value = pgn;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        setCopiedPgn(true);
        window.setTimeout(() => setCopiedPgn(false), 2000);
      } finally {
        document.body.removeChild(ta);
      }
    }
  };

  const handleManualSyncNow = async () => {
    if (!cloudUserId || !isOnline || syncingCloud) return;
    setSyncingCloud(true);
    try {
      await saveUserDataToCloud(cloudUserId, {
        email: firebaseUser?.email || undefined,
        profile: userProfile,
        settings,
        playerRating,
        puzzleStats,
        blindfoldStats: loadBlindfoldStats(),
        followedPlayers,
      });
      const unsynced = savedGames.filter((g) => {
        if (!g?.id || !g?.pgn || g.result === '*') return false;
        return !syncedGameIdsRef.current.has(toSafeGameDocId(g.id));
      });
      const {syncedIds, failed} = await saveGamesBatchToCloud(cloudUserId, unsynced.slice(0, 200));
      for (const id of syncedIds) syncedGameIdsRef.current.add(id);
      hasFetchedCloudForUidRef.current = null;
      const nowStr = new Date().toISOString();
      setLastSyncAt(nowStr);
      saveLastSyncTime(nowStr);
      if (failed > 0) {
        showAppToast(`Sync finished with ${failed} game${failed === 1 ? '' : 's'} pending retry.`, 'error');
      } else {
        showAppToast('Cloud sync complete.', 'success');
      }
    } finally {
      setSyncingCloud(false);
    }
  };

  const handleSyncData = async () => {
    if (!isOnline || syncingData) return;
    setSyncingData(true);
    try {
      const {preloadTop25Profiles} = await import('./chess/playerProfileCache');
      await preloadTop25Profiles(true);
      const fresh = await pullLatestOnlinePuzzles();
      if (fresh.length > 0) setCachedPuzzles(fresh);
      const now = new Date().toISOString();
      setLastSyncAt(now);
      saveLastSyncTime(now);
    } finally {
      setSyncingData(false);
    }
  };

  const handleOpenMistakeMoment = (
    game: SavedGame,
    ply: number,
    context?: MistakeOpenContext
  ) => {
    if (context) {
      setActiveMistakeSession({queue: context.queue, index: context.index});
      setLastOpenedMomentId(context.moment.id);
    } else {
      setActiveMistakeSession(null);
    }
    loadSavedGame(game, ply, undefined, {
      preserveMistakeSession: Boolean(context),
    });
  };

  const jumpToMistakeIndex = (nextIdx: number) => {
    if (!activeMistakeSession || activeMistakeSession.queue.length === 0) return;
    const bounded = Math.max(0, Math.min(activeMistakeSession.queue.length - 1, nextIdx));
    const target = activeMistakeSession.queue[bounded];
    if (!target) return;
    setActiveMistakeSession({queue: activeMistakeSession.queue, index: bounded});
    setLastOpenedMomentId(target.id);
    loadSavedGame(target.game, target.ply, undefined, {
      pushReturnStack: false,
      preserveMistakeSession: true,
    });
  };

  const handleReturnFromAnalyze = () => {
    const prev = returnStackRef.current.pop();
    if (prev) {
      restoreReturnEntry(prev);
      return;
    }
    setActiveMistakeSession(null);
    setInsightsSubTab('mistakes');
    setActiveTab('insights');
  };

  const handleGoBackFromPlayers = () => {
    if (returnStackRef.current.length > 0) {
      const prev = returnStackRef.current.pop();
      if (prev) {
        restoreReturnEntry(prev);
        return;
      }
    }
    setMoreTool('menu');
  };

  const handleSelectDockTab = (tab: AppTab) => {
    hasUserInteractedRef.current = true;
    if (mainScrollRef.current && (activeTab === 'insights' || activeTab === 'feed')) {
      tabScrollPositionsRef.current[activeTab] = mainScrollRef.current.scrollTop;
    }
    if (tab !== activeTab) {
      if (tab === 'play') {
        // Returning home resets the return stack cleanly
        returnStackRef.current = [];
        setActiveMistakeSession(null);
      } else if (activeTab !== 'play') {
        returnStackRef.current.push({
          tab: activeTab,
          moreTool,
          ...(activeTab === 'insights' ? {reopenInsightsSubTab: insightsSubTab} : {}),
        });
        if (returnStackRef.current.length > 8) {
          returnStackRef.current = returnStackRef.current.slice(-8);
        }
      }
    }
    setActiveTab(tab);
    if (tab !== 'more') {
      setMoreTool('menu');
      setBoardEditorReturnToPlay(false);
    }
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      if (tab === 'analyze' || tab === 'puzzles' || tab === 'training') {
        setMobileSheetOpen(true);
      } else if (tab === 'play') {
        setMobileSheetOpen(
          settings.homeMode === 'goal' ? false : !isActiveMatch && !gameOverText
        );
      } else {
        setMobileSheetOpen(false);
      }
    }
    if (tab === 'play' && settings.homeMode === 'goal' && !isActiveMatch && !gameOverText) {
      setBoardIdleDismissed(false);
    }
  };

  // Restore scroll position when returning to scrollable top-level hubs (Insights / Feed)
  useEffect(() => {
    if (activeTab !== 'insights' && activeTab !== 'feed') return;
    const savedTop = tabScrollPositionsRef.current[activeTab];
    if (typeof savedTop !== 'number' || savedTop <= 0) return;
    const raf = window.requestAnimationFrame(() => {
      if (mainScrollRef.current) {
        mainScrollRef.current.scrollTop = savedTop;
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [activeTab, insightsSubTab]);

  // ---- Ambient radial mesh for Glass & Tinted Canvas ----
  const showAmbientMesh = theme.surfaceMode === 'glass' || theme.includeBackground;
  const ambientBgStyle: React.CSSProperties = showAmbientMesh
    ? {
        backgroundImage: `radial-gradient(circle at 12% 10%, ${hexToRgba(
          theme.primary,
          theme.surfaceMode === 'glass' ? (darkMode ? 0.28 : 0.22) : darkMode ? 0.16 : 0.11
        )}, transparent 48%), radial-gradient(circle at 88% 82%, ${hexToRgba(
          theme.secondary,
          theme.surfaceMode === 'glass' ? (darkMode ? 0.24 : 0.2) : darkMode ? 0.14 : 0.1
        )}, transparent 50%), radial-gradient(circle at 55% 40%, ${hexToRgba(
          theme.primary,
          theme.surfaceMode === 'glass' ? (darkMode ? 0.11 : 0.08) : 0.04
        )}, transparent 60%)`,
      }
    : {};

  const topContextLabel =
    activeTab === 'play'
      ? isActiveMatch
        ? gameTitle
        : 'Play vs Stockfish'
      : activeTab === 'analyze'
      ? currentOpening?.name || gameTitle
      : activeTab === 'insights'
      ? insightsSubTab === 'mistakes'
        ? 'Insights · Mistakes'
        : 'Insights · Stats'
      : activeTab === 'training'
      ? trainingSubTab === 'calc'
        ? 'Blind Calculation'
        : trainingSubTab === 'quizzes'
        ? 'Strategy Quizzes'
        : trainingSubTab === 'study'
        ? 'Study Games'
        : 'Opening Traps'
      : activeTab === 'puzzles'
      ? 'Tactics Puzzles'
      : activeTab === 'feed'
      ? 'Feed & Top 25'
      : moreTool === 'clock'
      ? 'Chess Clock'
      : moreTool === 'editor'
      ? 'Board Editor'
      : moreTool === 'blindfold'
      ? 'Blindfold Trainer'
      : moreTool === 'players'
      ? 'Find Player'
      : 'More';

  const latestEval =
    engineLines[0]?.score ??
    (variation && variation.ply > 0 ? variation.moves[variation.ply - 1]?.evalAfter : moves[currentPly - 1]?.evalAfter) ??
    null;
  const hasActiveMoreTool = activeTab === 'more' && moreTool !== 'menu';
  const showBoardLayout = !isInlineToolView && activeTab !== 'feed' && activeTab !== 'more';

  // ---- Move rows for Analyze & Play move tables (properly aligned even for custom FEN starts) ----
  const initialFenParts = useMemo(() => initialFen.split(/\s+/), [initialFen]);
  const initialTurn: Color = initialFenParts[1] === 'b' ? 'b' : 'w';
  const initialFullmoveNumber = Math.max(1, parseInt(initialFenParts[5] || '1', 10) || 1);

  const moveRows = useMemo(() => {
    const out: Array<{num: number; white?: AnalyzedMove; black?: AnalyzedMove}> = [];
    if (initialTurn === 'b' && moves.length > 0) {
      out.push({num: initialFullmoveNumber, white: undefined, black: moves[0]});
      for (let i = 1; i < moves.length; i += 2) {
        out.push({
          num: initialFullmoveNumber + Math.floor((i + 1) / 2),
          white: moves[i],
          black: moves[i + 1],
        });
      }
      return out;
    }
    for (let i = 0; i < moves.length; i += 2) {
      out.push({
        num: initialFullmoveNumber + Math.floor(i / 2),
        white: moves[i],
        black: moves[i + 1],
      });
    }
    return out;
  }, [initialFullmoveNumber, initialTurn, moves]);

  return (
    <div
      style={{...cssVars, ...ambientBgStyle}}
      className="app-root h-[100dvh] overflow-hidden flex flex-col relative"
    >
      {/* Minimal 3-Zone Top Bar */}
      <header
        className="z-30 px-3 sm:px-5 flex items-center justify-between gap-2 border-b shrink-0 pt-[env(safe-area-inset-top)]"
        style={{
          minHeight: 'calc(48px + env(safe-area-inset-top))',
          backgroundColor: 'var(--app-dock-bg)',
          borderColor: 'var(--app-border)',
          backdropFilter: 'blur(var(--app-dock-blur)) saturate(var(--app-saturate))',
          WebkitBackdropFilter: 'blur(var(--app-dock-blur)) saturate(var(--app-saturate))',
        }}
      >
        {/* Zone 1: Brand wordmark */}
        <button
          type="button"
          onClick={() => handleSelectDockTab('play')}
          className="flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <ShatranjIcon className="w-5 h-5 shrink-0" />
          <span className="font-display text-sm sm:text-base font-bold tracking-tight">Shatranj</span>
        </button>

        {/* Zone 2: Quiet context label (desktop) */}
        <div
          className="hidden md:block text-xs font-medium truncate max-w-[340px]"
          style={{color: 'var(--app-muted)'}}
        >
          {topContextLabel}
        </div>

        {/* Zone 3: Play Friend + Theme Studio + Profile (with cloud-sync status dot) */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setLobbyModalOpen(true)}
            aria-label="Play a Friend Online"
            title="Create Room, Join Code, or Challenge a Friend"
            className="min-h-[34px] px-2.5 rounded-xl inline-flex items-center gap-1.5 text-xs font-semibold app-surface-subtle hover:opacity-90 transition-opacity"
          >
            <Users className="w-3.5 h-3.5" style={{color: 'var(--app-primary)'}} />
            <span className="hidden sm:inline">Play Friend</span>
          </button>

          <button
            type="button"
            onClick={() => setThemeStudioOpen((v) => !v)}
            aria-label="Open Theme Studio"
            title="Theme Studio (Colors, Glass & Dock)"
            className="min-h-[34px] px-2.5 rounded-xl inline-flex items-center gap-1.5 text-xs font-semibold app-surface-subtle hover:opacity-90 transition-opacity"
          >
            <Palette className="w-4 h-4" style={{color: 'var(--app-primary)'}} />
            <span className="hidden sm:inline">Theme</span>
          </button>

          <button
            type="button"
            onClick={() => setMyProfileOpen(true)}
            aria-label="My Profile"
            title={
              firebaseUser
                ? `My Profile · Synced as ${firebaseUser.displayName || firebaseUser.email}`
                : 'My Profile'
            }
            className="relative w-8 h-8 rounded-xl inline-flex items-center justify-center transition-opacity hover:opacity-90"
            style={{
              backgroundColor: 'var(--app-primary-soft)',
              color: 'var(--app-primary)',
            }}
          >
            {userProfile.avatarDataUrl ? (
              <img src={userProfile.avatarDataUrl} alt="" className="w-full h-full object-cover rounded-xl" />
            ) : (
              <User className="w-4 h-4" />
            )}
            <span
              aria-hidden="true"
              className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-[var(--app-surface)]"
              style={{
                backgroundColor: firebaseUser
                  ? 'var(--app-primary)'
                  : !isOnline
                  ? '#f59e0b'
                  : '#94a3b8',
              }}
            />
          </button>
        </div>
      </header>

      {/* Compact Rejoin Active Room Pill */}
      {rejoinRoomId && !isMultiplayerGame && (
        <div className="fixed bottom-20 right-3 sm:right-5 z-[55]">
          <button
            type="button"
            onClick={() => void handleRejoinActiveRoom()}
            className="min-h-[38px] px-3.5 rounded-full app-primary-btn text-xs font-semibold shadow-xl inline-flex items-center gap-2"
          >
            <Swords className="w-3.5 h-3.5" />
            <span>Rejoin Room {rejoinRoomId}</span>
          </button>
        </div>
      )}

      {/* Move error toast (failed/rolled-back multiplayer move) */}
      {moveErrorMsg && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[65] max-w-sm w-[calc(100%-2rem)]">
          <div className="px-4 py-2.5 rounded-2xl bg-rose-600 text-white text-xs font-semibold shadow-2xl text-center">
            {moveErrorMsg}
          </div>
        </div>
      )}

      {/* Compact Floating Incoming Challenge Toast (no layout shift, no pulsing) */}
      {incomingChallenges.length > 0 && (
        <div className="fixed top-[calc(4rem+env(safe-area-inset-top))] right-3 sm:right-5 z-[60] w-[calc(100%-1.5rem)] max-w-sm">
          <div
            className="p-3 rounded-2xl shadow-2xl flex items-center justify-between gap-2.5 border"
            style={{
              backgroundColor: 'var(--app-primary)',
              color: 'var(--app-primary-ink)',
              borderColor: 'var(--app-primary-border)',
            }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                <Swords className="w-4 h-4" />
              </div>
              <div className="min-w-0 text-xs">
                <span className="font-bold truncate block">
                  {incomingChallenges[0].fromName} ({incomingChallenges[0].fromRating || 1200})
                  {incomingChallenges.length > 1 ? ` +${incomingChallenges.length - 1}` : ''}
                </span>
                <span className="text-[11px] opacity-90 block">
                  Challenge · {incomingChallenges[0].timeControl?.label || '5 | 3'}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => handleAcceptChallenge(incomingChallenges[0])}
                className="min-h-[30px] px-2.5 rounded-xl bg-white text-emerald-800 font-bold text-xs inline-flex items-center gap-1 hover:bg-slate-100 shadow"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Accept</span>
              </button>
              <button
                type="button"
                onClick={() => handleDeclineChallenge(incomingChallenges[0])}
                aria-label="Decline challenge"
                className="min-h-[30px] px-2 rounded-xl bg-black/20 text-white font-semibold text-xs inline-flex items-center justify-center hover:bg-black/30"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area: explicitly terminates above floating dock so content scrolls cleanly and never slips behind it */}
      <main
        ref={mainScrollRef}
        className={`flex-1 min-h-0 w-full max-w-[1280px] mx-auto ${
          theme.dockPosition === 'left'
            ? showBoardLayout
              ? 'overflow-y-auto lg:overflow-hidden thin-scroll px-2 sm:px-5 md:pl-[100px] md:pr-6 pt-2 sm:pt-3 pb-4 mb-[calc(76px+env(safe-area-inset-bottom))] md:mb-0 lg:flex lg:items-stretch lg:justify-center'
              : 'overflow-y-auto thin-scroll px-3 sm:px-5 md:pl-[100px] md:pr-6 pt-4 pb-6 mb-[calc(76px+env(safe-area-inset-bottom))] md:mb-0'
            : theme.dockPosition === 'right'
            ? showBoardLayout
              ? 'overflow-y-auto lg:overflow-hidden thin-scroll px-2 sm:px-5 md:pr-[100px] md:pl-6 pt-2 sm:pt-3 pb-4 mb-[calc(76px+env(safe-area-inset-bottom))] md:mb-0 lg:flex lg:items-stretch lg:justify-center'
              : 'overflow-y-auto thin-scroll px-3 sm:px-5 md:pr-[100px] md:pl-6 pt-4 pb-6 mb-[calc(76px+env(safe-area-inset-bottom))] md:mb-0'
            : showBoardLayout
            ? 'overflow-y-auto lg:overflow-hidden thin-scroll px-2 sm:px-5 pt-2 sm:pt-3 pb-4 mb-[calc(76px+env(safe-area-inset-bottom))] lg:flex lg:items-stretch lg:justify-center'
            : 'overflow-y-auto thin-scroll px-3 sm:px-5 pt-4 pb-6 mb-[calc(76px+env(safe-area-inset-bottom))]'
        }`}
      >
        {/* Dedicated Top-Level Mistakes & Stats Hub */}
        {activeTab === 'insights' && (
          <MobileTabSwipeWrapper onClose={() => handleSelectDockTab('play')} tabName="Insights">
            <div className="app-surface rounded-3xl p-4 sm:p-6 max-w-4xl mx-auto">
              <Suspense fallback={<PanelSuspenseFallback />}>
                <InsightsView
                  profile={userProfile}
                  savedGames={savedGames}
                  playerRating={playerRating}
                  puzzleStats={puzzleStats}
                  isOnline={isOnline}
                  cloudSynced={Boolean(cloudUserId)}
                  subTab={insightsSubTab}
                  onSubTabChange={setInsightsSubTab}
                  statsScope={insightsStatsScope}
                  onStatsScopeChange={setInsightsStatsScope}
                  mistakeFilters={mistakeFilters}
                  onMistakeFiltersChange={setMistakeFilters}
                  momentsLimit={mistakeMomentsLimit}
                  onMomentsLimitChange={setMistakeMomentsLimit}
                  showFilters={mistakeShowFilters}
                  onToggleFilters={() => setMistakeShowFilters((s) => !s)}
                  activeMomentId={lastOpenedMomentId}
                  onOpenMoment={handleOpenMistakeMoment}
                  onStartRetryQuiz={(moments) => {
                    setMistakeQuizMoments(moments);
                    setMistakeQuizOpen(true);
                  }}
                  dailyPlanSteps={dailyPlanSteps}
                  dailyPlanCompletedIds={dailyPlan.completedIds}
                  dailyPlanStreak={dailyPlan.streak}
                  onSelectDailyPlanStep={(stepId) => {
                    if (stepId === 'puzzle') {
                      handleSelectDockTab('puzzles');
                    } else if (stepId === 'mistake') {
                      if (dailyQuizMoments.length > 0) {
                        setMistakeQuizMoments(dailyQuizMoments);
                        setMistakeQuizOpen(true);
                      } else {
                        completeDailyPlanStep('mistake');
                        handleSelectDockTab('training');
                      }
                    } else if (stepId === 'play') {
                      handleSelectDockTab('play');
                      setQuickStartOpen(true);
                    }
                  }}
                  onSelectCoachAction={(action: CoachPlanAction, focusMoments) => {
                    if (action.target === 'puzzles') {
                      setPuzzleMode('tactics');
                      setPuzzleThemeFilter(action.puzzleTheme ?? 'all');
                      setPuzzleIndex(0);
                      handleSelectDockTab('puzzles');
                    } else if (action.target === 'mistakes') {
                      const pool = focusMoments.length > 0 ? focusMoments : dailyQuizMoments;
                      if (pool.length > 0) {
                        setMistakeQuizMoments(pool);
                        setMistakeQuizOpen(true);
                      } else {
                        completeDailyPlanStep('mistake');
                        handleSelectDockTab('training');
                      }
                    } else if (action.target === 'practice') {
                      if (action.dailyStepId) completeDailyPlanStep(action.dailyStepId);
                      handleSelectDockTab('training');
                    } else if (action.target === 'play') {
                      handleSelectDockTab('play');
                      setQuickStartOpen(true);
                    }
                  }}
                  onSelectScheduledTask={handleSelectScheduledTask}
                  onOpenGamesHub={() => {
                    if (mainScrollRef.current) {
                      tabScrollPositionsRef.current['insights'] = mainScrollRef.current.scrollTop;
                    }
                    setMyProfileInitialTab('games');
                    setMyProfileOpen(true);
                  }}
                  onOpenProfileEditor={() => setProfileEditorOpen(true)}
                  onMergeSavedGames={(games) => setSavedGames(games)}
                  onBatchApplyReviews={(updates) => {
                    if (updates.length === 0) return;
                    const byId = new Map(updates.map((u) => [u.game.id, u]));
                    setSavedGames((prev) =>
                      prev.map((g) => {
                        const u = byId.get(g.id);
                        return u ? {...g, summary: u.summary, analyzedMoves: u.analyzedMoves} : g;
                      })
                    );
                    if (cloudUserId && isOnline) {
                      const batch = updates.slice(0, 15);
                      window.setTimeout(() => {
                        void (async () => {
                          for (const u of batch) {
                            const safeId = toSafeGameDocId(u.game.id);
                            syncedGameIdsRef.current.add(safeId);
                            await saveGameToCloud(cloudUserId, u.game);
                          }
                        })();
                      }, 300);
                    }
                  }}
                />
              </Suspense>
            </div>
          </MobileTabSwipeWrapper>
        )}

        {/* Inline Full-Width Tools */}
        {activeTab === 'more' && moreTool === 'blindfold' && (
          <div className="app-surface rounded-3xl p-4 sm:p-5 max-w-4xl mx-auto">
            <Suspense fallback={<PanelSuspenseFallback />}>
              <BlindfoldView
                settings={settings}
                engineElo={settings.engineElo}
                playerName={userProfile.username || 'You'}
                onStatsChange={handleBlindfoldStatsChange}
                onBack={() => setMoreTool('menu')}
              />
            </Suspense>
          </div>
        )}

        {activeTab === 'more' && moreTool === 'clock' && (
          <div className="app-surface rounded-3xl p-4 sm:p-6 max-w-3xl mx-auto">
            <Suspense fallback={<PanelSuspenseFallback />}>
              <ChessClockView
                soundEnabled={settings.soundEnabled}
                onBack={() => setMoreTool('menu')}
              />
            </Suspense>
          </div>
        )}

        {activeTab === 'more' && moreTool === 'editor' && (
          <div className="app-surface rounded-3xl p-4 sm:p-5 max-w-5xl mx-auto">
            <Suspense fallback={<PanelSuspenseFallback />}>
              <BoardEditorView
                initialFen={customPlayFen || currentFen}
                defaultOpponentElo={settings.engineElo}
                boardTheme={settings.boardTheme}
                onBack={() => {
                  setMoreTool('menu');
                  if (boardEditorReturnToPlay) {
                    setBoardEditorReturnToPlay(false);
                    setActiveTab('play');
                  }
                }}
                onUseInPlay={(fen, side, elo) => {
                  setPlayPositionMode('custom');
                  setSelectedOpening(null);
                  setSelectedEndgame(null);
                  setPlayOpeningMoves([]);
                  setCustomPlayFen(fen);
                  setCustomFenInput(fen);
                  setCustomFenError(null);
                  setInitialFen(fen);
                  setMoves([]);
                  setCurrentPly(0);
                  setVariation(null);
                  setIsPlayingVsCpu(false);
                  setIsPassAndPlayGame(false);
                  setGameOverText(null);
                  setOrientation(side);
                  setSetupSide(side);
                  if (elo) setSetupElo(elo);
                  setGameTitle('Custom position');
                  setBoardEditorReturnToPlay(false);
                  setMoreTool('menu');
                  setActiveTab('play');
                  if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                    setMobileSheetOpen(true);
                  }
                }}
                onPlayPosition={(fen, side, elo) => {
                  setBoardEditorReturnToPlay(false);
                  setPlayPositionMode('custom');
                  setSelectedOpening(null);
                  setSelectedEndgame(null);
                  setPlayOpeningMoves([]);
                  setCustomPlayFen(fen);
                  setCustomFenInput(fen);
                  setCustomFenError(null);
                  startNewGame({fen, side, elo, rated: false, title: 'Custom position'});
                }}
                onAnalyzePosition={(fen) => {
                  setBoardEditorReturnToPlay(false);
                  openFreeAnalysis(fen, 'Custom position');
                }}
              />
            </Suspense>
          </div>
        )}

        {activeTab === 'more' && moreTool === 'players' && (
          <div className="app-surface rounded-3xl p-4 sm:p-5 max-w-3xl mx-auto space-y-3">
            <button
              type="button"
              onClick={handleGoBackFromPlayers}
              className="inline-flex items-center gap-1.5 text-xs font-semibold hover:opacity-80"
              style={{color: 'var(--app-primary)'}}
            >
              <ArrowLeft className="w-4 h-4" />
              <span>
                {returnStackRef.current[returnStackRef.current.length - 1]?.tab === 'feed'
                  ? 'Back to Feed'
                  : returnStackRef.current[returnStackRef.current.length - 1]?.reopenProfileTab
                  ? 'Back to Profile'
                  : 'Back to More'}
              </span>
            </button>
            <Suspense fallback={<PanelSuspenseFallback />}>
              <PlayerFinderPanel
                followedPlayers={followedPlayers}
                onToggleFollow={handleToggleFollow}
                onLoadGame={loadSavedGame}
                onOpenPlayerProfile={openPlayerProfile}
                isOnline={isOnline}
              />
            </Suspense>
          </div>
        )}

        {/* Unified Feed & Top 25 View */}
        {activeTab === 'feed' && (
          <MobileTabSwipeWrapper onClose={() => handleSelectDockTab('play')} tabName="Feed">
            <div className="app-surface rounded-3xl p-4 sm:p-6 max-w-6xl mx-auto">
              <Suspense fallback={<PanelSuspenseFallback />}>
                <GamesPanel
                  isOnline={isOnline}
                  boardTheme={settings.boardTheme}
                  isDark={darkMode}
                  activeSubTab={feedSubTab}
                  onSubTabChange={setFeedSubTab}
                  showLiveTournaments={settings.showLiveTournaments}
                  onEnableLiveTournaments={() =>
                    setSettings((s) => ({...s, showLiveTournaments: true}))
                  }
                  followedPlayers={followedPlayers}
                  onToggleFollow={handleToggleFollow}
                  onUpdatePlayerHandles={(id, cc, li) =>
                    setFollowedPlayers((prev) =>
                      prev.map((p) =>
                        p.id === id ? {...p, chessComUsername: cc, lichessUsername: li} : p
                      )
                    )
                  }
                  onLoadGame={loadSavedGame}
                  onOpenFindPlayer={() => {
                    if (mainScrollRef.current) {
                      tabScrollPositionsRef.current['feed'] = mainScrollRef.current.scrollTop;
                    }
                    returnStackRef.current.push({tab: 'feed'});
                    if (returnStackRef.current.length > 8) {
                      returnStackRef.current = returnStackRef.current.slice(-8);
                    }
                    setActiveTab('more');
                    setMoreTool('players');
                  }}
                  onOpenPlayerProfile={openPlayerProfile}
                  onOpenPlayerByName={handleOpenPlayerByName}
                  onEnableOnlineMode={() =>
                    setUserProfile((prev) => ({
                      ...prev,
                      preferredMode: 'online',
                      updatedAt: new Date().toISOString(),
                    }))
                  }
                />
              </Suspense>
            </div>
          </MobileTabSwipeWrapper>
        )}

        {/* More Hub Menu */}
        {activeTab === 'more' && moreTool === 'menu' && (
          <MobileTabSwipeWrapper onClose={() => handleSelectDockTab('play')} tabName="More">
            <div className="app-surface rounded-3xl p-4 sm:p-6 max-w-xl mx-auto space-y-3">
              <div className="flex items-center justify-between">
                <h1 className="font-display text-lg font-bold">More</h1>
                <button
                  type="button"
                  onClick={() =>
                    setUserProfile((prev) => ({
                      ...prev,
                      preferredMode: (prev.preferredMode ?? 'online') === 'online' ? 'offline' : 'online',
                      updatedAt: new Date().toISOString(),
                    }))
                  }
                  className="min-h-[30px] px-2.5 rounded-xl app-surface-subtle text-[11px] font-semibold inline-flex items-center gap-1.5"
                >
                  {isOnline ? (
                    <Wifi className="w-3.5 h-3.5" style={{color: 'var(--app-primary)'}} />
                  ) : (
                    <WifiOff className="w-3.5 h-3.5 text-amber-500" />
                  )}
                  <span>{isOnline ? 'Online Mode' : 'Offline Mode'}</span>
                </button>
              </div>

              {/* My Profile Card */}
              <button
                type="button"
                onClick={() => setMyProfileOpen(true)}
                className="w-full p-3.5 rounded-2xl app-surface-subtle flex items-center gap-3 text-left hover:opacity-90 transition-opacity"
              >
                <span
                  className="relative w-11 h-11 rounded-2xl inline-flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: 'var(--app-primary-soft)',
                    color: 'var(--app-primary)',
                  }}
                >
                  {userProfile.avatarDataUrl ? (
                    <img
                      src={userProfile.avatarDataUrl}
                      alt=""
                      className="w-full h-full object-cover rounded-2xl"
                    />
                  ) : (
                    <User className="w-5 h-5" />
                  )}
                  <span
                    aria-hidden="true"
                    className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full ring-2 ring-[var(--app-surface)]"
                    style={{
                      backgroundColor: firebaseUser
                        ? 'var(--app-primary)'
                        : !isOnline
                        ? '#f59e0b'
                        : '#94a3b8',
                    }}
                  />
                </span>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-bold truncate">
                    {userProfile.username || settings.playerName || 'Player'}
                  </div>
                  <div className="text-xs truncate tabular-nums" style={{color: 'var(--app-muted)'}}>
                    {`Rating ${formatLichessRating(playerRating)} · ${
                      firebaseUser ? 'Synced' : !isOnline ? 'Offline' : 'Local profile'
                    }`}
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 opacity-45 shrink-0" />
              </button>

              <div className="space-y-4">
                {[
                  {
                    title: 'Explore & learn',
                    items: [
                      {
                        label: 'Feed & Games',
                        desc: `Top 25, Live FIDE & ${followedPlayers.length} followed`,
                        icon: <Newspaper className="w-4 h-4" />,
                        onClick: () => handleSelectDockTab('feed'),
                        mobileOnly: true,
                      },
                      {
                        label: 'Blindfold Trainer',
                        desc: 'Play & calculate without seeing pieces',
                        icon: <EyeOff className="w-4 h-4" />,
                        onClick: () => setMoreTool('blindfold'),
                      },
                      {
                        label: 'Find Players',
                        desc: 'Search FIDE, Chess.com, Lichess & Masters',
                        icon: <Users className="w-4 h-4" />,
                        onClick: () => setMoreTool('players'),
                      },
                    ],
                  },
                  {
                    title: 'Board & game tools',
                    items: [
                      {
                        label: 'Chess Clock',
                        desc: 'Standalone over-the-board clock',
                        icon: <Clock className="w-4 h-4" />,
                        onClick: () => setMoreTool('clock'),
                      },
                      {
                        label: 'Board Editor',
                        desc: 'Build custom FEN positions',
                        icon: <Grid3X3 className="w-4 h-4" />,
                        onClick: () => setMoreTool('editor'),
                      },
                      {
                        label: 'Import PGN / FEN',
                        desc: 'Load any game to analyze',
                        icon: <Upload className="w-4 h-4" />,
                        onClick: () => setImportOpen(true),
                      },
                      {
                        label: 'Export Current PGN',
                        desc: 'Copy text or download .pgn file',
                        icon: <Download className="w-4 h-4" />,
                        onClick: handleExportCurrentPgn,
                      },
                    ],
                  },
                ].map((group) => (
                  <div key={group.title} className="space-y-1.5">
                    <h2
                      className="text-[11px] font-semibold px-1"
                      style={{color: 'var(--app-muted)'}}
                    >
                      {group.title}
                    </h2>
                    {group.items.map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        onClick={item.onClick}
                        className={`w-full min-h-[56px] px-3 rounded-2xl app-surface-subtle ${
                          item.mobileOnly ? 'flex md:hidden' : 'flex'
                        } items-center gap-3 text-left hover:opacity-90 transition-opacity`}
                      >
                        <span
                          className="w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0"
                          style={{backgroundColor: 'var(--app-primary-soft)', color: 'var(--app-primary)'}}
                        >
                          {item.icon}
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-semibold truncate">{item.label}</div>
                          <div className="text-xs truncate" style={{color: 'var(--app-muted)'}}>
                            {item.desc}
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 opacity-45 shrink-0" />
                      </button>
                    ))}
                  </div>
                ))}

                {/* Preferences: Board & play + Analysis & coach quick toggles, Cloud Account & Settings */}
                <div className="space-y-1.5">
                  <h2
                    className="text-[11px] font-semibold px-1"
                    style={{color: 'var(--app-muted)'}}
                  >
                    Preferences
                  </h2>

                  {(() => {
                    const boardSummary = [
                      settings.board3dEnabled ? '3D' : '2D',
                      (settings.showCoordinates ?? true) ? 'Coords' : null,
                      (settings.showLegalMoves ?? true) ? 'Dots' : null,
                      settings.soundEnabled ? 'Sound' : 'Muted',
                    ]
                      .filter(Boolean)
                      .join(' · ');
                    const analysisSummary = [
                      settings.showArrows ? 'Arrows' : null,
                      settings.showBadges ? 'Badges' : null,
                      settings.coachEnabled ? 'Coach' : null,
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Minimal board';

                    const renderSwitch = (
                      label: string,
                      checked: boolean,
                      onToggle: (v: boolean) => void,
                      desc?: string,
                      disabled = false
                    ) => (
                      <button
                        key={label}
                        type="button"
                        role="switch"
                        aria-checked={checked}
                        aria-disabled={disabled}
                        disabled={disabled}
                        onClick={() => onToggle(!checked)}
                        className={`w-full flex items-center justify-between gap-4 py-2 text-left ${
                          disabled ? 'opacity-45 cursor-not-allowed' : ''
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium">{label}</div>
                          {desc && (
                            <div className="text-[11px]" style={{color: 'var(--app-muted)'}}>
                              {desc}
                            </div>
                          )}
                        </div>
                        <span
                          className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors"
                          style={{
                            backgroundColor:
                              checked && !disabled ? 'var(--app-primary)' : 'rgba(128,136,132,0.35)',
                          }}
                        >
                          <span
                            className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                              checked ? 'translate-x-[18px]' : 'translate-x-[3px]'
                            }`}
                          />
                        </span>
                      </button>
                    );

                    const boardExpanded = moreQuickGroup === 'board';
                    const analysisExpanded = moreQuickGroup === 'analysis';

                    return (
                      <>
                        <div className="rounded-2xl app-surface-subtle overflow-hidden">
                          <button
                            type="button"
                            aria-expanded={boardExpanded}
                            onClick={() => setMoreQuickGroup(boardExpanded ? null : 'board')}
                            className="w-full min-h-[56px] px-3 flex items-center gap-3 text-left hover:opacity-90 transition-opacity"
                          >
                            <span
                              className="w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0"
                              style={{backgroundColor: 'var(--app-primary-soft)', color: 'var(--app-primary)'}}
                            >
                              <Sliders className="w-4 h-4" />
                            </span>
                            <div className="flex-1 min-w-0">
                              <div className="text-sm font-semibold truncate">Board &amp; play</div>
                              <div className="text-xs truncate" style={{color: 'var(--app-muted)'}}>
                                {boardSummary}
                              </div>
                            </div>
                            <ChevronDown
                              className={`w-4 h-4 opacity-50 shrink-0 transition-transform ${
                                boardExpanded ? 'rotate-180' : ''
                              }`}
                            />
                          </button>
                          {boardExpanded && (
                            <div className="px-3.5 pb-3 pt-1 border-t app-border-subtle space-y-0.5">
                              {renderSwitch(
                                '3D Over-The-Board View',
                                Boolean(settings.board3dEnabled),
                                (v) => {
                                  setBoard3dWarning(null);
                                  setSettings((p) => ({...p, board3dEnabled: v}));
                                },
                                'Staunton 3D pieces with adjustable tilt & orbit plane'
                              )}
                              {renderSwitch(
                                'Auto-promote to Queen',
                                Boolean(settings.autoQueen),
                                (v) => setSettings((p) => ({...p, autoQueen: v})),
                                'Skip promotion picker'
                              )}
                              {renderSwitch(
                                'Board coordinates',
                                settings.showCoordinates ?? true,
                                (v) => setSettings((p) => ({...p, showCoordinates: v}))
                              )}
                              {renderSwitch(
                                'Legal move dots',
                                settings.showLegalMoves ?? true,
                                (v) => setSettings((p) => ({...p, showLegalMoves: v}))
                              )}
                              {renderSwitch(
                                'Keep screen awake',
                                settings.keepScreenAwake ?? true,
                                (v) => setSettings((p) => ({...p, keepScreenAwake: v})),
                                'During active games & Chess Clock'
                              )}
                              {renderSwitch(
                                'Pre-move checklist',
                                Boolean(settings.preMoveChecklist),
                                (v) => setSettings((p) => ({...p, preMoveChecklist: v})),
                                'Optional safety prompts in local & bot games'
                              )}
                              {renderSwitch(
                                'Goal-based home',
                                settings.homeMode === 'goal',
                                (v) => {
                                  setSettings((p) => ({
                                    ...p,
                                    homeMode: v ? 'goal' : 'classic',
                                    homeModeUserSelected: true,
                                  }));
                                  if (v) setBoardIdleDismissed(false);
                                },
                                'Show daily focus & quick actions on Play'
                              )}
                              {renderSwitch(
                                'Sound effects',
                                settings.soundEnabled,
                                (v) => setSettings((p) => ({...p, soundEnabled: v}))
                              )}
                              {renderSwitch(
                                'Low-time tick',
                                settings.lowTimeSound ?? true,
                                (v) => setSettings((p) => ({...p, lowTimeSound: v})),
                                settings.soundEnabled
                                  ? 'Soft tick under 10 seconds'
                                  : 'Muted while sound effects are off',
                                !settings.soundEnabled
                              )}
                            </div>
                          )}
                        </div>

                        <div className="rounded-2xl app-surface-subtle overflow-hidden">
                          <button
                            type="button"
                            aria-expanded={analysisExpanded}
                            onClick={() => setMoreQuickGroup(analysisExpanded ? null : 'analysis')}
                            className="w-full min-h-[56px] px-3 flex items-center gap-3 text-left hover:opacity-90 transition-opacity"
                          >
                            <span
                              className="w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0"
                              style={{backgroundColor: 'var(--app-primary-soft)', color: 'var(--app-primary)'}}
                            >
                              <Sparkles className="w-4 h-4" />
                            </span>
                            <div className="flex-1 min-w-0">
                              <div className="text-sm font-semibold truncate">Analysis &amp; coach</div>
                              <div className="text-xs truncate" style={{color: 'var(--app-muted)'}}>
                                {analysisSummary}
                              </div>
                            </div>
                            <ChevronDown
                              className={`w-4 h-4 opacity-50 shrink-0 transition-transform ${
                                analysisExpanded ? 'rotate-180' : ''
                              }`}
                            />
                          </button>
                          {analysisExpanded && (
                            <div className="px-3.5 pb-3 pt-1 border-t app-border-subtle space-y-0.5">
                              {renderSwitch(
                                'Best-move arrows',
                                settings.showArrows,
                                (v) => setSettings((p) => ({...p, showArrows: v}))
                              )}
                              {renderSwitch(
                                'Move badges on board',
                                settings.showBadges,
                                (v) => setSettings((p) => ({...p, showBadges: v}))
                              )}
                              {renderSwitch(
                                'Auto-analyze in Analyze mode',
                                settings.autoAnalyze,
                                (v) => setSettings((p) => ({...p, autoAnalyze: v}))
                              )}
                              {renderSwitch(
                                'Coach on board',
                                Boolean(settings.coachEnabled),
                                (v) => setSettings((p) => ({...p, coachEnabled: v})),
                                'Local Stockfish feedback offline'
                              )}
                            </div>
                          )}
                        </div>
                      </>
                    );
                  })()}

                  <button
                    type="button"
                    onClick={() => setLoginModalOpen(true)}
                    className="w-full min-h-[56px] px-3 rounded-2xl app-surface-subtle flex items-center gap-3 text-left hover:opacity-90 transition-opacity"
                  >
                    <span
                      className="w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0"
                      style={{backgroundColor: 'var(--app-primary-soft)', color: 'var(--app-primary)'}}
                    >
                      <Cloud className="w-4 h-4" />
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold truncate">Cloud Account</div>
                      <div className="text-xs truncate" style={{color: 'var(--app-muted)'}}>
                        {firebaseUser
                          ? `Synced as ${firebaseUser.displayName || firebaseUser.email}`
                          : 'Sign in with Google to sync games & rating'}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 opacity-45 shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    className="w-full min-h-[56px] px-3 rounded-2xl app-surface-subtle flex items-center gap-3 text-left hover:opacity-90 transition-opacity"
                  >
                    <span
                      className="w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0"
                      style={{backgroundColor: 'var(--app-primary-soft)', color: 'var(--app-primary)'}}
                    >
                      <Settings className="w-4 h-4" />
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold truncate">Settings</div>
                      <div className="text-xs truncate" style={{color: 'var(--app-muted)'}}>
                        Engine, offline sync, rating &amp; backup
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 opacity-45 shrink-0" />
                  </button>
                </div>
              </div>
            </div>
          </MobileTabSwipeWrapper>
        )}

        {/* Primary Board + Workspace Split Layout (Fits 1 Viewport cleanly, zero vertical page scroll) */}
        {showBoardLayout && (() => {
          const safeLineIdx = selectedLineIdx < engineLines.length ? selectedLineIdx : 0;
          const panelTitle =
            activeTab === 'play'
              ? !isActiveMatch || gameOverText
                ? 'New game'
                : 'Moves'
              : activeTab === 'analyze'
              ? 'Analysis'
              : activeTab === 'training'
              ? 'Training Hub'
              : 'Puzzles';

          const panelBody = (
            <>
              {activeTab === 'play' && (
                <>
                  {!isActiveMatch || gameOverText ? (
                    <div className="space-y-4">
                      {gameOverText && moves.length > 0 && (
                        <div className="pb-3.5 border-b space-y-2.5" style={{borderColor: 'var(--app-border-subtle)'}}>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold" style={{color: 'var(--app-primary)'}}>
                              {gameOverText}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={handleCopyCurrentPgn}
                                className="min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 app-surface-subtle hover:opacity-85 whitespace-nowrap"
                              >
                                {copiedPgn ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                                <span>{copiedPgn ? 'Copied' : 'PGN'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveTab('analyze');
                                  setAnalyzeSub('review');
                                  if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                                    setMobileSheetOpen(true);
                                  }
                                  if (!reviewSummary && !reviewing) {
                                    void handleRunReview();
                                  }
                                }}
                                className="min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 app-primary-btn whitespace-nowrap"
                              >
                                <Sparkles className="w-3 h-3" />
                                <span>{reviewSummary ? 'View review' : 'Review'}</span>
                              </button>
                            </div>
                          </div>
                          {multiplayerRoom && (
                            <button
                              type="button"
                              onClick={() => void handleRematchRoom()}
                              disabled={rematchBusy}
                              className="w-full min-h-[36px] rounded-xl app-primary-btn text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>
                                {multiplayerRoom.rematchRoomId ? 'Join rematch' : 'Offer rematch'}
                              </span>
                            </button>
                          )}
                        </div>
                      )}

                      {settings.homeMode === 'goal' &&
                        (Boolean(gameOverText) ||
                          moves.length > 0 ||
                          playPositionMode !== 'standard' ||
                          boardIdleDismissed) && (
                          <GoalHomeCard
                            variant="panel"
                            insight={buildPersonalCoachInsight(
                              buildCombinedMistakeReport(savedGames, DEFAULT_MISTAKE_FILTERS, playerRating.rating),
                              savedGames,
                              puzzleStats
                            )}
                            streak={dailyPlan.streak}
                            onPlayNow={() => setQuickStartOpen(true)}
                            onContinueTraining={() => {
                              setActiveTab('training');
                              if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                                setMobileSheetOpen(true);
                              }
                            }}
                            onAnalyzeGame={() => {
                              setActiveTab('analyze');
                              if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                                setMobileSheetOpen(true);
                              }
                            }}
                            onOpenCoach={() => {
                              setInsightsSubTab('mistakes');
                              setActiveTab('insights');
                            }}
                            onSwitchToClassic={() =>
                              setSettings((p) => ({...p, homeMode: 'classic', homeModeUserSelected: true}))
                            }
                          />
                        )}

                      {/* Opponent type segmented control */}
                      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl app-surface-subtle">
                        {[
                          {id: 'engine', label: 'Computer'},
                          {id: 'human_online', label: 'Online'},
                          {id: 'pass_and_play', label: '2-Player'},
                        ].map((opt) => {
                          const active = opponentType === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                setOpponentType(opt.id as any);
                                if (opt.id === 'human_online') {
                                  setLobbyModalOpen(true);
                                }
                              }}
                              className="min-h-[36px] px-2 rounded-lg text-xs font-semibold whitespace-nowrap border transition-colors"
                              style={
                                active
                                  ? {
                                      backgroundColor: 'var(--app-primary-soft)',
                                      borderColor: 'var(--app-primary-border)',
                                      color: 'var(--app-text)',
                                    }
                                  : {borderColor: 'transparent', color: 'var(--app-muted)'}
                              }
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>

                      {/* Computer Opponent (clean single-surface row) */}
                      {opponentType === 'engine' && (
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium" style={{color: 'var(--app-muted)'}}>
                              Opponent
                            </span>
                            <div className="flex items-center gap-3 text-xs">
                              {(['bot', 'slider'] as const).map((mode) => {
                                const active = opponentEngineMode === mode;
                                return (
                                  <button
                                    key={mode}
                                    type="button"
                                    onClick={() => setOpponentEngineMode(mode)}
                                    className={`pb-0.5 font-semibold transition-colors whitespace-nowrap ${
                                      active ? 'border-b-2' : 'opacity-60 hover:opacity-100'
                                    }`}
                                    style={
                                      active
                                        ? {borderColor: 'var(--app-primary)', color: 'var(--app-text)'}
                                        : {color: 'var(--app-muted)'}
                                    }
                                  >
                                    {mode === 'bot' ? 'Bots' : 'Custom Elo'}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {opponentEngineMode === 'bot' ? (
                            <div className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl app-surface-subtle">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="text-2xl leading-none shrink-0" aria-hidden="true">
                                  {activeBot.avatar}
                                </span>
                                <div className="min-w-0">
                                  <div className="text-sm font-semibold truncate">
                                    {activeBot.name}
                                  </div>
                                  <div className="text-xs tabular-nums truncate" style={{color: 'var(--app-muted)'}}>
                                    {activeBot.rating} Elo · {botSelectionMode === 'random' ? 'Matched' : activeBot.style}
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const rand = pickRandomBotNearRating(playerRating.rating, selectedBotId);
                                    handleSelectBot(rand, 'random');
                                  }}
                                  title={`Pick random bot near ${playerRating.rating} Elo`}
                                  aria-label="Random bot"
                                  className="min-h-[34px] min-w-[34px] rounded-lg inline-flex items-center justify-center app-card hover:opacity-85"
                                >
                                  <Shuffle className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setBotSelectModalOpen(true)}
                                  className="min-h-[34px] px-3 rounded-lg text-xs font-semibold app-card hover:opacity-85 whitespace-nowrap"
                                >
                                  Change
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="px-3 py-2.5 rounded-xl app-surface-subtle space-y-2">
                              <div className="flex items-center justify-between text-xs">
                                <span style={{color: 'var(--app-muted)'}}>Stockfish strength</span>
                                <span className="font-mono font-bold tabular-nums text-sm" style={{color: 'var(--app-primary)'}}>
                                  {setupElo} Elo
                                </span>
                              </div>
                              <input
                                type="range"
                                min={700}
                                max={2800}
                                step={25}
                                value={Math.max(700, Math.min(2800, setupElo))}
                                onChange={(e) => setSetupElo(Number(e.target.value))}
                                className="w-full"
                                style={{accentColor: 'var(--app-primary)'}}
                              />
                            </div>
                          )}
                        </div>
                      )}

                      {opponentType === 'human_online' && (
                        <div className="px-3 py-2.5 rounded-xl app-surface-subtle text-xs" style={{color: 'var(--app-muted)'}}>
                          Find online players or share a private game link in the lobby.
                        </div>
                      )}

                      {opponentType === 'pass_and_play' && (
                        <div className="px-3 py-2.5 rounded-xl app-surface-subtle space-y-2">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium" style={{color: 'var(--app-muted)'}}>
                              Board view
                            </span>
                            <span className="font-semibold">
                              {passAndPlayViewMode === 'tabletop'
                                ? 'Face-to-face'
                                : passAndPlayViewMode === 'auto_flip'
                                ? 'Auto-flip'
                                : 'Fixed'}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 p-1 rounded-xl app-surface gap-0.5">
                            {(
                              [
                                {id: 'tabletop', label: 'Face-to-face'},
                                {id: 'auto_flip', label: 'Auto-flip'},
                                {id: 'fixed', label: 'Fixed'},
                              ] as const
                            ).map((opt) => {
                              const active = passAndPlayViewMode === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => setPassAndPlayViewMode(opt.id)}
                                  className="min-h-[32px] px-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-all"
                                  style={
                                    active
                                      ? {
                                          backgroundColor: 'var(--app-primary-soft)',
                                          color: 'var(--app-primary)',
                                        }
                                      : {color: 'var(--app-muted)'}
                                  }
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                          <p className="text-[11px] leading-snug" style={{color: 'var(--app-muted)'}}>
                            {passAndPlayViewMode === 'tabletop'
                              ? 'Top player’s pieces & clock face straight toward the opposite side of the phone.'
                              : passAndPlayViewMode === 'auto_flip'
                              ? 'Full board rotates 180° after every move.'
                              : 'Keep one fixed orientation without rotating pieces.'}
                          </p>
                        </div>
                      )}

                      {/* Time control */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium" style={{color: 'var(--app-muted)'}}>
                            Time control
                          </span>
                          <button
                            type="button"
                            onClick={() => setCustomTcActive((v) => !v)}
                            className="font-semibold hover:underline whitespace-nowrap"
                            style={{color: 'var(--app-primary)'}}
                          >
                            {customTcActive ? 'Presets' : 'Custom'}
                          </button>
                        </div>

                        {customTcActive ? (
                          <div className="px-3 py-2.5 rounded-xl app-surface-subtle space-y-2.5">
                            <div className="flex items-center justify-between text-xs">
                              <span style={{color: 'var(--app-muted)'}}>Base minutes</span>
                              <span className="font-mono font-bold tabular-nums">
                                {effectiveSetupTc.baseSeconds / 60}m + {effectiveSetupTc.incrementSeconds}s
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <input
                                type="range"
                                min={0}
                                max={90}
                                value={customBaseMinutes}
                                onChange={(e) => setCustomBaseMinutes(Number(e.target.value))}
                                className="flex-1"
                                style={{accentColor: 'var(--app-primary)'}}
                              />
                              <input
                                type="number"
                                min={0}
                                max={180}
                                value={customBaseMinutes}
                                onChange={(e) => {
                                  const v = e.target.value;
                                  setCustomBaseMinutes(v === '' ? 0 : Math.max(0, Math.min(180, Math.floor(Number(v)) || 0)));
                                }}
                                aria-label="Custom base minutes"
                                className="w-14 px-2 py-1 rounded-lg text-xs font-mono text-center bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700"
                              />
                            </div>
                            <div className="flex items-center justify-between text-xs">
                              <span style={{color: 'var(--app-muted)'}}>Increment (sec)</span>
                              <span className="font-mono tabular-nums" style={{color: 'var(--app-muted)'}}>
                                +{customIncrementSeconds}s
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <input
                                type="range"
                                min={0}
                                max={60}
                                value={customIncrementSeconds}
                                onChange={(e) => setCustomIncrementSeconds(Number(e.target.value))}
                                className="flex-1"
                                style={{accentColor: 'var(--app-primary)'}}
                              />
                              <input
                                type="number"
                                min={0}
                                max={120}
                                value={customIncrementSeconds}
                                onChange={(e) => {
                                  const v = e.target.value;
                                  setCustomIncrementSeconds(v === '' ? 0 : Math.max(0, Math.min(120, Math.floor(Number(v)) || 0)));
                                }}
                                aria-label="Custom increment seconds"
                                className="w-14 px-2 py-1 rounded-lg text-xs font-mono text-center bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700"
                              />
                            </div>
                          </div>
                        ) : (
                          <div className="grid grid-cols-3 gap-1.5">
                            {QUICK_TCS.map((tc) => {
                              const active = setupTc.id === tc.id && !customTcActive;
                              return (
                                <button
                                  key={tc.id}
                                  type="button"
                                  onClick={() => {
                                    setSetupTc(tc);
                                    setCustomTcActive(false);
                                  }}
                                  className="min-h-[38px] px-2 rounded-xl text-xs font-semibold tabular-nums whitespace-nowrap border transition-colors"
                                  style={
                                    active
                                      ? {
                                          backgroundColor: 'var(--app-primary-soft)',
                                          borderColor: 'var(--app-primary-border)',
                                          color: 'var(--app-text)',
                                        }
                                      : {
                                          backgroundColor: 'var(--app-surface-subtle)',
                                          borderColor: 'transparent',
                                          color: 'var(--app-muted)',
                                        }
                                  }
                                >
                                  {tc.label}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Play as + Game rules (balanced full-width rows) */}
                      {opponentType !== 'pass_and_play' && (
                        <div className="space-y-3">
                          <div className="space-y-1.5">
                            <div className="text-xs font-medium" style={{color: 'var(--app-muted)'}}>
                              Play as
                            </div>
                            <div className="grid grid-cols-3 gap-1.5">
                              {([
                                {id: 'w' as const, label: 'White'},
                                {id: 'random' as const, label: 'Random'},
                                {id: 'b' as const, label: 'Black'},
                              ]).map((s) => {
                                const active = setupSide === s.id;
                                return (
                                  <button
                                    key={s.id}
                                    type="button"
                                    onClick={() => setSetupSide(s.id)}
                                    className="min-h-[40px] px-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap border transition-colors"
                                    style={
                                      active
                                        ? {
                                            backgroundColor: 'var(--app-primary-soft)',
                                            borderColor: 'var(--app-primary-border)',
                                            color: 'var(--app-text)',
                                          }
                                        : {
                                            backgroundColor: 'var(--app-surface-subtle)',
                                            borderColor: 'transparent',
                                            color: 'var(--app-muted)',
                                          }
                                    }
                                  >
                                    <span
                                      aria-hidden="true"
                                      className="w-3.5 h-3.5 rounded-full shrink-0 border"
                                      style={
                                        s.id === 'w'
                                          ? {
                                              backgroundColor: '#ffffff',
                                              borderColor: 'rgba(15, 23, 42, 0.28)',
                                            }
                                          : s.id === 'b'
                                          ? {
                                              backgroundColor: '#1e293b',
                                              borderColor: 'rgba(255, 255, 255, 0.28)',
                                            }
                                          : {
                                              background: 'linear-gradient(135deg, #ffffff 50%, #1e293b 50%)',
                                              borderColor: 'rgba(100, 116, 139, 0.4)',
                                            }
                                      }
                                    />
                                    <span>{s.label}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {opponentType === 'engine' && (
                            <div className="space-y-1.5">
                              <div className="text-xs font-medium" style={{color: 'var(--app-muted)'}}>
                                Rules
                              </div>
                              <div className="grid grid-cols-2 gap-1.5">
                                {([
                                  {id: true, label: 'Rated', desc: 'Updates Elo · Fair play'},
                                  {id: false, label: 'Casual', desc: 'Hints, coach & undo'},
                                ]).map((opt) => {
                                  const active = setupRated === opt.id;
                                  return (
                                    <button
                                      key={String(opt.id)}
                                      type="button"
                                      onClick={() => setSetupRated(opt.id)}
                                      className="px-3 py-2 rounded-xl text-left border transition-colors"
                                      style={
                                        active
                                          ? {
                                              backgroundColor: 'var(--app-primary-soft)',
                                              borderColor: 'var(--app-primary-border)',
                                              color: 'var(--app-text)',
                                            }
                                          : {
                                              backgroundColor: 'var(--app-surface-subtle)',
                                              borderColor: 'transparent',
                                              color: 'var(--app-muted)',
                                            }
                                      }
                                    >
                                      <div className="flex items-center justify-between gap-1.5">
                                        <span className="text-xs font-semibold">{opt.label}</span>
                                        {active && (
                                          <Check className="w-3.5 h-3.5 shrink-0" style={{color: 'var(--app-primary)'}} />
                                        )}
                                      </div>
                                      <div className="text-[11px] leading-snug mt-0.5 truncate opacity-80">
                                        {opt.desc}
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Single primary CTA + quiet secondary links */}
                      <div className="space-y-2.5 pt-1">
                        {opponentType === 'human_online' ? (
                          <button
                            type="button"
                            onClick={() => setLobbyModalOpen(true)}
                            className="w-full min-h-[46px] rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 app-primary-btn"
                          >
                            <Users className="w-4 h-4" />
                            <span>Open online lobby</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => startNewGame()}
                            className="w-full min-h-[46px] rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 app-primary-btn"
                          >
                            <Play className="w-4 h-4" />
                            <span>
                              {opponentType === 'pass_and_play'
                                ? playPositionMode === 'openings' && (selectedOpening || playOpeningMoves.length > 0)
                                  ? 'Start opening game'
                                  : playPositionMode === 'endgames' && selectedEndgame
                                  ? 'Start endgame'
                                  : playPositionMode === 'custom' && customPlayFen
                                  ? 'Start custom position'
                                  : 'Start 2-player game'
                                : playPositionMode === 'openings' && (selectedOpening || playOpeningMoves.length > 0)
                                ? 'Play from opening'
                                : playPositionMode === 'endgames' && selectedEndgame
                                ? 'Play endgame'
                                : playPositionMode === 'custom' && customPlayFen
                                ? 'Play custom position'
                                : 'Play'}
                            </span>
                          </button>
                        )}
                        <div className="flex items-center justify-center gap-2.5 text-xs" style={{color: 'var(--app-muted)'}}>
                          <button
                            type="button"
                            onClick={() => openFreeAnalysis()}
                            className="hover:underline whitespace-nowrap"
                          >
                            Analysis board
                          </button>
                          <span aria-hidden="true">·</span>
                          <button
                            type="button"
                            onClick={() => setImportOpen(true)}
                            className="hover:underline whitespace-nowrap"
                          >
                            Import PGN
                          </button>
                          <span aria-hidden="true">·</span>
                          <button
                            type="button"
                            onClick={() => setQuickStartOpen(true)}
                            className="hover:underline whitespace-nowrap"
                          >
                            Quick match
                          </button>
                        </div>
                      </div>

                      {/* Progressive disclosure: Starting position (Openings, Endgames, Custom FEN) */}
                      {opponentType !== 'human_online' && (
                        <div className="pt-3 border-t space-y-2.5" style={{borderColor: 'var(--app-border-subtle)'}}>
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setShowStartPosPicker((v) => !v)}
                              aria-expanded={showStartPosPicker || playPositionMode !== 'standard'}
                              className="flex items-center gap-1.5 text-xs font-medium hover:opacity-80"
                              style={{color: 'var(--app-muted)'}}
                            >
                              <span>Starting position</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold" style={{color: 'var(--app-text)'}}>
                                {playPositionMode === 'standard'
                                  ? 'Standard'
                                  : playPositionMode === 'openings'
                                  ? selectedOpening?.name ?? 'Opening'
                                  : playPositionMode === 'endgames'
                                  ? selectedEndgame?.name ?? 'Endgame'
                                  : 'Custom FEN'}
                              </span>
                              <ChevronDown
                                className={`w-3.5 h-3.5 transition-transform ${
                                  showStartPosPicker || playPositionMode !== 'standard' ? 'rotate-180' : ''
                                }`}
                              />
                            </button>
                            {playPositionMode !== 'standard' && (
                              <button
                                type="button"
                                onClick={() => {
                                  handleResetLoadedPosition('standard');
                                  setShowStartPosPicker(false);
                                }}
                                className="text-[11px] font-semibold hover:underline whitespace-nowrap"
                                style={{color: 'var(--app-primary)'}}
                              >
                                Reset
                              </button>
                            )}
                          </div>

                          {(showStartPosPicker || playPositionMode !== 'standard') && (
                            <>
                              <div className="grid grid-cols-4 gap-1 p-1 rounded-xl app-surface-subtle">
                                {[
                                  {id: 'standard' as const, label: 'Standard'},
                                  {id: 'openings' as const, label: 'Openings'},
                                  {id: 'endgames' as const, label: 'Endgames'},
                                  {id: 'custom' as const, label: 'Custom'},
                                ].map((opt) => {
                                  const active = playPositionMode === opt.id;
                                  return (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      onClick={() => {
                                        if (opt.id === 'standard') {
                                          handleResetLoadedPosition('standard');
                                        } else if (opt.id === 'openings') {
                                          if (playPositionMode !== 'openings') {
                                            handleResetLoadedPosition('openings');
                                          }
                                        } else if (opt.id === 'endgames') {
                                          setPlayPositionMode('endgames');
                                        } else {
                                          setPlayPositionMode('custom');
                                          if (!customFenInput && currentFen !== START_FEN) {
                                            setCustomFenInput(currentFen);
                                          }
                                        }
                                      }}
                                      className="min-h-[32px] px-1 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap"
                                      style={
                                        active
                                          ? {
                                              backgroundColor: 'var(--app-primary-soft)',
                                              borderColor: 'var(--app-primary-border)',
                                              color: 'var(--app-text)',
                                            }
                                          : {borderColor: 'transparent', color: 'var(--app-muted)'}
                                      }
                                    >
                                      {opt.label}
                                    </button>
                                  );
                                })}
                              </div>

                              {playPositionMode === 'openings' && (
                                <div className="p-2.5 rounded-xl app-surface-subtle">
                                  <Suspense fallback={<PanelSuspenseFallback />}>
                                  <PracticePanel
                                    embeddedInPlay={true}
                                    subTab="openings"
                                    defaultOpponentElo={settings.engineElo}
                                    isStartPosition={initialFen === START_FEN}
                                    moves={moves}
                                    currentPly={currentPly}
                                    selectedOpening={selectedOpening}
                                    selectedEndgame={selectedEndgame}
                                    onSelectOpening={handleSelectOpening}
                                    onSelectEndgame={handleSelectEndgame}
                                    onSelectPly={(ply) => {
                                      jumpToMainPly(ply);
                                      setPlayOpeningMoves(moves.slice(0, ply));
                                    }}
                                    onPlayExplorerSan={(san) => {
                                      const g = new Chess(currentFen);
                                      try {
                                        const mv = g.move(san);
                                        if (mv) {
                                          const beforeFen = currentFen;
                                          if (commitMove(mv.from, mv.to, mv.promotion, false)) {
                                            const added: AnalyzedMove = {
                                              ply: currentPly + 1,
                                              san: mv.san,
                                              uci: `${mv.from}${mv.to}${mv.promotion ?? ''}`,
                                              from: mv.from,
                                              to: mv.to,
                                              color: mv.color,
                                              fenBefore: beforeFen,
                                              fenAfter: g.fen(),
                                            };
                                            setPlayOpeningMoves([...moves.slice(0, currentPly), added]);
                                          }
                                        }
                                      } catch {
                                        // ignore
                                      }
                                    }}
                                    onResetPracticeBoard={() => handleResetLoadedPosition('openings')}
                                    onPlayCurrentPosition={(side, elo, rated) =>
                                      startNewGame({
                                        fen: initialFen === START_FEN ? START_FEN : currentFen,
                                        moves: initialFen === START_FEN ? moves.slice(0, currentPly) : undefined,
                                        side,
                                        elo,
                                        rated,
                                        title: gameTitle,
                                      })
                                    }
                                    onAnalyzeCurrentPosition={() => setActiveTab('analyze')}
                                    savedGames={savedGames}
                                    onDrillStatusChange={setRepertoireDrill}
                                    onLoadPersonalLine={handleSelectPersonalRepertoireLine}
                                  />
                                  </Suspense>
                                </div>
                              )}

                              {playPositionMode === 'endgames' && (
                                <div className="p-2.5 rounded-xl app-surface-subtle">
                                  <Suspense fallback={<PanelSuspenseFallback />}>
                                  <PracticePanel
                                    embeddedInPlay={true}
                                    subTab="endgames"
                                    defaultOpponentElo={settings.engineElo}
                                    isStartPosition={initialFen === START_FEN}
                                    moves={moves}
                                    currentPly={currentPly}
                                    selectedOpening={selectedOpening}
                                    selectedEndgame={selectedEndgame}
                                    onSelectOpening={handleSelectOpening}
                                    onSelectEndgame={handleSelectEndgame}
                                    onSelectPly={jumpToMainPly}
                                    onPlayExplorerSan={() => {}}
                                    onResetPracticeBoard={() => handleResetLoadedPosition('endgames')}
                                    onPlayCurrentPosition={(side, elo, rated) =>
                                      startNewGame({fen: currentFen, side, elo, rated, title: gameTitle})
                                    }
                                    onAnalyzeCurrentPosition={() => setActiveTab('analyze')}
                                    savedGames={savedGames}
                                    currentBoardFen={currentFen}
                                    disableTablebase={isMultiplayerGame}
                                    onStartEndgameConversionDrill={(eg) => {
                                      handleSelectEndgame(eg);
                                      startNewGame({
                                        fen: eg.fen,
                                        side: eg.playerSide,
                                        elo: eg.recommendedElo,
                                        rated: false,
                                        title: `Conversion: ${eg.name}`,
                                      });
                                    }}
                                  />
                                  </Suspense>
                                </div>
                              )}

                              {playPositionMode === 'custom' && (
                                <div className="p-2.5 rounded-xl app-surface-subtle space-y-2">
                                  <div className="flex gap-1.5">
                                    <input
                                      type="text"
                                      value={customFenInput}
                                      onChange={(e) => {
                                        setCustomFenInput(e.target.value);
                                        if (customFenError) setCustomFenError(null);
                                      }}
                                      placeholder="Paste FEN position…"
                                      className="flex-1 min-w-0 min-h-[36px] px-2.5 rounded-lg font-mono text-[11px] app-input"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleApplyCustomPlayFen(customFenInput)}
                                      className="min-h-[36px] px-3 rounded-lg text-xs font-semibold app-card hover:opacity-85 shrink-0"
                                    >
                                      Load
                                    </button>
                                  </div>
                                  {customFenError && (
                                    <p className="text-[11px] text-rose-500 font-medium">{customFenError}</p>
                                  )}
                                  {customPlayFen && (
                                    <div className="flex items-center justify-between gap-2 text-[11px] px-1">
                                      <span className="truncate" style={{color: 'var(--app-muted)'}}>
                                        Custom FEN loaded on board
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => openFreeAnalysis(customPlayFen, 'Custom position')}
                                        className="font-semibold hover:underline shrink-0"
                                        style={{color: 'var(--app-primary)'}}
                                      >
                                        Analyze
                                      </button>
                                    </div>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setBoardEditorReturnToPlay(true);
                                      setMobileSheetOpen(false);
                                      setActiveTab('more');
                                      setMoreTool('editor');
                                    }}
                                    className="w-full min-h-[36px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 app-card hover:opacity-85"
                                  >
                                    <Grid3X3 className="w-3.5 h-3.5" style={{color: 'var(--app-primary)'}} />
                                    <span>Open visual board editor</span>
                                  </button>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-col flex-1 min-h-0 gap-3">
                      {/* 2-row active match header (no title truncation) */}
                      <div className="space-y-2.5 pb-3 border-b shrink-0" style={{borderColor: 'var(--app-border-subtle)'}}>
                        <div className="min-w-0">
                          <div className="text-sm font-bold leading-snug">{gameTitle}</div>
                          <div className="text-xs flex items-center gap-1.5 mt-0.5" style={{color: 'var(--app-muted)'}}>
                            {isFairPlayActive && (
                              <Shield className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                            )}
                            <span className="truncate">
                              {isFairPlayActive
                                ? isMultiplayerGame
                                  ? multiplayerRoom?.status === 'waiting'
                                    ? `Waiting for opponent · ${multiplayerRoomId}`
                                    : `Fair play · Room ${multiplayerRoomId}`
                                  : isPassAndPlayGame
                                  ? 'Fair play · 2-Player'
                                  : 'Fair play · Rated'
                                : opponentType === 'pass_and_play'
                                ? 'Local 2-Player'
                                : currentOpening?.name || 'Casual game'}
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-1.5">
                          {(!isMultiplayerGame || multiplayerRoom?.status === 'active') && !gameOverText ? (
                            <button
                              type="button"
                              onClick={() => void handleOfferDraw()}
                              disabled={drawOfferBusy}
                              className="min-h-[36px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 app-surface-subtle hover:opacity-85 disabled:opacity-50"
                              title={
                                isMultiplayerGame && multiplayerRoom?.drawOfferBy === myMultiplayerSide
                                  ? 'Cancel draw offer'
                                  : 'Offer draw'
                              }
                            >
                              <Handshake className="w-3.5 h-3.5" />
                              <span>
                                {isMultiplayerGame && multiplayerRoom?.drawOfferBy === myMultiplayerSide
                                  ? 'Cancel draw'
                                  : drawOfferBusy
                                  ? 'Checking…'
                                  : 'Offer draw'}
                              </span>
                            </button>
                          ) : (
                            <div />
                          )}

                          <button
                            type="button"
                            onClick={handleResignOrAbort}
                            className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                              resignConfirming
                                ? 'bg-rose-600 text-white'
                                : 'app-surface-subtle text-rose-500 hover:opacity-85'
                            }`}
                          >
                            <Flag className="w-3.5 h-3.5" />
                            <span>
                              {isMultiplayerGame && (multiplayerRoom?.status === 'waiting' || moves.length === 0)
                                ? 'Abort'
                                : resignConfirming
                                ? 'Confirm resign'
                                : 'Resign'}
                            </span>
                          </button>
                        </div>

                        {isPassAndPlayGame && !gameOverText && (
                          <div className="grid grid-cols-3 p-1 rounded-xl app-surface-subtle gap-0.5">
                            {(
                              [
                                {id: 'tabletop', label: 'Face-to-face'},
                                {id: 'auto_flip', label: 'Auto-flip'},
                                {id: 'fixed', label: 'Fixed'},
                              ] as const
                            ).map((opt) => {
                              const active = passAndPlayViewMode === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => {
                                    setPassAndPlayViewMode(opt.id);
                                    if (opt.id === 'auto_flip') {
                                      setOrientation(currentChess.turn());
                                    }
                                  }}
                                  className="min-h-[30px] px-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-all"
                                  style={
                                    active
                                      ? {backgroundColor: 'var(--app-surface)', color: 'var(--app-text)', boxShadow: '0 1px 2px rgba(0,0,0,0.08)'}
                                      : {color: 'var(--app-muted)'}
                                  }
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Incoming draw offer prompt */}
                      {isMultiplayerGame &&
                        multiplayerRoomId &&
                        multiplayerRoom?.status === 'active' &&
                        multiplayerRoom.drawOfferBy &&
                        multiplayerRoom.drawOfferBy !== myMultiplayerSide && (
                          <div className="p-2.5 rounded-xl bg-amber-500/12 border border-amber-500/30 flex items-center justify-between gap-2 text-xs shrink-0">
                            <span className="font-semibold">Opponent offered a draw</span>
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => void acceptDrawInRoom(multiplayerRoomId)}
                                className="px-2.5 py-1 rounded-lg app-primary-btn font-semibold"
                              >
                                Accept
                              </button>
                              <button
                                type="button"
                                onClick={() => void offerDrawInRoom(multiplayerRoomId, '')}
                                className="px-2.5 py-1 rounded-lg app-surface-subtle font-semibold"
                              >
                                Decline
                              </button>
                            </div>
                          </div>
                        )}

                      {/* Rematch button after multiplayer completion */}
                      {gameOverText && multiplayerRoom && (
                        <button
                          type="button"
                          onClick={() => void handleRematchRoom()}
                          disabled={rematchBusy}
                          className="w-full min-h-[38px] rounded-xl app-primary-btn text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 shrink-0"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>
                            {multiplayerRoom.rematchRoomId ? 'Join rematch' : 'Offer rematch'}
                          </span>
                        </button>
                      )}

                      {moveRows.length === 0 ? (
                        <div className="py-10 text-center text-xs" style={{color: 'var(--app-muted)'}}>
                          {isMultiplayerGame && multiplayerRoom?.status === 'waiting'
                            ? 'Waiting for opponent to join…'
                            : 'Make your first move on the board.'}
                        </div>
                      ) : (
                        <div
                          className="flex-1 min-h-0 overflow-y-auto thin-scroll divide-y"
                          style={{borderColor: 'var(--app-border-subtle)'}}
                        >
                          {moveRows.map((r) => (
                            <div key={r.num} className="grid grid-cols-[2rem_1fr_1fr] gap-1 py-1 text-xs font-mono">
                              <span className="opacity-45 tabular-nums py-1">{r.num}.</span>
                              <button
                                type="button"
                                onClick={() => r.white && jumpToMainPly(r.white.ply)}
                                className="text-left px-2 py-1 rounded-lg truncate"
                                style={
                                  r.white && currentPly === r.white.ply
                                    ? {backgroundColor: 'var(--app-primary-soft)', color: 'var(--app-primary)', fontWeight: 700}
                                    : undefined
                                }
                              >
                                {r.white?.san}
                              </button>
                              <button
                                type="button"
                                onClick={() => r.black && jumpToMainPly(r.black.ply)}
                                className="text-left px-2 py-1 rounded-lg truncate"
                                style={
                                  r.black && currentPly === r.black.ply
                                    ? {backgroundColor: 'var(--app-primary-soft)', color: 'var(--app-primary)', fontWeight: 700}
                                    : undefined
                                }
                              >
                                {r.black?.san}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              {activeTab === 'analyze' && (() => {
                const rawReviewMode = settings.reviewViewMode ?? 'auto';
                const reviewMode: 'simple' | 'advanced' =
                  rawReviewMode === 'auto'
                    ? playerRating.rating < 1200
                      ? 'simple'
                      : 'advanced'
                    : rawReviewMode;
                const isSimpleReview = !isFairPlayActive && reviewMode === 'simple';
                const currentMoveObj = activeDisplayedMove;
                const simpleReport =
                  currentMoveObj && currentMoveObj.classification
                    ? buildMoveCoachReport(currentMoveObj, engineLines)
                    : null;
                const bestSanSimple =
                  currentMoveObj?.bestMoveSan || engineLines[0]?.pvSan?.[0] || null;
                const activeSub =
                  isFairPlayActive
                    ? 'moves'
                    : isSimpleReview && analyzeSub === 'lines'
                    ? 'moves'
                    : analyzeSub;
                const tabs = isFairPlayActive
                  ? (['moves'] as const)
                  : isSimpleReview
                  ? (['moves', 'review'] as const)
                  : (['lines', 'moves', 'review'] as const);

                return (
                <div className="space-y-3">
                  {/* Auto | Simple | Advanced view toggle */}
                  {!isFairPlayActive && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold app-muted">
                        View{rawReviewMode === 'auto' ? ` (${reviewMode})` : ''}
                      </span>
                      <div className="p-0.5 rounded-xl app-surface-subtle flex items-center gap-0.5">
                        {(['auto', 'simple', 'advanced'] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() =>
                              setSettings((prev) => ({...prev, reviewViewMode: m}))
                            }
                            className="min-h-[26px] px-2.5 rounded-lg text-[11px] font-semibold capitalize transition-all"
                            style={
                              rawReviewMode === m
                                ? {
                                    backgroundColor: 'var(--app-primary)',
                                    color: 'var(--app-primary-ink)',
                                  }
                                : {color: 'var(--app-muted)'}
                            }
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Simple plain-English move card (hides eval graph & multi-PV jargon) */}
                  {isSimpleReview && (
                    <div className="rounded-2xl p-3 app-surface-subtle border app-border-subtle space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="text-[11px] font-semibold"
                          style={{color: 'var(--app-primary)'}}
                        >
                          Plain-English Coach
                        </span>
                        {currentMoveObj && (
                          <span className="font-mono text-xs font-bold">
                            {currentMoveObj.san}
                          </span>
                        )}
                      </div>
                      {simpleReport ? (
                        <div className="space-y-1.5 text-xs leading-relaxed">
                          <p>{simpleReport.summary}</p>
                          {bestSanSimple &&
                            currentMoveObj?.classification &&
                            ['inaccuracy', 'mistake', 'blunder', 'miss'].includes(
                              currentMoveObj.classification
                            ) && (
                              <div className="flex items-center justify-between gap-2 pt-1 text-[11px]">
                                <span>
                                  Better move:{' '}
                                  <span
                                    className="font-mono font-bold"
                                    style={{color: '#10b981'}}
                                  >
                                    {bestSanSimple}
                                  </span>
                                </span>
                                {allMistakePuzzles.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPuzzleMode('mistakes');
                                      setPuzzleIndex(0);
                                      setActiveTab('puzzles');
                                    }}
                                    className="font-semibold hover:underline"
                                    style={{color: 'var(--app-primary)'}}
                                  >
                                    Practice mistakes →
                                  </button>
                                )}
                              </div>
                            )}
                        </div>
                      ) : (
                        <p className="text-xs app-muted">
                          {moves.length === 0
                            ? 'Play a move or load a game to get plain-English feedback.'
                            : 'Tap Review below to see a simple summary of every move without engine jargon.'}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Live elevated position graph above lines (Advanced mode only) */}
                  {!isFairPlayActive && !isSimpleReview && moves.length > 0 && moves.some((m) => m.evalAfter) && (
                    <div className="rounded-2xl p-2.5 app-surface-subtle">
                      <EvalChart
                        moves={moves}
                        currentPly={currentPly}
                        onSelectPly={(p) => {
                          jumpToMainPly(p);
                        }}
                      />
                    </div>
                  )}

                  {/* Sub-tabs */}
                  <div className={`grid ${tabs.length === 1 ? 'grid-cols-1' : tabs.length === 2 ? 'grid-cols-2' : 'grid-cols-3'} gap-1 p-1 rounded-2xl app-surface-subtle`}>
                    {tabs.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setAnalyzeSub(t)}
                        className="min-h-[34px] rounded-xl text-xs font-semibold capitalize"
                        style={
                          activeSub === t
                            ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                            : {color: 'var(--app-muted)'}
                        }
                      >
                        {isFairPlayActive ? 'Fair Play · Game Moves' : t}
                      </button>
                    ))}
                  </div>

                  {!isFairPlayActive && !isSimpleReview && activeSub === 'lines' && (
                    <div className="space-y-1.5">
                      {engineLines.length === 0 ? (
                        <div className="py-6 text-center text-xs" style={{color: 'var(--app-muted)'}}>
                          {engineStatus.detail || 'Evaluating position…'}
                        </div>
                      ) : (
                        engineLines.map((line, idx) => (
                          <div
                            key={line.multipv}
                            role="button"
                            tabIndex={0}
                            onClick={() => setSelectedLineIdx(idx)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') setSelectedLineIdx(idx);
                            }}
                            className="p-2.5 rounded-2xl cursor-pointer transition-colors"
                            style={{
                              backgroundColor:
                                idx === safeLineIdx ? 'var(--app-primary-soft)' : 'var(--app-surface-subtle)',
                              border:
                                idx === safeLineIdx
                                  ? '1px solid var(--app-primary-border)'
                                  : '1px solid transparent',
                            }}
                          >
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-xs font-bold tabular-nums" style={{color: 'var(--app-primary)'}}>
                                  {formatEval(line.score)}
                                </span>
                                <span className="text-[11px] tabular-nums" style={{color: 'var(--app-muted)'}}>
                                  d{line.depth}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleLoadEngineLine(line, idx === 0 ? 'Best line' : `Line #${idx + 1}`);
                                  setMobileSheetOpen(false);
                                }}
                                className="text-[11px] font-semibold hover:underline"
                                style={{color: 'var(--app-primary)'}}
                              >
                                Load
                              </button>
                            </div>
                            <p className="font-mono text-[11.5px] opacity-85 line-clamp-2">
                              {line.pvSan.slice(0, 10).join(' ')}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {(activeSub === 'moves' || isFairPlayActive) && (
                    <div className="space-y-2">
                      {!isFairPlayActive && moves.length > 0 && (() => {
                        const curStudy =
                          studies.find(
                            (s) =>
                              s.id === activeStudyId ||
                              (activeSavedGameIdRef.current &&
                                s.sourceGameId === activeSavedGameIdRef.current)
                          ) ?? null;
                        const plyNote = curStudy?.notesByPly[currentPly];
                        const plyBranches = curStudy?.branches.filter(
                          (b) => b.anchorPly === currentPly
                        ) ?? [];
                        return (
                          <div className="p-2 rounded-2xl app-surface-subtle space-y-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={handleSaveCurrentStudy}
                                className="min-h-[28px] px-2.5 rounded-lg app-card text-[11px] font-semibold inline-flex items-center gap-1 hover:opacity-85"
                              >
                                <BookOpen className="w-3 h-3" style={{color: 'var(--app-primary)'}} />
                                <span>{curStudy ? 'Update Study' : 'Save Study'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setStudyNoteDraft(plyNote ?? '');
                                  setStudyNoteOpen((v) => !v);
                                }}
                                className="min-h-[28px] px-2.5 rounded-lg app-card text-[11px] font-semibold inline-flex items-center gap-1 hover:opacity-85"
                              >
                                <PenLine className="w-3 h-3" style={{color: 'var(--app-primary)'}} />
                                <span>{plyNote ? 'Edit Note' : '+ Note'}</span>
                              </button>
                              {isInVariation && variation && (
                                <button
                                  type="button"
                                  onClick={handleSaveCurrentVariationBranch}
                                  className="min-h-[28px] px-2.5 rounded-lg app-primary-btn text-[11px] font-semibold inline-flex items-center gap-1"
                                >
                                  <GitBranch className="w-3 h-3" />
                                  <span>Save Branch</span>
                                </button>
                              )}
                              {curStudy && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const pgn = studyToAnnotatedPgn(curStudy);
                                    void navigator.clipboard?.writeText(pgn).then(() => {
                                      setStudyCopiedFeedback(true);
                                      window.setTimeout(() => setStudyCopiedFeedback(false), 1800);
                                    });
                                  }}
                                  className="min-h-[28px] px-2 rounded-lg app-card text-[11px] font-semibold inline-flex items-center gap-1 ml-auto hover:opacity-85"
                                  title="Copy annotated PGN (with notes & variations)"
                                >
                                  <Copy className="w-3 h-3" />
                                  <span>{studyCopiedFeedback ? 'Copied' : 'PGN'}</span>
                                </button>
                              )}
                            </div>

                            {studyNoteOpen && (
                              <div className="flex gap-1.5 pt-0.5">
                                <input
                                  type="text"
                                  value={studyNoteDraft}
                                  onChange={(e) => setStudyNoteDraft(e.target.value)}
                                  placeholder={`Note for ply ${currentPly}…`}
                                  className="flex-1 min-w-0 min-h-[30px] px-2.5 rounded-lg app-input text-xs"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSaveStudyNoteAtPly(studyNoteDraft)}
                                  className="min-h-[30px] px-2.5 rounded-lg app-primary-btn text-[11px] font-semibold"
                                >
                                  Save
                                </button>
                              </div>
                            )}

                            {plyNote && !studyNoteOpen && (
                              <div className="text-[11px] leading-snug px-2 py-1 rounded-lg app-card">
                                <span className="font-semibold" style={{color: 'var(--app-primary)'}}>
                                  Note:{' '}
                                </span>
                                {plyNote}
                              </div>
                            )}

                            {plyBranches.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {plyBranches.map((br) => (
                                  <button
                                    key={br.id}
                                    type="button"
                                    onClick={() => handleLoadStudyBranch(br)}
                                    className="px-2 py-0.5 rounded-lg app-card text-[10.5px] font-mono inline-flex items-center gap-1 hover:opacity-85"
                                  >
                                    <GitBranch className="w-3 h-3 opacity-70" />
                                    <span>{br.movesSan.slice(0, 4).join(' ')}</span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      <div className="space-y-0.5">
                        {moveRows.length === 0 ? (
                          <div className="py-6 text-center text-xs" style={{color: 'var(--app-muted)'}}>
                            Make moves on the board to begin analyzing.
                          </div>
                        ) : (
                          moveRows.map((r) => (
                            <div key={r.num} className="grid grid-cols-[2rem_1fr_1fr] gap-1 text-xs font-mono">
                              <span className="opacity-45 tabular-nums py-1.5">{r.num}.</span>
                              {r.white ? (
                                <button
                                  type="button"
                                  onClick={() => jumpToMainPly(r.white!.ply)}
                                  className="px-2 py-1.5 rounded-lg flex items-center justify-between gap-1 text-left"
                                  style={
                                    currentPly === r.white.ply
                                      ? {backgroundColor: 'var(--app-primary-soft)', color: 'var(--app-primary)', fontWeight: 700}
                                      : undefined
                                  }
                                >
                                  <span>{r.white.san}</span>
                                  {r.white.classification && (
                                    <ClassificationBadge classification={r.white.classification} size="sm" />
                                  )}
                                </button>
                              ) : <div />}
                              {r.black ? (
                                <button
                                  type="button"
                                  onClick={() => jumpToMainPly(r.black!.ply)}
                                  className="px-2 py-1.5 rounded-lg flex items-center justify-between gap-1 text-left"
                                  style={
                                    currentPly === r.black.ply
                                      ? {backgroundColor: 'var(--app-primary-soft)', color: 'var(--app-primary)', fontWeight: 700}
                                      : undefined
                                  }
                                >
                                  <span>{r.black.san}</span>
                                  {r.black.classification && (
                                    <ClassificationBadge classification={r.black.classification} size="sm" />
                                  )}
                                </button>
                              ) : <div />}
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}

                  {!isFairPlayActive && activeSub === 'review' && (
                    <div className="space-y-3">
                      {reviewing ? (
                        <div className="space-y-2 py-2">
                          <div className="flex justify-between text-xs">
                            <span>Reviewing moves…</span>
                            <span className="font-mono tabular-nums">
                              {reviewProgress.done}/{reviewProgress.total}
                            </span>
                          </div>
                          <div className="h-2 rounded-full overflow-hidden app-surface-subtle">
                            <div
                              className="h-full transition-all"
                              style={{
                                backgroundColor: 'var(--app-primary)',
                                width: `${reviewProgress.total ? (reviewProgress.done / reviewProgress.total) * 100 : 0}%`,
                              }}
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              cancelReviewRef.current = true;
                            }}
                            className="text-xs font-semibold text-rose-500"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={handleRunReview}
                          disabled={moves.length === 0}
                          className="w-full min-h-[42px] rounded-2xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 app-primary-btn disabled:opacity-40"
                        >
                          <Sparkles className="w-4 h-4" />
                          <span>{reviewSummary ? 'Re-run Game Review' : 'Run Game Review'}</span>
                        </button>
                      )}

                      {reviewSummary && (
                        <div className="space-y-3">
                          <div className="grid grid-cols-2 gap-2">
                            <div className="p-3 rounded-2xl app-surface-subtle">
                              {!isGenericPlayerLabel(whiteLabel) ? (
                                <button
                                  type="button"
                                  onClick={() => handleOpenPlayerByName(whiteLabel)}
                                  className="text-[11px] truncate block max-w-full text-left hover:underline"
                                  style={{color: 'var(--app-primary)'}}
                                  title={`Open ${whiteLabel} profile`}
                                >
                                  {whiteLabel}
                                </button>
                              ) : (
                                <div className="text-[11px] truncate" style={{color: 'var(--app-muted)'}}>{whiteLabel}</div>
                              )}
                              <div className="font-mono text-2xl font-bold tabular-nums">
                                {reviewSummary.whiteAccuracy.toFixed(1)}%
                              </div>
                            </div>
                            <div className="p-3 rounded-2xl app-surface-subtle">
                              {!isGenericPlayerLabel(blackLabel) ? (
                                <button
                                  type="button"
                                  onClick={() => handleOpenPlayerByName(blackLabel)}
                                  className="text-[11px] truncate block max-w-full text-left hover:underline"
                                  style={{color: 'var(--app-primary)'}}
                                  title={`Open ${blackLabel} profile`}
                                >
                                  {blackLabel}
                                </button>
                              ) : (
                                <div className="text-[11px] truncate" style={{color: 'var(--app-muted)'}}>{blackLabel}</div>
                              )}
                              <div className="font-mono text-2xl font-bold tabular-nums">
                                {reviewSummary.blackAccuracy.toFixed(1)}%
                              </div>
                            </div>
                          </div>
                          <div className="space-y-1">
                            {(['brilliant', 'great', 'best', 'inaccuracy', 'mistake', 'blunder'] as const).map((cls) => {
                              const meta = CLASSIFICATION_META[cls];
                              const w = reviewSummary.whiteCounts[cls] ?? 0;
                              const b = reviewSummary.blackCounts[cls] ?? 0;
                              if (w === 0 && b === 0 && (cls === 'brilliant' || cls === 'great')) return null;
                              return (
                                <div key={cls} className="flex items-center justify-between text-xs py-1 px-2 rounded-lg">
                                  <div className="flex items-center gap-2">
                                    <ClassificationBadge classification={cls} size="sm" />
                                    <span>{meta.label}</span>
                                  </div>
                                  <div className="flex gap-5 font-mono font-semibold tabular-nums">
                                    <span className="w-5 text-right">{w}</span>
                                    <span className="w-5 text-right">{b}</span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                          {allMistakePuzzles.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setPuzzleMode('mistakes');
                                setPuzzleIndex(0);
                                setActiveTab('puzzles');
                              }}
                              className="w-full min-h-[38px] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 border border-amber-500/30 transition-colors"
                            >
                              <Puzzle className="w-3.5 h-3.5" />
                              <span>Practice {allMistakePuzzles.length} mistake{allMistakePuzzles.length === 1 ? '' : 's'}</span>
                            </button>
                          )}

                          <div className="pt-1 border-t space-y-2" style={{borderColor: 'var(--app-border-subtle)'}}>
                            <button
                              type="button"
                              onClick={() => {
                                setReviewJournalOpen((v) => !v);
                                setReviewJournalSaved(false);
                              }}
                              className="w-full min-h-[34px] rounded-xl app-surface-subtle text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-90"
                            >
                              <PenLine className="w-3.5 h-3.5" style={{color: 'var(--app-primary)'}} />
                              <span>
                                {reviewJournalSaved
                                  ? 'Saved to Performance Journal'
                                  : reviewJournalOpen
                                  ? 'Close Reflection'
                                  : 'Log Post-Game Reflection'}
                              </span>
                            </button>

                            {reviewJournalOpen && (
                              <div className="p-2.5 rounded-2xl app-surface-subtle space-y-2">
                                <div className="flex flex-wrap gap-1">
                                  {(['confident', 'steady', 'rushed', 'tired'] as const).map((m) => (
                                    <button
                                      key={m}
                                      type="button"
                                      onClick={() => setReviewJournalMood(m)}
                                      className="px-2 py-0.5 rounded-lg text-[10.5px] font-semibold"
                                      style={
                                        reviewJournalMood === m
                                          ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                                          : {backgroundColor: 'var(--app-surface)', color: 'var(--app-muted)'}
                                      }
                                    >
                                      {JOURNAL_MOOD_META[m].label}
                                    </button>
                                  ))}
                                </div>
                                <div className="flex gap-1.5">
                                  <input
                                    type="text"
                                    value={reviewJournalLesson}
                                    onChange={(e) => setReviewJournalLesson(e.target.value)}
                                    placeholder="Key takeaway from this game…"
                                    className="flex-1 min-w-0 min-h-[32px] px-2.5 rounded-xl app-input text-xs"
                                  />
                                  <button
                                    type="button"
                                    disabled={!reviewJournalLesson.trim()}
                                    onClick={() => {
                                      if (!reviewJournalLesson.trim()) return;
                                      upsertJournalEntry({
                                        gameId: activeSavedGameIdRef.current || undefined,
                                        gameTitle: `${whiteLabel} vs ${blackLabel}`,
                                        playerColor: orientation,
                                        openingName: currentOpening?.name,
                                        mood: reviewJournalMood,
                                        focusTags: [
                                          reviewJournalMood === 'rushed' ? 'time-trouble' : 'calculation',
                                        ],
                                        keyLesson: reviewJournalLesson,
                                      });
                                      setReviewJournalLesson('');
                                      setReviewJournalOpen(false);
                                      setReviewJournalSaved(true);
                                    }}
                                    className="min-h-[32px] px-3 rounded-xl app-primary-btn text-xs font-semibold disabled:opacity-45"
                                  >
                                    Save
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
                );
              })()}

              {activeTab === 'puzzles' && (
                <Suspense fallback={<PanelSuspenseFallback />}>
                <PuzzlesTab
                  embedded={true}
                  puzzle={activePuzzle}
                  status={puzzleStatus}
                  stats={puzzleStats}
                  loadingDaily={loadingDailyPuzzle}
                  isOnline={isOnline}
                  totalPuzzleCount={activePuzzlePool.length}
                  cachedOnlineCount={cachedPuzzles.length}
                  hintLevel={puzzleHintLevel}
                  hintText={
                    puzzleHintLevel === 1
                      ? `Move the piece on ${activePuzzle.solutionUci[puzzleStep]?.slice(0, 2) ?? ''}.`
                      : puzzleHintLevel === 2
                      ? `Play ${activePuzzle.solutionUci[puzzleStep] ?? ''}.`
                      : undefined
                  }
                  autoExplanation={initialPuzzleState.autoExplanation}
                  solutionSanPreview={initialPuzzleState.solutionSanPreview}
                  currentStepNumber={Math.floor(puzzleStep / 2) + 1}
                  totalSteps={Math.ceil(activePuzzle.solutionUci.length / 2)}
                  turnColor={initialPuzzleState.turnColor}
                  puzzleMode={puzzleMode}
                  onPuzzleModeChange={(mode) => {
                    setPuzzleMode(mode);
                    setPuzzleIndex(0);
                  }}
                  mistakeCount={allMistakePuzzles.length}
                  themeFilter={puzzleThemeFilter}
                  onThemeFilterChange={(t) => {
                    setPuzzleThemeFilter(t);
                    setPuzzleIndex(0);
                  }}
                  woodpeckerState={woodpeckerState}
                  woodpeckerElapsedMs={woodpeckerElapsedMs}
                  onStartWoodpecker={(setSize) => {
                    const pick = allPuzzles.slice(0, Math.min(setSize, allPuzzles.length)).map((p) => p.id);
                    setWoodpeckerState({
                      cycle: 1,
                      setSize: pick.length,
                      puzzleIds: pick,
                      currentIndex: 0,
                      solvedCount: 0,
                      wrongCount: 0,
                      cycleStartedAt: Date.now(),
                      history: [],
                    });
                    setWoodpeckerElapsedMs(0);
                    setPuzzleIndex(0);
                  }}
                  onNextWoodpeckerCycle={() => {
                    setWoodpeckerState((prev) =>
                      prev
                        ? {
                            ...prev,
                            cycle: prev.cycle + 1,
                            currentIndex: 0,
                            solvedCount: 0,
                            wrongCount: 0,
                            cycleStartedAt: Date.now(),
                          }
                        : prev
                    );
                    setWoodpeckerElapsedMs(0);
                    setPuzzleIndex(0);
                  }}
                  onHint={() => setPuzzleHintLevel((l) => (l < 2 ? ((l + 1) as 0 | 1 | 2) : 2))}
                  onShowSolution={() => setPuzzleHintLevel(2)}
                  onNext={() => {
                    if (puzzleMode === 'woodpecker' && woodpeckerState) {
                      setWoodpeckerState((prev) =>
                        prev
                          ? {
                              ...prev,
                              currentIndex: Math.min(prev.puzzleIds.length, prev.currentIndex + 1),
                            }
                          : prev
                      );
                    } else {
                      setPuzzleIndex((i) => i + 1);
                    }
                  }}
                  onRetry={() => {
                    setPuzzleFen(initialPuzzleState.fen);
                    setPuzzleStep(0);
                    setPuzzleStatus('playing');
                    setPuzzleHintLevel(0);
                    setPuzzleLastMove(initialPuzzleState.lastMove);
                    puzzleWrongAttemptedRef.current = false;
                    setBoardFeedback(null);
                  }}
                  onPullLatestPuzzles={handlePullPuzzles}
                />
                </Suspense>
              )}

              {activeTab === 'training' && (
                <Suspense fallback={<PanelSuspenseFallback />}>
                <TrainingPanel
                  subTab={trainingSubTab}
                  onSubTabChange={(t) => setTrainingSubTab(t)}
                  progress={trainingProgress}
                  calcDrill={activeCalcDrill}
                  calcIndex={calcIndex % BLIND_CALC_DRILLS.length}
                  calcTotal={BLIND_CALC_DRILLS.length}
                  onSelectCalcIndex={resetCalcDrill}
                  calcUserSans={calcUserSans}
                  calcPendingFrom={calcPendingFrom}
                  calcErrorMsg={calcErrorMsg}
                  calcStatus={calcStatus}
                  calcReplayStep={calcReplayStep}
                  onAddCalcSan={handleAddCalcSan}
                  onBackspaceCalc={() => {
                    setCalcUserSans((prev) => prev.slice(0, -1));
                    setCalcErrorMsg(null);
                  }}
                  onClearCalc={() => resetCalcDrill(calcIndex)}
                  onVerifyCalc={handleVerifyCalc}
                  onCalcReplayStepChange={setCalcReplayStep}
                  quiz={activeQuiz}
                  quizCategory={quizCategory}
                  onQuizCategoryChange={(cat) => {
                    setQuizCategory(cat);
                    resetQuizState(0);
                  }}
                  quizFilteredCount={filteredQuizzes.length}
                  quizFilteredIndex={quizIndex % filteredQuizzes.length}
                  onSelectQuizIndex={resetQuizState}
                  quizStatus={quizStatus}
                  quizSelectedChoice={quizSelectedChoice}
                  quizShowIdeas={quizShowIdeas}
                  onSelectQuizChoice={handleSelectQuizChoice}
                  onToggleQuizIdeas={() => setQuizShowIdeas((v) => !v)}
                  onRetryQuiz={() => resetQuizState(quizIndex)}
                  onNextQuiz={() => resetQuizState((quizIndex + 1) % filteredQuizzes.length)}
                  trap={activeTrap}
                  trapIndex={trapIndex % OPENING_TRAPS.length}
                  trapMode={trapMode}
                  activeTrapLine={activeTrapLine}
                  trapViewPly={boundedTrapViewPly}
                  onSelectTrapIndex={handleSelectTrapIndex}
                  onTrapModeChange={handleTrapModeChange}
                  onSelectTrapLine={handleSelectTrapLine}
                  onSelectTrapPly={handleSelectTrapPly}
                  trapStatus={trapStatus}
                  trapStepIndex={trapStepProgress}
                  trapTotalSteps={trapTotalSteps}
                  trapShowHint={trapShowHint}
                  trapPromptText={trapPromptText}
                  onToggleTrapHint={() => setTrapShowHint((v) => !v)}
                  onRestartTrap={() => initTrapLine(trapIndex, activeTrapLine.kind, activeTrapLine.id)}
                  onNextTrap={() => handleSelectTrapIndex((trapIndex + 1) % OPENING_TRAPS.length)}
                  studyCategory={studyCategory}
                  onStudyCategoryChange={(cat) => {
                    setStudyCategory(cat);
                    setStudyViewPly(0);
                  }}
                  studyGames={filteredStudyGames}
                  activeStudyGame={activeStudyGame}
                  studyViewPly={boundedStudyPly}
                  onSelectStudyGame={handleSelectStudyGame}
                  onSelectStudyPly={handleSelectStudyPly}
                  onOpenStudyInAnalyze={() => {
                    const saved = studyGameToSavedGame(activeStudyGame);
                    loadSavedGame(saved);
                    setCurrentPly(boundedStudyPly);
                  }}
                  onOpenPlayerByName={handleOpenPlayerByName}
                  personalStudies={studies}
                  activePersonalStudyId={activeStudyId}
                  onSelectPersonalStudy={(id) => {
                    setActiveStudyId(id);
                    setStudyViewPly(0);
                  }}
                  onDeletePersonalStudy={(id) => {
                    const next = deleteStudy(id);
                    setStudies(next);
                    if (activeStudyId === id) setActiveStudyId(next[0]?.id ?? null);
                  }}
                  onOpenPersonalStudyInAnalyze={(study) => {
                    const saved = studyToSavedGame(study);
                    loadSavedGame(saved);
                    setActiveStudyId(study.id);
                    setCurrentPly(boundedStudyPly);
                  }}
                />
                </Suspense>
              )}
            </>
          );

          const stageHeadline =
            activeTab === 'play'
              ? isMultiplayerGame
                ? `${activeTc.label} · Online Match`
                : isPassAndPlayGame
                ? 'Pass & Play'
                : selectedEndgame?.name || selectedOpening?.name || currentOpening?.name || gameTitle || 'Play vs Stockfish'
              : activeTab === 'analyze'
              ? currentOpening?.name || gameTitle || 'Analysis Board'
              : activeTab === 'training'
              ? trainingSubTab === 'calc'
                ? activeCalcDrill.title
                : trainingSubTab === 'quizzes'
                ? activeQuiz.title
                : trainingSubTab === 'study'
                ? (isViewingPersonalStudy && activePersonalStudy ? activePersonalStudy.title : activeStudyGame.title)
                : `${activeTrap.eco} · ${activeTrap.name}`
              : activePuzzle.title;

          const stageSubline =
            activeTab === 'play'
              ? moves.length > 0
                ? `Move ${Math.ceil(moves.length / 2)} · ${
                    gameOverText || `${currentChess.turn() === 'w' ? 'White' : 'Black'} to move`
                  }${isFairPlayActive ? ' · Fair Play' : isPlayingVsCpu && coachEnabled ? ' · Coach On' : ''}`
                : playPositionMode === 'endgames' && selectedEndgame
                ? `${selectedEndgame.playerSide === 'w' ? 'White' : 'Black'} to ${selectedEndgame.goal} · Stockfish ${setupElo}`
                : playPositionMode === 'custom' && customPlayFen
                ? `Custom position · ${currentChess.turn() === 'w' ? 'White' : 'Black'} to move`
                : `Rating ${playerRating.rating} · ${effectiveSetupTc.label} · ${
                    opponentEngineMode === 'bot' ? `${activeBot.name} (${activeBot.rating})` : `Stockfish ${setupElo}`
                  }${coachEnabled && opponentType === 'engine' && !setupRated ? ' · Coach On' : ''}`
              : activeTab === 'analyze'
              ? `${moves.length} ${moves.length === 1 ? 'move' : 'moves'}${
                  !isFairPlayActive && latestEval ? ` · Eval ${formatEval(latestEval)}` : ''
                }`
              : activeTab === 'training'
              ? trainingSubTab === 'calc'
                ? `${activeCalcDrill.side === 'w' ? 'White' : 'Black'} to move · ${activeCalcDrill.solutionSan.length}-ply blind calculation`
                : trainingSubTab === 'quizzes'
                ? `${activeQuiz.category} · Solved ${trainingProgress.quizSolvedIds.length}/${STRATEGY_QUIZZES.length}`
                : trainingSubTab === 'study'
                ? (isViewingPersonalStudy && activePersonalStudy
                    ? `My Study · ${activePersonalStudy.movesSan.length} moves · ${Object.keys(activePersonalStudy.notesByPly).length} notes`
                    : `${activeStudyGame.white} vs ${activeStudyGame.black} · ${activeStudyGame.result}`)
                : `${activeTrapLine.name} · ${trapPromptText}`
              : `Rating ${activePuzzle.rating} · Streak ${puzzleStats.streak} · Solved ${puzzleStats.solvedCount}`;

          const analyzeCoachData = (() => {
            if (activeTab !== 'analyze' || isFairPlayActive) return null;
            const mv = activeDisplayedMove;
            if (!mv && engineLines.length === 0) return null;
            const evalText =
              mv?.evalAfter != null
                ? formatEval(mv.evalAfter)
                : latestEval
                ? formatEval(latestEval)
                : undefined;
            let summary = 'Evaluating position…';
            if (mv && mv.classification) {
              summary = buildMoveCoachReport(mv, engineLines).summary;
            } else if (engineLines[0]?.pvUci?.length) {
              try {
                const pvNar = explainPvLine(currentFen, engineLines[0].pvUci, engineLines[0].score, 4);
                summary = pvNar.paragraph || `Engine prefers ${engineLines[0].pvSan.slice(0, 4).join(' ')}.`;
              } catch {
                summary = mv ? `Played ${mv.san}.` : 'Evaluating position…';
              }
            } else if (mv) {
              summary = isInVariation
                ? `Exploring ${mv.san} — main game line is preserved.`
                : `Played ${mv.san}. Run Game Review or enable auto-analyze for deeper Coach notes.`;
            }
            const bestLineText =
              mv?.bestLinePvSan && mv.bestLinePvSan.length > 0
                ? mv.bestLinePvSan.slice(0, 5).join(' ')
                : engineLines[0]?.pvSan?.length
                ? engineLines[0].pvSan.slice(0, 5).join(' ')
                : undefined;
            const progressiveHint = buildProgressiveCoachHint(mv ?? null, engineLines);
            let repertoireHint: string | undefined;
            if (initialFen === START_FEN && currentPly > 0 && currentPly <= 16 && !isInVariation) {
              const repMatch = matchPersonalRepertoire(
                loadPersonalRepertoire(),
                moves.slice(0, currentPly).map((m) => m.san),
                orientation
              );
              if (repMatch.deviation) {
                repertoireHint = `Repertoire deviation: played ${repMatch.deviation.moveLabel}${repMatch.deviation.playedSan} (your line: ${repMatch.deviation.expectedSan})`;
              } else if (repMatch.matchedLine && repMatch.expectedNextSan) {
                repertoireHint = `${orientation === 'w' ? 'White' : 'Black'} repertoire (${repMatch.matchedLine.name}) · next: ${repMatch.expectedNextSan}`;
              }
            }
            return {
              currentPly: isInVariation ? variation.branchPly + variation.ply : currentPly,
              moveSan: mv?.san,
              classification: isInVariation ? undefined : mv?.classification,
              evalText,
              summary,
              bestLineText,
              progressiveHint,
              repertoireHint,
            };
          })();

          return (
            <div className="w-full lg:h-full flex flex-col lg:flex-row items-center lg:items-start justify-start lg:justify-center gap-2 lg:gap-6 min-h-0">
              {/* Board Column: Board + immediate transport bar cleanly aligned; Coach/notes scroll smoothly below */}
              <div
                className="min-w-0 w-full max-w-[min(100vw-2rem,100dvh-200px)] lg:max-w-[min(100%,calc(100dvh-230px))] mx-auto lg:mx-0 lg:h-full lg:overflow-y-auto thin-scroll lg:pr-1 pb-2 flex flex-col items-center justify-start gap-1.5 sm:gap-2"
              >
                {/* Compact Stage Context Strip right below Top Bar (zero empty top void) */}
                <div className="w-full app-surface-subtle rounded-2xl px-3 py-1.5 flex items-center justify-between gap-2.5 shrink-0">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate leading-tight">
                      {stageHeadline}
                    </div>
                    <div className="text-[11px] app-muted truncate tabular-nums leading-tight mt-0.5">
                      {stageSubline}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {activeTab === 'play' && !isMultiplayerGame && (
                      <>
                        <button
                          type="button"
                          onClick={() => setMobileSheetOpen(true)}
                          className="lg:hidden min-h-[34px] px-2.5 rounded-xl app-card text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap hover:opacity-85"
                        >
                          <Sliders className="w-3.5 h-3.5" />
                          <span>Setup</span>
                        </button>
                        {isActiveMatch || Boolean(gameOverText) ? (
                          <button
                            type="button"
                            onClick={() => startNewGame()}
                            className="min-h-[34px] px-2.5 rounded-xl app-primary-btn text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <Play className="w-3.5 h-3.5" />
                            <span>New</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setQuickStartOpen(true)}
                            className="min-h-[34px] px-2.5 rounded-xl app-primary-btn text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <Play className="w-3.5 h-3.5" />
                            <span>Play</span>
                          </button>
                        )}
                      </>
                    )}
                    {activeTab === 'analyze' && (
                      <>
                        {watchedLiveMeta?.isLive && (
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400 text-[11px] font-bold whitespace-nowrap">
                            <Radio
                              className={`w-3 h-3 ${
                                watchedLiveMeta.streamStatus === 'live' ? 'animate-pulse' : 'opacity-70'
                              }`}
                            />
                            <span>
                              {watchedLiveMeta.streamStatus === 'reconnecting'
                                ? 'Reconnecting'
                                : 'LIVE'}
                            </span>
                          </span>
                        )}
                        {watchedLiveMeta?.isLive && currentPly < moves.length && (
                          <button
                            type="button"
                            onClick={() => jumpToMainPly(moves.length)}
                            className="min-h-[34px] px-2.5 rounded-xl app-primary-btn text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <span>Jump to Live</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setImportOpen(true)}
                          className="min-h-[34px] px-2.5 rounded-xl app-card text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap hover:opacity-85"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>Import</span>
                        </button>
                        {moves.length > 0 && (
                          <button
                            type="button"
                            onClick={() => openFreeAnalysis()}
                            className="min-h-[34px] px-2.5 rounded-xl app-card text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap hover:opacity-85"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Clear</span>
                          </button>
                        )}
                      </>
                    )}
                    {activeTab === 'puzzles' && (
                      <button
                        type="button"
                        onClick={() => setMobileSheetOpen(true)}
                        className="lg:hidden min-h-[34px] px-2.5 rounded-xl app-card text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap hover:opacity-85"
                      >
                        <Puzzle className="w-3.5 h-3.5" />
                        <span>Themes</span>
                      </button>
                    )}
                    {activeTab === 'training' && (
                      <button
                        type="button"
                        onClick={() => setMobileSheetOpen(true)}
                        className="lg:hidden min-h-[34px] px-2.5 rounded-xl app-primary-btn text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <List className="w-3.5 h-3.5" />
                        <span>
                          {trainingSubTab === 'calc'
                            ? 'Line'
                            : trainingSubTab === 'quizzes'
                            ? 'Quiz'
                            : trainingSubTab === 'study'
                            ? 'Study'
                            : 'Traps'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Inner Board Stack */}
                <div className="w-full flex flex-col items-center justify-start gap-1.5 sm:gap-2">
                  {/* Top player bar */}
                  {activeTab !== 'puzzles' && activeTab !== 'training' && (() => {
                    const topName = orientation === 'w' ? blackLabel : whiteLabel;
                    const topClickable = !isGenericPlayerLabel(topName);
                    const isTabletopTopBar =
                      activeTab === 'play' && isPassAndPlayGame && passAndPlayViewMode === 'tabletop';
                    return (
                    <div
                      className={`w-full px-1 flex items-center justify-between gap-2 text-xs transition-transform duration-150 ${
                        isTabletopTopBar ? 'rotate-180' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {topClickable ? (
                          <button
                            type="button"
                            onClick={() => handleOpenPlayerByName(topName)}
                            className="font-semibold truncate hover:underline text-left"
                            style={{color: 'var(--app-text)'}}
                            title={`Open ${topName} profile`}
                          >
                            {topName}
                          </button>
                        ) : (
                          <span className="font-semibold truncate">{topName}</span>
                        )}
                        <span className="font-mono text-[11px] tabular-nums" style={{color: 'var(--app-muted)'}}>
                          {orientation === 'w'
                            ? matDiffW < 0 ? `+${Math.abs(matDiffW)}` : ''
                            : matDiffW > 0 ? `+${matDiffW}` : ''}
                        </span>
                        {(cpuThinking || analysisAiThinking) && (
                          <span className="text-[11px] opacity-65">Thinking…</span>
                        )}
                      </div>
                      {isActiveMatch && activeTc.baseSeconds > 0 ? (
                        <span className="font-mono text-sm font-bold tabular-nums">
                          {formatClock(orientation === 'w' ? blackClockMs : whiteClockMs)}
                        </span>
                      ) : activeTab === 'analyze' && watchedLiveClocks ? (
                        <span
                          className={`font-mono text-sm font-bold tabular-nums px-2 py-0.5 rounded-lg inline-flex items-center gap-1 ${
                            watchedLiveMeta?.isLive &&
                            currentPly >= moves.length &&
                            currentChess.turn() === (orientation === 'w' ? 'b' : 'w')
                              ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                              : 'app-surface-subtle'
                          }`}
                        >
                          <Clock className="w-3 h-3 opacity-70" />
                          {formatClock(orientation === 'w' ? watchedLiveClocks.b : watchedLiveClocks.w)}
                        </span>
                      ) : null}
                    </div>
                  );
                })()}

                {/* Board Frame with generous Eval Bar spacing */}
                <div className="w-full shrink-0 app-surface rounded-3xl p-2 sm:p-2.5 flex items-stretch gap-3 sm:gap-3.5">
                  {activeTab === 'analyze' &&
                    !isFairPlayActive &&
                    ((settings.reviewViewMode ?? 'auto') === 'auto'
                      ? playerRating.rating >= 1200
                      : settings.reviewViewMode !== 'simple') && (
                    <EvalBar score={latestEval} orientation={orientation} />
                  )}
                  <div className="relative flex-1 min-w-0 aspect-square rounded-xl overflow-hidden">
                    {activeTab === 'puzzles' ? (
                      <ChessBoard
                        fen={puzzleFen}
                        orientation={initialPuzzleState.turnColor}
                        themeId={settings.boardTheme}
                        isDark={darkMode}
                        showCoordinates={settings.showCoordinates ?? true}
                        showLegalMoves={settings.showLegalMoves ?? true}
                        autoQueen={Boolean(settings.autoQueen)}
                        interactive={puzzleStatus !== 'solved'}
                        lastMove={puzzleLastMove}
                        hintMoveUci={
                          puzzleHintLevel > 0 ? activePuzzle.solutionUci[puzzleStep] : null
                        }
                        feedbackMarker={boardFeedback}
                        penMode={penMode}
                        penColor={penColor}
                        clearAnnotationsSignal={clearAnnotationsSignal}
                        is3d={Boolean(settings.board3dEnabled)}
                        board3dPolarDeg={board3dView.polarDeg}
                        board3dAzimuthDeg={board3dView.azimuthDeg}
                        board3dDistance={board3dView.distance}
                        board3dCameraMode={board3dCameraMode}
                        onBoard3dViewChange={handleBoard3dViewChange}
                        onWebglUnavailable={handleWebglUnavailable}
                        onMove={handlePuzzleMove}
                      />
                    ) : activeTab === 'training' ? (
                      <ChessBoard
                        fen={
                          trainingSubTab === 'calc'
                            ? calcDisplayFen
                            : trainingSubTab === 'quizzes'
                            ? quizBoardFen ?? activeQuiz.fen
                            : trainingSubTab === 'study'
                            ? studyDisplayFen
                            : trapDisplayFen
                        }
                        orientation={
                          trainingSubTab === 'calc'
                            ? activeCalcDrill.side
                            : trainingSubTab === 'quizzes'
                            ? activeQuiz.orientation
                            : trainingSubTab === 'study'
                            ? activeStudyGame.orientation ?? 'w'
                            : trapUserSide
                        }
                        themeId={settings.boardTheme}
                        isDark={darkMode}
                        showCoordinates={settings.showCoordinates ?? true}
                        showLegalMoves={settings.showLegalMoves ?? true}
                        autoQueen={Boolean(settings.autoQueen)}
                        interactive={
                          trainingSubTab === 'calc' || trainingSubTab === 'study'
                            ? false
                            : trainingSubTab === 'quizzes'
                            ? activeQuiz.kind === 'move' && quizStatus === 'playing'
                            : trapStatus !== 'solved' && boundedTrapViewPly < trapHistory.length
                        }
                        movableColor={
                          trainingSubTab === 'traps'
                            ? boundedTrapViewPly < activeTrapLine.drillStartPly
                              ? undefined
                              : trapUserSide
                            : trainingSubTab === 'quizzes'
                            ? activeQuiz.orientation
                            : undefined
                        }
                        lastMove={
                          trainingSubTab === 'traps'
                            ? trapLastMove
                            : trainingSubTab === 'quizzes'
                            ? quizLastMove
                            : trainingSubTab === 'study'
                            ? studyLastMove
                            : undefined
                        }
                        hintMoveUci={trainingSubTab === 'traps' ? trapExpectedHintUci : null}
                        feedbackMarker={boardFeedback}
                        penMode={penMode}
                        penColor={penColor}
                        clearAnnotationsSignal={clearAnnotationsSignal}
                        externalArrows={
                          trainingSubTab === 'quizzes' && quizShowIdeas ? activeQuiz.arrows ?? [] : []
                        }
                        externalHighlights={
                          trainingSubTab === 'calc' && calcPendingFrom && calcReplayStep === null
                            ? [{square: calcPendingFrom, color: 'orange'}]
                            : trainingSubTab === 'quizzes' && quizShowIdeas
                            ? activeQuiz.highlights ?? []
                            : []
                        }
                        onInspectSquare={
                          trainingSubTab === 'calc' ? handleInspectCalcSquare : undefined
                        }
                        is3d={Boolean(settings.board3dEnabled)}
                        board3dPolarDeg={board3dView.polarDeg}
                        board3dAzimuthDeg={board3dView.azimuthDeg}
                        board3dDistance={board3dView.distance}
                        board3dCameraMode={board3dCameraMode}
                        onBoard3dViewChange={handleBoard3dViewChange}
                        onWebglUnavailable={handleWebglUnavailable}
                        onMove={
                          trainingSubTab === 'quizzes'
                            ? handleQuizMove
                            : trainingSubTab === 'traps'
                            ? handleTrapMove
                            : () => false
                        }
                      />
                    ) : (
                      <ChessBoard
                        fen={currentFen}
                        orientation={orientation}
                        themeId={settings.boardTheme}
                        isDark={darkMode}
                        showCoordinates={settings.showCoordinates ?? true}
                        showLegalMoves={settings.showLegalMoves ?? true}
                        autoQueen={Boolean(settings.autoQueen)}
                        interactive={
                          activeTab === 'analyze' ||
                          (!gameOverText && (!isMultiplayerGame || multiplayerRoom?.status === 'active'))
                        }
                        movableColor={
                          isPlayingVsCpu ? playerSide : isMultiplayerGame ? myMultiplayerSide : undefined
                        }
                        rotateOpponentPieces={
                          activeTab === 'play' && isPassAndPlayGame && passAndPlayViewMode === 'tabletop'
                        }
                        allowPremove={
                          isPlayingVsCpu ||
                          (isMultiplayerGame && multiplayerRoom?.status === 'active' && !gameOverText)
                        }
                        premoves={premoves}
                        onPremovesChange={setPremoves}
                        lastMove={lastMove}
                        lastMoveClassification={isInVariation ? undefined : moves[currentPly - 1]?.classification}
                        showBadges={
                          !isFairPlayActive &&
                          (settings.showBadges ||
                            (activeTab === 'play' && coachEnabled && opponentType === 'engine'))
                        }
                        showEngineArrows={activeTab === 'analyze' && !isFairPlayActive && settings.showArrows}
                        engineLines={activeTab === 'analyze' && !isFairPlayActive ? engineLines : undefined}
                        hintMoveUci={isFairPlayActive ? null : hintUci}
                        feedbackMarker={boardFeedback}
                        penMode={penMode}
                        penColor={penColor}
                        clearAnnotationsSignal={clearAnnotationsSignal}
                        is3d={Boolean(settings.board3dEnabled)}
                        board3dPolarDeg={board3dView.polarDeg}
                        board3dAzimuthDeg={board3dView.azimuthDeg}
                        board3dDistance={board3dView.distance}
                        board3dCameraMode={board3dCameraMode}
                        onBoard3dViewChange={handleBoard3dViewChange}
                        onWebglUnavailable={handleWebglUnavailable}
                        onMove={(from, to, promo) => commitMove(from, to, promo, false)}
                      />
                    )}

                    {/* Centered Quick Play CTA (or Goal-based Home) on idle starting Play board */}
                    {activeTab === 'play' &&
                      !isActiveMatch &&
                      !isMultiplayerGame &&
                      !gameOverText &&
                      moves.length === 0 &&
                      playPositionMode === 'standard' &&
                      !quickStartOpen &&
                      !boardIdleDismissed && (
                        <div className="absolute inset-0 z-20 flex items-center justify-center p-3 sm:p-4 bg-black/30 backdrop-blur-[2px]">
                          {settings.homeMode === 'goal' ? (
                            <GoalHomeCard
                              variant="overlay"
                              insight={buildPersonalCoachInsight(
                                buildCombinedMistakeReport(savedGames, DEFAULT_MISTAKE_FILTERS, playerRating.rating),
                                savedGames,
                                puzzleStats
                              )}
                              streak={dailyPlan.streak}
                              onPlayNow={() => setQuickStartOpen(true)}
                              onContinueTraining={() => {
                                setActiveTab('training');
                                if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                                  setMobileSheetOpen(true);
                                }
                              }}
                              onAnalyzeGame={() => {
                                setActiveTab('analyze');
                                if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                                  setMobileSheetOpen(true);
                                }
                              }}
                              onOpenCoach={() => {
                                setInsightsSubTab('mistakes');
                                setActiveTab('insights');
                              }}
                              onSwitchToClassic={() =>
                                setSettings((p) => ({...p, homeMode: 'classic', homeModeUserSelected: true}))
                              }
                              onExploreBoard={() => setBoardIdleDismissed(true)}
                            />
                          ) : (
                            <div className="rounded-2xl app-modal border app-border shadow-2xl px-6 py-5 text-center space-y-3 max-w-[260px] w-full">
                              <div className="space-y-1">
                                <div className="font-display text-base font-bold tracking-tight">
                                  Ready to Play
                                </div>
                                <p className="text-xs app-muted leading-snug">
                                  Choose Stockfish, a bot, or Pass &amp; Play.
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => setQuickStartOpen(true)}
                                className="w-full min-h-[44px] px-5 rounded-xl app-primary-btn text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-md hover:opacity-95 transition-opacity"
                              >
                                <Play className="w-4 h-4 fill-current" />
                                <span>Start Game</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setBoardIdleDismissed(true)}
                                className="w-full py-1 text-xs font-medium app-muted hover:text-[var(--app-text)] transition-colors"
                              >
                                Explore board
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                    {/* Waiting-for-opponent lock overlay */}
                    {isMultiplayerGame && multiplayerRoom?.status !== 'active' && !gameOverText && (
                      <div className="absolute inset-0 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4">
                        <div className="rounded-2xl app-modal px-5 py-4 text-center space-y-1.5 max-w-xs">
                          <div className="text-sm font-bold">Waiting for opponent…</div>
                          <div className="text-xs app-muted">
                            Share code{' '}
                            <span className="font-mono font-bold" style={{color: 'var(--app-primary)'}}>
                              {multiplayerRoomId}
                            </span>{' '}
                            — the board unlocks automatically when they join.
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Centered Match Result Overlay when a game completes */}
                    {(() => {
                      const isPlayCompleted = activeTab === 'play' && Boolean(gameOverText);
                      const isWatchedCompleted =
                        activeTab === 'analyze' &&
                        Boolean(
                          watchedLiveMeta &&
                            !watchedLiveMeta.isLive &&
                            watchedLiveMeta.result &&
                            watchedLiveMeta.result !== '*' &&
                            currentPly >= moves.length
                        );
                      if (!isPlayCompleted && !isWatchedCompleted) return null;

                      const overlayKey = isPlayCompleted
                        ? `play|${gameOverText}|${moves.length}`
                        : `watch|${watchedLiveMeta!.gameId}|${watchedLiveMeta!.result}`;
                      if (dismissedResultKey === overlayKey) return null;

                      const {scoreDisplay, headline, reason} = parseGameOverDisplay(
                        isPlayCompleted ? gameOverText : null,
                        watchedLiveMeta?.result
                      );

                      return (
                        <div className="absolute inset-0 z-20 flex items-center justify-center p-3 sm:p-4 bg-black/35 backdrop-blur-[2px] animate-in fade-in duration-200">
                          <div className="relative rounded-3xl app-modal p-5 text-center shadow-2xl border app-border min-w-[220px] max-w-[290px] w-full space-y-3">
                            <button
                              type="button"
                              onClick={() => setDismissedResultKey(overlayKey)}
                              aria-label="Close popup"
                              className="absolute top-3 right-3 w-7 h-7 rounded-full app-surface-subtle inline-flex items-center justify-center app-muted hover:opacity-100 opacity-70 transition-opacity"
                            >
                              <X className="w-4 h-4" />
                            </button>

                            <div className="space-y-0.5 pt-1">
                              <div className="font-mono text-2xl sm:text-3xl font-bold tracking-wider tabular-nums leading-none">
                                {scoreDisplay}
                              </div>
                              <div className="text-xs font-semibold">
                                {headline}
                                {reason && (
                                  <span className="font-normal app-muted"> · {reason}</span>
                                )}
                              </div>
                            </div>

                            {isPlayCompleted ? (
                              <div className="flex items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => setDismissedResultKey(overlayKey)}
                                  className="min-h-[40px] px-3.5 rounded-xl app-surface-subtle text-xs font-medium hover:opacity-85 transition-opacity"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDismissedResultKey(overlayKey);
                                    setActiveTab('analyze');
                                    setAnalyzeSub('review');
                                    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                                      setMobileSheetOpen(true);
                                    }
                                    if (!reviewSummary && !reviewing) {
                                      void handleRunReview();
                                    }
                                  }}
                                  className="flex-1 min-h-[40px] px-3.5 rounded-xl app-primary-btn text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-md hover:opacity-95 transition-all"
                                >
                                  <Sparkles className="w-3.5 h-3.5" />
                                  <span>{reviewSummary ? 'View Review' : 'Run Review'}</span>
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center justify-center gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDismissedResultKey(overlayKey);
                                    setAnalyzeSub('moves');
                                  }}
                                  className="min-h-[36px] px-4 rounded-xl app-primary-btn text-xs font-semibold whitespace-nowrap"
                                >
                                  Inspect board
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })()}

                  </div>
                </div>

                {/* Always-visible Incoming Draw Offer / Draw Status Banner on Board Stage */}
                {activeTab === 'play' &&
                  isMultiplayerGame &&
                  multiplayerRoomId &&
                  multiplayerRoom?.status === 'active' &&
                  multiplayerRoom.drawOfferBy &&
                  multiplayerRoom.drawOfferBy !== myMultiplayerSide && (
                    <div className="w-full px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-between gap-2 text-xs shrink-0">
                      <span className="font-semibold truncate">Opponent offered a draw</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void acceptDrawInRoom(multiplayerRoomId)}
                          className="min-h-[28px] px-2.5 rounded-lg app-primary-btn font-semibold whitespace-nowrap"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => void offerDrawInRoom(multiplayerRoomId, '')}
                          className="min-h-[28px] px-2.5 rounded-lg app-surface-subtle font-semibold whitespace-nowrap"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  )}

                {activeTab === 'play' && drawOfferStatusMsg && (
                  <div className="w-full px-3 py-1 rounded-xl app-surface-subtle text-[11px] font-medium text-center shrink-0">
                    {drawOfferStatusMsg}
                  </div>
                )}

                {/* Bottom player bar */}
                {activeTab !== 'puzzles' && activeTab !== 'training' && (() => {
                  const bottomName = orientation === 'w' ? whiteLabel : blackLabel;
                  const bottomClickable = !isGenericPlayerLabel(bottomName);
                  return (
                  <div className="w-full px-1 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      {bottomClickable ? (
                        <button
                          type="button"
                          onClick={() => handleOpenPlayerByName(bottomName)}
                          className="font-semibold truncate hover:underline text-left"
                          style={{color: 'var(--app-text)'}}
                          title={`Open ${bottomName} profile`}
                        >
                          {bottomName}
                        </button>
                      ) : (
                        <span className="font-semibold truncate">{bottomName}</span>
                      )}
                      <span className="font-mono text-[11px] tabular-nums" style={{color: 'var(--app-muted)'}}>
                        {orientation === 'w'
                          ? matDiffW > 0 ? `+${matDiffW}` : ''
                          : matDiffW < 0 ? `+${Math.abs(matDiffW)}` : ''}
                      </span>
                      {(activeTab === 'play' || activeTab === 'analyze') && coachEnabled && coachChecking && (
                        <span className="text-[11px] font-medium flex items-center gap-1.5" style={{color: 'var(--app-primary)'}}>
                          <Sparkles className="w-3.5 h-3.5 animate-pulse" />
                          <span>Coach checking…</span>
                        </span>
                      )}
                      {activeTab === 'play' && gameOverText && (
                        <span className="font-semibold" style={{color: 'var(--app-primary)'}}>
                          · {gameOverText}
                        </span>
                      )}
                    </div>
                    {isActiveMatch && activeTc.baseSeconds > 0 ? (
                      <span className="font-mono text-sm font-bold tabular-nums">
                        {formatClock(orientation === 'w' ? whiteClockMs : blackClockMs)}
                      </span>
                    ) : activeTab === 'analyze' && watchedLiveClocks ? (
                      <span
                        className={`font-mono text-sm font-bold tabular-nums px-2 py-0.5 rounded-lg inline-flex items-center gap-1 ${
                          watchedLiveMeta?.isLive &&
                          currentPly >= moves.length &&
                          currentChess.turn() === (orientation === 'w' ? 'w' : 'b')
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                            : 'app-surface-subtle'
                        }`}
                      >
                        <Clock className="w-3 h-3 opacity-70" />
                        {formatClock(orientation === 'w' ? watchedLiveClocks.w : watchedLiveClocks.b)}
                      </span>
                    ) : null}
                  </div>
                  );
                })()}

                {board3dWarning && (
                  <div className="w-full px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/35 text-[11px] font-medium flex items-center justify-between gap-2 shrink-0">
                    <span>{board3dWarning}</span>
                    <button
                      type="button"
                      onClick={() => setBoard3dWarning(null)}
                      aria-label="Dismiss notice"
                      className="p-0.5 opacity-75 hover:opacity-100"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {settings.board3dEnabled && (
                  <Board3DControlsBar
                    view={board3dView}
                    cameraMode={board3dCameraMode}
                    onChangeCameraMode={setBoard3dCameraMode}
                    onChangeView={handleBoard3dViewChange}
                    onSwitchTo2d={() => setSettings((p) => ({...p, board3dEnabled: false}))}
                  />
                )}

                {/* Pen Mode Color Swatch Strip (mobile-friendly board arrows & square highlights) */}
                {penMode && (
                  <div className="w-full app-surface rounded-2xl px-2.5 py-1.5 flex items-center justify-between gap-2 shrink-0">
                    <div className="flex items-center gap-2">
                      {(['orange', 'green', 'red', 'blue'] as AnnotationColor[]).map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setPenColor(c)}
                          aria-label={`${ANNOTATION_COLOR_HEX[c].label} pen`}
                          title={`${ANNOTATION_COLOR_HEX[c].label} arrows & highlights`}
                          className={`w-6 h-6 rounded-full transition-transform ${
                            penColor === c ? 'scale-110 ring-2 ring-offset-1 ring-slate-900 dark:ring-white' : 'opacity-75 hover:opacity-100'
                          }`}
                          style={{backgroundColor: ANNOTATION_COLOR_HEX[c].arrow}}
                        />
                      ))}
                      <span className="hidden sm:inline text-[11px]" style={{color: 'var(--app-muted)'}}>
                        Drag arrow · Tap square
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setClearAnnotationsSignal((s) => s + 1)}
                        className="min-h-[28px] px-2 rounded-lg app-surface-subtle text-[11px] font-semibold"
                      >
                        Clear
                      </button>
                      <button
                        type="button"
                        onClick={() => setPenMode(false)}
                        className="min-h-[28px] px-2.5 rounded-lg app-primary-btn text-[11px] font-semibold"
                      >
                        Done
                      </button>
                    </div>
                  </div>
                )}

                {/* Mistake Review Queue Switcher (lets users step directly Prev/Next or return to Mistakes list) */}
                {activeTab === 'analyze' && activeMistakeSession && activeMistakeSession.queue.length > 0 && (() => {
                  const curIdx = activeMistakeSession.index;
                  const total = activeMistakeSession.queue.length;
                  const curMoment = activeMistakeSession.queue[curIdx];
                  if (!curMoment) return null;
                  return (
                    <div className="w-full app-surface rounded-2xl px-2.5 py-1.5 flex items-center justify-between gap-2 shrink-0 border app-border-subtle">
                      <button
                        type="button"
                        onClick={handleReturnFromAnalyze}
                        className="min-h-[34px] px-2.5 rounded-xl app-surface-subtle text-xs font-semibold inline-flex items-center gap-1 shrink-0 whitespace-nowrap hover:opacity-85"
                        style={{color: 'var(--app-primary)'}}
                        title="Back to Mistakes list"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Mistakes</span>
                      </button>

                      <div className="min-w-0 flex-1 text-center px-1">
                        <div className="text-[11.5px] font-semibold truncate tabular-nums">
                          <span className="font-mono" style={{color: 'var(--app-primary)'}}>
                            {curIdx + 1}/{total}
                          </span>
                          <span className="mx-1 opacity-40">·</span>
                          <span className="font-mono">
                            {curMoment.moveNumber}.{curMoment.color === 'b' ? '..' : ''} {curMoment.san}
                          </span>
                          <span className="hidden sm:inline opacity-75">
                            {' '}· {MISTAKE_PATTERN_META[curMoment.pattern].label}
                          </span>
                        </div>
                        <div className="text-[10.5px] app-muted truncate font-mono tabular-nums">
                          -{curMoment.winProbLoss.toFixed(0)}%
                          {curMoment.bestMoveSan && curMoment.bestMoveSan !== curMoment.san
                            ? ` · best ${curMoment.bestMoveSan}`
                            : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {curMoment.fenBefore && curMoment.bestMoveUci && (
                          <button
                            type="button"
                            onClick={() => {
                              setMistakeQuizMoments(
                                activeMistakeSession.queue
                                  .slice(curIdx)
                                  .filter((m) => Boolean(m.fenBefore && m.bestMoveUci))
                              );
                              setMistakeQuizOpen(true);
                            }}
                            title="Retry without spoilers"
                            className="min-h-[34px] px-2.5 rounded-xl app-surface-subtle text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap hover:opacity-85"
                            style={{color: 'var(--app-primary)'}}
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Quiz</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => jumpToMistakeIndex(curIdx - 1)}
                          disabled={curIdx <= 0}
                          aria-label="Previous mistake"
                          title="Previous mistake"
                          className="min-h-[34px] min-w-[34px] px-2 rounded-xl app-surface-subtle text-xs font-semibold inline-flex items-center justify-center gap-0.5 whitespace-nowrap disabled:opacity-35 hover:opacity-85"
                        >
                          <ChevronLeft className="w-4 h-4" />
                          <span className="hidden sm:inline">Prev</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => jumpToMistakeIndex(curIdx + 1)}
                          disabled={curIdx >= total - 1}
                          aria-label="Next mistake"
                          title="Next mistake"
                          className="min-h-[34px] min-w-[34px] px-2 rounded-xl app-primary-btn text-xs font-semibold inline-flex items-center justify-center gap-0.5 whitespace-nowrap disabled:opacity-35"
                        >
                          <span className="hidden sm:inline">Next</span>
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })()}

                {/* Inline non-destructive sideline strip (only visible while exploring alternative moves or engine lines) */}
                {variation && (activeTab === 'play' || activeTab === 'analyze') && (
                  <div
                    className="w-full app-surface rounded-2xl px-2.5 py-1.5 flex items-center justify-between gap-2 shrink-0"
                    style={{
                      border: '1px solid var(--app-primary-border)',
                      backgroundColor: 'var(--app-primary-soft)',
                    }}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1 overflow-x-auto thin-scroll">
                      <span
                        className="inline-flex items-center gap-1 text-[11px] font-bold shrink-0 whitespace-nowrap"
                        style={{color: 'var(--app-primary)'}}
                      >
                        <GitBranch className="w-3.5 h-3.5 shrink-0" />
                        <span>{variation.label ?? (variation.source === 'engine' ? 'Best line' : 'Sideline')}</span>
                      </span>
                      <span className="text-[11px] tabular-nums opacity-60 shrink-0 whitespace-nowrap">
                        {(() => {
                          const offset = initialTurn === 'b' ? 1 : 0;
                          const fullMove = initialFullmoveNumber + Math.floor((variation.branchPly + offset) / 2);
                          return `from ${fullMove}${variation.branchPly % 2 === (initialTurn === 'b' ? 0 : 1) ? '...' : '.'}`;
                        })()}
                      </span>
                      <div className="flex items-center gap-1 font-mono text-[11.5px] shrink-0">
                        {variation.moves.map((vm, i) => {
                          const absIdx = variation.branchPly + i + (initialTurn === 'b' ? 1 : 0);
                          const moveNum = initialFullmoveNumber + Math.floor(absIdx / 2);
                          const isWhite = vm.color === 'w';
                          const showNum = isWhite || i === 0;
                          const isActive = variation.ply === i + 1;
                          return (
                            <button
                              key={`${vm.ply}-${vm.uci}-${i}`}
                              type="button"
                              onClick={() => setVariation({...variation, ply: i + 1})}
                              className="px-1.5 py-0.5 rounded-md transition-colors whitespace-nowrap tabular-nums"
                              style={
                                isActive
                                  ? {
                                      backgroundColor: 'var(--app-primary)',
                                      color: 'var(--app-primary-ink, #fff)',
                                      fontWeight: 700,
                                    }
                                  : {
                                      color: 'var(--app-text)',
                                    }
                              }
                            >
                              {showNum ? `${moveNum}${isWhite ? '.' : '...'} ` : ''}
                              {vm.san}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setVariation(null)}
                      className="min-h-[28px] px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 shrink-0 whitespace-nowrap app-card hover:opacity-85"
                      title="Return to main game line"
                    >
                      <ArrowLeft className="w-3 h-3" />
                      <span>Back to game</span>
                    </button>
                  </div>
                )}

                {/* Compact Icon Transport & Feature Bar (Zero horizontal scroll; wraps cleanly if needed) */}
                <div className="w-full app-surface rounded-2xl p-1 flex flex-wrap items-center justify-between gap-1 shrink-0">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    {activeTab === 'analyze' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setMobileSheetOpen(true)}
                          aria-label={`Open ${panelTitle}`}
                          title="Open Analysis & Review"
                          className="lg:hidden min-h-[38px] min-w-[38px] rounded-xl inline-flex items-center justify-center shrink-0 app-surface-subtle"
                        >
                          <List className="w-4 h-4" />
                        </button>
                        <span
                          className="lg:hidden w-px h-5 mx-0.5 bg-current opacity-15 shrink-0"
                          aria-hidden="true"
                        />
                        {!isFairPlayActive ? (
                          <>
                            <button
                              type="button"
                              onClick={handleToggleCoach}
                              aria-label="Toggle Coach"
                              title={
                                coachEnabled
                                  ? 'Coach ON (evaluating any position & move history)'
                                  : 'Turn on Coach (live move & position feedback)'
                              }
                              className="min-h-[38px] min-w-[38px] px-2 rounded-xl inline-flex items-center justify-center gap-1 shrink-0 transition-colors"
                              style={
                                coachEnabled
                                  ? {backgroundColor: 'var(--app-primary-soft)', color: 'var(--app-primary)'}
                                  : {backgroundColor: 'var(--app-surface-subtle)', color: 'var(--app-text)'}
                              }
                            >
                              <GraduationCap className="w-4 h-4" />
                              {coachEnabled && (
                                <span
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{backgroundColor: 'var(--app-primary)'}}
                                />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const next = !autoAiAnalyze;
                                setAutoAiAnalyze(next);
                                setAnalysisWaitForAi(next && !currentChess.isGameOver());
                              }}
                              aria-label="Toggle automatic AI reply"
                              title={
                                autoAiAnalyze
                                  ? 'Auto AI reply ON (tap to disable)'
                                  : 'Auto AI reply OFF (tap to have AI play opposite side)'
                              }
                              className="min-h-[38px] min-w-[36px] px-2 rounded-xl inline-flex items-center justify-center gap-1 shrink-0 transition-colors"
                              style={
                                autoAiAnalyze
                                  ? {
                                      backgroundColor: 'var(--app-secondary)',
                                      color: 'var(--app-secondary-ink)',
                                    }
                                  : {
                                      backgroundColor: 'var(--app-surface-subtle)',
                                      color: 'var(--app-text)',
                                    }
                              }
                            >
                              <Bot className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (engineLines[safeLineIdx]) {
                                  handleLoadEngineLine(
                                    engineLines[safeLineIdx],
                                    safeLineIdx === 0 ? 'Best line' : `Line #${safeLineIdx + 1}`
                                  );
                                }
                              }}
                              disabled={!engineLines[safeLineIdx]}
                              aria-label={safeLineIdx === 0 ? 'Play best engine line' : `Play engine line #${safeLineIdx + 1}`}
                              title={safeLineIdx === 0 ? 'Step best engine move on board' : `Step line #${safeLineIdx + 1} on board`}
                              className="min-h-[38px] min-w-[36px] px-2 rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1 shrink-0 app-primary-btn disabled:opacity-40"
                            >
                              <Play className="w-3.5 h-3.5" />
                              {safeLineIdx > 0 && <span>#{safeLineIdx + 1}</span>}
                            </button>
                            <button
                              type="button"
                              onClick={handleRequestHint}
                              aria-label="Hint"
                              title="Show best move hint arrow"
                              className="min-h-[38px] min-w-[36px] rounded-xl inline-flex items-center justify-center hover:opacity-80 shrink-0"
                            >
                              <Lightbulb className="w-4 h-4" style={{color: 'var(--app-primary)'}} />
                            </button>
                          </>
                        ) : (
                          <span
                            title="Fair play active — Coach, Hints, and Engine Eval disabled"
                            className="min-h-[38px] px-2 rounded-xl inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 app-surface-subtle shrink-0"
                          >
                            <Shield className="w-4 h-4" />
                            <span className="hidden sm:inline">Fair play</span>
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={handleCopyCurrentPgn}
                          disabled={moves.length === 0}
                          aria-label="Copy PGN"
                          title={copiedPgn ? 'Copied PGN!' : 'Copy PGN'}
                          className="min-h-[38px] min-w-[36px] rounded-xl inline-flex items-center justify-center hover:opacity-80 shrink-0 disabled:opacity-35"
                        >
                          {copiedPgn ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
                          aria-label="Flip board"
                          title="Flip board"
                          className="min-h-[38px] min-w-[36px] rounded-xl inline-flex items-center justify-center hover:opacity-80 shrink-0"
                        >
                          <RefreshCw className="w-4 h-4" />
                        </button>
                      </>
                    ) : activeTab === 'training' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setMobileSheetOpen(true)}
                          aria-label={`Open ${panelTitle}`}
                          title={`Open ${panelTitle}`}
                          className="lg:hidden min-h-[38px] min-w-[38px] rounded-xl inline-flex items-center justify-center shrink-0 app-primary-btn"
                        >
                          <List className="w-4 h-4" />
                        </button>
                        {trainingSubTab === 'traps' && (
                          <>
                            <span
                              className="lg:hidden w-px h-5 mx-0.5 bg-current opacity-15 shrink-0"
                              aria-hidden="true"
                            />
                            <button
                              type="button"
                              onClick={() => setTrapShowHint((v) => !v)}
                              aria-label="Show trap hint"
                              title="Show expected move hint on board"
                              className="min-h-[38px] min-w-[38px] rounded-xl inline-flex items-center justify-center shrink-0 app-surface-subtle"
                            >
                              <Lightbulb className="w-4 h-4" style={{color: 'var(--app-primary)'}} />
                            </button>
                          </>
                        )}
                      </>
                    ) : activeTab !== 'puzzles' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setMobileSheetOpen(true)}
                          aria-label={`Open ${panelTitle}`}
                          title={`Open ${panelTitle}`}
                          className="lg:hidden min-h-[38px] min-w-[38px] rounded-xl inline-flex items-center justify-center shrink-0 app-primary-btn"
                        >
                          <List className="w-4 h-4" />
                        </button>
                        <span
                          className="lg:hidden w-px h-5 mx-0.5 bg-current opacity-15 shrink-0"
                          aria-hidden="true"
                        />
                        {!isFairPlayActive ? (
                          <>
                            <button
                              type="button"
                              onClick={handleToggleCoach}
                              aria-label="Toggle Coach"
                              title={
                                coachEnabled
                                  ? 'Coach ON (evaluating any position & move history)'
                                  : 'Turn on Coach (live move & position feedback)'
                              }
                              className="min-h-[38px] min-w-[38px] px-2 rounded-xl inline-flex items-center justify-center gap-1 shrink-0 transition-colors"
                              style={
                                coachEnabled
                                  ? {backgroundColor: 'var(--app-primary-soft)', color: 'var(--app-primary)'}
                                  : {backgroundColor: 'var(--app-surface-subtle)', color: 'var(--app-text)'}
                              }
                            >
                              <GraduationCap className="w-4 h-4" />
                              {coachEnabled && (
                                <span
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{backgroundColor: 'var(--app-primary)'}}
                                />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={handleRequestHint}
                              aria-label="Hint"
                              title="Show best move hint arrow"
                              className="min-h-[38px] min-w-[36px] rounded-xl inline-flex items-center justify-center hover:opacity-80 shrink-0"
                            >
                              <Lightbulb className="w-4 h-4" style={{color: 'var(--app-primary)'}} />
                            </button>
                          </>
                        ) : (
                          <span
                            title="Fair play active — Coach, Hints, and Engine Eval disabled"
                            className="min-h-[38px] px-2 rounded-xl inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 app-surface-subtle shrink-0"
                          >
                            <Shield className="w-4 h-4" />
                            <span className="hidden sm:inline">Fair play</span>
                          </span>
                        )}
                        {activeTab === 'play' && isPassAndPlayGame && !gameOverText && (
                          <button
                            type="button"
                            onClick={() => {
                              setPassAndPlayViewMode((m) => {
                                const next: PassAndPlayViewMode =
                                  m === 'tabletop' ? 'auto_flip' : m === 'auto_flip' ? 'fixed' : 'tabletop';
                                if (next === 'auto_flip') setOrientation(currentChess.turn());
                                return next;
                              });
                            }}
                            aria-label={`Board view: ${
                              passAndPlayViewMode === 'tabletop'
                                ? 'Face-to-face'
                                : passAndPlayViewMode === 'auto_flip'
                                ? 'Auto-flip'
                                : 'Fixed'
                            }`}
                            title={
                              passAndPlayViewMode === 'tabletop'
                                ? 'Face-to-face active (tap to switch to Auto-flip)'
                                : passAndPlayViewMode === 'auto_flip'
                                ? 'Auto-flip active (tap to switch to Fixed)'
                                : 'Fixed view active (tap to switch to Face-to-face)'
                            }
                            className="min-h-[38px] px-2.5 rounded-xl inline-flex items-center gap-1.5 text-[11px] font-semibold shrink-0 whitespace-nowrap transition-colors"
                            style={
                              passAndPlayViewMode === 'tabletop'
                                ? {backgroundColor: 'var(--app-primary-soft)', color: 'var(--app-primary)'}
                                : {backgroundColor: 'var(--app-surface-subtle)', color: 'var(--app-text)'}
                            }
                          >
                            <Users className="w-3.5 h-3.5" />
                            <span>
                              {passAndPlayViewMode === 'tabletop'
                                ? 'Face-to-face'
                                : passAndPlayViewMode === 'auto_flip'
                                ? 'Auto-flip'
                                : 'Fixed'}
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
                          aria-label="Flip board"
                          title="Flip board"
                          className="min-h-[38px] min-w-[36px] rounded-xl inline-flex items-center justify-center hover:opacity-80 shrink-0"
                        >
                          <RefreshCw className="w-4 h-4" />
                        </button>
                        {((isPlayingVsCpu && !gameRated) || isPassAndPlayGame || (!isActiveMatch && moves.length > 0)) && (
                          <button
                            type="button"
                            onClick={handleUndo}
                            aria-label="Undo"
                            title="Undo move"
                            className="min-h-[38px] min-w-[36px] rounded-xl inline-flex items-center justify-center hover:opacity-80 shrink-0"
                          >
                            <Undo2 className="w-4 h-4" />
                          </button>
                        )}
                        {activeTab === 'play' && isActiveMatch && !gameOverText && (
                          <>
                            {(!isMultiplayerGame || multiplayerRoom?.status === 'active') && (
                              <button
                                type="button"
                                onClick={() => void handleOfferDraw()}
                                disabled={drawOfferBusy}
                                aria-label="Offer draw"
                                title={
                                  isMultiplayerGame && multiplayerRoom?.drawOfferBy === myMultiplayerSide
                                    ? 'Cancel draw offer'
                                    : 'Offer draw'
                                }
                                className="min-h-[38px] min-w-[36px] rounded-xl inline-flex items-center justify-center hover:opacity-85 shrink-0 disabled:opacity-45 app-surface-subtle"
                              >
                                <Handshake className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={handleResignOrAbort}
                              aria-label={
                                isMultiplayerGame && (multiplayerRoom?.status === 'waiting' || moves.length === 0)
                                  ? 'Abort game'
                                  : resignConfirming
                                  ? 'Confirm resign'
                                  : 'Resign game'
                              }
                              title={
                                isMultiplayerGame && (multiplayerRoom?.status === 'waiting' || moves.length === 0)
                                  ? 'Abort game'
                                  : resignConfirming
                                  ? 'Tap again to resign'
                                  : 'Resign game'
                              }
                              className={`min-h-[38px] ${
                                resignConfirming ? 'px-2.5' : 'min-w-[36px]'
                              } rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1 shrink-0 transition-colors ${
                                resignConfirming
                                  ? 'bg-rose-600 text-white'
                                  : 'app-surface-subtle text-rose-500 hover:opacity-85'
                              }`}
                            >
                              <Flag className="w-4 h-4" />
                              {resignConfirming && <span>Confirm?</span>}
                            </button>
                          </>
                        )}
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => setMobileSheetOpen(true)}
                          aria-label={`Open ${panelTitle}`}
                          title="Puzzle modes & filters"
                          className="lg:hidden min-h-[38px] min-w-[36px] rounded-xl inline-flex items-center justify-center shrink-0 app-primary-btn"
                        >
                          <List className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPuzzleHintLevel((l) => (l < 2 ? ((l + 1) as 0 | 1 | 2) : 2))}
                          aria-label="Puzzle hint"
                          title="Show puzzle hint"
                          className="min-h-[38px] min-w-[36px] rounded-xl inline-flex items-center justify-center app-surface-subtle shrink-0"
                        >
                          <Lightbulb className="w-4 h-4" style={{color: 'var(--app-primary)'}} />
                        </button>
                        {puzzleStatus === 'wrong' && (
                          <button
                            type="button"
                            onClick={() => {
                              setPuzzleFen(initialPuzzleState.fen);
                              setPuzzleStep(0);
                              setPuzzleStatus('playing');
                              setPuzzleHintLevel(0);
                              setPuzzleLastMove(initialPuzzleState.lastMove);
                              puzzleWrongAttemptedRef.current = false;
                              setBoardFeedback(null);
                            }}
                            aria-label="Retry puzzle"
                            title="Retry puzzle"
                            className="min-h-[38px] min-w-[36px] rounded-xl inline-flex items-center justify-center bg-rose-500 text-white shrink-0"
                          >
                            <RotateCcw className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setPuzzleIndex((i) => i + 1)}
                          aria-label="Next puzzle"
                          title="Next puzzle"
                          className="min-h-[38px] px-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1 app-secondary-btn shrink-0"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </>
                    )}

                    {/* Universal Pen Annotation Toggle (icon + color dot) */}
                    <button
                      type="button"
                      onClick={() => setPenMode((v) => !v)}
                      aria-label="Toggle board annotation pen"
                      title="Draw multi-color arrows & square highlights (or Right-click / 2-finger touch)"
                      className="min-h-[38px] min-w-[36px] px-2 rounded-xl inline-flex items-center justify-center gap-1 shrink-0 transition-colors"
                      style={
                        penMode
                          ? {backgroundColor: 'var(--app-primary-soft)', color: 'var(--app-primary)'}
                          : undefined
                      }
                    >
                      <PenLine className="w-4 h-4" />
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{backgroundColor: ANNOTATION_COLOR_HEX[penColor].arrow}}
                      />
                    </button>

                    {/* 2D / 3D Over-The-Board Perspective Toggle */}
                    <button
                      type="button"
                      onClick={handleToggleBoard3d}
                      aria-pressed={Boolean(settings.board3dEnabled)}
                      aria-label={settings.board3dEnabled ? 'Switch to 2D board' : 'Switch to 3D OTB board'}
                      title={
                        settings.board3dEnabled
                          ? '3D OTB perspective active — click to switch back to 2D'
                          : 'Switch to 3D Over-The-Board view with adjustable plane'
                      }
                      className="min-h-[38px] px-2 rounded-xl inline-flex items-center justify-center gap-1 text-[11px] font-semibold shrink-0 transition-colors"
                      style={
                        settings.board3dEnabled
                          ? {backgroundColor: 'var(--app-primary-soft)', color: 'var(--app-primary)'}
                          : {backgroundColor: 'var(--app-surface-subtle)', color: 'var(--app-text)'}
                      }
                    >
                      <Box className="w-3.5 h-3.5" />
                      <span>3D</span>
                    </button>
                  </div>

                  {/* Stepper Navigation Group (ALWAYS visible without scroll on Play, Analyze, Training) */}
                  {activeTab !== 'puzzles' && (
                    <div className="flex items-center gap-0.5 shrink-0 ml-auto">
                      <button
                        type="button"
                        onClick={() => {
                          if (activeTab === 'training') {
                            if (trainingSubTab === 'calc') setCalcReplayStep(0);
                            else if (trainingSubTab === 'traps') handleSelectTrapPly(0);
                            else if (trainingSubTab === 'study') handleSelectStudyPly(0);
                          } else {
                            jumpToMainPly(0);
                          }
                        }}
                        disabled={
                          activeTab === 'training'
                            ? trainingSubTab === 'quizzes' ||
                              (trainingSubTab === 'traps' && boundedTrapViewPly === 0) ||
                              (trainingSubTab === 'study' && boundedStudyPly === 0)
                            : currentPly === 0 && !variation
                        }
                        aria-label="First move"
                        title="Starting position (Move 0)"
                        className="min-h-[38px] min-w-[34px] sm:min-w-[38px] rounded-xl inline-flex items-center justify-center disabled:opacity-30 hover:opacity-80"
                      >
                        <ChevronFirst className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (activeTab === 'training') {
                            if (trainingSubTab === 'calc') {
                              setCalcReplayStep(Math.max(0, (calcReplayStep ?? 0) - 1));
                            } else if (trainingSubTab === 'traps') {
                              handleSelectTrapPly(boundedTrapViewPly - 1);
                            } else if (trainingSubTab === 'study') {
                              handleSelectStudyPly(boundedStudyPly - 1);
                            } else if (trainingSubTab === 'quizzes') {
                              resetQuizState((quizIndex - 1 + filteredQuizzes.length) % filteredQuizzes.length);
                            }
                          } else {
                            stepBack();
                          }
                        }}
                        disabled={
                          activeTab === 'training'
                            ? (trainingSubTab === 'traps' && boundedTrapViewPly === 0) ||
                              (trainingSubTab === 'study' && boundedStudyPly === 0)
                            : currentPly === 0 && !variation
                        }
                        aria-label="Previous move"
                        title={variation && variation.ply <= 1 ? 'Return to main game line' : 'Previous move'}
                        className="min-h-[38px] min-w-[36px] sm:min-w-[40px] rounded-xl inline-flex items-center justify-center disabled:opacity-30 hover:opacity-80"
                      >
                        <ChevronLeft className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (activeTab === 'training') {
                            if (trainingSubTab === 'calc') {
                              setCalcReplayStep(Math.min(activeCalcDrill.solutionSan.length, (calcReplayStep ?? 0) + 1));
                            } else if (trainingSubTab === 'traps') {
                              handleSelectTrapPly(boundedTrapViewPly + 1);
                            } else if (trainingSubTab === 'study') {
                              handleSelectStudyPly(boundedStudyPly + 1);
                            } else if (trainingSubTab === 'quizzes') {
                              resetQuizState(quizIndex);
                            }
                          } else {
                            stepForward();
                          }
                        }}
                        disabled={
                          activeTab === 'training'
                            ? (trainingSubTab === 'traps' && boundedTrapViewPly >= trapHistory.length) ||
                              (trainingSubTab === 'study' && boundedStudyPly >= studyHistory.length)
                            : variation
                            ? variation.ply >= variation.moves.length
                            : currentPly >= moves.length
                        }
                        aria-label="Next move"
                        title={variation ? 'Next move in sideline' : 'Next move'}
                        className="min-h-[38px] min-w-[36px] sm:min-w-[40px] rounded-xl inline-flex items-center justify-center disabled:opacity-30 hover:opacity-80"
                      >
                        <ChevronRight className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (activeTab === 'training') {
                            if (trainingSubTab === 'calc') setCalcReplayStep(activeCalcDrill.solutionSan.length);
                            else if (trainingSubTab === 'traps') handleSelectTrapPly(trapHistory.length);
                            else if (trainingSubTab === 'study') handleSelectStudyPly(studyHistory.length);
                          } else {
                            jumpToMainPly(moves.length);
                          }
                        }}
                        disabled={
                          activeTab === 'training'
                            ? trainingSubTab === 'quizzes' ||
                              (trainingSubTab === 'traps' && boundedTrapViewPly >= trapHistory.length) ||
                              (trainingSubTab === 'study' && boundedStudyPly >= studyHistory.length)
                            : !variation && currentPly >= moves.length
                        }
                        aria-label="Last move"
                        title={variation ? 'Jump to end of main game' : 'Latest move'}
                        className="min-h-[38px] min-w-[34px] sm:min-w-[38px] rounded-xl inline-flex items-center justify-center disabled:opacity-30 hover:opacity-80"
                      >
                        <ChevronLast className="w-5 h-5" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Live Coach, Fair Play & Full Move History Bar BELOW the transport bar */}
                <BoardCoachBar
                  activeTab={activeTab}
                  isMultiplayerGame={isMultiplayerGame}
                  isFairPlayActive={isFairPlayActive}
                  opponentType={opponentType}
                  isPlayingVsCpu={isPlayingVsCpu}
                  currentPly={currentPly}
                  totalMovesCount={moves.length}
                  moves={moves}
                  isStandardStart={initialFen === START_FEN}
                  initialTurn={initialTurn}
                  initialFullmoveNumber={initialFullmoveNumber}
                  onSelectPly={jumpToMainPly}
                  gameOverText={gameOverText}
                  coachEnabled={coachEnabled}
                  coachChecking={coachChecking}
                  coachFeedback={coachNudge}
                  onToggleCoach={handleToggleCoach}
                  onRetryCoachMove={handleUndo}
                  onShowCoachHint={(uci) => setHintUci(uci)}
                  onContinueCoach={() => {
                    if (coachNudge) coachApprovedPlyRef.current = coachNudge.ply;
                    setCoachNudge((prev) => (prev ? {...prev, blocking: false} : prev));
                    setHintUci(null);
                  }}
                  repertoireDrill={repertoireDrill}
                  analyzeCoach={analyzeCoachData}
                  puzzleStatus={puzzleStatus}
                  puzzleTurn={initialPuzzleState.turnColor}
                  puzzleStepNum={Math.floor(puzzleStep / 2) + 1}
                  puzzleTotalSteps={Math.max(1, Math.ceil(activePuzzle.solutionUci.length / 2))}
                  puzzleHintLevel={puzzleHintLevel}
                  puzzleHintText={
                    puzzleHintLevel === 1
                      ? `Move the piece on ${activePuzzle.solutionUci[puzzleStep]?.slice(0, 2) ?? ''}.`
                      : puzzleHintLevel === 2
                      ? `Play ${activePuzzle.solutionUci[puzzleStep] ?? ''}.`
                      : undefined
                  }
                  puzzleExplanation={initialPuzzleState.autoExplanation}
                  puzzleSolutionSan={initialPuzzleState.solutionSanPreview}
                  onPuzzleHint={() => setPuzzleHintLevel((l) => (l < 2 ? ((l + 1) as 0 | 1 | 2) : 2))}
                  onPuzzleRetry={() => {
                    setPuzzleFen(initialPuzzleState.fen);
                    setPuzzleStep(0);
                    setPuzzleStatus('playing');
                    setPuzzleHintLevel(0);
                    setPuzzleLastMove(initialPuzzleState.lastMove);
                    puzzleWrongAttemptedRef.current = false;
                    setBoardFeedback(null);
                  }}
                  onPuzzleNext={() => {
                    if (puzzleMode === 'woodpecker' && woodpeckerState) {
                      setWoodpeckerState((prev) =>
                        prev
                          ? {
                              ...prev,
                              currentIndex: Math.min(prev.puzzleIds.length, prev.currentIndex + 1),
                            }
                          : prev
                      );
                    } else {
                      setPuzzleIndex((i) => i + 1);
                    }
                  }}
                  trainingSubTab={trainingSubTab}
                  calcDrill={activeCalcDrill}
                  calcUserSans={calcUserSans}
                  calcPendingFrom={calcPendingFrom}
                  calcErrorMsg={calcErrorMsg}
                  calcStatus={calcStatus}
                  calcReplayStep={calcReplayStep}
                  onBackspaceCalc={() => {
                    setCalcUserSans((prev) => prev.slice(0, -1));
                    setCalcErrorMsg(null);
                  }}
                  onClearCalc={() => resetCalcDrill(calcIndex)}
                  onVerifyCalc={handleVerifyCalc}
                  onCalcReplayStepChange={setCalcReplayStep}
                  onNextCalc={() => resetCalcDrill((calcIndex + 1) % BLIND_CALC_DRILLS.length)}
                  quiz={activeQuiz}
                  quizStatus={quizStatus}
                  quizSelectedChoice={quizSelectedChoice}
                  quizShowIdeas={quizShowIdeas}
                  onSelectQuizChoice={handleSelectQuizChoice}
                  onToggleQuizIdeas={() => setQuizShowIdeas((v) => !v)}
                  onRetryQuiz={() => resetQuizState(quizIndex)}
                  onNextQuiz={() => resetQuizState((quizIndex + 1) % filteredQuizzes.length)}
                  trap={activeTrap}
                  trapMode={trapMode}
                  activeTrapLine={activeTrapLine}
                  trapViewPly={boundedTrapViewPly}
                  trapStatus={trapStatus}
                  trapStepIndex={trapStepProgress}
                  trapTotalSteps={trapTotalSteps}
                  trapShowHint={trapShowHint}
                  trapPromptText={trapPromptText}
                  onSelectTrapLine={handleSelectTrapLine}
                  onSelectTrapPly={handleSelectTrapPly}
                  onToggleTrapHint={() => setTrapShowHint((v) => !v)}
                  onRestartTrap={() => initTrapLine(trapIndex, activeTrapLine.kind, activeTrapLine.id)}
                  onNextTrap={() => handleSelectTrapIndex((trapIndex + 1) % OPENING_TRAPS.length)}
                  studyGame={studyBarGame}
                  studyViewPly={boundedStudyPly}
                  onSelectStudyPly={handleSelectStudyPly}
                  onOpenStudyInAnalyze={() => {
                    if (isViewingPersonalStudy && activePersonalStudy) {
                      const saved = studyToSavedGame(activePersonalStudy);
                      loadSavedGame(saved);
                      setActiveStudyId(activePersonalStudy.id);
                    } else {
                      const saved = studyGameToSavedGame(activeStudyGame);
                      loadSavedGame(saved);
                    }
                    setCurrentPly(boundedStudyPly);
                  }}
                  onOpenPlayerByName={handleOpenPlayerByName}
                />

                {activeTab === 'play' &&
                  isActiveMatch &&
                  !gameOverText &&
                  !isMultiplayerGame &&
                  Boolean(settings.preMoveChecklist) && (
                    <div className="pt-1.5">
                      <ThinkingChecklistCard resetKey={currentPly} />
                    </div>
                  )}
                </div>
              </div>

              {/* Desktop Fixed-Height Right Panel */}
              <aside
                className="hidden lg:flex flex-col w-[370px] xl:w-[410px] h-full max-h-[780px] min-h-0 app-surface rounded-3xl overflow-hidden shrink-0"
              >
                <div className="px-5 py-3 border-b flex items-center justify-between shrink-0" style={{borderColor: 'var(--app-border-subtle)'}}>
                  <h1 className="font-display text-sm font-bold">{panelTitle}</h1>
                  {activeTab === 'play' && (!isActiveMatch || gameOverText) && (
                    <span className="text-xs font-mono tabular-nums" style={{color: 'var(--app-muted)'}}>
                      Rating {playerRating.rating}
                    </span>
                  )}
                  {activeTab === 'analyze' && (
                    <button
                      type="button"
                      onClick={() => openFreeAnalysis()}
                      className="text-xs font-semibold hover:underline"
                      style={{color: 'var(--app-primary)'}}
                    >
                      Clear board
                    </button>
                  )}
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-5 flex flex-col">
                  {panelBody}
                </div>
              </aside>

              {/* Mobile Slide-Up Rounded Overlay Sheet with Fluid Swipe-Down-to-Dismiss */}
              <SwipeableSheet
                open={mobileSheetOpen}
                onClose={() => setMobileSheetOpen(false)}
                title={panelTitle}
                maxHeight="82dvh"
              >
                {panelBody}
              </SwipeableSheet>
            </div>
          );
        })()}
      </main>

      {/* macOS / Linux-Style Floating Rounded Dock (Desktop: Bottom / Left / Right; Mobile: Bottom) */}
      <AppDock
        activeTab={activeTab}
        onSelectTab={handleSelectDockTab}
        hasActiveMoreTool={hasActiveMoreTool}
        dockPosition={theme.dockPosition}
      />

      {/* Theme Studio Popover */}
      <ThemeStudioPopover
        open={themeStudioOpen}
        onClose={() => setThemeStudioOpen(false)}
        boardTheme={settings.boardTheme}
        onChangeBoardTheme={(id) => setSettings((prev) => ({...prev, boardTheme: id}))}
        themeMode={settings.themeMode ?? (settings.darkMode ? 'dark' : 'light')}
        onChangeThemeMode={(mode) => {
          const nextDark =
            mode === 'system'
              ? typeof window !== 'undefined' &&
                window.matchMedia('(prefers-color-scheme: dark)').matches
              : mode === 'dark';
          setSettings((prev) => ({...prev, themeMode: mode, darkMode: nextDark}));
        }}
      />

      {/* Import PGN / FEN Modal */}
      {importOpen && (
        <div
          className="fixed inset-0 z-[70] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]"
          onClick={() => setImportOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Import PGN or FEN"
        >
          <div
            className="w-full max-w-md rounded-3xl p-5 app-surface space-y-3"
            style={{boxShadow: 'var(--app-dock-shadow)'}}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold">Import PGN or FEN</h2>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                aria-label="Close"
                className="p-1.5 rounded-lg app-muted app-hover"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              rows={6}
              placeholder="Paste PGN or FEN here…"
              className="w-full rounded-2xl p-3 text-xs font-mono app-input resize-none"
            />
            {importError && <p className="text-xs text-rose-500">{importError}</p>}
            <button
              type="button"
              onClick={handleImportSubmit}
              className="w-full min-h-[42px] rounded-2xl text-xs font-semibold app-primary-btn inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Load onto board</span>
            </button>
          </div>
        </div>
      )}

      {/* Export PGN Modal (Copy or Download) */}
      {exportPgnOpen && (() => {
        const currentPgnText = buildCurrentPgn();
        return (
          <div
            className="fixed inset-0 z-[70] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]"
            onClick={() => setExportPgnOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Export PGN"
          >
            <div
              className="w-full max-w-md rounded-3xl p-5 app-surface space-y-3"
              style={{boxShadow: 'var(--app-dock-shadow)'}}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold">Export PGN</h2>
                <button
                  type="button"
                  onClick={() => setExportPgnOpen(false)}
                  aria-label="Close"
                  className="p-1.5 rounded-lg app-muted app-hover"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs" style={{color: 'var(--app-muted)'}}>
                Choose whether to copy the current game PGN to your clipboard or download it as a file.
              </p>
              <div className="rounded-2xl p-3 text-[11px] font-mono app-surface-subtle max-h-36 overflow-y-auto thin-scroll whitespace-pre-wrap break-words">
                {currentPgnText || 'No moves yet — empty game PGN.'}
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  disabled={!currentPgnText}
                  onClick={handleCopyCurrentPgn}
                  className="min-h-[42px] rounded-2xl text-xs font-semibold app-surface-subtle inline-flex items-center justify-center gap-1.5 disabled:opacity-45 hover:opacity-90 transition-opacity"
                >
                  {copiedPgn ? (
                    <Check className="w-4 h-4 text-emerald-500" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  <span>{copiedPgn ? 'Copied!' : 'Copy PGN'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleDownloadCurrentPgn();
                    setExportPgnOpen(false);
                  }}
                  className="min-h-[42px] rounded-2xl text-xs font-semibold app-primary-btn inline-flex items-center justify-center gap-1.5"
                >
                  <Download className="w-4 h-4" />
                  <span>Download .pgn</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Settings Modal */}
      {settingsOpen && (
        <Suspense fallback={null}>
          <SettingsModal
            open={settingsOpen}
            settings={settings}
            playerRating={playerRating}
            isOnline={isOnline}
            syncingData={syncingData}
            lastSyncAt={lastSyncAt}
            cachedPuzzlesCount={cachedPuzzles.length}
            signedInEmail={firebaseUser?.email ?? null}
            onDeleteAccount={async () => {
              if (!firebaseUser) return {ok: false, message: 'Not signed in.'};
              const res = await deleteAccountAndCloudData(firebaseUser.uid);
              if (res.ok) {
                setFirebaseUser(null);
                setIsLoggedIn(false);
                hasFetchedCloudForUidRef.current = null;
                syncedGameIdsRef.current.clear();
                localStorage.removeItem('shatranj_auth_logged_in');
                localStorage.removeItem('shatranj_active_room_id');
                setRejoinRoomId(null);
                showAppToast('Account and cloud data deleted.', 'success');
              }
              return res;
            }}
            onSyncLatestData={handleSyncData}
            onChange={(next) => {
              setSettings(next);
              if (next.engineElo !== settings.engineElo) {
                setSetupElo(next.engineElo);
              }
              if (next.playerName !== settings.playerName && next.playerName.trim()) {
                setUserProfile((prev) => ({
                  ...prev,
                  username: next.playerName.trim(),
                  updatedAt: new Date().toISOString(),
                }));
              }
            }}
            onResetRating={() => {
              setPlayerRating(DEFAULT_PLAYER_RATING);
              showAppToast('Rating reset to provisional default.', 'info');
            }}
            onExportProfile={() => {
              const data = exportProfileBackup();
              const blob = new Blob([JSON.stringify(data, null, 2)], {type: 'application/json'});
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `shatranj-backup-${new Date().toISOString().slice(0, 10)}.json`;
              a.click();
              URL.revokeObjectURL(url);
              showAppToast('Profile backup exported.', 'success');
            }}
            onImportProfile={(file) => {
              file
                .text()
                .then((txt) => {
                  const res = importProfileBackup(txt);
                  if (res.ok) {
                    const loadedProfile = loadUserProfile();
                    const loadedSettings = loadSettings();
                    setSettings({
                      ...loadedSettings,
                      playerName: loadedProfile.username || loadedSettings.playerName,
                    });
                    setSavedGames(loadSavedGames());
                    setPlayerRating(loadPlayerRating());
                    setPuzzleStats(loadPuzzleStats());
                    setUserProfile(loadedProfile);
                    setFollowedPlayers(loadFollowedPlayers());
                    showAppToast('Backup restored successfully.', 'success');
                  } else {
                    showAppToast(
                      res.error || 'Could not import backup. Make sure it is a valid Shatranj JSON file.',
                      'error',
                      {durationMs: 4500}
                    );
                  }
                })
                .catch(() => {
                  showAppToast('Could not read the selected backup file.', 'error');
                });
            }}
            onClose={() => setSettingsOpen(false)}
          />
        </Suspense>
      )}

      {/* My Profile Drawer (Full heavy stats, My Games, Online & Following) */}
      {myProfileOpen && (
        <Suspense fallback={null}>
        <MyProfileView
          profile={userProfile}
          savedGames={savedGames}
          playerRating={playerRating}
          puzzleStats={puzzleStats}
          followedPlayers={followedPlayers}
          hasPartialGame={Boolean(partialGame && !partialGame.isComplete && (partialGame.analyzedMoves?.length ?? 0) > 0)}
          partialLabel={
            partialGame ? `${partialGame.analyzedMoves?.length ?? 0} moves · ${partialGame.white} vs ${partialGame.black}` : undefined
          }
          isOnline={isOnline}
          cloudSynced={Boolean(cloudUserId)}
          initialTab={myProfileInitialTab}
          onClose={() => {
            setMyProfileOpen(false);
            setMyProfileInitialTab('games');
          }}
          onOpenFullStats={() => {
            setMyProfileOpen(false);
            setMyProfileInitialTab('games');
            setInsightsSubTab('stats');
            handleSelectDockTab('insights');
          }}
          onEditProfile={() => setProfileEditorOpen(true)}
          onLoadGame={loadSavedGame}
          onDeleteGame={(id) => {
            const idx = savedGames.findIndex((g) => g.id === id);
            const target = idx >= 0 ? savedGames[idx] : undefined;
            if (!target) return;

            setSavedGames((prev) => prev.filter((g) => g.id !== id));

            const finalizeDelete = () => {
              pendingDeleteTimersRef.current.delete(id);
              if (target.pgn) {
                try {
                  const parsed = new Chess();
                  parsed.loadPgn(target.pgn);
                  const startFen = (parsed.header().FEN as string) || START_FEN;
                  void deleteCachedReview(buildReviewCacheKey(target.pgn, startFen));
                } catch {
                  // ignore
                }
              }
              if (cloudUserId && isOnline) void deleteGameFromCloud(cloudUserId, id);
            };

            const existingTimer = pendingDeleteTimersRef.current.get(id);
            if (existingTimer) window.clearTimeout(existingTimer);
            const timerId = window.setTimeout(finalizeDelete, 5200);
            pendingDeleteTimersRef.current.set(id, timerId);

            showAppToast('Game deleted', 'info', {
              durationMs: 5000,
              actionLabel: 'Undo',
              onAction: () => {
                const pending = pendingDeleteTimersRef.current.get(id);
                if (pending) {
                  window.clearTimeout(pending);
                  pendingDeleteTimersRef.current.delete(id);
                }
                setSavedGames((prev) => {
                  if (prev.some((g) => g.id === id)) return prev;
                  const next = [...prev];
                  next.splice(Math.min(idx, next.length), 0, target);
                  return next;
                });
                dismissAppToast();
              },
            });
          }}
          onClearAllGames={() => {
            setSavedGames([]);
            savePartialGame(null);
            setPartialGame(null);
            syncedGameIdsRef.current.clear();
            void clearCachedReviews();
            if (cloudUserId && isOnline) void deleteAllGamesFromCloud(cloudUserId);
          }}
          onResumePartial={() => {
            if (!partialGame) return;
            const resumePass = partialGame.opponentType === 'pass_and_play';
            setInitialFen(partialGame.startFen ?? START_FEN);
            setMoves(partialGame.analyzedMoves ?? []);
            setCurrentPly(partialGame.currentPly);
            setVariation(null);
            setPlayerSide(partialGame.playerColor);
            setOrientation(partialGame.orientation);
            setWhiteLabel(partialGame.white);
            setBlackLabel(partialGame.black);
            if (resumePass) {
              setOpponentType('pass_and_play');
              setIsPassAndPlayGame(true);
              setIsPlayingVsCpu(false);
              if (partialGame.passAndPlayViewMode) {
                setPassAndPlayViewMode(partialGame.passAndPlayViewMode);
              }
            } else {
              setOpponentType('engine');
              setIsPassAndPlayGame(false);
              setIsPlayingVsCpu(true);
            }
            setGameOverText(null);
            setMyProfileOpen(false);
            setActiveTab('play');
          }}
          onOpenImport={() => setImportOpen(true)}
          onExportCurrentPgn={handleExportCurrentPgn}
          engineSettings={settings}
          onMergeSavedGames={(games) => setSavedGames(games)}
          onUpdateGameSummary={(gameId, summary, analyzedMoves, gameSnapshot) => {
            const patch: Partial<SavedGame> = {
              summary,
              ...(analyzedMoves && analyzedMoves.length > 0 ? {analyzedMoves} : {}),
            };
            const existingGame = savedGames.find((g) => g.id === gameId) ?? gameSnapshot;
            setSavedGames((prev) =>
              prev.map((g) => (g.id === gameId ? {...g, ...patch} : g))
            );
            if (existingGame && cloudUserId && isOnline) {
              const updatedGame: SavedGame = {...existingGame, ...patch};
              syncedGameIdsRef.current.add(toSafeGameDocId(updatedGame.id));
              void saveGameToCloud(cloudUserId, updatedGame);
            }
          }}
          onOpenPlayerProfile={openPlayerProfile}
          onToggleFollow={handleToggleFollow}
          onOpenFindPlayer={() => {
            returnStackRef.current.push({tab: activeTab, moreTool, reopenProfileTab: 'following'});
            if (returnStackRef.current.length > 8) {
              returnStackRef.current = returnStackRef.current.slice(-8);
            }
            setMyProfileOpen(false);
            setActiveTab('more');
            setMoreTool('players');
          }}
        />
        </Suspense>
      )}

      {/* Profile Editor & 2-Step Startup Onboarding Modal */}
      {(profileEditorOpen || !userProfile.setupCompleted) && (
        <Suspense fallback={null}>
        <ProfileEditorModal
          open={true}
          isOnboarding={!userProfile.setupCompleted}
          currentUser={firebaseUser}
          profile={userProfile}
          onGoogleAuthComplete={(u, hasExistingCloudProfile) => {
            setFirebaseUser(u);
            setIsLoggedIn(true);
            localStorage.setItem('shatranj_auth_logged_in', 'true');
            if (hasExistingCloudProfile) {
              setUserProfile((prev) => ({
                ...prev,
                username: prev.username && prev.username !== 'Player' ? prev.username : u.displayName || 'Player',
                avatarDataUrl: prev.avatarDataUrl || u.photoURL || undefined,
                preferredMode: 'online',
                setupCompleted: true,
                updatedAt: new Date().toISOString(),
              }));
              setProfileEditorOpen(false);
              showAppToast('Welcome back — restoring your cloud data…', 'success');
            } else {
              setUserProfile((prev) => ({
                ...prev,
                username: prev.username && prev.username !== 'Player' ? prev.username : u.displayName || '',
                avatarDataUrl: prev.avatarDataUrl || u.photoURL || undefined,
                preferredMode: 'online',
                updatedAt: new Date().toISOString(),
              }));
            }
            void recordUserPresence(u, 'online', {
              displayName: u.displayName || userProfile.username || 'Player',
              rating: playerRating.rating,
              rd: playerRating.rd,
            });
          }}
          onSave={(next) => {
            setUserProfile(next);
            if (next.username.trim()) {
              setSettings((prev) => ({...prev, playerName: next.username.trim()}));
            }
            setProfileEditorOpen(false);
          }}
          onClose={() => setProfileEditorOpen(false)}
        />
        </Suspense>
      )}

      {/* Player Profile Drawer (layers cleanly on top of My Profile!) */}
      {selectedProfilePlayer && (
        <Suspense fallback={null}>
          <PlayerProfileView
            player={selectedProfilePlayer}
            followedPlayers={followedPlayers}
            isOnline={isOnline}
            onClose={closePlayerProfile}
            onLoadGame={loadSavedGame}
            onToggleFollow={handleToggleFollow}
            onOpenPlayerProfile={openPlayerProfile}
          />
        </Suspense>
      )}

      {lobbyModalOpen && (
        <Suspense fallback={null}>
        <OnlinePlayersLobbyModal
          open={lobbyModalOpen}
          currentUser={firebaseUser}
          onOpenLogin={() => {
            setLobbyModalOpen(false);
            setLoginModalOpen(true);
          }}
          onEnterRoom={enterMultiplayerRoomGame}
          onChallengeSent={(chId, toName) => {
            setPendingChallengeId(chId);
            setPendingChallengeLabel(toName);
          }}
          pendingChallengeId={pendingChallengeId}
          pendingChallengeLabel={pendingChallengeLabel}
          onClearPendingChallenge={() => {
            setPendingChallengeId(null);
            setPendingChallengeLabel(null);
          }}
          onClose={() => setLobbyModalOpen(false)}
          myDisplayName={userProfile.username || firebaseUser?.displayName || 'Player'}
          myRating={playerRating.rating}
          myRd={playerRating.rd}
          initialJoinCode={inviteJoinCode}
        />
        </Suspense>
      )}

      <QuickStartModal
        open={
          quickStartOpen &&
          userProfile.setupCompleted &&
          !profileEditorOpen &&
          !loginModalOpen &&
          !lobbyModalOpen &&
          !botSelectModalOpen
        }
        onClose={() => setQuickStartOpen(false)}
        userRating={playerRating.rating}
        initialElo={setupElo}
        selectedBotId={selectedBotId}
        initialPassAndPlayView={passAndPlayViewMode}
        onSelectBot={(bot) => handleSelectBot(bot, 'custom')}
        onOpenBotCatalog={() => setBotSelectModalOpen(true)}
        onPlayFriend={() => {
          setQuickStartOpen(false);
          setLobbyModalOpen(true);
        }}
        onStartGame={handleQuickStartGame}
      />

      {botSelectModalOpen && (
        <Suspense fallback={null}>
        <BotSelectModal
          open={botSelectModalOpen}
          selectedBotId={selectedBotId}
          userRating={playerRating.rating}
          onSelectBot={(bot) => handleSelectBot(bot, 'custom')}
          onClose={() => setBotSelectModalOpen(false)}
        />
        </Suspense>
      )}

      {loginModalOpen && (
        <Suspense fallback={null}>
        <LoginModal
          open={loginModalOpen}
          currentUser={firebaseUser}
          syncing={syncingCloud}
          isActiveOnlineGame={isMultiplayerGame && !gameOverText}
          lastSyncAt={lastSyncAt}
          onSyncNow={() => void handleManualSyncNow()}
          onLoginSuccess={(u) => {
            setFirebaseUser(u);
            setIsLoggedIn(true);
            localStorage.setItem('shatranj_auth_logged_in', 'true');
            const nextProfile = {
              ...userProfile,
              username: userProfile.username?.trim() && userProfile.username !== 'Player' ? userProfile.username : u.displayName || '',
              avatarDataUrl: userProfile.avatarDataUrl || u.photoURL || undefined,
              setupCompleted: Boolean(userProfile.setupCompleted && userProfile.username?.trim() && userProfile.username !== 'Player'),
            };
            setUserProfile(nextProfile);
            if (nextProfile.username.trim()) {
              setSettings((prev) => ({...prev, playerName: nextProfile.username.trim()}));
            }
            if (!nextProfile.setupCompleted || !nextProfile.username.trim()) {
              setProfileEditorOpen(true);
            }
            void recordUserPresence(u, 'online', {
              displayName: nextProfile.username || u.displayName || 'Player',
              rating: playerRating.rating,
              rd: playerRating.rd,
            });
          }}
          onLogout={() => {
            setFirebaseUser(null);
            setIsLoggedIn(false);
            hasFetchedCloudForUidRef.current = null;
            localStorage.removeItem('shatranj_auth_logged_in');
            localStorage.removeItem('shatranj_active_room_id');
            setRejoinRoomId(null);
            if (isMultiplayerGame) {
              setIsMultiplayerGame(false);
              setMultiplayerRoomId(null);
              setMultiplayerRoom(null);
            }
            showAppToast('Signed out · Local games remain on this device.', 'info');
          }}
          onClose={() => setLoginModalOpen(false)}
        />
        </Suspense>
      )}

      {/* Abandon Active Game Confirmation Modal */}
      {abandonConfirmOpen && (
        <div
          className="fixed inset-0 z-[80] bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => {
            setAbandonConfirmOpen(false);
            pendingQuickStartRef.current = null;
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Abandon current game"
        >
          <div
            className="w-full max-w-xs rounded-3xl app-modal p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <h2 className="font-display text-base font-bold">Start a new game?</h2>
              <p className="text-xs app-muted leading-relaxed">
                Your current game is still in progress. Starting a new one will leave it behind.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setAbandonConfirmOpen(false);
                  pendingQuickStartRef.current = null;
                }}
                className="min-h-[40px] rounded-xl app-card text-xs font-semibold hover:opacity-90"
              >
                Keep playing
              </button>
              <button
                type="button"
                onClick={() => {
                  const params = pendingQuickStartRef.current;
                  pendingQuickStartRef.current = null;
                  setAbandonConfirmOpen(false);
                  if (params) executeQuickStartGame(params);
                }}
                className="min-h-[40px] rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors"
              >
                New game
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Global Lightweight Toast (supports Undo actions & feedback) */}
      {appToast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed left-1/2 -translate-x-1/2 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-[125] px-4 py-2.5 rounded-2xl text-xs font-medium shadow-lg flex items-center gap-3 max-w-[calc(100vw-2rem)] ${
            appToast.kind === 'error'
              ? 'bg-rose-600 text-white'
              : appToast.kind === 'success'
              ? 'bg-emerald-600 text-white'
              : 'bg-neutral-900/95 text-white'
          }`}
        >
          <span className="leading-snug">{appToast.message}</span>
          {appToast.actionLabel && appToast.onAction && (
            <button
              type="button"
              onClick={appToast.onAction}
              className="shrink-0 font-bold underline underline-offset-2 text-white hover:opacity-85"
            >
              {appToast.actionLabel}
            </button>
          )}
        </div>
      )}

      {backExitHintVisible && !appToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed left-1/2 -translate-x-1/2 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-[120] px-4 py-2 rounded-full bg-neutral-900/92 text-white text-xs font-medium shadow-lg pointer-events-none"
        >
          Press back again to exit
        </div>
      )}
      {/* Screen-reader live move announcements */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {moveAnnouncement}
      </div>

      {/* Spoiler-free Retry Your Mistake Quiz Modal */}
      {mistakeQuizOpen && (
        <Suspense fallback={null}>
          <MistakeQuizModal
            open={mistakeQuizOpen}
            moments={mistakeQuizMoments}
            boardTheme={settings.boardTheme}
            isDark={darkMode}
            soundEnabled={settings.soundEnabled}
            showCoordinates={settings.showCoordinates ?? true}
            showLegalMoves={settings.showLegalMoves ?? true}
            autoQueen={Boolean(settings.autoQueen)}
            onClose={() => setMistakeQuizOpen(false)}
            onComplete={() => completeDailyPlanStep('mistake')}
            onOpenInAnalyze={(moment) => {
              handleOpenMistakeMoment(moment.game, moment.ply);
            }}
          />
        </Suspense>
      )}
    </div>
  );
};
