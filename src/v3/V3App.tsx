import React, {Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Capacitor} from '@capacitor/core';
import {App as CapApp} from '@capacitor/app';
import {Chess, PieceSymbol, Square} from 'chess.js';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Clock,
  Copy,
  Crown,
  Download,
  Flag,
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
  RefreshCw,
  RotateCcw,
  Settings,
  Shield,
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
  EngineStatus,
  FollowedPlayer,
  GameSummaryStats,
  PuzzleItem,
  SavedGame,
  TIME_CONTROL_PRESETS,
  TimeControlConfig,
} from '../chess/types';
import {
  ANNOTATION_COLOR_HEX,
  AnnotationColor,
  BoardArrow,
  ChessBoard,
  PremoveMove,
} from '../components/ChessBoard';
import {EvalBar} from '../components/EvalBar';
import {EvalChart} from '../components/EvalChart';
import {PuzzlesTab, PuzzleThemeFilter} from '../components/PuzzlesTab';
import {AiCoachPanel} from '../components/AiCoachPanel';
import {
  loadTrainingProgress,
  loadWoodpeckerState,
  saveTrainingProgress,
  saveWoodpeckerState,
  TrainingProgress,
  WoodpeckerState,
} from '../chess/drillsStorage';
import {
  BLIND_CALC_DRILLS,
  OPENING_TRAPS,
  QuizCategory,
  STRATEGY_QUIZZES,
} from '../chess/trainingData';
import {MyProfileView, ProfileEditorModal} from '../components/MyProfileView';
import {LoginModal} from '../components/LoginModal';
import {OnlinePlayersLobbyModal} from '../components/OnlinePlayersLobbyModal';
import {
  saveUserDataToCloud,
  saveGameToCloud,
  deleteGameFromCloud,
  deleteAllGamesFromCloud,
  fetchUserDataFromCloud,
  setActiveRoomIdInCloud,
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
} from '../chess/firebaseSync';
import {User as FirebaseUser} from 'firebase/auth';
import {ShatranjIcon} from '../components/ShatranjIcon';
import {ClassificationBadge} from '../components/ClassificationBadge';
import {sharedEngine} from '../chess/engine';
import {CLASSIFICATION_META, classifyMove, computeGameSummary, evalToNumericCp, formatEval} from '../chess/classifier';
import {buildMoveCoachReport, explainPvLine} from '../chess/explainer';
import {CoachContextPayload} from '../chess/coachPrompts';
import {detectOpening, PopularOpening} from '../chess/openings';
import {EndgameItem} from '../chess/endgames';
import {CURATED_PUZZLE_LIST, pullLatestOnlinePuzzles, uciMoveLegal} from '../chess/puzzles';
import {
  buildReviewCacheKey,
  clearCachedReviews,
  deleteCachedReview,
  loadCachedReview,
  saveCachedReview,
} from '../chess/reviewCache';
import {parsePgnToSavedGame} from '../chess/importer';
import {playChessSound} from '../chess/sound';
import {preloadTop25Profiles} from '../chess/playerProfileCache';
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
} from '../chess/storage';
import {DEFAULT_PLAYER_RATING, PlayerRating, updateGlicko2} from '../chess/rating';
import {hexToRgba, ThemeStudioPopover, useV3Theme, V3ThemeProvider} from './v3Theme';
import {V3Dock, V3Tab} from './V3Dock';
import {V3PracticePanel} from './V3PracticePanel';
import {TrainingSubTab, TrapMode, V3TrainingPanel} from './V3TrainingPanel';
import {BOT_PROFILES, BotProfile} from '../chess/bots';

const BlindfoldView = lazy(() =>
  import('../components/BlindfoldView').then((m) => ({default: m.BlindfoldView}))
);
const BoardEditorView = lazy(() =>
  import('../components/BoardEditorView').then((m) => ({default: m.BoardEditorView}))
);
const ChessClockView = lazy(() =>
  import('../components/ChessClockView').then((m) => ({default: m.ChessClockView}))
);
const PlayerFinderPanel = lazy(() =>
  import('../components/PlayerFinderPanel').then((m) => ({default: m.PlayerFinderPanel}))
);
const PlayerProfileView = lazy(() =>
  import('../components/PlayerProfileView').then((m) => ({default: m.PlayerProfileView}))
);
const SettingsModal = lazy(() =>
  import('../components/SettingsModal').then((m) => ({default: m.SettingsModal}))
);
const V3GamesPanel = lazy(() =>
  import('./V3GamesPanel').then((m) => ({default: m.V3GamesPanel}))
);
import {BotSelectModal} from '../components/BotSelectModal';

type AnalyzeSub = 'lines' | 'moves' | 'review' | 'coach';
type MoreTool = 'menu' | 'clock' | 'editor' | 'players';

interface LiveCoachNudge {
  ply: number;
  fenBefore: string;
  fenAfter: string;
  userSan: string;
  userUci: string;
  bestMoveSan: string;
  bestMoveUci: string;
  bestLinePvSan: string[];
  evalBeforeStr: string;
  evalAfterStr: string;
  dropCp: number;
  severity: 'inaccuracy' | 'mistake' | 'blunder';
  summary: string;
  aiReply?: string;
  aiLoading?: boolean;
  aiError?: string;
}

const PanelSuspenseFallback: React.FC = () => (
  <div className="py-12 text-center text-xs" style={{color: 'var(--v3-muted)'}}>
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
  const clamped = Math.max(0, ms);
  const totalSec = Math.floor(clamped / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  if (clamped < 10_000) {
    const tenths = Math.floor((clamped % 1000) / 100);
    return `${m}:${String(s).padStart(2, '0')}.${tenths}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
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

export const V3App: React.FC = () => {
  const [settings, setSettings] = useState<EngineSettings>(loadSettings);

  useEffect(() => {
    saveSettings(settings);
    document.documentElement.classList.toggle('dark', settings.darkMode);
  }, [settings]);

  return (
    <V3ThemeProvider
      darkMode={settings.darkMode}
      onToggleDark={() => setSettings((s) => ({...s, darkMode: !s.darkMode}))}
    >
      <V3Workspace settings={settings} setSettings={setSettings} />
    </V3ThemeProvider>
  );
};

interface V3WorkspaceProps {
  settings: EngineSettings;
  setSettings: React.Dispatch<React.SetStateAction<EngineSettings>>;
}

const V3Workspace: React.FC<V3WorkspaceProps> = ({settings, setSettings}) => {
  const {theme, darkMode, cssVars} = useV3Theme();

  // ---- Navigation & modals ----
  const [activeTab, setActiveTab] = useState<V3Tab>('play');
  const [moreTool, setMoreTool] = useState<MoreTool>('menu');
  const [analyzeSub, setAnalyzeSub] = useState<AnalyzeSub>('lines');
  const [playPositionMode, setPlayPositionMode] = useState<'standard' | 'openings' | 'endgames' | 'custom'>('standard');
  const [boardEditorReturnToPlay, setBoardEditorReturnToPlay] = useState<boolean>(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState<boolean>(false);
  const [themeStudioOpen, setThemeStudioOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);

  // ---- Profiles & social ----
  const [userProfile, setUserProfile] = useState<UserProfile>(loadUserProfile);
  const [myProfileOpen, setMyProfileOpen] = useState(false);
  const [profileEditorOpen, setProfileEditorOpen] = useState(false);
  const [followedPlayers, setFollowedPlayers] = useState<FollowedPlayer[]>(loadFollowedPlayers);
  const [selectedProfilePlayer, setSelectedProfilePlayer] = useState<FollowedPlayer | null>(null);

  // Android hardware back button support for Capacitor APK
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let removeListener: (() => Promise<void>) | null = null;
    void CapApp.addListener('backButton', ({canGoBack}) => {
      if (profileEditorOpen) {
        setProfileEditorOpen(false);
      } else if (myProfileOpen) {
        setMyProfileOpen(false);
      } else if (selectedProfilePlayer) {
        setSelectedProfilePlayer(null);
      } else if (settingsOpen) {
        setSettingsOpen(false);
      } else if (importOpen) {
        setImportOpen(false);
      } else if (themeStudioOpen) {
        setThemeStudioOpen(false);
      } else if (moreTool !== 'menu' && activeTab === 'more') {
        setMoreTool('menu');
      } else if (mobileSheetOpen) {
        setMobileSheetOpen(false);
      } else if (activeTab !== 'play') {
        setActiveTab('play');
      } else if (canGoBack) {
        window.history.back();
      } else {
        void CapApp.exitApp();
      }
    }).then((handle) => {
      removeListener = () => handle.remove();
    });
    return () => {
      if (removeListener) void removeListener();
    };
  }, [
    activeTab,
    importOpen,
    mobileSheetOpen,
    moreTool,
    myProfileOpen,
    profileEditorOpen,
    selectedProfilePlayer,
    settingsOpen,
    themeStudioOpen,
  ]);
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
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [lobbyModalOpen, setLobbyModalOpen] = useState(false);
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
  const [passAndPlayAutoFlip, setPassAndPlayAutoFlip] = useState<boolean>(false);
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
  const [orientation, setOrientation] = useState<Color>('w');
  const [isPlayingVsCpu, setIsPlayingVsCpu] = useState<boolean>(false);
  const isActiveMatch = isPlayingVsCpu || isMultiplayerGame || isPassAndPlayGame;
  const [playerSide, setPlayerSide] = useState<Color>('w');
  const [gameOverText, setGameOverText] = useState<string | null>(null);
  const [cpuThinking, setCpuThinking] = useState<boolean>(false);
  const [resignConfirming, setResignConfirming] = useState<boolean>(false);
  const [drawOfferBusy, setDrawOfferBusy] = useState<boolean>(false);
  const [drawOfferStatusMsg, setDrawOfferStatusMsg] = useState<string | null>(null);
  const [penMode, setPenMode] = useState<boolean>(false);
  const [penColor, setPenColor] = useState<AnnotationColor>('orange');
  const [clearAnnotationsSignal, setClearAnnotationsSignal] = useState<number>(0);
  const [coachEnabled, setCoachEnabled] = useState<boolean>(false);
  const [coachChecking, setCoachChecking] = useState<boolean>(false);
  const [coachNudge, setCoachNudge] = useState<LiveCoachNudge | null>(null);
  const coachApprovedPlyRef = useRef<number>(0);
  const [premoves, setPremoves] = useState<PremoveMove[]>([]);
  const [hintUci, setHintUci] = useState<string | null>(null);
  const [autoAiAnalyze, setAutoAiAnalyze] = useState<boolean>(false);
  const [analysisWaitForAi, setAnalysisWaitForAi] = useState<boolean>(false);
  const [analysisAiThinking, setAnalysisAiThinking] = useState<boolean>(false);
  const [selectedLineIdx, setSelectedLineIdx] = useState<number>(0);
  const [gameTitle, setGameTitle] = useState<string>('Free board');
  const [gameRated, setGameRated] = useState<boolean>(true);
  const [whiteLabel, setWhiteLabel] = useState<string>('White');
  const [blackLabel, setBlackLabel] = useState<string>('Black');

  // ---- Setup preferences ----
  const [setupTc, setSetupTc] = useState<TimeControlConfig>(TIME_CONTROL_PRESETS[4]);
  const [setupElo, setSetupElo] = useState<number>(settings.engineElo);
  const [selectedBotId, setSelectedBotId] = useState<string>('magnus');
  const [opponentEngineMode, setOpponentEngineMode] = useState<'bot' | 'slider'>('bot');
  const [botSelectModalOpen, setBotSelectModalOpen] = useState<boolean>(false);
  const activeBot = useMemo(
    () => BOT_PROFILES.find((b) => b.id === selectedBotId) ?? BOT_PROFILES[0],
    [selectedBotId]
  );
  const handleSelectBot = useCallback((bot: BotProfile) => {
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

  // ---- Engine & review ----
  const [engineLines, setEngineLines] = useState<EngineLine[]>([]);
  const [engineStatus, setEngineStatus] = useState<EngineStatus>({
    state: 'idle',
    name: 'Stockfish',
    detail: 'Ready',
  });
  const [reviewSummary, setReviewSummary] = useState<GameSummaryStats | null>(null);
  const [reviewing, setReviewing] = useState<boolean>(false);
  const [reviewProgress, setReviewProgress] = useState<{done: number; total: number}>({done: 0, total: 0});
  const cancelReviewRef = useRef<boolean>(false);

  // ---- Persistence ----
  const [savedGames, setSavedGames] = useState<SavedGame[]>(loadSavedGames);
  const [playerRating, setPlayerRating] = useState<PlayerRating>(loadPlayerRating);
  const [partialGame, setPartialGame] = useState(() => loadPartialGame());

  // ---- Puzzles ----
  const [cachedPuzzles, setCachedPuzzles] = useState<PuzzleItem[]>(loadCachedPuzzles);
  const [blunderPuzzles, setBlunderPuzzles] = useState<PuzzleItem[]>(loadBlunderPuzzles);
  const [puzzleMode, setPuzzleMode] = useState<'tactics' | 'mistakes' | 'woodpecker'>('tactics');
  const [puzzleThemeFilter, setPuzzleThemeFilter] = useState<PuzzleThemeFilter>('all');
  const [woodpeckerState, setWoodpeckerState] = useState<WoodpeckerState | null>(loadWoodpeckerState);
  const [woodpeckerElapsedMs, setWoodpeckerElapsedMs] = useState(0);
  const [puzzleStats, setPuzzleStats] = useState<PuzzleStats>(loadPuzzleStats);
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
    if (puzzleMode === 'mistakes' && blunderPuzzles.length > 0) return blunderPuzzles;
    if (puzzleMode === 'woodpecker' && woodpeckerState) {
      const byId = new Map(allPuzzles.map((p) => [p.id, p]));
      const list = woodpeckerState.puzzleIds.map((id) => byId.get(id)).filter(Boolean) as PuzzleItem[];
      if (list.length > 0) return list;
    }
    return filteredTacticsPuzzles;
  }, [puzzleMode, blunderPuzzles, woodpeckerState, allPuzzles, filteredTacticsPuzzles]);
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
  }, [puzzleMode, woodpeckerState]);
  const [puzzleFen, setPuzzleFen] = useState<string>(initialPuzzleState.fen);
  const [puzzleStep, setPuzzleStep] = useState(0);
  const [puzzleStatus, setPuzzleStatus] = useState<'playing' | 'solved' | 'wrong'>('playing');
  const [puzzleHintLevel, setPuzzleHintLevel] = useState<0 | 1 | 2>(0);
  const [puzzleLastMove, setPuzzleLastMove] = useState<{from: string; to: string} | undefined>(
    initialPuzzleState.lastMove
  );
  const [loadingDailyPuzzle, setLoadingDailyPuzzle] = useState(false);

  // ---- Training Hub state (Blind Calculation, Topic Quizzes, Opening Traps) ----
  const [trainingSubTab, setTrainingSubTab] = useState<TrainingSubTab>('calc');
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
  const [trapFen, setTrapFen] = useState<string>(START_FEN);
  const [trapStep, setTrapStep] = useState<number>(0);
  const [trapStatus, setTrapStatus] = useState<'playing' | 'solved' | 'wrong'>('playing');
  const [trapShowHint, setTrapShowHint] = useState<boolean>(false);
  const [trapLastMove, setTrapLastMove] = useState<{from: string; to: string} | undefined>(undefined);

  useEffect(() => {
    saveTrainingProgress(trainingProgress);
  }, [trainingProgress]);

  const turnStartRef = useRef<number>(Date.now());
  const activeSavedGameIdRef = useRef<string | null>(null);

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
    sharedEngine.setCloudAllowed(isOnline);
    preloadTop25Profiles(isOnline).catch(() => {});
  }, [isOnline]);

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

  // Mark presence offline gently on tab close (no 45s polling loop!)
  useEffect(() => {
    if (!firebaseUser) return;
    const onUnload = () => {
      try {
        void recordUserPresence(firebaseUser, 'offline', {
          displayName: latestPresenceCtxRef.current.userProfile.username || firebaseUser.displayName || 'Player',
          rating: latestPresenceCtxRef.current.playerRating.rating,
          rd: latestPresenceCtxRef.current.playerRating.rd,
        });
      } catch {
        // ignore
      }
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [firebaseUser]);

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
          if (!gameMap.has(safeId)) {
            gameMap.set(safeId, {...g, id: safeId});
            gamesToPushUp.push(g);
          }
        }
      }
      const mergedGames = Array.from(gameMap.values()).sort((a, b) =>
        (b.date || '').localeCompare(a.date || '')
      );
      setSavedGames(mergedGames);
      saveGamesList(mergedGames);

      // Push any offline games (and migrate legacy inline games if any) into /users/{uid}/games subcollection
      const toMigrate = [...gamesToPushUp, ...(cloudData.legacySavedGames ?? []).slice(0, 50)];
      for (const g of toMigrate.slice(0, 40)) {
        const safeId = toSafeGameDocId(g.id);
        if (!syncedGameIdsRef.current.has(safeId) || gamesToPushUp.includes(g)) {
          syncedGameIdsRef.current.add(safeId);
          void saveGameToCloud(cloudUserId, g);
        }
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

      // Merge followed players by id
      if (cloudData.followedPlayers && Array.isArray(cloudData.followedPlayers)) {
        const fMap = new Map<string, FollowedPlayer>();
        for (const p of cloudData.followedPlayers) if (p?.id) fMap.set(p.id, p);
        for (const p of local.followedPlayers) if (p?.id) fMap.set(p.id, p);
        const mergedFollows = Array.from(fMap.values());
        setFollowedPlayers(mergedFollows);
        saveFollowedPlayers(mergedFollows);
      }

      // Apply synced settings (preserving local boardTheme if cloud doesn't have one)
      if (cloudData.settings && typeof cloudData.settings === 'object') {
        const mergedSettings = {...local.settings, ...cloudData.settings};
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

  // Push all unsynced completed/imported local games to /users/{uid}/games subcollection
  useEffect(() => {
    if (!cloudUserId || !isOnline) return;
    const unsynced = savedGames.filter((g) => {
      if (!g?.id || !g?.pgn || g.result === '*') return false;
      return !syncedGameIdsRef.current.has(toSafeGameDocId(g.id));
    });
    if (unsynced.length === 0) return;
    for (const g of unsynced.slice(0, 100)) {
      const safeId = toSafeGameDocId(g.id);
      syncedGameIdsRef.current.add(safeId);
      void saveGameToCloud(cloudUserId, g);
    }
  }, [cloudUserId, isOnline, savedGames]);

  // Reset puzzle board whenever puzzle changes (applying setupMoveUci when present, e.g. Lichess Daily)
  useEffect(() => {
    setPuzzleFen(initialPuzzleState.fen);
    setPuzzleStep(0);
    setPuzzleStatus('playing');
    setPuzzleHintLevel(0);
    setPuzzleLastMove(initialPuzzleState.lastMove);
  }, [initialPuzzleState]);

  // ---- Derived board state ----
  const currentFen = useMemo(() => {
    if (currentPly <= 0) return initialFen;
    return moves[currentPly - 1]?.fenAfter ?? initialFen;
  }, [currentPly, initialFen, moves]);

  const currentChess = useMemo(() => {
    try {
      return new Chess(currentFen);
    } catch {
      return new Chess();
    }
  }, [currentFen]);

  const lastMove = useMemo(() => {
    if (currentPly <= 0) return undefined;
    const m = moves[currentPly - 1];
    return m ? {from: m.from, to: m.to} : undefined;
  }, [currentPly, moves]);

  const currentOpening = useMemo(
    () => (initialFen === START_FEN && currentPly > 0 ? detectOpening(moves.slice(0, currentPly).map((m) => m.san)) : null),
    [currentPly, initialFen, moves]
  );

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
    if (isMatch) {
      setCalcStatus('solved');
      setCalcReplayStep(0);
      if (settings.soundEnabled) playChessSound('puzzle-ok');
      setTrainingProgress((prev) => ({
        ...prev,
        calcAttempts: prev.calcAttempts + 1,
        calcStreak: prev.calcStreak + 1,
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
  }, [activeCalcDrill, calcUserSans, settings.soundEnabled]);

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
    [activeQuiz, quizStatus, settings.soundEnabled]
  );

  const activeTrap = OPENING_TRAPS[trapIndex % OPENING_TRAPS.length];
  const trapUserSide: Color =
    trapMode === 'execute' ? activeTrap.trapSide : activeTrap.trapSide === 'w' ? 'b' : 'w';
  const trapLineSan = trapMode === 'execute' ? activeTrap.executeMovesSan : activeTrap.refuteMovesSan;

  const [trapReplayStep, setTrapReplayStep] = useState<number>(0);
  const trapDisplayFen = useMemo(() => {
    const g = new Chess(trapFen);
    for (const san of trapLineSan.slice(0, trapReplayStep)) {
      try {
        g.move(san);
      } catch {
        break;
      }
    }
    return g.fen();
  }, [trapFen, trapLineSan, trapReplayStep]);

  const initTrapDrill = useCallback((idx: number, mode: TrapMode) => {
    const t = OPENING_TRAPS[((idx % OPENING_TRAPS.length) + OPENING_TRAPS.length) % OPENING_TRAPS.length];
    const baseMoves =
      mode === 'execute'
        ? t.setupMovesSan
        : [...t.setupMovesSan, ...t.executeMovesSan].slice(0, t.refuteBranchAt);
    const g = new Chess();
    let last: {from: string; to: string} | undefined;
    for (const san of baseMoves) {
      try {
        const mv = g.move(san);
        if (mv) last = {from: mv.from, to: mv.to};
      } catch {
        break;
      }
    }
    setTrapFen(g.fen());
    setTrapReplayStep(0);
    setTrapStep(0);
    setTrapStatus('playing');
    setTrapShowHint(false);
    setTrapLastMove(last);
  }, []);

  useEffect(() => {
    initTrapDrill(trapIndex, trapMode);
  }, [initTrapDrill, trapIndex, trapMode]);

  useEffect(() => {
    if (activeTab !== 'training' || trainingSubTab !== 'traps' || trapStatus !== 'playing') return;
    if (trapStep >= trapLineSan.length) return;
    let g: Chess;
    try {
      g = new Chess(trapFen);
    } catch {
      return;
    }
    if (g.turn() === trapUserSide) return;
    const targetSan = trapLineSan[trapStep];
    const timer = window.setTimeout(() => {
      try {
        const mv = g.move(targetSan);
        if (!mv) return;
        setTrapFen(g.fen());
        setTrapLastMove({from: mv.from, to: mv.to});
        if (settings.soundEnabled) playChessSound(mv.captured ? 'capture' : 'move');
        const nextStep = trapStep + 1;
        setTrapStep(nextStep);
        if (nextStep >= trapLineSan.length) {
          setTrapStatus('solved');
        }
      } catch {
        // ignore invalid move
      }
    }, 420);
    return () => window.clearTimeout(timer);
  }, [activeTab, settings.soundEnabled, trapFen, trapLineSan, trapStatus, trapStep, trapUserSide, trainingSubTab]);

  const trapExpectedHintUci = useMemo(() => {
    if (!trapShowHint || trapStatus !== 'playing' || trapStep >= trapLineSan.length) return null;
    try {
      const g = new Chess(trapFen);
      if (g.turn() !== trapUserSide) return null;
      const mv = g.move(trapLineSan[trapStep]);
      return mv ? `${mv.from}${mv.to}${mv.promotion ?? ''}` : null;
    } catch {
      return null;
    }
  }, [trapFen, trapLineSan, trapShowHint, trapStatus, trapStep, trapUserSide]);

  const handleTrapMove = useCallback(
    (from: Square, to: Square, promotion?: PieceSymbol): boolean => {
      if (trapStatus !== 'playing' || trapStep >= trapLineSan.length) return false;
      const gCheck = new Chess(trapFen);
      let expectedMv;
      try {
        expectedMv = gCheck.move(trapLineSan[trapStep]);
      } catch {
        return false;
      }
      if (!expectedMv) return false;
      const gPlayed = new Chess(trapFen);
      let mv;
      try {
        mv = gPlayed.move({from, to, promotion});
      } catch {
        return false;
      }
      if (!mv) return false;
      if (mv.from !== expectedMv.from || mv.to !== expectedMv.to) {
        setTrapStatus('wrong');
        if (settings.soundEnabled) playChessSound('puzzle-fail');
        return false;
      }
      setTrapFen(gPlayed.fen());
      setTrapLastMove({from, to});
      setTrapShowHint(false);
      if (settings.soundEnabled) playChessSound(mv.captured ? 'capture' : 'move');
      const nextStep = trapStep + 1;
      setTrapStep(nextStep);
      if (nextStep >= trapLineSan.length) {
        setTrapStatus('solved');
        if (settings.soundEnabled) playChessSound('puzzle-ok');
        setTrainingProgress((prev) => ({
          ...prev,
          trapExecutedIds:
            trapMode === 'execute' && !prev.trapExecutedIds.includes(activeTrap.id)
              ? [...prev.trapExecutedIds, activeTrap.id]
              : prev.trapExecutedIds,
          trapRefutedIds:
            trapMode === 'refute' && !prev.trapRefutedIds.includes(activeTrap.id)
              ? [...prev.trapRefutedIds, activeTrap.id]
              : prev.trapRefutedIds,
        }));
      }
      return true;
    },
    [activeTrap.id, settings.soundEnabled, trapFen, trapLineSan, trapMode, trapStatus, trapStep]
  );

  const trapPromptText =
    trapStatus === 'solved'
      ? trapMode === 'execute'
        ? 'Trap complete!'
        : 'Trap refuted safely!'
      : trapStatus === 'wrong'
      ? 'Wrong continuation — reset to retry'
      : (() => {
          try {
            const turn = new Chess(trapFen).turn();
            return turn === trapUserSide
              ? `Play ${trapUserSide === 'w' ? 'White' : 'Black'}'s ${trapMode === 'execute' ? 'trap' : 'refutation'} move`
              : 'Opponent moving…';
          } catch {
            return 'Play on the board';
          }
        })();

  const material = useMemo(() => computeMaterialDiff(currentFen), [currentFen]);
  const matDiffW = material.white - material.black;

  const isInlineToolView =
    activeTab === 'blindfold' || (activeTab === 'more' && (moreTool === 'clock' || moreTool === 'editor'));

  // ---- Save partial game automatically while playing CPU ----
  useEffect(() => {
    if (!isPlayingVsCpu || gameOverText || moves.length === 0) return;
    const g = new Chess(initialFen === START_FEN ? undefined : initialFen);
    for (const m of moves) {
      try {
        g.move(m.san);
      } catch {
        break;
      }
    }
    const next = {
      pgn: g.pgn(),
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
      analyzedMoves: moves,
    };
    setPartialGame(next);
    savePartialGame(next);
  }, [
    blackLabel,
    currentFen,
    currentPly,
    gameOverText,
    initialFen,
    isPlayingVsCpu,
    moves,
    orientation,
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

  const finalizedRoomIdRef = useRef<string | null>(null);
  const timeoutSentRef = useRef<string | null>(null);
  const lastClockTickRef = useRef<number>(performance.now());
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

  // ---- Accurate performance.now() delta clock (zero drift when backgrounded; pauses for Live Coach review) ----
  useEffect(() => {
    if (gameOverText || activeTc.baseSeconds <= 0 || currentPly === 0) return;
    if (!isActiveMatch) return;
    if (isMultiplayerGame && multiplayerRoom?.status !== 'active') return;
    if (coachChecking || coachNudge) return;
    lastClockTickRef.current = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.max(0, now - lastClockTickRef.current);
      lastClockTickRef.current = now;
      const turn = currentChess.turn();
      if (turn === 'w') {
        setWhiteClockMs((prev) => Math.max(0, prev - dt));
      } else {
        setBlackClockMs((prev) => Math.max(0, prev - dt));
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [activeTc.baseSeconds, coachChecking, coachNudge, currentChess, currentPly, gameOverText, isActiveMatch, isMultiplayerGame, multiplayerRoom?.status]);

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

  // ---- Live Stockfish analysis in Analyze tab ----
  useEffect(() => {
    if (activeTab !== 'analyze' || reviewing || !settings.autoAnalyze || isMultiplayerGame) return;
    let active = true;
    const timer = window.setTimeout(() => {
      sharedEngine
        .analyzePosition(currentFen, settings, (lines, status) => {
          if (!active) return;
          setEngineLines(lines);
          setEngineStatus(status);
          if (lines[0]) {
            setMoves((prev) => {
              if (currentPly <= 0 || currentPly > prev.length) return prev;
              const target = prev[currentPly - 1];
              if (!target || target.classification) return prev;
              const copy = [...prev];
              copy[currentPly - 1] = {...target, evalAfter: lines[0].score};
              return copy;
            });
          }
        })
        .catch(() => {});
    }, 120);
    return () => {
      active = false;
      window.clearTimeout(timer);
      sharedEngine.stop();
    };
  }, [activeTab, currentFen, currentPly, reviewing, settings]);

  // ---- Keyboard navigation for board & move list ----
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const isBoardTab = activeTab === 'play' || activeTab === 'analyze';
      if (!isBoardTab) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setCurrentPly((p) => Math.max(0, p - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setCurrentPly((p) => Math.min(moves.length, p + 1));
      } else if (e.key === 'Home') {
        e.preventDefault();
        setCurrentPly(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setCurrentPly(moves.length);
      } else if (e.key === 'f' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setOrientation((o) => (o === 'w' ? 'b' : 'w'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, moves.length]);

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
      const id = wasMultiplayer && roomSnapshot?.roomId ? `mp-${roomSnapshot.roomId}` : `v3-${Date.now()}`;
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

      const thinkTimeMs = !isCpuMove ? Math.max(250, Date.now() - turnStartRef.current) : undefined;
      turnStartRef.current = Date.now();

      const nextPly = currentPly + 1;
      const newEntry: AnalyzedMove = {
        ply: nextPly,
        san: mv.san,
        uci: `${mv.from}${mv.to}${mv.promotion ?? ''}`,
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

      if (isPassAndPlayGame && passAndPlayAutoFlip && !baseChess.isGameOver()) {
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
      isMultiplayerGame,
      isPassAndPlayGame,
      isPlayingVsCpu,
      moves,
      multiplayerRoom?.status,
      multiplayerRoomId,
      myMultiplayerSide,
      passAndPlayAutoFlip,
      settings.soundEnabled,
      whiteClockMs,
    ]
  );

  // ---- Play with Coach: inspect player's move vs Stockfish before CPU replies ----
  useEffect(() => {
    if (!coachEnabled || !isPlayingVsCpu || gameOverText || currentPly !== moves.length || currentPly === 0) {
      return;
    }
    const lastMv = moves[currentPly - 1];
    if (!lastMv || lastMv.color !== playerSide || currentChess.isGameOver()) return;
    if (coachApprovedPlyRef.current === currentPly) return;

    let cancelled = false;
    setCoachChecking(true);
    const fullStrength = {...settings, limitByElo: false, engineSkill: 20};
    sharedEngine
      .evaluateOnce(lastMv.fenBefore, 8, 2, fullStrength)
      .then(async (beforeLines) => {
        if (cancelled) return null;
        const afterLines = await sharedEngine.evaluateOnce(lastMv.fenAfter, 8, 1, fullStrength);
        if (cancelled) return null;
        return [beforeLines, afterLines] as const;
      })
      .then((res) => {
        if (!res || cancelled) return;
        const [beforeLines, afterLines] = res;
        const evalBefore = beforeLines[0]?.score;
        const evalAfter = afterLines[0]?.score;
        const bestMoveUci = beforeLines[0]?.pvUci?.[0] ?? lastMv.uci;
        const bestMoveSan = beforeLines[0]?.pvSan?.[0] ?? lastMv.san;
        const bestLinePvSan = beforeLines[0]?.pvSan ?? [];

        if (!evalBefore || !evalAfter) {
          coachApprovedPlyRef.current = currentPly;
          return;
        }

        const beforeCp = evalToNumericCp(evalBefore);
        const afterCp = evalToNumericCp(evalAfter);
        const dropCp = playerSide === 'w' ? beforeCp - afterCp : afterCp - beforeCp;
        const cls = classifyMove({
          color: lastMv.color,
          fenBefore: lastMv.fenBefore,
          uci: lastMv.uci,
          sanHistoryUpToMove: moves.slice(0, currentPly).map((m) => m.san),
          evalBefore,
          evalAfter,
          bestMoveUci,
          secondBestEval: beforeLines[1]?.score,
        });

        const playedBase = lastMv.uci.slice(0, 4);
        const bestBase = bestMoveUci.slice(0, 4);
        const shouldNudge =
          playedBase !== bestBase &&
          (cls.classification === 'blunder' ||
            cls.classification === 'mistake' ||
            cls.classification === 'miss' ||
            dropCp >= 100);

        if (!shouldNudge) {
          coachApprovedPlyRef.current = currentPly;
          return;
        }

        const severity: 'inaccuracy' | 'mistake' | 'blunder' =
          cls.classification === 'blunder'
            ? 'blunder'
            : cls.classification === 'mistake' || cls.classification === 'miss'
            ? 'mistake'
            : 'inaccuracy';

        const report = buildMoveCoachReport(
          {
            ...lastMv,
            classification: cls.classification,
            evalBefore,
            evalAfter,
            bestMoveUci,
            bestMoveSan,
            bestLinePvSan,
          },
          beforeLines
        );

        setCoachNudge({
          ply: currentPly,
          fenBefore: lastMv.fenBefore,
          fenAfter: lastMv.fenAfter,
          userSan: lastMv.san,
          userUci: lastMv.uci,
          bestMoveSan,
          bestMoveUci,
          bestLinePvSan,
          evalBeforeStr: formatEval(evalBefore),
          evalAfterStr: formatEval(evalAfter),
          dropCp,
          severity,
          summary: report.summary,
        });
      })
      .catch(() => {
        if (!cancelled) {
          coachApprovedPlyRef.current = currentPly;
        }
      })
      .finally(() => {
        if (!cancelled) setCoachChecking(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coachEnabled, currentChess, currentPly, gameOverText, isPlayingVsCpu, moves.length, playerSide]);

  const handleAskCoachAiWhy = useCallback(async () => {
    if (!coachNudge || coachNudge.aiLoading || !isOnline) return;
    setCoachNudge((prev) => (prev ? {...prev, aiLoading: true, aiError: undefined} : prev));
    const payload: CoachContextPayload = {
      fen: coachNudge.fenBefore,
      turn: playerSide,
      lastMove: {
        ply: coachNudge.ply,
        san: coachNudge.userSan,
        uci: coachNudge.userUci,
        classification: coachNudge.severity,
        evalBefore: coachNudge.evalBeforeStr,
        evalAfter: coachNudge.evalAfterStr,
        bestMoveSan: coachNudge.bestMoveSan,
        bestLinePvSan: coachNudge.bestLinePvSan,
      },
      playerRating: playerRating.rating,
    };
    try {
      const resp = await fetch('/api/coach/explain-move', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({context: payload}),
      });
      const data = (await resp.json()) as {reply?: string; error?: string};
      if (!resp.ok || !data.reply) {
        throw new Error(data.error || 'Could not reach AI Coach.');
      }
      setCoachNudge((prev) => (prev ? {...prev, aiLoading: false, aiReply: data.reply} : prev));
    } catch (err) {
      setCoachNudge((prev) =>
        prev
          ? {
              ...prev,
              aiLoading: false,
              aiError: err instanceof Error ? err.message : 'AI explanation failed.',
            }
          : prev
      );
    }
  }, [coachNudge, isOnline, playerRating.rating, playerSide]);

  // ---- Auto CPU move when playing vs Stockfish ----
  useEffect(() => {
    if (!isPlayingVsCpu || gameOverText || currentPly !== moves.length) return;
    if (currentChess.turn() === playerSide || currentChess.isGameOver()) return;
    if (coachEnabled && (coachChecking || coachNudge || coachApprovedPlyRef.current !== currentPly)) {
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
    if (currentPly !== moves.length || currentChess.isGameOver()) {
      setAnalysisWaitForAi(false);
      return;
    }
    let cancelled = false;
    setAnalysisAiThinking(true);
    sharedEngine
      .getBestMove(currentFen, settings)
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
  }, [activeTab, analysisWaitForAi, autoAiAnalyze, currentFen, currentPly, isPlayingVsCpu, moves.length, reviewing]);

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
    }) => {
      if (opponentType === 'human_online') {
        setLobbyModalOpen(true);
        return;
      }

      let targetFen = opts?.fen ?? START_FEN;
      let startingMoves: AnalyzedMove[] = opts?.moves ? [...opts.moves] : [];
      let defaultTitle: string | undefined = opts?.title;
      let defaultRated: boolean = opts?.rated ?? true;

      if (!opts?.fen) {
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
      const targetElo = opts?.elo ?? setupElo;
      const chosenTc = effectiveSetupTc;

      setSettings((s) => ({...s, engineElo: targetElo}));
      setInitialFen(targetFen);
      setMoves(startingMoves);
      setCurrentPly(startingPly);
      setOrientation(opponentType === 'pass_and_play' ? 'w' : resolvedSide);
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

      const me = firebaseUser?.displayName || userProfile.username || 'You';
      const opponentDisplayName =
        opponentEngineMode === 'bot'
          ? `${activeBot.avatar} ${activeBot.name} (${activeBot.rating})`
          : `Stockfish (${targetElo} Elo)`;

      if (opponentType === 'pass_and_play') {
        setIsPlayingVsCpu(false);
        setIsPassAndPlayGame(true);
        setGameTitle(defaultTitle ?? 'Pass & Play');
        setWhiteLabel('Player 1 (White)');
        setBlackLabel('Player 2 (Black)');
      } else {
        // Stockfish engine or bot opponent
        setIsPassAndPlayGame(false);
        setIsPlayingVsCpu(true);
        setGameTitle(defaultTitle ?? (opponentEngineMode === 'bot' ? `vs ${activeBot.name}` : `vs Stockfish ${targetElo}`));
        setWhiteLabel(resolvedSide === 'w' ? me : opponentDisplayName);
        setBlackLabel(resolvedSide === 'b' ? me : opponentDisplayName);
      }

      turnStartRef.current = Date.now();
      activeSavedGameIdRef.current = null;
      setActiveTab('play');
      setMoreTool('menu');
      setAnalysisWaitForAi(false);
      setMobileSheetOpen(false);
    },
    [
      currentPly,
      customPlayFen,
      effectiveSetupTc,
      firebaseUser?.displayName,
      gameOverText,
      initialFen,
      isActiveMatch,
      moves,
      opponentType,
      playOpeningMoves,
      playPositionMode,
      selectedEndgame,
      selectedOpening,
      setSettings,
      setupElo,
      setupSide,
      userProfile.username,
    ]
  );

  const openFreeAnalysis = (fen = START_FEN, title = 'Analysis board') => {
    setIsPlayingVsCpu(false);
    setAnalysisWaitForAi(false);
    setGameOverText(null);
    setInitialFen(fen);
    setMoves([]);
    setCurrentPly(0);
    setReviewSummary(null);
    setGameTitle(title);
    setWhiteLabel('White');
    setBlackLabel('Black');
    setActiveTab('analyze');
    setMoreTool('menu');
    setMobileSheetOpen(false);
  };

  const loadSavedGame = (game: SavedGame) => {
    setIsPlayingVsCpu(false);
    setAnalysisWaitForAi(false);
    setGameOverText(null);
    setCpuThinking(false);
    setPremoves([]);
    activeSavedGameIdRef.current = game.id;

    try {
      const parsed = new Chess();
      parsed.loadPgn(game.pgn);
      const history = parsed.history({verbose: true});
      const startFen = (parsed.header().FEN as string) || START_FEN;
      const replay = new Chess(startFen === START_FEN ? undefined : startFen);
      const built: AnalyzedMove[] = history.map((h, i) => {
        const before = replay.fen();
        replay.move(h.san);
        const existing = game.analyzedMoves?.[i];
        return {
          ply: i + 1,
          san: h.san,
          uci: `${h.from}${h.to}${h.promotion ?? ''}`,
          from: h.from,
          to: h.to,
          color: h.color,
          fenBefore: before,
          fenAfter: replay.fen(),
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
      setCurrentPly(built.length);
      setWhiteLabel(game.white);
      setBlackLabel(game.black);
      setGameTitle(game.title || `${game.white} vs ${game.black}`);
      setOrientation(game.playerColor ?? 'w');
      setReviewSummary(
        built.some((m) => m.classification) ? computeGameSummary(built) : null
      );
      // Hydrate from IndexedDB review cache instantly if saved game didn't embed analyzedMoves
      if (!built.some((m) => m.classification) && game.pgn) {
        const cacheKey = buildReviewCacheKey(game.pgn, startFen);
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
      openFreeAnalysis(START_FEN, game.title || 'Analysis');
    }
  };

  const handleLoadEngineLine = (line: EngineLine) => {
    const baseChess = new Chess(currentFen);
    const added: AnalyzedMove[] = [];
    let ply = currentPly;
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
    if (added.length > 0) {
      setMoves((prev) => [...prev.slice(0, currentPly), ...added]);
      setCurrentPly((p) => p + 1);
      setIsPlayingVsCpu(false);
    }
  };

  const handleRequestHint = async () => {
    // Fair-play rule: strictly disable engine hints during human-vs-human online matches
    if (isMultiplayerGame) return;
    const uci = await sharedEngine.getBestMove(currentFen, {...settings, limitByElo: false, engineSkill: 20});
    if (uci) setHintUci(uci);
  };

  const handleUndo = () => {
    if (isMultiplayerGame || moves.length === 0) return;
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
    setCoachChecking(false);
    setCoachNudge(null);
    coachApprovedPlyRef.current = nextPly;
    if (isPassAndPlayGame && passAndPlayAutoFlip) {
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
    cancelReviewRef.current = false;
    setReviewing(true);
    setAnalyzeSub('review');
    setReviewProgress({done: 0, total: moves.length});

    const depth = Math.max(6, Math.min(16, settings.reviewDepth || 10));
    const updated = moves.map((m) => ({...m}));
    let prevAfterLines: EngineLine[] | null = null;
    try {
      for (let i = 0; i < updated.length; i += 1) {
        if (cancelReviewRef.current) break;
        const m = updated[i];
        const beforeLines =
          prevAfterLines && prevAfterLines.length > 0
            ? prevAfterLines
            : await sharedEngine.evaluateOnce(m.fenBefore, depth, 2, settings);
        if (cancelReviewRef.current) break;

        const afterLines = await sharedEngine.evaluateOnce(m.fenAfter, depth, 2, settings);
        prevAfterLines = afterLines;

        const evalBefore = beforeLines[0]?.score ?? m.evalBefore;
        const bestMoveUci = beforeLines[0]?.pvUci[0] ?? m.uci;
        const secondBestEval = beforeLines[1]?.score;
        const evalAfter = afterLines[0]?.score ?? m.evalAfter;

        const classified =
          evalBefore && evalAfter
            ? classifyMove({
                color: m.color,
                fenBefore: m.fenBefore,
                uci: m.uci,
                sanHistoryUpToMove: updated.slice(0, i + 1).map((x) => x.san),
                evalBefore,
                evalAfter,
                bestMoveUci,
                secondBestEval,
              })
            : undefined;

        const openingAtMove =
          initialFen === START_FEN
            ? detectOpening(updated.slice(0, i + 1).map((x) => x.san))
            : null;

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
        setMoves([...updated]);
        setReviewProgress({done: i + 1, total: updated.length});
      }

      if (!cancelReviewRef.current) {
        const sum = computeGameSummary(updated);
        setReviewSummary(sum);
        // Save completed review into IndexedDB so reloading this game is instant
        try {
          const gForKey = new Chess(initialFen === START_FEN ? undefined : initialFen);
          for (const mv of updated) {
            try {
              gForKey.move(mv.san);
            } catch {
              break;
            }
          }
          const cacheKey = buildReviewCacheKey(gForKey.pgn(), initialFen);
          void saveCachedReview(cacheKey, updated, sum, depth);
        } catch {
          // ignore cache write failure
        }
        if (activeSavedGameIdRef.current) {
          setSavedGames((prev) =>
            prev.map((g) =>
              g.id === activeSavedGameIdRef.current ? {...g, analyzedMoves: updated, summary: sum} : g
            )
          );
        }
        // Extract personal blunders & mistakes for the Blunder Trainer
        const newMistakes: PuzzleItem[] = [];
        for (const m of updated) {
          if (
            (m.classification === 'blunder' || m.classification === 'mistake') &&
            m.bestMoveUci &&
            m.bestMoveUci.slice(0, 4) !== m.uci.slice(0, 4)
          ) {
            const pv = m.bestLinePvUci && m.bestLinePvUci.length > 0 ? m.bestLinePvUci.slice(0, 3) : [m.bestMoveUci];
            const moveNo = Math.ceil(m.ply / 2);
            newMistakes.push({
              id: `mistake-${m.ply}-${m.uci}-${m.fenBefore.slice(0, 12)}`,
              title: `Move ${moveNo}: Find ${m.bestMoveSan ?? m.bestMoveUci}`,
              fen: m.fenBefore,
              solutionUci: pv,
              themes: ['mistake', m.classification],
              rating: settings.engineElo || 1200,
              explanation: `In your game you played ${m.san} (${m.classification}). Stronger was ${m.bestMoveSan ?? m.bestMoveUci}.`,
              source: 'curated',
            });
          }
        }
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
    if (puzzleStatus !== 'playing') return false;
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
      if (settings.soundEnabled) playChessSound('puzzle-fail');
      applyPuzzleRatingUpdate(activePuzzle, 0);
      setPuzzleStats((s) => ({...s, streak: 0}));
      if (puzzleMode === 'woodpecker' && woodpeckerState) {
        setWoodpeckerState((prev) => (prev ? {...prev, wrongCount: prev.wrongCount + 1} : prev));
      }
      return false;
    }
    setPuzzleFen(g.fen());
    setPuzzleLastMove({from, to});
    if (settings.soundEnabled) playChessSound('move');
    const nextStep = puzzleStep + 1;
    if (nextStep >= activePuzzle.solutionUci.length) {
      setPuzzleStatus('solved');
      if (settings.soundEnabled) playChessSound('puzzle-ok');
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
      const fresh = await pullLatestOnlinePuzzles();
      if (fresh.length > 0) setCachedPuzzles(fresh);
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

  // ---- Follow toggle ----
  const handleToggleFollow = (player: FollowedPlayer) => {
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

  const handleExportCurrentPgn = () => {
    const blob = new Blob([buildCurrentPgn()], {type: 'text/plain;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shatranj-${new Date().toISOString().slice(0, 10)}.pgn`;
    a.click();
    URL.revokeObjectURL(url);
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
      for (const g of unsynced.slice(0, 100)) {
        syncedGameIdsRef.current.add(toSafeGameDocId(g.id));
        await saveGameToCloud(cloudUserId, g);
      }
      hasFetchedCloudForUidRef.current = null;
      const nowStr = new Date().toISOString();
      setLastSyncAt(nowStr);
      saveLastSyncTime(nowStr);
    } finally {
      setSyncingCloud(false);
    }
  };

  const handleSyncData = async () => {
    if (!isOnline || syncingData) return;
    setSyncingData(true);
    try {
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

  const handleSelectDockTab = (tab: V3Tab) => {
    setActiveTab(tab);
    if (tab !== 'more') {
      setMoreTool('menu');
      setBoardEditorReturnToPlay(false);
    }
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      if (tab === 'analyze' || tab === 'puzzles' || tab === 'training') {
        setMobileSheetOpen(true);
      } else if (tab === 'play') {
        setMobileSheetOpen(!isActiveMatch || Boolean(gameOverText));
      } else {
        setMobileSheetOpen(false);
      }
    }
  };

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
      : activeTab === 'blindfold'
      ? 'Blindfold Trainer'
      : activeTab === 'training'
      ? trainingSubTab === 'calc'
        ? 'Blind Calculation'
        : trainingSubTab === 'quizzes'
        ? 'Strategy Quizzes'
        : 'Opening Traps'
      : activeTab === 'puzzles'
      ? 'Tactics Puzzles'
      : activeTab === 'feed'
      ? 'Feed & Top 25'
      : moreTool === 'clock'
      ? 'Chess Clock'
      : moreTool === 'editor'
      ? 'Board Editor'
      : moreTool === 'players'
      ? 'Find Player'
      : 'More';

  const latestEval = engineLines[0]?.score ?? moves[currentPly - 1]?.evalAfter ?? null;
  const hasActiveMoreTool = activeTab === 'more' && moreTool !== 'menu';
  const showBoardLayout = !isInlineToolView && activeTab !== 'feed' && activeTab !== 'more';

  // ---- Move rows for Analyze move table ----
  const moveRows = useMemo(() => {
    const out: Array<{num: number; white?: AnalyzedMove; black?: AnalyzedMove}> = [];
    for (let i = 0; i < moves.length; i += 2) {
      out.push({num: Math.floor(i / 2) + 1, white: moves[i], black: moves[i + 1]});
    }
    return out;
  }, [moves]);

  return (
    <div
      style={{...cssVars, ...ambientBgStyle}}
      className="v3-root h-[100dvh] overflow-hidden flex flex-col relative"
    >
      {/* Minimal 3-Zone Top Bar */}
      <header
        className="z-30 px-3 sm:px-5 flex items-center justify-between gap-2 border-b shrink-0 pt-[env(safe-area-inset-top)]"
        style={{
          minHeight: 'calc(48px + env(safe-area-inset-top))',
          backgroundColor: 'var(--v3-dock-bg)',
          borderColor: 'var(--v3-border)',
          backdropFilter: 'blur(var(--v3-dock-blur)) saturate(var(--v3-saturate))',
          WebkitBackdropFilter: 'blur(var(--v3-dock-blur)) saturate(var(--v3-saturate))',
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
          style={{color: 'var(--v3-muted)'}}
        >
          {topContextLabel}
        </div>

        {/* Zone 3: Online/Offline Switch + Theme Studio + Profile */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() =>
              setUserProfile((prev) => ({
                ...prev,
                preferredMode: (prev.preferredMode ?? 'online') === 'online' ? 'offline' : 'online',
                updatedAt: new Date().toISOString(),
              }))
            }
            aria-label={isOnline ? 'Online mode (click to switch to Offline)' : 'Offline mode (click to switch to Online)'}
            title={
              !navigatorOnline && preferredOnline
                ? 'No internet connection detected · Click to switch to Offline mode'
                : preferredOnline
                ? 'Online mode active · Click to switch to Offline mode'
                : 'Offline mode active · Click to switch to Online mode'
            }
            className="min-h-[34px] px-2.5 rounded-xl inline-flex items-center gap-1.5 text-xs font-semibold v3-surface-subtle hover:opacity-90 transition-opacity"
          >
            {isOnline ? (
              <Wifi className="w-3.5 h-3.5" style={{color: 'var(--v3-primary)'}} />
            ) : (
              <WifiOff className="w-3.5 h-3.5 text-amber-500" />
            )}
            <span className="hidden sm:inline">
              {isOnline ? 'Online' : preferredOnline && !navigatorOnline ? 'No net' : 'Offline'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setLobbyModalOpen(true)}
            aria-label="Play a Friend Online"
            title="Create Room, Join Code, or Challenge a Friend"
            className="min-h-[34px] px-2.5 rounded-xl inline-flex items-center gap-1.5 text-xs font-semibold v3-surface-subtle hover:opacity-90 transition-opacity"
          >
            <Users className="w-3.5 h-3.5" style={{color: 'var(--v3-primary)'}} />
            <span className="hidden sm:inline">Play Friend</span>
          </button>

          <button
            type="button"
            onClick={() => setThemeStudioOpen((v) => !v)}
            aria-label="Open Theme Studio"
            title="Theme Studio (Saga Sage, Colors & Glass)"
            className="min-h-[34px] px-2.5 rounded-xl inline-flex items-center gap-1.5 text-xs font-semibold v3-surface-subtle hover:opacity-90 transition-opacity"
          >
            <Palette className="w-4 h-4" style={{color: 'var(--v3-primary)'}} />
            <span className="hidden sm:inline">Theme</span>
          </button>

          <button
            type="button"
            onClick={() => setLoginModalOpen(true)}
            aria-label="Google Cloud Account Sync"
            title={firebaseUser ? `Connected as ${firebaseUser.displayName || firebaseUser.email}` : 'Sign in with Google to sync stats'}
            className="min-h-[34px] px-2.5 rounded-xl inline-flex items-center gap-1.5 text-xs font-semibold v3-surface-subtle hover:opacity-90 transition-opacity"
          >
            <Cloud className="w-4 h-4" style={{color: firebaseUser ? 'var(--v3-primary)' : '#94a3b8'}} />
            <span className="hidden sm:inline">{firebaseUser ? 'Synced' : 'Google Sign In'}</span>
          </button>

          <button
            type="button"
            onClick={() => setMyProfileOpen(true)}
            aria-label="My Profile"
            title="My Profile"
            className="w-8 h-8 rounded-xl inline-flex items-center justify-center overflow-hidden transition-opacity hover:opacity-90"
            style={{
              backgroundColor: 'var(--v3-primary-soft)',
              color: 'var(--v3-primary)',
            }}
          >
            {userProfile.avatarDataUrl ? (
              <img src={userProfile.avatarDataUrl} alt="" className="w-full h-full object-cover" />
            ) : (
              <User className="w-4 h-4" />
            )}
          </button>
        </div>
      </header>

      {/* Compact Rejoin Active Room Pill */}
      {rejoinRoomId && !isMultiplayerGame && (
        <div className="fixed bottom-20 right-3 sm:right-5 z-[55]">
          <button
            type="button"
            onClick={() => void handleRejoinActiveRoom()}
            className="min-h-[38px] px-3.5 rounded-full v3-primary-btn text-xs font-semibold shadow-xl inline-flex items-center gap-2"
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
              backgroundColor: 'var(--v3-primary)',
              color: 'var(--v3-primary-ink)',
              borderColor: 'var(--v3-primary-border)',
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

      {/* Main Content Area: Board stage stays locked in 1 viewport; inline tools scroll cleanly inside main */}
      <main
        className={`flex-1 min-h-0 w-full max-w-[1280px] mx-auto ${
          showBoardLayout
            ? theme.dockPosition === 'left'
              ? 'px-2 sm:px-5 md:pl-[100px] md:pr-6 pt-2 sm:pt-3 pb-[calc(76px+env(safe-area-inset-bottom))] md:pb-4 flex flex-col lg:flex-row items-center justify-start lg:justify-center overflow-hidden'
              : theme.dockPosition === 'right'
              ? 'px-2 sm:px-5 md:pr-[100px] md:pl-6 pt-2 sm:pt-3 pb-[calc(76px+env(safe-area-inset-bottom))] md:pb-4 flex flex-col lg:flex-row items-center justify-start lg:justify-center overflow-hidden'
              : 'px-2 sm:px-5 pt-2 sm:pt-3 pb-[calc(76px+env(safe-area-inset-bottom))] lg:pb-[calc(82px+env(safe-area-inset-bottom))] flex flex-col lg:flex-row items-center justify-start lg:justify-center overflow-hidden'
            : theme.dockPosition === 'left'
            ? 'overflow-y-auto thin-scroll px-3 sm:px-5 md:pl-[100px] md:pr-6 pt-4 pb-24 md:pb-8'
            : theme.dockPosition === 'right'
            ? 'overflow-y-auto thin-scroll px-3 sm:px-5 md:pr-[100px] md:pl-6 pt-4 pb-24 md:pb-8'
            : 'overflow-y-auto thin-scroll px-3 sm:px-5 pt-4 pb-24'
        }`}
      >
        {/* Inline Full-Width Tools */}
        {activeTab === 'blindfold' && (
          <div className="v3-surface rounded-3xl p-4 sm:p-5 max-w-4xl mx-auto">
            <Suspense fallback={<PanelSuspenseFallback />}>
              <BlindfoldView
                settings={settings}
                engineElo={settings.engineElo}
                playerName={userProfile.username || 'You'}
                onStatsChange={handleBlindfoldStatsChange}
              />
            </Suspense>
          </div>
        )}

        {activeTab === 'more' && moreTool === 'clock' && (
          <div className="v3-surface rounded-3xl p-4 sm:p-6 max-w-3xl mx-auto">
            <Suspense fallback={<PanelSuspenseFallback />}>
              <ChessClockView
                soundEnabled={settings.soundEnabled}
                onBack={() => setMoreTool('menu')}
              />
            </Suspense>
          </div>
        )}

        {activeTab === 'more' && moreTool === 'editor' && (
          <div className="v3-surface rounded-3xl p-4 sm:p-5 max-w-5xl mx-auto">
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
          <div className="v3-surface rounded-3xl p-4 sm:p-5 max-w-3xl mx-auto space-y-3">
            <button
              type="button"
              onClick={() => {
                setMoreTool('menu');
                setMyProfileOpen(true);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold hover:opacity-80"
              style={{color: 'var(--v3-primary)'}}
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Profile</span>
            </button>
            <Suspense fallback={<PanelSuspenseFallback />}>
              <PlayerFinderPanel
                followedPlayers={followedPlayers}
                onToggleFollow={handleToggleFollow}
                onLoadGame={loadSavedGame}
                isOnline={isOnline}
              />
            </Suspense>
          </div>
        )}

        {/* Unified Feed & Top 25 View */}
        {activeTab === 'feed' && (
          <div className="v3-surface rounded-3xl p-4 sm:p-6 max-w-4xl mx-auto">
            <Suspense fallback={<PanelSuspenseFallback />}>
              <V3GamesPanel
                isOnline={isOnline}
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
                  setActiveTab('more');
                  setMoreTool('players');
                }}
                onOpenPlayerProfile={setSelectedProfilePlayer}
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
        )}

        {/* More Hub Menu */}
        {activeTab === 'more' && moreTool === 'menu' && (
          <div className="v3-surface rounded-3xl p-4 sm:p-6 max-w-xl mx-auto space-y-3">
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
                className="min-h-[30px] px-2.5 rounded-xl v3-surface-subtle text-[11px] font-semibold inline-flex items-center gap-1.5"
              >
                {isOnline ? (
                  <Wifi className="w-3.5 h-3.5" style={{color: 'var(--v3-primary)'}} />
                ) : (
                  <WifiOff className="w-3.5 h-3.5 text-amber-500" />
                )}
                <span>{isOnline ? 'Online Mode' : 'Offline Mode'}</span>
              </button>
            </div>

            <div className="space-y-1.5">
              {[
                {
                  label: 'Feed & Games',
                  desc: `Top 25, Live FIDE & ${followedPlayers.length} followed`,
                  icon: <Newspaper className="w-4 h-4" />,
                  onClick: () => setActiveTab('feed'),
                },
                {
                  label: 'Puzzles',
                  desc: `Streak ${puzzleStats.streak} · Solved ${puzzleStats.solvedCount}`,
                  icon: <Puzzle className="w-4 h-4" />,
                  onClick: () => setActiveTab('puzzles'),
                },
                {
                  label: 'Theme Studio & Dock',
                  desc: `${theme.surfaceMode === 'glass' ? 'Glass' : 'Solid'} · Dock ${theme.dockPosition} · ${theme.primary.toUpperCase()}`,
                  icon: <Palette className="w-4 h-4" />,
                  onClick: () => setThemeStudioOpen(true),
                },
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
                  desc: 'Download current moves',
                  icon: <Download className="w-4 h-4" />,
                  onClick: handleExportCurrentPgn,
                },
                {
                  label: 'Settings',
                  desc: 'Engine depth, sound & backup',
                  icon: <Settings className="w-4 h-4" />,
                  onClick: () => setSettingsOpen(true),
                },
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={item.onClick}
                  className="w-full min-h-[56px] px-3 rounded-2xl v3-surface-subtle flex items-center gap-3 text-left hover:opacity-90 transition-opacity"
                >
                  <span
                    className="w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0"
                    style={{backgroundColor: 'var(--v3-primary-soft)', color: 'var(--v3-primary)'}}
                  >
                    {item.icon}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold truncate">{item.label}</div>
                    <div className="text-xs truncate" style={{color: 'var(--v3-muted)'}}>
                      {item.desc}
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 opacity-45 shrink-0" />
                </button>
              ))}
            </div>
          </div>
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
                        <div className="p-3 rounded-2xl v3-surface-subtle space-y-2 border" style={{borderColor: 'var(--v3-border-subtle)'}}>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold" style={{color: 'var(--v3-primary)'}}>
                              {gameOverText}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={handleCopyCurrentPgn}
                                className="min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 v3-card v3-hover"
                              >
                                {copiedPgn ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                                <span>{copiedPgn ? 'Copied!' : 'Copy PGN'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveTab('analyze');
                                  setAnalyzeSub('review');
                                }}
                                className="min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 v3-primary-btn"
                              >
                                <Sparkles className="w-3 h-3" />
                                <span>Review</span>
                              </button>
                            </div>
                          </div>
                          {multiplayerRoom && (
                            <button
                              type="button"
                              onClick={() => void handleRematchRoom()}
                              disabled={rematchBusy}
                              className="w-full min-h-[34px] rounded-xl v3-primary-btn text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>
                                {multiplayerRoom.rematchRoomId ? 'Join Rematch' : 'Offer Rematch (swap colors)'}
                              </span>
                            </button>
                          )}
                        </div>
                      )}
                      <div className="flex items-center justify-between">
                        <h2 className="font-display text-base font-bold">New game</h2>
                        <span className="font-mono text-xs tabular-nums" style={{color: 'var(--v3-muted)'}}>
                          Rating {playerRating.rating}
                        </span>
                      </div>

                      <div>
                        <div className="text-xs font-medium mb-2" style={{color: 'var(--v3-muted)'}}>
                          Choose opponent
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {[
                            {id: 'engine', label: 'Stockfish', icon: '🤖'},
                            {id: 'human_online', label: 'Online Human', icon: '👥'},
                            {id: 'pass_and_play', label: 'Pass & Play', icon: '🤝'},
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
                                className="min-h-[42px] px-1.5 rounded-xl text-xs font-semibold flex flex-col items-center justify-center gap-0.5 transition-colors"
                                style={
                                  active
                                    ? {backgroundColor: 'var(--v3-primary)', color: 'var(--v3-primary-ink)'}
                                    : {backgroundColor: 'var(--v3-surface-subtle)', color: 'var(--v3-text)'}
                                }
                              >
                                <span className="text-sm">{opt.icon}</span>
                                <span className="text-[11px] leading-none">{opt.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-xs font-medium mb-2">
                          <span style={{color: 'var(--v3-muted)'}}>Time control</span>
                          <button
                            type="button"
                            onClick={() => setCustomTcActive((v) => !v)}
                            className="text-[11px] inline-flex items-center gap-1 font-semibold"
                            style={{color: 'var(--v3-primary)'}}
                          >
                            <Sliders className="w-3 h-3" />
                            <span>{customTcActive ? 'Use Presets' : 'Custom Clock'}</span>
                          </button>
                        </div>

                        {customTcActive ? (
                          <div className="p-3 rounded-2xl v3-surface-subtle space-y-2.5">
                            <div className="flex items-center justify-between text-xs">
                              <span style={{color: 'var(--v3-muted)'}}>
                                Base time: {effectiveSetupTc.baseSeconds / 60} min
                              </span>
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
                                style={{accentColor: 'var(--v3-primary)'}}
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
                              <span style={{color: 'var(--v3-muted)'}}>Increment: +{customIncrementSeconds} sec</span>
                              <span className="text-[10px] opacity-70">0–120s per move</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <input
                                type="range"
                                min={0}
                                max={60}
                                value={customIncrementSeconds}
                                onChange={(e) => setCustomIncrementSeconds(Number(e.target.value))}
                                className="flex-1"
                                style={{accentColor: 'var(--v3-primary)'}}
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
                                  className="min-h-[40px] px-2 rounded-xl text-xs font-semibold tabular-nums transition-colors"
                                  style={
                                    active
                                      ? {backgroundColor: 'var(--v3-primary)', color: 'var(--v3-primary-ink)'}
                                      : {backgroundColor: 'var(--v3-surface-subtle)', color: 'var(--v3-text)'}
                                  }
                                >
                                  {tc.label}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {opponentType === 'engine' && (
                        <div className="space-y-3">
                          {/* Mutually exclusive mode toggle: Bot vs Stockfish Slider */}
                          <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl v3-surface-subtle">
                            {(['bot', 'slider'] as const).map((mode) => {
                              const active = opponentEngineMode === mode;
                              return (
                                <button
                                  key={mode}
                                  type="button"
                                  onClick={() => setOpponentEngineMode(mode)}
                                  className="min-h-[36px] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                                  style={
                                    active
                                      ? {backgroundColor: 'var(--v3-primary)', color: 'var(--v3-primary-ink)'}
                                      : {color: 'var(--v3-muted)'}
                                  }
                                >
                                  {mode === 'bot' ? <Swords className="w-3.5 h-3.5" /> : <Sliders className="w-3.5 h-3.5" />}
                                  <span>{mode === 'bot' ? 'Personality Bot' : 'Stockfish Elo'}</span>
                                </button>
                              );
                            })}
                          </div>

                          {opponentEngineMode === 'bot' ? (
                            <div>
                              <div className="p-3 rounded-2xl v3-surface-subtle border flex items-center justify-between gap-3" style={{borderColor: 'var(--v3-border-subtle)'}}>
                                <div className="flex items-center gap-3 min-w-0">
                                  <span className="text-3xl p-2 rounded-xl v3-card shrink-0 flex items-center justify-center">
                                    {activeBot.avatar}
                                  </span>
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="text-sm font-bold truncate flex items-center gap-2">
                                      <span>{activeBot.name}</span>
                                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md v3-card shrink-0">
                                        {activeBot.rating} Elo
                                      </span>
                                    </div>
                                    <p className="text-[11px] truncate" style={{color: 'var(--v3-muted)'}}>
                                      {activeBot.description}
                                    </p>
                                  </div>
                                </div>
                              </div>
                              <div className="grid grid-cols-2 gap-2 mt-2">
                                <button
                                  type="button"
                                  onClick={() => setBotSelectModalOpen(true)}
                                  className="min-h-[38px] px-3 rounded-xl text-xs font-semibold v3-secondary-btn inline-flex items-center justify-center gap-1.5"
                                >
                                  <Swords className="w-3.5 h-3.5" />
                                  <span>Browse Bots ({BOT_PROFILES.length})</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const eligible = BOT_PROFILES.filter((b) => Math.abs(b.rating - playerRating.rating) <= 250);
                                    const pool = eligible.length > 0 ? eligible : BOT_PROFILES;
                                    const rand = pool[Math.floor(Math.random() * pool.length)] ?? BOT_PROFILES[0];
                                    handleSelectBot(rand);
                                  }}
                                  className="min-h-[38px] px-3 rounded-xl text-xs font-semibold v3-primary-btn inline-flex items-center justify-center gap-1.5"
                                >
                                  <Sparkles className="w-3.5 h-3.5" />
                                  <span>Random (~{playerRating.rating})</span>
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="p-3 rounded-2xl v3-surface-subtle border space-y-2.5" style={{borderColor: 'var(--v3-border-subtle)'}}>
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-bold">Stockfish Engine Rating</span>
                                <span className="font-mono font-bold tabular-nums text-sm" style={{color: 'var(--v3-primary)'}}>
                                  {setupElo} Elo
                                </span>
                              </div>
                              <input
                                type="range"
                                min={400}
                                max={3000}
                                step={50}
                                value={setupElo}
                                onChange={(e) => setSetupElo(Number(e.target.value))}
                                className="w-full"
                                style={{accentColor: 'var(--v3-primary)'}}
                              />
                              <div className="text-[11px]" style={{color: 'var(--v3-muted)'}}>
                                Pure Stockfish engine set to fixed skill level and Elo depth without personality banter.
                              </div>
                            </div>
                          )}

                          <label className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl v3-surface-subtle text-xs cursor-pointer">
                            <div>
                              <div className="font-semibold">Play with Coach</div>
                              <div className="text-[11px]" style={{color: 'var(--v3-muted)'}}>
                                Warns on mistakes with retry &amp; optional AI why
                              </div>
                            </div>
                            <input
                              type="checkbox"
                              checked={coachEnabled}
                              onChange={(e) => setCoachEnabled(e.target.checked)}
                              className="w-4 h-4 v3-range shrink-0"
                            />
                          </label>
                        </div>
                      )}

                      {opponentType === 'pass_and_play' && (
                        <label className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl v3-surface-subtle text-xs cursor-pointer">
                          <span className="font-medium">Auto-flip board after each move</span>
                          <input
                            type="checkbox"
                            checked={passAndPlayAutoFlip}
                            onChange={(e) => setPassAndPlayAutoFlip(e.target.checked)}
                            className="w-4 h-4 v3-range"
                          />
                        </label>
                      )}

                      {opponentType !== 'pass_and_play' && (
                        <div>
                          <div className="text-xs font-medium mb-2" style={{color: 'var(--v3-muted)'}}>
                            Play as
                          </div>
                          <div className="grid grid-cols-3 gap-1.5">
                            {(['w', 'random', 'b'] as const).map((s) => {
                              const active = setupSide === s;
                              return (
                                <button
                                  key={s}
                                  type="button"
                                  onClick={() => setSetupSide(s)}
                                  className="min-h-[40px] rounded-xl text-xs font-semibold transition-colors"
                                  style={
                                    active
                                      ? {backgroundColor: 'var(--v3-primary)', color: 'var(--v3-primary-ink)'}
                                      : {backgroundColor: 'var(--v3-surface-subtle)', color: 'var(--v3-text)'}
                                  }
                                >
                                  {s === 'w' ? 'White' : s === 'b' ? 'Black' : 'Random'}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {opponentType !== 'human_online' && (
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium" style={{color: 'var(--v3-muted)'}}>
                              Load position
                            </span>
                            {playPositionMode !== 'standard' && (
                              <button
                                type="button"
                                onClick={() => handleResetLoadedPosition('standard')}
                                className="text-[11px] font-semibold inline-flex items-center gap-1 hover:underline"
                                style={{color: 'var(--v3-primary)'}}
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>Reset to Standard</span>
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl v3-surface-subtle">
                            {[
                              {id: 'standard' as const, label: 'Standard', icon: <Swords className="w-3 h-3" />},
                              {id: 'openings' as const, label: 'Openings', icon: <BookOpen className="w-3 h-3" />},
                              {id: 'endgames' as const, label: 'Endgames', icon: <Crown className="w-3 h-3" />},
                              {id: 'custom' as const, label: 'Custom', icon: <Grid3X3 className="w-3 h-3" />},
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
                                  className="min-h-[34px] px-1 rounded-xl text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
                                  style={
                                    active
                                      ? {backgroundColor: 'var(--v3-primary)', color: 'var(--v3-primary-ink)'}
                                      : {color: 'var(--v3-muted)'}
                                  }
                                >
                                  {opt.icon}
                                  <span>{opt.label}</span>
                                </button>
                              );
                            })}
                          </div>

                          {playPositionMode === 'openings' && (
                            <div className="p-2.5 rounded-2xl v3-surface-subtle">
                              <V3PracticePanel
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
                                  setCurrentPly(ply);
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
                                  startNewGame({fen: currentFen, side, elo, rated, title: gameTitle})
                                }
                                onAnalyzeCurrentPosition={() => setActiveTab('analyze')}
                                savedGames={savedGames}
                              />
                            </div>
                          )}

                          {playPositionMode === 'endgames' && (
                            <div className="p-2.5 rounded-2xl v3-surface-subtle">
                              <V3PracticePanel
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
                                onSelectPly={setCurrentPly}
                                onPlayExplorerSan={() => {}}
                                onResetPracticeBoard={() => handleResetLoadedPosition('endgames')}
                                onPlayCurrentPosition={(side, elo, rated) =>
                                  startNewGame({fen: currentFen, side, elo, rated, title: gameTitle})
                                }
                                onAnalyzeCurrentPosition={() => setActiveTab('analyze')}
                                savedGames={savedGames}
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
                            </div>
                          )}

                          {playPositionMode === 'custom' && (
                            <div className="p-3 rounded-2xl v3-surface-subtle space-y-2.5">
                              <div className="flex gap-1.5">
                                <input
                                  type="text"
                                  value={customFenInput}
                                  onChange={(e) => {
                                    setCustomFenInput(e.target.value);
                                    if (customFenError) setCustomFenError(null);
                                  }}
                                  placeholder="Paste FEN position…"
                                  className="flex-1 min-w-0 min-h-[36px] px-2.5 rounded-xl font-mono text-[11px] v3-input"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleApplyCustomPlayFen(customFenInput)}
                                  className="min-h-[36px] px-3 rounded-xl text-xs font-semibold v3-secondary-btn shrink-0"
                                >
                                  Load
                                </button>
                              </div>
                              {customFenError && (
                                <p className="text-[11px] text-rose-500 font-medium">{customFenError}</p>
                              )}
                              {customPlayFen && (
                                <div
                                  className="rounded-xl px-2.5 py-2 flex items-center justify-between gap-2 text-[11px]"
                                  style={{
                                    backgroundColor: 'var(--v3-primary-soft)',
                                    border: '1px solid var(--v3-primary-border)',
                                  }}
                                >
                                  <span className="truncate font-medium">
                                    Custom FEN loaded on board
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => openFreeAnalysis(customPlayFen, 'Custom position')}
                                    className="font-semibold hover:underline shrink-0"
                                    style={{color: 'var(--v3-primary)'}}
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
                                className="w-full min-h-[38px] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 v3-card v3-hover"
                              >
                                <Grid3X3 className="w-3.5 h-3.5" style={{color: 'var(--v3-primary)'}} />
                                <span>Open Visual Board Editor</span>
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      <div className="space-y-2 pt-1">
                        {opponentType === 'human_online' ? (
                          <button
                            type="button"
                            onClick={() => setLobbyModalOpen(true)}
                            className="w-full min-h-[46px] rounded-2xl text-sm font-semibold inline-flex items-center justify-center gap-2 v3-primary-btn shadow-md"
                          >
                            <Users className="w-4 h-4" />
                            <span>Open Online Lobby</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => startNewGame()}
                            className="w-full min-h-[46px] rounded-2xl text-sm font-semibold inline-flex items-center justify-center gap-2 v3-primary-btn"
                          >
                            <Play className="w-4 h-4" />
                            <span>
                              {opponentType === 'pass_and_play'
                                ? playPositionMode === 'openings' && (selectedOpening || playOpeningMoves.length > 0)
                                  ? 'Pass & Play from opening'
                                  : playPositionMode === 'endgames' && selectedEndgame
                                  ? 'Pass & Play endgame'
                                  : playPositionMode === 'custom' && customPlayFen
                                  ? 'Pass & Play custom position'
                                  : 'Start Pass & Play'
                                : playPositionMode === 'openings' && (selectedOpening || playOpeningMoves.length > 0)
                                ? 'Start from opening'
                                : playPositionMode === 'endgames' && selectedEndgame
                                ? 'Start endgame'
                                : playPositionMode === 'custom' && customPlayFen
                                ? 'Start custom position'
                                : 'Start game'}
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openFreeAnalysis()}
                          className="w-full min-h-[40px] rounded-2xl text-xs font-semibold v3-secondary-btn"
                        >
                          Open analysis board
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-bold truncate">{gameTitle}</div>
                          <div className="text-[11px] flex items-center gap-1.5" style={{color: 'var(--v3-muted)'}}>
                            {isMultiplayerGame ? (
                              <>
                                <Shield className="w-3 h-3 text-emerald-500 shrink-0" />
                                <span className="truncate">
                                  {multiplayerRoom?.status === 'waiting'
                                    ? `Waiting for opponent · ${multiplayerRoomId}`
                                    : `Fair play · Room ${multiplayerRoomId}`}
                                </span>
                              </>
                            ) : opponentType === 'pass_and_play' ? (
                              'Pass & Play (Local 2-Player)'
                            ) : (
                              currentOpening?.name || 'Playing vs Stockfish'
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {(!isMultiplayerGame || multiplayerRoom?.status === 'active') && !gameOverText && (
                            <button
                              type="button"
                              onClick={() => void handleOfferDraw()}
                              disabled={drawOfferBusy}
                              className="min-h-[34px] px-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1 v3-surface-subtle disabled:opacity-50"
                              title={
                                isMultiplayerGame && multiplayerRoom?.drawOfferBy === myMultiplayerSide
                                  ? 'Cancel draw offer'
                                  : 'Offer draw'
                              }
                            >
                              <Handshake className="w-3.5 h-3.5" />
                              <span>
                                {isMultiplayerGame && multiplayerRoom?.drawOfferBy === myMultiplayerSide
                                  ? 'Cancel'
                                  : drawOfferBusy
                                  ? 'Checking…'
                                  : 'Draw'}
                              </span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={handleResignOrAbort}
                            className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1 transition-colors ${
                              resignConfirming
                                ? 'bg-rose-600 text-white'
                                : 'v3-surface-subtle text-rose-500'
                            }`}
                          >
                            <Flag className="w-3.5 h-3.5" />
                            <span>
                              {isMultiplayerGame && (multiplayerRoom?.status === 'waiting' || moves.length === 0)
                                ? 'Abort'
                                : resignConfirming
                                ? 'Confirm?'
                                : 'Resign'}
                            </span>
                          </button>
                        </div>
                      </div>

                      {/* Incoming draw offer prompt */}
                      {isMultiplayerGame &&
                        multiplayerRoomId &&
                        multiplayerRoom?.status === 'active' &&
                        multiplayerRoom.drawOfferBy &&
                        multiplayerRoom.drawOfferBy !== myMultiplayerSide && (
                          <div className="p-2.5 rounded-xl bg-amber-500/12 border border-amber-500/30 flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold">Opponent offered a draw</span>
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => void acceptDrawInRoom(multiplayerRoomId)}
                                className="px-2.5 py-1 rounded-lg v3-primary-btn font-semibold"
                              >
                                Accept
                              </button>
                              <button
                                type="button"
                                onClick={() => void offerDrawInRoom(multiplayerRoomId, '')}
                                className="px-2.5 py-1 rounded-lg v3-surface-subtle font-semibold"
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
                          className="w-full min-h-[38px] rounded-xl v3-primary-btn text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>
                            {multiplayerRoom.rematchRoomId ? 'Join Rematch' : 'Offer Rematch (swap colors)'}
                          </span>
                        </button>
                      )}

                      <div className="divide-y max-h-[300px] overflow-y-auto thin-scroll" style={{borderColor: 'var(--v3-border-subtle)'}}>
                        {moveRows.map((r) => (
                          <div key={r.num} className="grid grid-cols-[2rem_1fr_1fr] gap-1 py-1 text-xs font-mono">
                            <span className="opacity-45 tabular-nums">{r.num}.</span>
                            <button
                              type="button"
                              onClick={() => r.white && setCurrentPly(r.white.ply)}
                              className="text-left px-2 py-1 rounded-lg truncate"
                              style={
                                r.white && currentPly === r.white.ply
                                  ? {backgroundColor: 'var(--v3-primary-soft)', color: 'var(--v3-primary)', fontWeight: 700}
                                  : undefined
                              }
                            >
                              {r.white?.san}
                            </button>
                            <button
                              type="button"
                              onClick={() => r.black && setCurrentPly(r.black.ply)}
                              className="text-left px-2 py-1 rounded-lg truncate"
                              style={
                                r.black && currentPly === r.black.ply
                                  ? {backgroundColor: 'var(--v3-primary-soft)', color: 'var(--v3-primary)', fontWeight: 700}
                                  : undefined
                              }
                            >
                              {r.black?.san}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              {activeTab === 'analyze' && (
                <div className="space-y-3">
                  {/* Live elevated position graph above lines */}
                  {moves.length > 0 && moves.some((m) => m.evalAfter) && (
                    <div className="rounded-2xl p-2.5 v3-surface-subtle">
                      <EvalChart
                        moves={moves}
                        currentPly={currentPly}
                        onSelectPly={(p) => {
                          setCurrentPly(p);
                        }}
                      />
                    </div>
                  )}

                  {/* Sub-tabs (AI & Best Line controls live directly on the board bar) */}
                  <div className={`grid ${isMultiplayerGame ? 'grid-cols-3' : 'grid-cols-4'} gap-1 p-1 rounded-2xl v3-surface-subtle`}>
                    {(isMultiplayerGame ? (['lines', 'moves', 'review'] as const) : (['lines', 'moves', 'review', 'coach'] as const)).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setAnalyzeSub(t)}
                        className="min-h-[34px] rounded-xl text-xs font-semibold capitalize"
                        style={
                          analyzeSub === t
                            ? {backgroundColor: 'var(--v3-primary)', color: 'var(--v3-primary-ink)'}
                            : {color: 'var(--v3-muted)'}
                        }
                      >
                        {t}
                      </button>
                    ))}
                  </div>

                  {analyzeSub === 'lines' && (
                    <div className="space-y-1.5">
                      {engineLines.length === 0 ? (
                        <div className="py-6 text-center text-xs" style={{color: 'var(--v3-muted)'}}>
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
                                idx === safeLineIdx ? 'var(--v3-primary-soft)' : 'var(--v3-surface-subtle)',
                              border:
                                idx === safeLineIdx
                                  ? '1px solid var(--v3-primary-border)'
                                  : '1px solid transparent',
                            }}
                          >
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-xs font-bold tabular-nums" style={{color: 'var(--v3-primary)'}}>
                                  {formatEval(line.score)}
                                </span>
                                <span className="text-[11px] tabular-nums" style={{color: 'var(--v3-muted)'}}>
                                  d{line.depth}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleLoadEngineLine(line);
                                  setMobileSheetOpen(false);
                                }}
                                className="text-[11px] font-semibold hover:underline"
                                style={{color: 'var(--v3-primary)'}}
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

                  {analyzeSub === 'moves' && (
                    <div className="space-y-0.5">
                      {moveRows.length === 0 ? (
                        <div className="py-6 text-center text-xs" style={{color: 'var(--v3-muted)'}}>
                          Make moves on the board to begin analyzing.
                        </div>
                      ) : (
                        moveRows.map((r) => (
                          <div key={r.num} className="grid grid-cols-[2rem_1fr_1fr] gap-1 text-xs font-mono">
                            <span className="opacity-45 tabular-nums py-1.5">{r.num}.</span>
                            {r.white ? (
                              <button
                                type="button"
                                onClick={() => setCurrentPly(r.white!.ply)}
                                className="px-2 py-1.5 rounded-lg flex items-center justify-between gap-1 text-left"
                                style={
                                  currentPly === r.white.ply
                                    ? {backgroundColor: 'var(--v3-primary-soft)', color: 'var(--v3-primary)', fontWeight: 700}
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
                                onClick={() => setCurrentPly(r.black!.ply)}
                                className="px-2 py-1.5 rounded-lg flex items-center justify-between gap-1 text-left"
                                style={
                                  currentPly === r.black.ply
                                    ? {backgroundColor: 'var(--v3-primary-soft)', color: 'var(--v3-primary)', fontWeight: 700}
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
                  )}

                  {analyzeSub === 'review' && (
                    <div className="space-y-3">
                      {reviewing ? (
                        <div className="space-y-2 py-2">
                          <div className="flex justify-between text-xs">
                            <span>Reviewing moves…</span>
                            <span className="font-mono tabular-nums">
                              {reviewProgress.done}/{reviewProgress.total}
                            </span>
                          </div>
                          <div className="h-2 rounded-full overflow-hidden v3-surface-subtle">
                            <div
                              className="h-full transition-all"
                              style={{
                                backgroundColor: 'var(--v3-primary)',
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
                          className="w-full min-h-[42px] rounded-2xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 v3-primary-btn disabled:opacity-40"
                        >
                          <Sparkles className="w-4 h-4" />
                          <span>{reviewSummary ? 'Re-run Game Review' : 'Run Game Review'}</span>
                        </button>
                      )}

                      {reviewSummary && (
                        <div className="space-y-3">
                          <div className="grid grid-cols-2 gap-2">
                            <div className="p-3 rounded-2xl v3-surface-subtle">
                              <div className="text-[11px] truncate" style={{color: 'var(--v3-muted)'}}>{whiteLabel}</div>
                              <div className="font-mono text-2xl font-bold tabular-nums">
                                {reviewSummary.whiteAccuracy.toFixed(1)}%
                              </div>
                            </div>
                            <div className="p-3 rounded-2xl v3-surface-subtle">
                              <div className="text-[11px] truncate" style={{color: 'var(--v3-muted)'}}>{blackLabel}</div>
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
                          {blunderPuzzles.length > 0 && (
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
                              <span>Practice {blunderPuzzles.length} mistake{blunderPuzzles.length === 1 ? '' : 's'}</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {analyzeSub === 'coach' && !isMultiplayerGame && (
                    <AiCoachPanel
                      context={{
                        fen: currentFen,
                        pgn: buildCurrentPgn(),
                        turn: currentChess.turn(),
                        openingName: currentOpening?.name,
                        lastMove:
                          currentPly > 0 && moves[currentPly - 1]
                            ? {
                                ply: moves[currentPly - 1].ply,
                                san: moves[currentPly - 1].san,
                                uci: moves[currentPly - 1].uci,
                                classification: moves[currentPly - 1].classification,
                                evalBefore: moves[currentPly - 1].evalBefore
                                  ? formatEval(moves[currentPly - 1].evalBefore)
                                  : undefined,
                                evalAfter: moves[currentPly - 1].evalAfter
                                  ? formatEval(moves[currentPly - 1].evalAfter)
                                  : undefined,
                                bestMoveSan: moves[currentPly - 1].bestMoveSan,
                                bestLinePvSan: moves[currentPly - 1].bestLinePvSan,
                              }
                            : undefined,
                        engineLines: engineLines.slice(0, 3).map((l) => ({
                          multipv: l.multipv,
                          scoreText: formatEval(l.score),
                          pvSan: l.pvSan,
                        })),
                        playerRating: playerRating.rating,
                      }}
                      savedGames={savedGames}
                      blunderPuzzles={blunderPuzzles}
                      isOnline={isOnline}
                    />
                  )}
                </div>
              )}

              {activeTab === 'puzzles' && (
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
                  mistakeCount={blunderPuzzles.length}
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
                  }}
                  onPullLatestPuzzles={handlePullPuzzles}
                />
              )}

              {activeTab === 'training' && (
                <V3TrainingPanel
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
                  onSelectTrapIndex={(idx) => setTrapIndex(idx)}
                  onTrapModeChange={(m) => setTrapMode(m)}
                  trapStatus={trapStatus}
                  trapStepIndex={trapStep}
                  trapTotalSteps={trapLineSan.length}
                  trapShowHint={trapShowHint}
                  trapPromptText={trapPromptText}
                  onToggleTrapHint={() => setTrapShowHint((v) => !v)}
                  onRestartTrap={() => initTrapDrill(trapIndex, trapMode)}
                  onNextTrap={() => setTrapIndex((i) => (i + 1) % OPENING_TRAPS.length)}
                />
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
                : `${activeTrap.eco} · ${activeTrap.name}`
              : activePuzzle.title;

          const stageSubline =
            activeTab === 'play'
              ? moves.length > 0
                ? `Move ${Math.ceil(moves.length / 2)} · ${
                    gameOverText || `${currentChess.turn() === 'w' ? 'White' : 'Black'} to move`
                  }${isPlayingVsCpu && coachEnabled ? ' · Coach On' : ''}`
                : playPositionMode === 'endgames' && selectedEndgame
                ? `${selectedEndgame.playerSide === 'w' ? 'White' : 'Black'} to ${selectedEndgame.goal} · Stockfish ${setupElo}`
                : playPositionMode === 'custom' && customPlayFen
                ? `Custom position · ${currentChess.turn() === 'w' ? 'White' : 'Black'} to move`
                : `Rating ${playerRating.rating} · ${effectiveSetupTc.label} · Stockfish ${setupElo}${
                    coachEnabled && opponentType === 'engine' ? ' · Coach On' : ''
                  }`
              : activeTab === 'analyze'
              ? `${moves.length} ${moves.length === 1 ? 'move' : 'moves'}${
                  latestEval ? ` · Eval ${formatEval(latestEval)}` : ''
                }`
              : activeTab === 'training'
              ? trainingSubTab === 'calc'
                ? `${activeCalcDrill.side === 'w' ? 'White' : 'Black'} to move · ${activeCalcDrill.solutionSan.length}-ply blind calculation`
                : trainingSubTab === 'quizzes'
                ? `${activeQuiz.category} · Solved ${trainingProgress.quizSolvedIds.length}/${STRATEGY_QUIZZES.length}`
                : `${trapMode === 'execute' ? 'Execute Trap' : 'Refute Trap'} · ${trapPromptText}`
              : `Rating ${activePuzzle.rating} · Streak ${puzzleStats.streak} · Solved ${puzzleStats.solvedCount}`;

          return (
            <div className="w-full h-full flex flex-col lg:flex-row items-center justify-start lg:justify-center gap-2 lg:gap-6 min-h-0">
              {/* Board Column: Stage Context Header anchored cleanly under top bar + balanced board stage */}
              <div
                className={`min-w-0 w-full flex-1 lg:flex-initial flex flex-col items-center justify-between lg:justify-center gap-1.5 sm:gap-2 min-h-0 ${
                  theme.dockPosition === 'bottom'
                    ? activeTab === 'analyze' || activeTab === 'puzzles' || activeTab === 'training'
                      ? 'max-w-[min(100%,calc(100dvh-238px))] lg:max-w-[min(100%,calc(100dvh-248px))]'
                      : 'max-w-[min(100%,calc(100dvh-268px))] lg:max-w-[min(100%,calc(100dvh-278px))]'
                    : activeTab === 'analyze' || activeTab === 'puzzles' || activeTab === 'training'
                    ? 'max-w-[min(100%,calc(100dvh-216px))] md:max-w-[min(100%,calc(100dvh-180px))] lg:max-w-[min(100%,calc(100dvh-192px))]'
                    : 'max-w-[min(100%,calc(100dvh-250px))] md:max-w-[min(100%,calc(100dvh-204px))] lg:max-w-[min(100%,calc(100dvh-216px))]'
                }`}
              >
                {/* Compact Stage Context Strip right below Top Bar (zero empty top void) */}
                <div className="w-full v3-surface-subtle rounded-2xl px-3 py-1.5 flex items-center justify-between gap-2.5 shrink-0">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate leading-tight">
                      {stageHeadline}
                    </div>
                    <div className="text-[11px] v3-muted truncate tabular-nums leading-tight mt-0.5">
                      {stageSubline}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {activeTab === 'play' && !isMultiplayerGame && (
                      <>
                        <button
                          type="button"
                          onClick={() => setMobileSheetOpen(true)}
                          className="lg:hidden min-h-[34px] px-2.5 rounded-xl v3-card text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap hover:opacity-85"
                        >
                          <Sliders className="w-3.5 h-3.5" />
                          <span>Setup</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => startNewGame()}
                          className="min-h-[34px] px-2.5 rounded-xl v3-primary-btn text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>New</span>
                        </button>
                      </>
                    )}
                    {activeTab === 'analyze' && (
                      <>
                        <button
                          type="button"
                          onClick={() => setImportOpen(true)}
                          className="min-h-[34px] px-2.5 rounded-xl v3-card text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap hover:opacity-85"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>Import</span>
                        </button>
                        {moves.length > 0 && (
                          <button
                            type="button"
                            onClick={() => openFreeAnalysis()}
                            className="min-h-[34px] px-2.5 rounded-xl v3-card text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap hover:opacity-85"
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
                        className="lg:hidden min-h-[34px] px-2.5 rounded-xl v3-card text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap hover:opacity-85"
                      >
                        <Puzzle className="w-3.5 h-3.5" />
                        <span>Themes</span>
                      </button>
                    )}
                    {activeTab === 'training' && (
                      <button
                        type="button"
                        onClick={() => setMobileSheetOpen(true)}
                        className="lg:hidden min-h-[34px] px-2.5 rounded-xl v3-primary-btn text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <List className="w-3.5 h-3.5" />
                        <span>{trainingSubTab === 'calc' ? 'Line' : trainingSubTab === 'quizzes' ? 'Quiz' : 'Traps'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Inner Board Stack: centers comfortably in remaining space on mobile, tight stack on desktop */}
                <div className="w-full flex-1 lg:flex-initial flex flex-col items-center justify-center gap-1.5 sm:gap-2 min-h-0">
                  {/* Top player bar */}
                  {activeTab !== 'puzzles' && activeTab !== 'training' && (
                    <div className="w-full px-1 flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-semibold truncate">
                          {orientation === 'w' ? blackLabel : whiteLabel}
                        </span>
                        <span className="font-mono text-[11px] tabular-nums" style={{color: 'var(--v3-muted)'}}>
                          {orientation === 'w'
                            ? matDiffW < 0 ? `+${Math.abs(matDiffW)}` : ''
                            : matDiffW > 0 ? `+${matDiffW}` : ''}
                        </span>
                        {(cpuThinking || analysisAiThinking) && (
                          <span className="text-[11px] opacity-65">Thinking…</span>
                        )}
                      </div>
                      {isActiveMatch && activeTc.baseSeconds > 0 && (
                        <span className="font-mono text-sm font-bold tabular-nums">
                          {formatClock(orientation === 'w' ? blackClockMs : whiteClockMs)}
                        </span>
                      )}
                    </div>
                  )}

                {/* Board Frame with generous Eval Bar spacing */}
                <div className="w-full v3-surface rounded-3xl p-2 sm:p-2.5 flex items-stretch gap-3 sm:gap-3.5">
                  {activeTab === 'analyze' && (
                    <EvalBar score={latestEval} orientation={orientation} />
                  )}
                  <div className="relative flex-1 min-w-0 aspect-square rounded-xl overflow-hidden">
                    {activeTab === 'puzzles' ? (
                      <ChessBoard
                        fen={puzzleFen}
                        orientation={initialPuzzleState.turnColor}
                        themeId={settings.boardTheme}
                        isDark={darkMode}
                        interactive={puzzleStatus === 'playing'}
                        lastMove={puzzleLastMove}
                        hintMoveUci={
                          puzzleHintLevel > 0 ? activePuzzle.solutionUci[puzzleStep] : null
                        }
                        penMode={penMode}
                        penColor={penColor}
                        clearAnnotationsSignal={clearAnnotationsSignal}
                        onMove={handlePuzzleMove}
                      />
                    ) : activeTab === 'training' ? (
                      <ChessBoard
                        fen={
                          trainingSubTab === 'calc'
                            ? calcDisplayFen
                            : trainingSubTab === 'quizzes'
                            ? quizBoardFen ?? activeQuiz.fen
                            : trapDisplayFen
                        }
                        orientation={
                          trainingSubTab === 'calc'
                            ? activeCalcDrill.side
                            : trainingSubTab === 'quizzes'
                            ? activeQuiz.orientation
                            : trapUserSide
                        }
                        themeId={settings.boardTheme}
                        isDark={darkMode}
                        interactive={
                          trainingSubTab === 'calc'
                            ? false
                            : trainingSubTab === 'quizzes'
                            ? activeQuiz.kind === 'move' && quizStatus === 'playing'
                            : trapStatus === 'playing'
                        }
                        movableColor={
                          trainingSubTab === 'traps'
                            ? trapUserSide
                            : trainingSubTab === 'quizzes'
                            ? activeQuiz.orientation
                            : undefined
                        }
                        lastMove={
                          trainingSubTab === 'traps'
                            ? trapLastMove
                            : trainingSubTab === 'quizzes'
                            ? quizLastMove
                            : undefined
                        }
                        hintMoveUci={trainingSubTab === 'traps' ? trapExpectedHintUci : null}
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
                        interactive={
                          activeTab === 'analyze' ||
                          (!gameOverText && (!isMultiplayerGame || multiplayerRoom?.status === 'active'))
                        }
                        movableColor={
                          isPlayingVsCpu ? playerSide : isMultiplayerGame ? myMultiplayerSide : undefined
                        }
                        allowPremove={
                          isPlayingVsCpu ||
                          (isMultiplayerGame && multiplayerRoom?.status === 'active' && !gameOverText)
                        }
                        premoves={premoves}
                        onPremovesChange={setPremoves}
                        lastMove={lastMove}
                        lastMoveClassification={moves[currentPly - 1]?.classification}
                        showBadges={settings.showBadges}
                        showEngineArrows={activeTab === 'analyze' && !isMultiplayerGame && settings.showArrows}
                        engineLines={activeTab === 'analyze' && !isMultiplayerGame ? engineLines : undefined}
                        hintMoveUci={isMultiplayerGame ? null : hintUci}
                        penMode={penMode}
                        penColor={penColor}
                        clearAnnotationsSignal={clearAnnotationsSignal}
                        onMove={(from, to, promo) => commitMove(from, to, promo, false)}
                      />
                    )}

                    {/* Waiting-for-opponent lock overlay */}
                    {isMultiplayerGame && multiplayerRoom?.status !== 'active' && !gameOverText && (
                      <div className="absolute inset-0 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4">
                        <div className="rounded-2xl v3-modal px-5 py-4 text-center space-y-1.5 max-w-xs">
                          <div className="text-sm font-bold">Waiting for opponent…</div>
                          <div className="text-xs v3-muted">
                            Share code{' '}
                            <span className="font-mono font-bold" style={{color: 'var(--v3-primary)'}}>
                              {multiplayerRoomId}
                            </span>{' '}
                            — the board unlocks automatically when they join.
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Play with Coach Live Mentor Nudge Overlay (positioned cleanly over board without pushing or distorting layout) */}
                    {activeTab === 'play' && isPlayingVsCpu && coachEnabled && coachNudge && (
                      <div
                        className="absolute inset-x-2 bottom-2 z-30 p-3 sm:p-3.5 rounded-2xl v3-modal border shadow-2xl backdrop-blur-md space-y-2 animate-in fade-in slide-in-from-bottom-2"
                        style={{borderColor: coachNudge.severity === 'blunder' ? 'rgba(239,68,68,0.5)' : 'var(--v3-primary-border)'}}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className={`font-bold capitalize flex items-center gap-1.5 ${coachNudge.severity === 'blunder' ? 'text-rose-500' : 'text-amber-500'}`}>
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>Coach Warning: {coachNudge.severity} ({coachNudge.evalBeforeStr} → {coachNudge.evalAfterStr})</span>
                          </span>
                          <span className="font-mono text-[11px] px-1.5 py-0.5 rounded v3-card">
                            {coachNudge.userSan}
                          </span>
                        </div>
                        <p className="text-xs leading-snug opacity-95">{coachNudge.summary}</p>
                        {coachNudge.aiReply && (
                          <div className="p-2 rounded-xl v3-surface-subtle text-[11.5px] leading-relaxed max-h-[100px] overflow-y-auto thin-scroll">
                            {coachNudge.aiReply}
                          </div>
                        )}
                        {coachNudge.aiError && (
                          <div className="text-[11px] text-rose-500">{coachNudge.aiError}</div>
                        )}
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          <button
                            type="button"
                            onClick={handleUndo}
                            className="min-h-[30px] px-2.5 rounded-xl v3-primary-btn text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <Undo2 className="w-3.5 h-3.5" />
                            <span>Retry Move</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setHintUci(coachNudge.bestMoveUci)}
                            className="min-h-[30px] px-2.5 rounded-xl v3-surface-subtle text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <Lightbulb className="w-3.5 h-3.5" style={{color: 'var(--v3-primary)'}} />
                            <span>Show Hint</span>
                          </button>
                          {isOnline && !coachNudge.aiReply && (
                            <button
                              type="button"
                              disabled={coachNudge.aiLoading}
                              onClick={() => void handleAskCoachAiWhy()}
                              className="min-h-[30px] px-2.5 rounded-xl v3-surface-subtle text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                            >
                              <Sparkles className="w-3.5 h-3.5" style={{color: 'var(--v3-primary)'}} />
                              <span>{coachNudge.aiLoading ? 'Asking…' : 'Ask AI Why'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              coachApprovedPlyRef.current = coachNudge.ply;
                              setCoachNudge(null);
                              setHintUci(null);
                            }}
                            className="min-h-[30px] px-2.5 rounded-xl v3-card text-xs font-semibold ml-auto"
                          >
                            Continue
                          </button>
                        </div>
                      </div>
                    )}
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
                          className="min-h-[28px] px-2.5 rounded-lg v3-primary-btn font-semibold whitespace-nowrap"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => void offerDrawInRoom(multiplayerRoomId, '')}
                          className="min-h-[28px] px-2.5 rounded-lg v3-surface-subtle font-semibold whitespace-nowrap"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  )}

                {activeTab === 'play' && drawOfferStatusMsg && (
                  <div className="w-full px-3 py-1 rounded-xl v3-surface-subtle text-[11px] font-medium text-center shrink-0">
                    {drawOfferStatusMsg}
                  </div>
                )}

                {/* Bottom player bar */}
                {activeTab !== 'puzzles' && activeTab !== 'training' && (
                  <div className="w-full px-1 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-semibold truncate">
                        {orientation === 'w' ? whiteLabel : blackLabel}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums" style={{color: 'var(--v3-muted)'}}>
                        {orientation === 'w'
                          ? matDiffW > 0 ? `+${matDiffW}` : ''
                          : matDiffW < 0 ? `+${Math.abs(matDiffW)}` : ''}
                      </span>
                      {activeTab === 'play' && isPlayingVsCpu && coachEnabled && coachChecking && (
                        <span className="text-[11px] font-medium flex items-center gap-1.5" style={{color: 'var(--v3-primary)'}}>
                          <Sparkles className="w-3.5 h-3.5 animate-pulse" />
                          <span>Coach checking…</span>
                        </span>
                      )}
                      {activeTab === 'play' && gameOverText && (
                        <span className="font-semibold" style={{color: 'var(--v3-primary)'}}>
                          · {gameOverText}
                        </span>
                      )}
                    </div>
                    {isActiveMatch && activeTc.baseSeconds > 0 && (
                      <span className="font-mono text-sm font-bold tabular-nums">
                        {formatClock(orientation === 'w' ? whiteClockMs : blackClockMs)}
                      </span>
                    )}
                  </div>
                )}

                {/* Pen Mode Color Swatch Strip (mobile-friendly board arrows & square highlights) */}
                {penMode && (
                  <div className="w-full v3-surface rounded-2xl px-2.5 py-1.5 flex items-center justify-between gap-2 shrink-0">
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
                      <span className="hidden sm:inline text-[11px]" style={{color: 'var(--v3-muted)'}}>
                        Drag arrow · Tap square
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setClearAnnotationsSignal((s) => s + 1)}
                        className="min-h-[28px] px-2 rounded-lg v3-surface-subtle text-[11px] font-semibold"
                      >
                        Clear
                      </button>
                      <button
                        type="button"
                        onClick={() => setPenMode(false)}
                        className="min-h-[28px] px-2.5 rounded-lg v3-primary-btn text-[11px] font-semibold"
                      >
                        Done
                      </button>
                    </div>
                  </div>
                )}

                {/* Compact Context + Stepper Bar right under the board (with Mobile Sheet trigger) */}
                <div className="w-full v3-surface rounded-2xl p-1 flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1 min-w-0 overflow-x-auto thin-scroll">
                    {activeTab === 'analyze' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setMobileSheetOpen(true)}
                          aria-label={`Open ${panelTitle}`}
                          title="Open Analysis & Review"
                          className="lg:hidden min-h-[40px] min-w-[38px] rounded-xl inline-flex items-center justify-center shrink-0 v3-surface-subtle"
                        >
                          <List className="w-4 h-4" />
                        </button>
                        {!isMultiplayerGame ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                const next = !autoAiAnalyze;
                                setAutoAiAnalyze(next);
                                setAnalysisWaitForAi(next && !currentChess.isGameOver());
                              }}
                              title="Toggle automatic AI reply in Analysis"
                              className="min-h-[40px] px-2.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                              style={
                                autoAiAnalyze
                                  ? {
                                      backgroundColor: 'var(--v3-secondary)',
                                      color: 'var(--v3-secondary-ink)',
                                    }
                                  : {
                                      backgroundColor: 'var(--v3-surface-subtle)',
                                      color: 'var(--v3-text)',
                                    }
                              }
                            >
                              {autoAiAnalyze ? 'AI On' : 'AI'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (engineLines[safeLineIdx]) {
                                  handleLoadEngineLine(engineLines[safeLineIdx]);
                                }
                              }}
                              disabled={!engineLines[safeLineIdx]}
                              className="min-h-[40px] px-2.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 v3-primary-btn disabled:opacity-40"
                            >
                              {safeLineIdx === 0 ? 'Best line' : `Line #${safeLineIdx + 1}`}
                            </button>
                            <button
                              type="button"
                              onClick={handleRequestHint}
                              aria-label="Hint"
                              title="Show best move hint"
                              className="min-h-[40px] min-w-[36px] rounded-xl inline-flex items-center justify-center hover:opacity-80 shrink-0"
                            >
                              <Lightbulb className="w-4 h-4" style={{color: 'var(--v3-primary)'}} />
                            </button>
                          </>
                        ) : (
                          <span className="min-h-[40px] px-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 v3-surface-subtle shrink-0">
                            <Shield className="w-3.5 h-3.5" />
                            <span>Fair play</span>
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={handleCopyCurrentPgn}
                          disabled={moves.length === 0}
                          aria-label="Copy PGN"
                          title={copiedPgn ? 'Copied PGN!' : 'Copy PGN'}
                          className="min-h-[40px] px-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1 hover:opacity-80 shrink-0 disabled:opacity-35"
                        >
                          {copiedPgn ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                          <span className="hidden sm:inline">{copiedPgn ? 'Copied!' : 'PGN'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
                          aria-label="Flip board"
                          title="Flip board"
                          className="min-h-[40px] min-w-[36px] rounded-xl inline-flex items-center justify-center hover:opacity-80 shrink-0"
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
                          className="lg:hidden min-h-[40px] px-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 v3-primary-btn"
                        >
                          <List className="w-4 h-4" />
                          <span>{panelTitle}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (trainingSubTab === 'calc') setCalcReplayStep(0);
                            else if (trainingSubTab === 'traps') setTrapReplayStep(0);
                          }}
                          disabled={trainingSubTab === 'quizzes'}
                          aria-label="First position"
                          title="Jump to starting position"
                          className="min-h-[40px] min-w-[36px] rounded-xl inline-flex items-center justify-center v3-surface-subtle shrink-0 disabled:opacity-35"
                        >
                          <ChevronFirst className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (trainingSubTab === 'calc') {
                              const cur = calcReplayStep ?? 0;
                              setCalcReplayStep(Math.max(0, cur - 1));
                            } else if (trainingSubTab === 'traps') {
                              setTrapReplayStep(Math.max(0, trapReplayStep - 1));
                            } else if (trainingSubTab === 'quizzes') {
                              resetQuizState((quizIndex - 1 + filteredQuizzes.length) % filteredQuizzes.length);
                            }
                          }}
                          aria-label="Previous step"
                          title="Previous step"
                          className="min-h-[40px] min-w-[36px] rounded-xl inline-flex items-center justify-center v3-surface-subtle shrink-0"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        {trainingSubTab === 'traps' && (
                          <button
                            type="button"
                            onClick={() => setTrapShowHint((v) => !v)}
                            className="min-h-[40px] px-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1 v3-surface-subtle shrink-0"
                          >
                            <Lightbulb className="w-3.5 h-3.5" style={{color: 'var(--v3-primary)'}} />
                            <span>Hint</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (trainingSubTab === 'calc') {
                              const cur = calcReplayStep ?? 0;
                              setCalcReplayStep(Math.min(activeCalcDrill.solutionSan.length, cur + 1));
                            } else if (trainingSubTab === 'traps') {
                              setTrapReplayStep(Math.min(trapLineSan.length, trapReplayStep + 1));
                            } else if (trainingSubTab === 'quizzes') {
                              resetQuizState(quizIndex);
                            }
                          }}
                          aria-label="Next step"
                          title="Next step"
                          className="min-h-[40px] min-w-[36px] rounded-xl inline-flex items-center justify-center v3-secondary-btn shrink-0"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (trainingSubTab === 'calc') setCalcReplayStep(activeCalcDrill.solutionSan.length);
                            else if (trainingSubTab === 'traps') setTrapReplayStep(trapLineSan.length);
                          }}
                          disabled={trainingSubTab === 'quizzes'}
                          aria-label="Final position"
                          title="Jump to final solution position"
                          className="min-h-[40px] min-w-[36px] rounded-xl inline-flex items-center justify-center v3-surface-subtle shrink-0 disabled:opacity-35"
                        >
                          <ChevronLast className="w-4 h-4" />
                        </button>
                      </>
                    ) : activeTab !== 'puzzles' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setMobileSheetOpen(true)}
                          aria-label={`Open ${panelTitle}`}
                          className="lg:hidden min-h-[40px] px-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 v3-primary-btn"
                        >
                          <List className="w-4 h-4" />
                          <span>{panelTitle}</span>
                        </button>
                        {!isMultiplayerGame && (
                          <button
                            type="button"
                            onClick={handleRequestHint}
                            aria-label="Hint"
                            title="Show best move hint"
                            className="min-h-[40px] min-w-[38px] rounded-xl inline-flex items-center justify-center hover:opacity-80 shrink-0"
                          >
                            <Lightbulb className="w-4 h-4" style={{color: 'var(--v3-primary)'}} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
                          aria-label="Flip board"
                          title="Flip board"
                          className="min-h-[40px] min-w-[38px] rounded-xl inline-flex items-center justify-center hover:opacity-80 shrink-0"
                        >
                          <RefreshCw className="w-4 h-4" />
                        </button>
                        {(isPlayingVsCpu || isPassAndPlayGame) && (
                          <button
                            type="button"
                            onClick={handleUndo}
                            aria-label="Undo"
                            title="Undo move"
                            className="min-h-[40px] min-w-[36px] rounded-xl inline-flex items-center justify-center hover:opacity-80 shrink-0"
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
                                className="min-h-[40px] px-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1 hover:opacity-85 shrink-0 disabled:opacity-45 v3-surface-subtle"
                              >
                                <Handshake className="w-4 h-4" />
                                <span className="hidden sm:inline">
                                  {isMultiplayerGame && multiplayerRoom?.drawOfferBy === myMultiplayerSide
                                    ? 'Cancel'
                                    : 'Draw'}
                                </span>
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
                              className={`min-h-[40px] px-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1 shrink-0 transition-colors ${
                                resignConfirming
                                  ? 'bg-rose-600 text-white'
                                  : 'v3-surface-subtle text-rose-500 hover:opacity-85'
                              }`}
                            >
                              <Flag className="w-4 h-4" />
                              <span className={resignConfirming ? 'inline' : 'hidden sm:inline'}>
                                {isMultiplayerGame && (multiplayerRoom?.status === 'waiting' || moves.length === 0)
                                  ? 'Abort'
                                  : resignConfirming
                                  ? 'Confirm?'
                                  : 'Resign'}
                              </span>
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
                          className="lg:hidden min-h-[40px] px-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 v3-primary-btn"
                        >
                          <List className="w-4 h-4" />
                          <span>{panelTitle}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPuzzleHintLevel((l) => (l < 2 ? ((l + 1) as 0 | 1 | 2) : 2))}
                          className="min-h-[40px] px-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1 v3-surface-subtle shrink-0"
                        >
                          <Lightbulb className="w-3.5 h-3.5" style={{color: 'var(--v3-primary)'}} />
                          <span>Hint</span>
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
                            }}
                            className="min-h-[40px] px-3 rounded-xl text-xs font-semibold bg-rose-500 text-white shrink-0"
                          >
                            Retry
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setPuzzleIndex((i) => i + 1)}
                          className="min-h-[40px] px-3 rounded-xl text-xs font-semibold v3-secondary-btn shrink-0"
                        >
                          Next
                        </button>
                      </>
                    )}

                    {/* Universal Pen Annotation Toggle (supports multi-color arrows & highlights cleanly on touch + desktop) */}
                    <button
                      type="button"
                      onClick={() => setPenMode((v) => !v)}
                      aria-label="Toggle board annotation pen"
                      title="Draw multi-color arrows & square highlights (or Right-click / 2-finger touch)"
                      className="min-h-[40px] min-w-[36px] px-2 rounded-xl inline-flex items-center justify-center gap-1 shrink-0 transition-colors"
                      style={
                        penMode
                          ? {backgroundColor: 'var(--v3-primary-soft)', color: 'var(--v3-primary)'}
                          : undefined
                      }
                    >
                      <PenLine className="w-4 h-4" />
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{backgroundColor: ANNOTATION_COLOR_HEX[penColor].arrow}}
                      />
                    </button>
                  </div>

                  {activeTab !== 'puzzles' && activeTab !== 'training' && (
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setCurrentPly(0)}
                        disabled={currentPly === 0}
                        aria-label="First move"
                        className="min-h-[40px] min-w-[36px] sm:min-w-[40px] rounded-xl inline-flex items-center justify-center disabled:opacity-30 hover:opacity-80"
                      >
                        <ChevronFirst className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setCurrentPly((p) => Math.max(0, p - 1))}
                        disabled={currentPly === 0}
                        aria-label="Previous move"
                        className="min-h-[40px] min-w-[38px] sm:min-w-[42px] rounded-xl inline-flex items-center justify-center disabled:opacity-30 hover:opacity-80"
                      >
                        <ChevronLeft className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setCurrentPly((p) => Math.min(moves.length, p + 1))}
                        disabled={currentPly >= moves.length}
                        aria-label="Next move"
                        className="min-h-[40px] min-w-[38px] sm:min-w-[42px] rounded-xl inline-flex items-center justify-center disabled:opacity-30 hover:opacity-80"
                      >
                        <ChevronRight className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setCurrentPly(moves.length)}
                        disabled={currentPly >= moves.length}
                        aria-label="Last move"
                        className="min-h-[40px] min-w-[36px] sm:min-w-[40px] rounded-xl inline-flex items-center justify-center disabled:opacity-30 hover:opacity-80"
                      >
                        <ChevronLast className="w-5 h-5" />
                      </button>
                    </div>
                  )}
                  </div>
                </div>
              </div>

              {/* Desktop Fixed-Height Right Panel */}
              <aside
                className={`hidden lg:flex flex-col w-[370px] xl:w-[410px] min-h-0 v3-surface rounded-3xl overflow-hidden shrink-0 ${
                  theme.dockPosition === 'bottom' ? 'h-[min(100%,720px)]' : 'h-[min(100%,780px)]'
                }`}
              >
                <div className="px-5 py-3.5 border-b flex items-center justify-between shrink-0" style={{borderColor: 'var(--v3-border-subtle)'}}>
                  <h1 className="font-display text-sm font-bold">{panelTitle}</h1>
                  {activeTab === 'analyze' && (
                    <button
                      type="button"
                      onClick={() => openFreeAnalysis()}
                      className="text-xs font-semibold hover:underline"
                      style={{color: 'var(--v3-primary)'}}
                    >
                      Clear board
                    </button>
                  )}
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-5">
                  {panelBody}
                </div>
              </aside>

              {/* Mobile Slide-Up Rounded Overlay Sheet (all four corners visibly rounded) */}
              {mobileSheetOpen && (
                <div
                  className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end p-2 pb-[max(0.65rem,env(safe-area-inset-bottom))]"
                  role="dialog"
                  aria-modal="true"
                  aria-label={panelTitle}
                >
                  <button
                    type="button"
                    aria-label="Close panel"
                    onClick={() => setMobileSheetOpen(false)}
                    className="absolute inset-0 bg-black/45 backdrop-blur-[2px]"
                  />
                  <div
                    className="relative z-10 w-full max-h-[80dvh] flex flex-col rounded-[28px] v3-surface overflow-hidden"
                    style={{boxShadow: 'var(--v3-dock-shadow)'}}
                  >
                    <div className="pt-2.5 pb-1 flex justify-center shrink-0">
                      <div className="w-10 h-1 rounded-full opacity-30" style={{backgroundColor: 'var(--v3-text)'}} />
                    </div>
                    <div
                      className="px-4 pb-2.5 flex items-center justify-between border-b shrink-0"
                      style={{borderColor: 'var(--v3-border-subtle)'}}
                    >
                      <h2 className="font-display text-sm font-bold">{panelTitle}</h2>
                      <button
                        type="button"
                        onClick={() => setMobileSheetOpen(false)}
                        aria-label="Close"
                        className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl hover:opacity-80"
                        style={{color: 'var(--v3-muted)'}}
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-4">
                      {panelBody}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })()}
      </main>

      {/* macOS / Linux-Style Floating Rounded Dock (Desktop: Bottom / Left / Right; Mobile: Bottom) */}
      <V3Dock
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
      />

      {/* Import PGN / FEN Modal */}
      {importOpen && (
        <div className="fixed inset-0 z-[70] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="w-full max-w-md rounded-3xl p-5 v3-surface space-y-3" style={{boxShadow: 'var(--v3-dock-shadow)'}}>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold">Import PGN or FEN</h2>
              <button type="button" onClick={() => setImportOpen(false)} aria-label="Close">
                <X className="w-4 h-4 opacity-60" />
              </button>
            </div>
            <textarea
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              rows={6}
              placeholder="Paste PGN or FEN here…"
              className="w-full rounded-2xl p-3 text-xs font-mono v3-input resize-none"
            />
            {importError && <p className="text-xs text-rose-500">{importError}</p>}
            <button
              type="button"
              onClick={handleImportSubmit}
              className="w-full min-h-[42px] rounded-2xl text-xs font-semibold v3-primary-btn inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Load onto board</span>
            </button>
          </div>
        </div>
      )}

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
            onResetRating={() => setPlayerRating(DEFAULT_PLAYER_RATING)}
            onExportProfile={() => {
              const data = exportProfileBackup();
              const blob = new Blob([JSON.stringify(data, null, 2)], {type: 'application/json'});
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `shatranj-backup-${new Date().toISOString().slice(0, 10)}.json`;
              a.click();
              URL.revokeObjectURL(url);
            }}
            onImportProfile={(file) => {
              file.text().then((txt) => {
                const res = importProfileBackup(txt);
                if (res.ok) {
                  setSettings(loadSettings());
                  setSavedGames(loadSavedGames());
                  setPlayerRating(loadPlayerRating());
                  setPuzzleStats(loadPuzzleStats());
                  setUserProfile(loadUserProfile());
                  setFollowedPlayers(loadFollowedPlayers());
                }
              });
            }}
            onClose={() => setSettingsOpen(false)}
          />
        </Suspense>
      )}

      {/* My Profile Drawer (Full heavy stats, My Games, Online & Following) */}
      {myProfileOpen && (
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
          onClose={() => setMyProfileOpen(false)}
          onEditProfile={() => setProfileEditorOpen(true)}
          onLoadGame={loadSavedGame}
          onDeleteGame={(id) => {
            const target = savedGames.find((g) => g.id === id);
            if (target?.pgn) {
              try {
                const parsed = new Chess();
                parsed.loadPgn(target.pgn);
                const startFen = (parsed.header().FEN as string) || START_FEN;
                void deleteCachedReview(buildReviewCacheKey(target.pgn, startFen));
              } catch {
                // ignore
              }
            }
            setSavedGames((prev) => prev.filter((g) => g.id !== id));
            if (cloudUserId && isOnline) void deleteGameFromCloud(cloudUserId, id);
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
            setInitialFen(partialGame.startFen ?? START_FEN);
            setMoves(partialGame.analyzedMoves ?? []);
            setCurrentPly(partialGame.currentPly);
            setPlayerSide(partialGame.playerColor);
            setOrientation(partialGame.orientation);
            setWhiteLabel(partialGame.white);
            setBlackLabel(partialGame.black);
            setIsPlayingVsCpu(true);
            setGameOverText(null);
            setMyProfileOpen(false);
            setActiveTab('play');
          }}
          onOpenImport={() => setImportOpen(true)}
          onExportCurrentPgn={handleExportCurrentPgn}
          onOpenPlayerProfile={setSelectedProfilePlayer}
          onToggleFollow={handleToggleFollow}
          onOpenFindPlayer={() => {
            setMyProfileOpen(false);
            setActiveTab('more');
            setMoreTool('players');
          }}
        />
      )}

      {/* Profile Editor & Startup Onboarding Modal */}
      <ProfileEditorModal
        open={profileEditorOpen || !userProfile.setupCompleted}
        isOnboarding={!userProfile.setupCompleted}
        profile={userProfile}
        onSave={(next) => {
          setUserProfile(next);
          if (next.username.trim()) {
            setSettings((prev) => ({...prev, playerName: next.username.trim()}));
          }
          setProfileEditorOpen(false);
        }}
        onClose={() => setProfileEditorOpen(false)}
      />

      {/* Player Profile Drawer (layers cleanly on top of My Profile!) */}
      {selectedProfilePlayer && (
        <Suspense fallback={null}>
          <PlayerProfileView
            player={selectedProfilePlayer}
            followedPlayers={followedPlayers}
            isOnline={isOnline}
            onClose={() => setSelectedProfilePlayer(null)}
            onLoadGame={loadSavedGame}
            onToggleFollow={handleToggleFollow}
          />
        </Suspense>
      )}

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

      <BotSelectModal
        open={botSelectModalOpen}
        selectedBotId={selectedBotId}
        userRating={playerRating.rating}
        onSelectBot={handleSelectBot}
        onClose={() => setBotSelectModalOpen(false)}
      />

      <LoginModal
        open={loginModalOpen}
        currentUser={firebaseUser}
        syncing={syncingCloud}
        lastSyncAt={lastSyncAt}
        onSyncNow={() => void handleManualSyncNow()}
        onLoginSuccess={(u) => {
          setFirebaseUser(u);
          setIsLoggedIn(true);
          localStorage.setItem('shatranj_auth_logged_in', 'true');
          const nextProfile = {
            ...userProfile,
            username: userProfile.username?.trim() ? userProfile.username : u.displayName || 'Player',
            avatarDataUrl: userProfile.avatarDataUrl || u.photoURL || undefined,
            setupCompleted: true,
          };
          setUserProfile(nextProfile);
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
        }}
        onClose={() => setLoginModalOpen(false)}
      />
    </div>
  );
};
