import React, {Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Capacitor} from '@capacitor/core';
import {App as CapApp} from '@capacitor/app';
import {Chess, PieceSymbol, Square} from 'chess.js';
import {
  ArrowLeft,
  Check,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Clock,
  Download,
  Flag,
  Grid3X3,
  Lightbulb,
  List,
  Newspaper,
  Palette,
  Play,
  Plus,
  Puzzle,
  RefreshCw,
  Settings,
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
import {ChessBoard, PremoveMove} from '../components/ChessBoard';
import {EvalBar} from '../components/EvalBar';
import {EvalChart} from '../components/EvalChart';
import {PuzzlesTab} from '../components/PuzzlesTab';
import {MyProfileView, ProfileEditorModal} from '../components/MyProfileView';
import {LoginModal} from '../components/LoginModal';
import {OnlinePlayersLobbyModal} from '../components/OnlinePlayersLobbyModal';
import {
  saveUserDataToCloud,
  fetchUserDataFromCloud,
  subscribeToAuth,
  recordUserPresence,
  subscribeToActiveHumans,
  subscribeToRoom,
  makeMultiplayerMove,
  resignMultiplayerRoom,
  subscribeToIncomingChallenges,
  acceptDirectChallenge,
  declineDirectChallenge,
  ActiveHumanPlayer,
  MultiplayerRoom,
  DirectChallenge,
} from '../chess/firebaseSync';
import {User as FirebaseUser} from 'firebase/auth';
import {ShatranjIcon} from '../components/ShatranjIcon';
import {ClassificationBadge} from '../components/ClassificationBadge';
import {sharedEngine} from '../chess/engine';
import {CLASSIFICATION_META, classifyMove, computeGameSummary, formatEval} from '../chess/classifier';
import {explainPvLine} from '../chess/explainer';
import {detectOpening, PopularOpening} from '../chess/openings';
import {EndgameItem} from '../chess/endgames';
import {CURATED_PUZZLE_LIST, pullLatestOnlinePuzzles, uciMoveLegal} from '../chess/puzzles';
import {parsePgnToSavedGame} from '../chess/importer';
import {playChessSound} from '../chess/sound';
import {preloadTop25Profiles} from '../chess/playerProfileCache';
import {
  exportProfileBackup,
  importProfileBackup,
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
import {V3PracticePanel, V3PracticeSubTab} from './V3PracticePanel';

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

type AnalyzeSub = 'lines' | 'moves' | 'review';
type MoreTool = 'menu' | 'clock' | 'editor' | 'players';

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
  const [practiceSub, setPracticeSub] = useState<V3PracticeSubTab>('openings');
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
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(loadLastSyncTime);
  const [isLoggedIn, setIsLoggedIn] = useState(
    () => localStorage.getItem('shatranj_auth_logged_in') === 'true'
  );
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [lobbyModalOpen, setLobbyModalOpen] = useState(false);
  const [activeHumans, setActiveHumans] = useState<ActiveHumanPlayer[]>([]);
  const [incomingChallenges, setIncomingChallenges] = useState<DirectChallenge[]>([]);

  // ---- Multiplayer room state ----
  const [multiplayerRoomId, setMultiplayerRoomId] = useState<string | null>(null);
  const [multiplayerRoom, setMultiplayerRoom] = useState<MultiplayerRoom | null>(null);
  const [myMultiplayerSide, setMyMultiplayerSide] = useState<Color>('w');
  const [isMultiplayerGame, setIsMultiplayerGame] = useState<boolean>(false);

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
  const [playerSide, setPlayerSide] = useState<Color>('w');
  const [gameOverText, setGameOverText] = useState<string | null>(null);
  const [cpuThinking, setCpuThinking] = useState<boolean>(false);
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
  const [setupSide, setSetupSide] = useState<Color | 'random'>('random');
  const [activeTc, setActiveTc] = useState<TimeControlConfig>(TIME_CONTROL_PRESETS[0]);
  const [whiteClockMs, setWhiteClockMs] = useState<number>(0);
  const [blackClockMs, setBlackClockMs] = useState<number>(0);

  const effectiveSetupTc = useMemo<TimeControlConfig>(() => {
    if (customTcActive) {
      return {
        id: `custom-${customBaseMinutes}-${customIncrementSeconds}`,
        label: `${customBaseMinutes} | ${customIncrementSeconds}`,
        category: 'custom' as const,
        baseSeconds: customBaseMinutes * 60,
        incrementSeconds: customIncrementSeconds,
      };
    }
    return setupTc;
  }, [customBaseMinutes, customIncrementSeconds, customTcActive, setupTc]);

  // ---- Practice state ----
  const [selectedOpening, setSelectedOpening] = useState<PopularOpening | null>(null);
  const [selectedEndgame, setSelectedEndgame] = useState<EndgameItem | null>(null);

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
  const [puzzleStats, setPuzzleStats] = useState<PuzzleStats>(loadPuzzleStats);
  const allPuzzles = useMemo(
    () => (cachedPuzzles.length > 0 ? [...cachedPuzzles, ...CURATED_PUZZLE_LIST] : CURATED_PUZZLE_LIST),
    [cachedPuzzles]
  );
  const [puzzleIndex, setPuzzleIndex] = useState(0);
  const activePuzzle = allPuzzles[puzzleIndex % allPuzzles.length] ?? CURATED_PUZZLE_LIST[0];
  const initialPuzzleState = useMemo(() => resolveInitialPuzzleState(activePuzzle), [activePuzzle]);
  const [puzzleFen, setPuzzleFen] = useState<string>(initialPuzzleState.fen);
  const [puzzleStep, setPuzzleStep] = useState(0);
  const [puzzleStatus, setPuzzleStatus] = useState<'playing' | 'solved' | 'wrong'>('playing');
  const [puzzleHintLevel, setPuzzleHintLevel] = useState<0 | 1 | 2>(0);
  const [puzzleLastMove, setPuzzleLastMove] = useState<{from: string; to: string} | undefined>(
    initialPuzzleState.lastMove
  );
  const [loadingDailyPuzzle, setLoadingDailyPuzzle] = useState(false);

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

  const cloudUserId = firebaseUser ? firebaseUser.uid : null;

  // Subscribe to Firebase Google Auth state
  useEffect(() => {
    const unsub = subscribeToAuth((user) => {
      setFirebaseUser(user);
      if (user) {
        setIsLoggedIn(true);
        localStorage.setItem('shatranj_auth_logged_in', 'true');
        setUserProfile((prev) => ({
          ...prev,
          username: user.displayName || prev.username || 'Player',
          avatarDataUrl: user.photoURL || prev.avatarDataUrl,
          setupCompleted: true,
        }));
        void recordUserPresence(user, isMultiplayerGame ? 'in-game' : 'online', {
          playerRating,
          profile: userProfile,
        });
      } else {
        setIsLoggedIn(false);
      }
    });
    return () => unsub();
  }, [isMultiplayerGame, playerRating, userProfile]);

  // Active humans online subscription
  useEffect(() => {
    if (!firebaseUser) {
      setActiveHumans([]);
      return;
    }
    const unsub = subscribeToActiveHumans(firebaseUser.uid, (list) => {
      setActiveHumans(list);
    });
    return () => unsub();
  }, [firebaseUser]);

  // Incoming challenges subscription
  useEffect(() => {
    if (!firebaseUser) {
      setIncomingChallenges([]);
      return;
    }
    const unsub = subscribeToIncomingChallenges(firebaseUser.uid, (list) => {
      setIncomingChallenges(list);
    });
    return () => unsub();
  }, [firebaseUser]);

  // Periodic presence heartbeat if logged in
  useEffect(() => {
    if (!firebaseUser || !isOnline) return;
    const interval = window.setInterval(() => {
      const status = isMultiplayerGame ? 'in-game' : 'online';
      void recordUserPresence(firebaseUser, status, {playerRating, profile: userProfile});
    }, 45000);
    return () => window.clearInterval(interval);
  }, [firebaseUser, isMultiplayerGame, isOnline, playerRating, userProfile]);

  // Fetch user data from cloud when signed in
  useEffect(() => {
    if (!cloudUserId || !isOnline) return;
    void fetchUserDataFromCloud(cloudUserId).then((cloudData) => {
      if (cloudData) {
        if (cloudData.savedGames && Array.isArray(cloudData.savedGames)) {
          setSavedGames(cloudData.savedGames);
          saveGamesList(cloudData.savedGames);
        }
        if (cloudData.playerRating) {
          setPlayerRating(cloudData.playerRating);
          savePlayerRating(cloudData.playerRating);
        }
        if (cloudData.puzzleStats) {
          setPuzzleStats(cloudData.puzzleStats);
          savePuzzleStats(cloudData.puzzleStats);
        }
        if (cloudData.profile) {
          setUserProfile(cloudData.profile);
          saveUserProfile(cloudData.profile);
        }
      }
    });
  }, [cloudUserId, isOnline]);

  // Sync user data to cloud
  useEffect(() => {
    if (!cloudUserId || !isOnline) return;
    const timer = window.setTimeout(() => {
      void saveUserDataToCloud(cloudUserId, {
        profile: userProfile,
        playerRating,
        puzzleStats,
        savedGames,
        followedPlayers,
      });
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [cloudUserId, isOnline, userProfile, playerRating, puzzleStats, savedGames, followedPlayers]);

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

  // ---- Multiplayer Room sync ----
  useEffect(() => {
    if (!multiplayerRoomId || !isMultiplayerGame) return;
    const unsub = subscribeToRoom(multiplayerRoomId, (room) => {
      if (!room) return;
      setMultiplayerRoom(room);
      if (room.whiteTimeMs != null) setWhiteClockMs(room.whiteTimeMs);
      if (room.blackTimeMs != null) setBlackClockMs(room.blackTimeMs);

      // If room status changed to completed
      if (room.status === 'completed' && room.winner) {
        setGameOverText(`${room.reason || 'Game over'} · ${room.winner}`);
        if (firebaseUser) {
          void recordUserPresence(firebaseUser, 'online', {playerRating, profile: userProfile});
        }
      }

      // Check if moves in room are ahead of local moves
      if (room.moves && room.moves.length > moves.length) {
        try {
          const replay = new Chess();
          const syncedMoves: AnalyzedMove[] = [];
          for (let i = 0; i < room.moves.length; i++) {
            const san = room.moves[i];
            const fenB = replay.fen();
            const mv = replay.move(san);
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
          if (settings.soundEnabled) {
            if (replay.isCheckmate()) playChessSound('end');
            else if (replay.inCheck()) playChessSound('check');
            else playChessSound('move');
          }
        } catch (e) {
          console.error('Error applying opponent move from room', e);
        }
      }
    });
    return () => unsub();
  }, [multiplayerRoomId, isMultiplayerGame, moves.length, settings.soundEnabled, firebaseUser, playerRating, userProfile]);

  // ---- Clock tick during active timed game (CPU, Online Multiplayer, or Pass & Play) ----
  useEffect(() => {
    if (gameOverText || activeTc.baseSeconds <= 0 || currentPly === 0) return;
    if (!isPlayingVsCpu && !isMultiplayerGame && opponentType !== 'pass_and_play') return;
    const timer = window.setInterval(() => {
      const turn = currentChess.turn();
      if (turn === 'w') {
        setWhiteClockMs((prev) => Math.max(0, prev - 100));
      } else {
        setBlackClockMs((prev) => Math.max(0, prev - 100));
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [activeTc.baseSeconds, currentChess, currentPly, gameOverText, isMultiplayerGame, isPlayingVsCpu, opponentType]);

  // ---- Live Stockfish analysis in Analyze tab ----
  useEffect(() => {
    if (activeTab !== 'analyze' || reviewing || !settings.autoAnalyze) return;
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
      const isBoardTab = activeTab === 'play' || activeTab === 'analyze' || activeTab === 'practice';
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
      setGameOverText(`${reason} · ${result}`);
      setIsPlayingVsCpu(false);
      setCpuThinking(false);
      setPremoves([]);
      savePartialGame(null);
      setPartialGame(null);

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
      const id = `v3-${Date.now()}`;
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
        playerColor: playerSide,
        engineElo: settings.engineElo,
        analyzedMoves: usedMoves,
      };
      setSavedGames((prev) => [saved, ...prev]);

      if (gameRated) {
        const outcome: 1 | 0.5 | 0 =
          result === '1/2-1/2'
            ? 0.5
            : (result === '1-0' && playerSide === 'w') || (result === '0-1' && playerSide === 'b')
            ? 1
            : 0;
        setPlayerRating((prev) => updateGlicko2(prev, settings.engineElo, outcome));
      }
    },
    [blackLabel, gameRated, initialFen, moves, playerSide, settings.engineElo, whiteLabel]
  );

  // ---- Detect clock timeout outside state updaters ----
  useEffect(() => {
    if (gameOverText || activeTc.baseSeconds <= 0 || currentPly === 0) return;
    if (!isPlayingVsCpu && !isMultiplayerGame && opponentType !== 'pass_and_play') return;
    if (whiteClockMs === 0) {
      if (isMultiplayerGame && multiplayerRoomId) {
        void resignMultiplayerRoom(multiplayerRoomId, 'w', 'Time out');
      }
      finalizeGame('0-1', 'Time out');
    } else if (blackClockMs === 0) {
      if (isMultiplayerGame && multiplayerRoomId) {
        void resignMultiplayerRoom(multiplayerRoomId, 'b', 'Time out');
      }
      finalizeGame('1-0', 'Time out');
    }
  }, [
    activeTc.baseSeconds,
    blackClockMs,
    currentPly,
    finalizeGame,
    gameOverText,
    isMultiplayerGame,
    isPlayingVsCpu,
    multiplayerRoomId,
    opponentType,
    whiteClockMs,
  ]);

  // ---- Apply a move onto the board ----
  const commitMove = useCallback(
    (from: Square, to: Square, promotion?: PieceSymbol, isCpuMove = false): boolean => {
      if (isPlayingVsCpu && !isCpuMove && currentPly !== moves.length) return false;
      if (isMultiplayerGame) {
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

      const hasClockInc = (isPlayingVsCpu || isMultiplayerGame || opponentType === 'pass_and_play') && activeTc.incrementSeconds > 0;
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

      // Sync move to multiplayer room if online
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
        });
      }

      if (baseChess.isGameOver()) {
        const winner = baseChess.isCheckmate() ? (mv.color === 'w' ? '1-0' : '0-1') : '1/2-1/2';
        const reason = baseChess.isCheckmate() ? 'Checkmate' : baseChess.isStalemate() ? 'Stalemate' : 'Draw';
        if (isPlayingVsCpu || isMultiplayerGame || opponentType === 'pass_and_play') {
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
      isPlayingVsCpu,
      moves,
      multiplayerRoomId,
      myMultiplayerSide,
      opponentType,
      settings.soundEnabled,
      whiteClockMs,
    ]
  );

  // ---- Auto CPU move when playing vs Stockfish ----
  useEffect(() => {
    if (!isPlayingVsCpu || gameOverText || currentPly !== moves.length) return;
    if (currentChess.turn() === playerSide || currentChess.isGameOver()) return;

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
  }, [currentFen, currentPly, gameOverText, isPlayingVsCpu, moves.length, playerSide]);

  // Execute queued premove when turn returns to user
  useEffect(() => {
    if (!isPlayingVsCpu || gameOverText || premoves.length === 0) return;
    if (currentChess.turn() !== playerSide || currentPly !== moves.length) return;
    const [first, ...rest] = premoves;
    setPremoves(rest);
    if (!commitMove(first.from, first.to, first.promotion)) {
      setPremoves([]);
    }
  }, [commitMove, currentChess, currentPly, gameOverText, isPlayingVsCpu, moves.length, playerSide, premoves]);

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
    (roomId: string, side: Color, tc: any) => {
      setMultiplayerRoomId(roomId);
      setIsMultiplayerGame(true);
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
        id: `room-${roomId}`,
        label: `${tc?.baseMinutes ?? 5} | ${incSec}`,
        category: 'custom' as const,
        baseSeconds: baseSec,
        incrementSeconds: incSec,
      };
      setActiveTc(roomTc);
      setWhiteClockMs(baseSec * 1000);
      setBlackClockMs(baseSec * 1000);
      const myName = firebaseUser?.displayName || userProfile.username || 'You';
      setWhiteLabel(side === 'w' ? myName : 'Opponent');
      setBlackLabel(side === 'b' ? myName : 'Opponent');
      setGameTitle(`Online match (${roomId})`);
      turnStartRef.current = Date.now();
      activeSavedGameIdRef.current = null;
      setActiveTab('play');
      setMoreTool('menu');
      setAnalysisWaitForAi(false);
      setMobileSheetOpen(false);
      if (firebaseUser) {
        void recordUserPresence(firebaseUser, 'in-game', {playerRating, profile: userProfile});
      }
    },
    [firebaseUser, playerRating, userProfile]
  );

  const handleAcceptChallenge = async (ch: DirectChallenge) => {
    if (!firebaseUser) return;
    try {
      const roomId = await acceptDirectChallenge(ch, firebaseUser);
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

  // ---- Actions ----
  const startNewGame = useCallback(
    (opts?: {fen?: string; side?: Color | 'random'; elo?: number; rated?: boolean; title?: string}) => {
      if (opponentType === 'human_online') {
        setLobbyModalOpen(true);
        return;
      }
      const targetFen = opts?.fen ?? START_FEN;
      const chosenSideRaw = opts?.side ?? setupSide;
      const resolvedSide: Color =
        chosenSideRaw === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : chosenSideRaw;
      const targetElo = opts?.elo ?? setupElo;
      const chosenTc = effectiveSetupTc;

      setSettings((s) => ({...s, engineElo: targetElo}));
      setInitialFen(targetFen);
      setMoves([]);
      setCurrentPly(0);
      setOrientation(resolvedSide);
      setPlayerSide(resolvedSide);
      setIsMultiplayerGame(false);
      setMultiplayerRoomId(null);
      setGameOverText(null);
      setCpuThinking(false);
      setPremoves([]);
      setHintUci(null);
      setReviewSummary(null);
      setActiveTc(chosenTc);
      setWhiteClockMs(chosenTc.baseSeconds * 1000);
      setBlackClockMs(chosenTc.baseSeconds * 1000);
      setGameRated(opts?.rated ?? true);

      const me = firebaseUser?.displayName || userProfile.username || 'You';
      if (opponentType === 'pass_and_play') {
        setIsPlayingVsCpu(false);
        setGameTitle(opts?.title ?? 'Pass & Play');
        setWhiteLabel('Player 1 (White)');
        setBlackLabel('Player 2 (Black)');
      } else {
        // Stockfish engine
        setIsPlayingVsCpu(true);
        setGameTitle(opts?.title ?? `vs Stockfish ${targetElo}`);
        setWhiteLabel(resolvedSide === 'w' ? me : `Stockfish ${targetElo}`);
        setBlackLabel(resolvedSide === 'b' ? me : `Stockfish ${targetElo}`);
      }

      turnStartRef.current = Date.now();
      activeSavedGameIdRef.current = null;
      setActiveTab('play');
      setMoreTool('menu');
      setAnalysisWaitForAi(false);
      setMobileSheetOpen(false);
    },
    [
      effectiveSetupTc,
      firebaseUser?.displayName,
      opponentType,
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
    const uci = await sharedEngine.getBestMove(currentFen, {...settings, limitByElo: false, engineSkill: 20});
    if (uci) setHintUci(uci);
  };

  const handleUndo = () => {
    if (moves.length === 0) return;
    const step = isPlayingVsCpu && moves.length >= 2 && currentChess.turn() === playerSide ? 2 : 1;
    const nextPly = Math.max(0, currentPly - step);
    setMoves((prev) => prev.slice(0, nextPly));
    setCurrentPly(nextPly);
    setHintUci(null);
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
        if (activeSavedGameIdRef.current) {
          setSavedGames((prev) =>
            prev.map((g) =>
              g.id === activeSavedGameIdRef.current ? {...g, analyzedMoves: updated, summary: sum} : g
            )
          );
        }
      }
    } finally {
      setReviewing(false);
    }
  };

  // ---- Puzzle handlers ----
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
      setPuzzleStats((s) => ({...s, streak: 0}));
      return false;
    }
    setPuzzleFen(g.fen());
    setPuzzleLastMove({from, to});
    if (settings.soundEnabled) playChessSound('move');
    const nextStep = puzzleStep + 1;
    if (nextStep >= activePuzzle.solutionUci.length) {
      setPuzzleStatus('solved');
      if (settings.soundEnabled) playChessSound('puzzle-ok');
      setPuzzleStats((s) => ({
        ...s,
        solvedCount: s.solvedIds.includes(activePuzzle.id) ? s.solvedCount : s.solvedCount + 1,
        solvedIds: s.solvedIds.includes(activePuzzle.id)
          ? s.solvedIds
          : [...s.solvedIds, activePuzzle.id],
        streak: s.streak + 1,
        bestStreak: Math.max(s.bestStreak, s.streak + 1),
      }));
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

  // ---- Practice handlers ----
  const handleSelectOpening = (op: PopularOpening) => {
    setSelectedOpening(op);
    setSelectedEndgame(null);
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
    setInitialFen(START_FEN);
    setMoves(built);
    setCurrentPly(built.length);
    setIsPlayingVsCpu(false);
    setGameOverText(null);
    setHintUci(null);
    setReviewSummary(null);
    setOrientation(op.side === 'b' ? 'b' : 'w');
    setGameTitle(`${op.eco} · ${op.name}`);
  };

  const handleSelectEndgame = (eg: EndgameItem) => {
    setSelectedEndgame(eg);
    setSelectedOpening(null);
    setInitialFen(eg.fen);
    setMoves([]);
    setCurrentPly(0);
    setIsPlayingVsCpu(false);
    setGameOverText(null);
    setHintUci(null);
    setReviewSummary(null);
    setOrientation(eg.playerSide);
    setGameTitle(eg.name);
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

  const handleExportCurrentPgn = () => {
    const g = new Chess(initialFen === START_FEN ? undefined : initialFen);
    for (const m of moves) {
      try {
        g.move(m.san);
      } catch {
        break;
      }
    }
    const blob = new Blob([g.pgn()], {type: 'text/plain;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shatranj-${new Date().toISOString().slice(0, 10)}.pgn`;
    a.click();
    URL.revokeObjectURL(url);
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
    if (tab !== 'more') setMoreTool('menu');
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      if (tab === 'analyze' || tab === 'practice' || tab === 'puzzles') {
        setMobileSheetOpen(true);
      } else if (tab === 'play') {
        setMobileSheetOpen(!isPlayingVsCpu || Boolean(gameOverText));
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
      ? isPlayingVsCpu
        ? gameTitle
        : 'Play vs Stockfish'
      : activeTab === 'analyze'
      ? currentOpening?.name || gameTitle
      : activeTab === 'blindfold'
      ? 'Blindfold Trainer'
      : activeTab === 'practice'
      ? 'Openings & Endgames'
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
            aria-label="Active Online Humans"
            title="Active Online Players & Rooms"
            className="min-h-[34px] px-2.5 rounded-xl inline-flex items-center gap-1.5 text-xs font-semibold v3-surface-subtle hover:opacity-90 transition-opacity"
          >
            <Users className="w-3.5 h-3.5 text-emerald-500" />
            <span className="hidden sm:inline">Online Humans</span>
            {activeHumans.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-emerald-500 text-white leading-tight tabular-nums">
                {activeHumans.length}
              </span>
            )}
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

      {/* Floating Incoming Challenge Banner */}
      {incomingChallenges.length > 0 && (
        <div className="w-full max-w-4xl mx-auto px-3 sm:px-6 pt-2">
          <div className="p-3 rounded-2xl bg-emerald-600 text-white shadow-xl flex items-center justify-between gap-3 border border-emerald-400/30 animate-pulse">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                <Swords className="w-4 h-4" />
              </div>
              <div className="min-w-0 text-xs">
                <span className="font-bold truncate block">
                  Match challenge from {incomingChallenges[0].fromName} ({incomingChallenges[0].fromRating || 1200})
                </span>
                <span className="text-[11px] opacity-90 block">
                  Time control: {incomingChallenges[0].timeControl?.label || '5 | 3'}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleAcceptChallenge(incomingChallenges[0])}
                className="min-h-[32px] px-3 rounded-xl bg-white text-emerald-800 font-bold text-xs inline-flex items-center gap-1 hover:bg-slate-100 shadow"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Accept</span>
              </button>
              <button
                type="button"
                onClick={() => handleDeclineChallenge(incomingChallenges[0])}
                className="min-h-[32px] px-2.5 rounded-xl bg-black/20 text-white font-semibold text-xs inline-flex items-center gap-1 hover:bg-black/30"
              >
                <X className="w-3.5 h-3.5" />
                <span>Decline</span>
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
              ? 'px-2.5 sm:px-5 md:pl-[100px] md:pr-6 pt-2 sm:pt-3 pb-[calc(78px+env(safe-area-inset-bottom))] md:pb-4 flex items-center justify-center overflow-hidden'
              : theme.dockPosition === 'right'
              ? 'px-2.5 sm:px-5 md:pr-[100px] md:pl-6 pt-2 sm:pt-3 pb-[calc(78px+env(safe-area-inset-bottom))] md:pb-4 flex items-center justify-center overflow-hidden'
              : 'px-2.5 sm:px-5 pt-2 sm:pt-3 pb-[calc(78px+env(safe-area-inset-bottom))] lg:pb-[calc(84px+env(safe-area-inset-bottom))] flex items-center justify-center overflow-hidden'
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
              />
            </Suspense>
          </div>
        )}

        {activeTab === 'more' && moreTool === 'clock' && (
          <div className="v3-surface rounded-3xl p-4 sm:p-5 max-w-3xl mx-auto space-y-3">
            <button
              type="button"
              onClick={() => setMoreTool('menu')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold hover:opacity-80"
              style={{color: 'var(--v3-primary)'}}
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to More</span>
            </button>
            <Suspense fallback={<PanelSuspenseFallback />}>
              <ChessClockView soundEnabled={settings.soundEnabled} />
            </Suspense>
          </div>
        )}

        {activeTab === 'more' && moreTool === 'editor' && (
          <div className="v3-surface rounded-3xl p-4 sm:p-5 max-w-5xl mx-auto">
            <Suspense fallback={<PanelSuspenseFallback />}>
              <BoardEditorView
                initialFen={currentFen}
                defaultOpponentElo={settings.engineElo}
                boardTheme={settings.boardTheme}
                onBack={() => setMoreTool('menu')}
                onPlayPosition={(fen, side, elo) => startNewGame({fen, side, elo, rated: false, title: 'Custom position'})}
                onAnalyzePosition={(fen) => openFreeAnalysis(fen, 'Custom position')}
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
              ? !isPlayingVsCpu || gameOverText
                ? 'New game'
                : 'Moves'
              : activeTab === 'analyze'
              ? 'Analysis'
              : activeTab === 'practice'
              ? 'Practice'
              : 'Puzzles';

          const panelBody = (
            <>
              {activeTab === 'play' && (
                <>
                  {!isPlayingVsCpu || gameOverText ? (
                    <div className="space-y-4">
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
                              <span style={{color: 'var(--v3-muted)'}}>Base time: {customBaseMinutes} min</span>
                              <span className="font-mono font-bold tabular-nums">{customBaseMinutes}m + {customIncrementSeconds}s</span>
                            </div>
                            <input
                              type="range"
                              min={1}
                              max={60}
                              value={customBaseMinutes}
                              onChange={(e) => setCustomBaseMinutes(Number(e.target.value))}
                              className="w-full"
                              style={{accentColor: 'var(--v3-primary)'}}
                            />
                            <div className="flex items-center justify-between text-xs">
                              <span style={{color: 'var(--v3-muted)'}}>Increment: +{customIncrementSeconds} sec</span>
                              <span className="text-[10px] opacity-70">0–60s per move</span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={60}
                              value={customIncrementSeconds}
                              onChange={(e) => setCustomIncrementSeconds(Number(e.target.value))}
                              className="w-full"
                              style={{accentColor: 'var(--v3-primary)'}}
                            />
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
                        <div>
                          <div className="flex items-center justify-between text-xs mb-1.5">
                            <span style={{color: 'var(--v3-muted)'}}>Engine strength</span>
                            <span className="font-mono font-bold tabular-nums">{setupElo} Elo</span>
                          </div>
                          <input
                            type="range"
                            min={700}
                            max={2800}
                            step={50}
                            value={setupElo}
                            onChange={(e) => setSetupElo(Number(e.target.value))}
                            className="w-full"
                            style={{accentColor: 'var(--v3-primary)'}}
                          />
                        </div>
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

                      <div className="space-y-2 pt-1">
                        {opponentType === 'human_online' ? (
                          <button
                            type="button"
                            onClick={() => setLobbyModalOpen(true)}
                            className="w-full min-h-[46px] rounded-2xl text-sm font-semibold inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white shadow-md transition-colors"
                          >
                            <Users className="w-4 h-4" />
                            <span>Open Online Lobby ({activeHumans.length} active)</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => startNewGame()}
                            className="w-full min-h-[46px] rounded-2xl text-sm font-semibold inline-flex items-center justify-center gap-2 v3-primary-btn"
                          >
                            <Play className="w-4 h-4" />
                            <span>
                              {opponentType === 'pass_and_play' ? 'Start Pass & Play' : 'Start game'}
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
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="text-sm font-bold">{gameTitle}</div>
                          <div className="text-[11px]" style={{color: 'var(--v3-muted)'}}>
                            {isMultiplayerGame
                              ? `Online match · Room ${multiplayerRoomId}`
                              : opponentType === 'pass_and_play'
                              ? 'Pass & Play (Local 2-Player)'
                              : currentOpening?.name || 'Playing vs Stockfish'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (isMultiplayerGame && multiplayerRoomId) {
                              void resignMultiplayerRoom(multiplayerRoomId, myMultiplayerSide, 'Resigned');
                            }
                            finalizeGame(playerSide === 'w' ? '0-1' : '1-0', 'Resigned');
                          }}
                          className="min-h-[34px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1 v3-surface-subtle text-rose-500"
                        >
                          <Flag className="w-3.5 h-3.5" />
                          <span>Resign</span>
                        </button>
                      </div>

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

                  {/* Sub-tabs (AI Play & Best Line controls live directly on the board bar) */}
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl v3-surface-subtle">
                    {(['lines', 'moves', 'review'] as const).map((t) => (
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
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'practice' && (
                <V3PracticePanel
                  subTab={practiceSub}
                  onSubTabChange={setPracticeSub}
                  defaultOpponentElo={settings.engineElo}
                  isStartPosition={initialFen === START_FEN}
                  moves={moves}
                  currentPly={currentPly}
                  selectedOpening={selectedOpening}
                  selectedEndgame={selectedEndgame}
                  onSelectOpening={handleSelectOpening}
                  onSelectEndgame={handleSelectEndgame}
                  onSelectPly={setCurrentPly}
                  onPlayExplorerSan={(san) => {
                    const g = new Chess(currentFen);
                    try {
                      const mv = g.move(san);
                      if (mv) commitMove(mv.from, mv.to, mv.promotion, false);
                    } catch {
                      // ignore
                    }
                  }}
                  onResetPracticeBoard={() => {
                    setInitialFen(START_FEN);
                    setMoves([]);
                    setCurrentPly(0);
                    setSelectedOpening(null);
                    setSelectedEndgame(null);
                    setGameOverText(null);
                    setHintUci(null);
                    setReviewSummary(null);
                  }}
                  onPlayCurrentPosition={(side, elo, rated) =>
                    startNewGame({fen: currentFen, side, elo, rated, title: gameTitle})
                  }
                  onAnalyzeCurrentPosition={() => {
                    setActiveTab('analyze');
                  }}
                  onOpenBoardEditor={() => {
                    setMobileSheetOpen(false);
                    setActiveTab('more');
                    setMoreTool('editor');
                  }}
                />
              )}

              {activeTab === 'puzzles' && (
                <PuzzlesTab
                  embedded={true}
                  puzzle={activePuzzle}
                  status={puzzleStatus}
                  stats={puzzleStats}
                  loadingDaily={loadingDailyPuzzle}
                  isOnline={isOnline}
                  totalPuzzleCount={allPuzzles.length}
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
                  onHint={() => setPuzzleHintLevel((l) => (l < 2 ? ((l + 1) as 0 | 1 | 2) : 2))}
                  onShowSolution={() => setPuzzleHintLevel(2)}
                  onNext={() => setPuzzleIndex((i) => i + 1)}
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
            </>
          );

          return (
            <div className="w-full h-full flex items-center justify-center gap-5 xl:gap-6 min-h-0">
              {/* Board Column: sized strictly to fit 100% cleanly within viewport alongside dock */}
              <div
                className={`min-w-0 w-full flex flex-col items-center gap-1.5 sm:gap-2 ${
                  theme.dockPosition === 'bottom'
                    ? activeTab === 'analyze'
                      ? 'max-w-[min(100%,calc(100dvh-218px))] lg:max-w-[min(100%,calc(100dvh-228px))]'
                      : 'max-w-[min(100%,calc(100dvh-256px))] lg:max-w-[min(100%,calc(100dvh-268px))]'
                    : activeTab === 'analyze'
                    ? 'max-w-[min(100%,calc(100dvh-218px))] md:max-w-[min(100%,calc(100dvh-160px))] lg:max-w-[min(100%,calc(100dvh-168px))]'
                    : 'max-w-[min(100%,calc(100dvh-256px))] md:max-w-[min(100%,calc(100dvh-188px))] lg:max-w-[min(100%,calc(100dvh-196px))]'
                }`}
              >
                {/* Top player bar */}
                {activeTab !== 'puzzles' && (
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
                    {isPlayingVsCpu && activeTc.baseSeconds > 0 && (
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
                  <div className="flex-1 min-w-0 aspect-square rounded-xl overflow-hidden">
                    {activeTab === 'puzzles' ? (
                      <ChessBoard
                        fen={puzzleFen}
                        orientation={initialPuzzleState.turnColor}
                        themeId={settings.boardTheme}
                        interactive={puzzleStatus === 'playing'}
                        lastMove={puzzleLastMove}
                        hintMoveUci={
                          puzzleHintLevel > 0 ? activePuzzle.solutionUci[puzzleStep] : null
                        }
                        onMove={handlePuzzleMove}
                      />
                    ) : (
                      <ChessBoard
                        fen={currentFen}
                        orientation={orientation}
                        themeId={settings.boardTheme}
                        interactive={activeTab === 'analyze' || activeTab === 'practice' || !gameOverText}
                        movableColor={isPlayingVsCpu ? playerSide : undefined}
                        allowPremove={isPlayingVsCpu}
                        premoves={premoves}
                        onPremovesChange={setPremoves}
                        lastMove={lastMove}
                        lastMoveClassification={moves[currentPly - 1]?.classification}
                        showBadges={settings.showBadges}
                        showEngineArrows={activeTab === 'analyze' && settings.showArrows}
                        engineLines={activeTab === 'analyze' ? engineLines : undefined}
                        hintMoveUci={hintUci}
                        onMove={(from, to, promo) => commitMove(from, to, promo, false)}
                      />
                    )}
                  </div>
                </div>

                {/* Bottom player bar */}
                {activeTab !== 'puzzles' && (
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
                      {activeTab === 'play' && gameOverText && (
                        <span className="font-semibold" style={{color: 'var(--v3-primary)'}}>
                          · {gameOverText}
                        </span>
                      )}
                    </div>
                    {isPlayingVsCpu && activeTc.baseSeconds > 0 && (
                      <span className="font-mono text-sm font-bold tabular-nums">
                        {formatClock(orientation === 'w' ? whiteClockMs : blackClockMs)}
                      </span>
                    )}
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
                          {autoAiAnalyze ? `AI On · ${settings.engineElo}` : 'AI Play'}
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
                        <button
                          type="button"
                          onClick={handleRequestHint}
                          aria-label="Hint"
                          title="Show best move hint"
                          className="min-h-[40px] min-w-[38px] rounded-xl inline-flex items-center justify-center hover:opacity-80 shrink-0"
                        >
                          <Lightbulb className="w-4 h-4" style={{color: 'var(--v3-primary)'}} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
                          aria-label="Flip board"
                          title="Flip board"
                          className="min-h-[40px] min-w-[38px] rounded-xl inline-flex items-center justify-center hover:opacity-80 shrink-0"
                        >
                          <RefreshCw className="w-4 h-4" />
                        </button>
                        {isPlayingVsCpu && (
                          <button
                            type="button"
                            onClick={handleUndo}
                            aria-label="Undo"
                            title="Undo move"
                            className="min-h-[40px] min-w-[38px] rounded-xl inline-flex items-center justify-center hover:opacity-80 shrink-0"
                          >
                            <Undo2 className="w-4 h-4" />
                          </button>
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
                  </div>

                  {activeTab !== 'puzzles' && (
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
      <ThemeStudioPopover open={themeStudioOpen} onClose={() => setThemeStudioOpen(false)} />

      {/* Import PGN / FEN Modal */}
      {importOpen && (
        <div className="fixed inset-0 z-[70] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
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
          onDeleteGame={(id) => setSavedGames((prev) => prev.filter((g) => g.id !== id))}
          onClearAllGames={() => {
            setSavedGames([]);
            savePartialGame(null);
            setPartialGame(null);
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
        onClose={() => setLobbyModalOpen(false)}
        myRating={playerRating.rating}
      />

      <LoginModal
        open={loginModalOpen}
        currentUser={firebaseUser}
        onLoginSuccess={(u) => {
          setFirebaseUser(u);
          setIsLoggedIn(true);
          localStorage.setItem('shatranj_auth_logged_in', 'true');
          const nextProfile = {
            ...userProfile,
            username: u.displayName || userProfile.username || 'Player',
            avatarDataUrl: u.photoURL || userProfile.avatarDataUrl,
            setupCompleted: true,
          };
          setUserProfile(nextProfile);
          void recordUserPresence(u, 'online', {playerRating, profile: nextProfile});
          void fetchUserDataFromCloud(u.uid).then((cloudData) => {
            if (cloudData) {
              if (cloudData.savedGames) setSavedGames(cloudData.savedGames);
              if (cloudData.playerRating) setPlayerRating(cloudData.playerRating);
              if (cloudData.puzzleStats) setPuzzleStats(cloudData.puzzleStats);
              if (cloudData.profile) setUserProfile(cloudData.profile);
            } else {
              void saveUserDataToCloud(u.uid, {
                profile: nextProfile,
                playerRating,
                puzzleStats,
                savedGames,
                followedPlayers,
              });
            }
          });
        }}
        onLogout={() => {
          setFirebaseUser(null);
          setIsLoggedIn(false);
          localStorage.removeItem('shatranj_auth_logged_in');
        }}
        onClose={() => setLoginModalOpen(false)}
      />
    </div>
  );
};
