import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Chess, Color, PieceSymbol, Square} from 'chess.js';
import {
  BookOpen,
  ChevronDown,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  CloudDownload,
  Crown,
  FlipVertical2,
  Flag,
  Grid,
  Handshake,
  Lightbulb,
  Loader2,
  Play,
  Plus,
  Rss,
  RotateCcw,
  Settings,
  Sparkles,
  Square as StopIcon,
  Undo2,
  WifiOff,
} from 'lucide-react';
import {
  CLASSIFICATION_META,
  classifyMove,
  computeGameSummary,
  evalToNumericCp,
  formatEval,
} from './chess/classifier';
import {sharedEngine, uciPvToSan} from './chess/engine';
import {EndgameItem} from './chess/endgames';
import {buildMoveCoachReport, detectMoveTactics, explainPvLine} from './chess/explainer';
import {fetchLiveGameById} from './chess/liveTournaments';
import {detectOpening, PopularOpening} from './chess/openings';
import {CURATED_PUZZLE_LIST, pullLatestOnlinePuzzles, uciMoveLegal} from './chess/puzzles';
import {
  DEFAULT_PLAYER_RATING,
  formatLichessRating,
  getAdaptiveEngineElo,
  PlayerRating,
  updateGlicko2,
} from './chess/rating';
import {playChessSound} from './chess/sound';
import {
  exportProfileBackup,
  importProfileBackup,
  loadCachedPuzzles,
  loadFollowedPlayers,
  loadLastSyncTime,
  loadPlayerRating,
  loadPuzzleStats,
  loadSavedGames,
  loadSettings,
  PuzzleStats,
  saveCachedPuzzles,
  saveFollowedPlayers,
  saveGamesList,
  saveLastSyncTime,
  savePartialGame,
  savePlayerRating,
  savePuzzleStats,
  saveSettings,
} from './chess/storage';
import {
  AnalyzedMove,
  AppMode,
  EngineLine,
  EngineSettings,
  EngineStatus,
  FollowedPlayer,
  GameSummaryStats,
  MoveClassification,
  PuzzleItem,
  RightPanelTab,
  SavedGame,
  TIME_CONTROL_PRESETS,
  TimeControlConfig,
} from './chess/types';
import {BlindfoldView} from './components/BlindfoldView';
import {BoardEditorView} from './components/BoardEditorView';
import {ChessBoard, MAX_PREMOVES, PremoveMove} from './components/ChessBoard';
import {ChessClockView, formatClockMs} from './components/ChessClockView';
import {ClassificationBadge} from './components/ClassificationBadge';
import {EvalBar} from './components/EvalBar';
import {EvalChart} from './components/EvalChart';
import {createAliasUpdate} from './components/FollowingFeedPanel';
import {GamesTab} from './components/GamesTab';
import {PracticeSubTab, PracticeTab} from './components/PracticeTab';
import {PuzzlesTab} from './components/PuzzlesTab';
import {SettingsModal} from './components/SettingsModal';
import {ShatranjIcon} from './components/ShatranjIcon';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const PIECE_GLYPHS: Record<Color, Record<PieceSymbol, string>> = {
  w: {p: '♙', n: '♘', b: '♗', r: '♖', q: '♕', k: '♔'},
  b: {p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚'},
};
const PIECE_FULL_NAME: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};
const MAT_VALUE: Record<PieceSymbol, number> = {p: 1, n: 3, b: 3, r: 5, q: 9, k: 0};

// Consistent complete classification list across summary cards & filter bar
const FILTER_ORDER: MoveClassification[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

function computeCaptured(fen: string): {
  whiteCaptured: PieceSymbol[];
  blackCaptured: PieceSymbol[];
  diff: number;
} {
  const startCounts: Record<PieceSymbol, number> = {p: 8, n: 2, b: 2, r: 2, q: 1, k: 1};
  const wCount: Record<PieceSymbol, number> = {p: 0, n: 0, b: 0, r: 0, q: 0, k: 0};
  const bCount: Record<PieceSymbol, number> = {p: 0, n: 0, b: 0, r: 0, q: 0, k: 0};

  try {
    const c = new Chess(fen);
    for (const row of c.board()) {
      for (const cell of row) {
        if (!cell) continue;
        if (cell.color === 'w') wCount[cell.type]++;
        else bCount[cell.type]++;
      }
    }
  } catch {
    return {whiteCaptured: [], blackCaptured: [], diff: 0};
  }

  const order: PieceSymbol[] = ['q', 'r', 'b', 'n', 'p'];
  const whiteCaptured: PieceSymbol[] = [];
  const blackCaptured: PieceSymbol[] = [];
  let wMat = 0;
  let bMat = 0;

  for (const p of order) {
    const lostBlack = Math.max(0, startCounts[p] - bCount[p]);
    const lostWhite = Math.max(0, startCounts[p] - wCount[p]);
    for (let i = 0; i < lostBlack; i++) whiteCaptured.push(p);
    for (let i = 0; i < lostWhite; i++) blackCaptured.push(p);
    wMat += wCount[p] * MAT_VALUE[p];
    bMat += bCount[p] * MAT_VALUE[p];
  }

  return {whiteCaptured, blackCaptured, diff: wMat - bMat};
}

function rebuildMovesFromPgn(pgn: string, startFen?: string): {
  moves: AnalyzedMove[];
  startFen: string;
  error?: string;
} {
  const effectiveStart = startFen || START_FEN;
  const loader = new Chess(effectiveStart === START_FEN ? undefined : effectiveStart);
  if (pgn.trim()) {
    try {
      loader.loadPgn(pgn);
    } catch {
      return {moves: [], startFen: effectiveStart, error: 'Failed to parse PGN.'};
    }
  }

  const verbose = loader.history({verbose: true});
  const replay = new Chess(effectiveStart === START_FEN ? undefined : effectiveStart);
  const sanHistory: string[] = [];
  const moves: AnalyzedMove[] = [];

  for (let i = 0; i < verbose.length; i++) {
    const v = verbose[i];
    const fenBefore = replay.fen();
    const mv = replay.move(v.san);
    if (!mv) break;
    const fenAfter = replay.fen();
    sanHistory.push(mv.san);
    const opening = detectOpening(sanHistory);

    moves.push({
      ply: i + 1,
      color: mv.color,
      san: mv.san,
      uci: mv.from + mv.to + (mv.promotion ?? ''),
      from: mv.from,
      to: mv.to,
      fenBefore,
      fenAfter,
      openingName: opening?.name,
      eco: opening?.eco,
    });
  }

  return {moves, startFen: effectiveStart};
}

function buildPgnFromMoves(moves: AnalyzedMove[], white: string, black: string, result: string, startFen?: string): string {
  const headers: string[] = [
    `[Event "Shatranj"]`,
    `[Date "${new Date().toISOString().slice(0, 10).replace(/-/g, '.')}"]`,
    `[White "${white}"]`,
    `[Black "${black}"]`,
    `[Result "${result}"]`,
  ];
  if (startFen && startFen !== START_FEN) {
    headers.push(`[SetUp "1"]`, `[FEN "${startFen}"]`);
  }
  const tokens: string[] = [];
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    if (m.color === 'w') {
      tokens.push(`${Math.floor(i / 2) + 1}. ${m.san}`);
    } else if (i === 0) {
      tokens.push(`1... ${m.san}`);
    } else {
      tokens.push(m.san);
    }
  }
  return `${headers.join('\n')}\n\n${tokens.join(' ')} ${result}`.trim();
}

function getGameOverInfo(fen: string): {over: boolean; result: string; reason: string} {
  try {
    const c = new Chess(fen);
    if (!c.isGameOver()) return {over: false, result: '*', reason: ''};
    if (c.isCheckmate()) {
      const winner = c.turn() === 'w' ? 'Black' : 'White';
      return {over: true, result: c.turn() === 'w' ? '0-1' : '1-0', reason: `Checkmate · ${winner} wins`};
    }
    if (c.isStalemate()) return {over: true, result: '1/2-1/2', reason: 'Draw by stalemate'};
    if (c.isThreefoldRepetition()) return {over: true, result: '1/2-1/2', reason: 'Draw by repetition'};
    if (c.isInsufficientMaterial()) return {over: true, result: '1/2-1/2', reason: 'Draw by insufficient material'};
    return {over: true, result: '1/2-1/2', reason: 'Draw by 50-move rule'};
  } catch {
    return {over: false, result: '*', reason: ''};
  }
}

export default function App() {
  // Persisted settings, Lichess Glicko-2 rating & game library
  const [settings, setSettings] = useState<EngineSettings>(() => loadSettings());
  const [playerRating, setPlayerRating] = useState<PlayerRating>(() => loadPlayerRating());
  const [savedGames, setSavedGames] = useState<SavedGame[]>(() => loadSavedGames());
  const [puzzleStats, setPuzzleStats] = useState<PuzzleStats>(() => loadPuzzleStats());
  const [followedPlayers, setFollowedPlayers] = useState<FollowedPlayer[]>(() => loadFollowedPlayers());

  const handleToggleFollow = useCallback((player: FollowedPlayer) => {
    setFollowedPlayers((prev) => {
      const exists = prev.some(
        (p) =>
          p.id === player.id ||
          (player.fideId && p.fideId === player.fideId) ||
          (player.chessComUsername &&
            p.chessComUsername?.toLowerCase() === player.chessComUsername.toLowerCase()) ||
          (player.lichessUsername &&
            p.lichessUsername?.toLowerCase() === player.lichessUsername.toLowerCase())
      );
      const next = exists
        ? prev.filter(
            (p) =>
              p.id !== player.id &&
              !(player.fideId && p.fideId === player.fideId) &&
              !(
                player.chessComUsername &&
                p.chessComUsername?.toLowerCase() === player.chessComUsername.toLowerCase()
              ) &&
              !(
                player.lichessUsername &&
                p.lichessUsername?.toLowerCase() === player.lichessUsername.toLowerCase()
              )
          )
        : [player, ...prev];
      saveFollowedPlayers(next);
      return next;
    });
  }, []);

  const handleUpdatePlayerHandles = useCallback(
    (playerId: string, chessComUsername?: string, lichessUsername?: string) => {
      setFollowedPlayers((prev) => {
        const next = prev.map((p) =>
          p.id === playerId ? createAliasUpdate(p, chessComUsername, lichessUsername) : p
        );
        saveFollowedPlayers(next);
        return next;
      });
    },
    []
  );

  const effectiveEngineElo = settings.adaptiveEngine
    ? getAdaptiveEngineElo(playerRating.rating)
    : settings.engineElo;

  const activePlayerName = (settings.playerName || 'Player').trim() || 'Player';
  const playerDisplayLabel = `${activePlayerName} (${formatLichessRating(playerRating)})`;
  const engineDisplayLabel = `Stockfish (${effectiveEngineElo})`;

  // Do NOT restore incomplete games on startup — games are only saved once completed, resigned, or drawn
  const [startFen, setStartFen] = useState<string>(START_FEN);
  const [moves, setMoves] = useState<AnalyzedMove[]>([]);
  const [currentPly, setCurrentPly] = useState<number>(0);
  const [orientation, setOrientation] = useState<Color>('w');
  const [playerColor, setPlayerColor] = useState<Color>('w');
  const [mode, setMode] = useState<AppMode>('play');
  const [rightTab, setRightTab] = useState<RightPanelTab>('analysis');
  const [showBlindfold, setShowBlindfold] = useState<boolean>(false);
  const [showClock, setShowClock] = useState<boolean>(false);
  const [showBoardEditor, setShowBoardEditor] = useState<boolean>(false);
  const [practiceSubTab, setPracticeSubTab] = useState<PracticeSubTab>('openings');
  const [selectedOpening, setSelectedOpening] = useState<PopularOpening | null>(null);
  const [selectedEndgame, setSelectedEndgame] = useState<EndgameItem | null>(null);
  const [offeringDraw, setOfferingDraw] = useState<boolean>(false);
  const [isRatedLocalGame, setIsRatedLocalGame] = useState<boolean>(true);
  const [activeOpponentElo, setActiveOpponentElo] = useState<number>(effectiveEngineElo);
  const [gameMeta, setGameMeta] = useState<{white: string; black: string; result: string; reason: string}>({
    white: playerDisplayLabel,
    black: engineDisplayLabel,
    result: '*',
    reason: '',
  });
  const [summary, setSummary] = useState<GameSummaryStats | undefined>(undefined);
  const [lastRatingChange, setLastRatingChange] = useState<{
    delta: number;
    newRating: number;
    oppElo: number;
    oppDelta: number;
    oppNewElo: number;
  } | null>(null);

  // Critical UX rule: NEVER auto-start computer play when opening the app!
  const [gameStarted, setGameStarted] = useState<boolean>(false);
  const [engineThinking, setEngineThinking] = useState<boolean>(false);
  const [premoves, setPremoves] = useState<PremoveMove[]>([]);
  const [setupColorChoice, setSetupColorChoice] = useState<'w' | 'b' | 'random'>('w');

  // Time control & live player clocks
  const [setupTimeControl, setSetupTimeControl] = useState<TimeControlConfig>(
    () => settings.timeControl ?? TIME_CONTROL_PRESETS[0]
  );
  const [showCustomTime, setShowCustomTime] = useState<boolean>(false);
  const [customMinutes, setCustomMinutes] = useState<number>(10);
  const [customIncrement, setCustomIncrement] = useState<number>(5);
  const [activeTimeControl, setActiveTimeControl] = useState<TimeControlConfig | null>(null);
  const [clocksMs, setClocksMs] = useState<{w: number; b: number} | null>(null);
  const clocksRef = useRef<{w: number; b: number} | null>(null);
  clocksRef.current = clocksMs;

  // Engine analysis state
  const [engineLines, setEngineLines] = useState<EngineLine[]>([]);
  const [engineStatus, setEngineStatus] = useState<EngineStatus>({state: 'idle', name: 'Stockfish WASM'});
  const [reviewing, setReviewing] = useState<boolean>(false);
  const [reviewProgress, setReviewProgress] = useState<{done: number; total: number}>({done: 0, total: 0});
  const cancelReviewRef = useRef<boolean>(false);

  // Move filtering & narrative UI
  const [moveFilter, setMoveFilter] = useState<MoveClassification | 'all'>('all');
  const [showAllFilters, setShowAllFilters] = useState<boolean>(false);
  const [navMenuOpen, setNavMenuOpen] = useState<boolean>(false);
  const [summaryOpen, setSummaryOpen] = useState<boolean>(true);
  const [evalChartOpen, setEvalChartOpen] = useState<boolean>(true);
  const [quickMovesOpen, setQuickMovesOpen] = useState<boolean>(true);
  const [showLineSteps, setShowLineSteps] = useState<boolean>(true);
  const [hintMoveUci, setHintMoveUci] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(typeof navigator !== 'undefined' ? navigator.onLine : true);

  // Puzzle state (merges cached online puzzles + built-in offline curated puzzles)
  const [puzzleList, setPuzzleList] = useState<PuzzleItem[]>(() => {
    const cached = loadCachedPuzzles();
    const seen = new Set(cached.map((p) => p.id));
    return [...cached, ...CURATED_PUZZLE_LIST.filter((p) => !seen.has(p.id))];
  });
  const [puzzleIdx, setPuzzleIdx] = useState<number>(0);
  const [puzzleFen, setPuzzleFen] = useState<string>(() => {
    const cached = loadCachedPuzzles();
    return (cached[0] ?? CURATED_PUZZLE_LIST[0]).fen;
  });
  const [puzzleStepIdx, setPuzzleStepIdx] = useState<number>(0);
  const [puzzleStatus, setPuzzleStatus] = useState<'playing' | 'solved' | 'wrong'>('playing');
  const [puzzleHintLevel, setPuzzleHintLevel] = useState<0 | 1 | 2>(0);
  const [puzzleLastMove, setPuzzleLastMove] = useState<{from: string; to: string} | undefined>(undefined);
  const [puzzleOverlayDismissed, setPuzzleOverlayDismissed] = useState<boolean>(false);
  const [loadingDaily, setLoadingDaily] = useState<boolean>(false);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(() => loadLastSyncTime());
  const [watchingLiveGameId, setWatchingLiveGameId] = useState<string | null>(null);
  const activeGameIdRef = useRef<string | null>(null);

  const activePuzzle = puzzleList[puzzleIdx] ?? CURATED_PUZZLE_LIST[0];
  const isPuzzleView = rightTab === 'puzzles' && !showBlindfold && !showClock && !showBoardEditor;
  const isPracticeView = rightTab === 'practice' && !showBlindfold && !showClock && !showBoardEditor;

  // Clear separation between live playing and learning/analysis!
  const isLivePlay =
    mode === 'play' &&
    gameStarted &&
    gameMeta.result === '*' &&
    !isPuzzleView &&
    !isPracticeView &&
    !showBlindfold &&
    !showClock &&
    !showBoardEditor;

  const movesScrollRef = useRef<HTMLDivElement | null>(null);
  const movesRef = useRef(moves);
  movesRef.current = moves;
  const gameMetaRef = useRef(gameMeta);
  gameMetaRef.current = gameMeta;
  const startFenRef = useRef(startFen);
  startFenRef.current = startFen;

  const playerRatingRef = useRef(playerRating);
  playerRatingRef.current = playerRating;

  const navigateToPly = useCallback((target: number | ((prev: number) => number)) => {
    setPremoves([]);
    setCurrentPly((prev) => {
      const next = typeof target === 'function' ? target(prev) : target;
      return Math.max(0, Math.min(movesRef.current.length, next));
    });
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 2800);
  }, []);

  // Online status listener
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Apply dark mode class to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    saveSettings(settings);
  }, [settings]);

  // Persist player rating
  useEffect(() => {
    savePlayerRating(playerRating);
  }, [playerRating]);

  // Clear any legacy incomplete partial game stored from earlier versions
  useEffect(() => {
    savePartialGame(null);
  }, []);

  // Sync displayed name/rating in local game meta whenever user updates profile or rating
  useEffect(() => {
    if (gameMeta.result === '*' && isRatedLocalGame) {
      const oppLabel = `Stockfish (${gameStarted ? activeOpponentElo : effectiveEngineElo})`;
      setGameMeta((prev) => ({
        ...prev,
        white: playerColor === 'w' ? playerDisplayLabel : oppLabel,
        black: playerColor === 'b' ? playerDisplayLabel : oppLabel,
      }));
    }
  }, [activeOpponentElo, effectiveEngineElo, gameMeta.result, gameStarted, isRatedLocalGame, playerColor, playerDisplayLabel]);

  // Engine status subscription
  useEffect(() => {
    sharedEngine.setStatusListener((st) => setEngineStatus(st));
    return () => {
      sharedEngine.stop();
    };
  }, []);

  // Derived active FEN & move at currentPly
  const currentFen = useMemo(() => {
    if (currentPly <= 0) return startFen;
    return moves[currentPly - 1]?.fenAfter ?? startFen;
  }, [currentPly, moves, startFen]);

  const currentMove = currentPly > 0 ? moves[currentPly - 1] : undefined;
  const activeOpening = useMemo(() => {
    for (let i = Math.min(currentPly, moves.length) - 1; i >= 0; i--) {
      if (moves[i]?.openingName) return {name: moves[i].openingName!, eco: moves[i].eco};
    }
    return null;
  }, [currentPly, moves]);

  const activeEval = useMemo(() => {
    try {
      const c = new Chess(currentFen);
      if (c.isCheckmate()) {
        return {cp: c.turn() === 'w' ? -10000 : 10000, mate: 0};
      }
      if (c.isDraw()) {
        return {cp: 0, mate: null};
      }
    } catch {
      // ignore invalid FEN
    }
    if (engineLines.length > 0) return engineLines[0].score;
    return currentMove?.evalAfter ?? (currentPly === 0 ? {cp: 20, mate: null} : undefined);
  }, [currentFen, currentMove, currentPly, engineLines]);

  const currentTurn = useMemo<Color>(() => {
    try {
      return new Chess(isPuzzleView ? puzzleFen : currentFen).turn();
    } catch {
      return 'w';
    }
  }, [currentFen, isPuzzleView, puzzleFen]);

  const captured = useMemo(
    () => computeCaptured(isPuzzleView ? puzzleFen : currentFen),
    [currentFen, isPuzzleView, puzzleFen]
  );

  // Incomplete games are intentionally NOT saved until ended (checkmate, draw, resign, or accepted draw offer).

  // Save completed game to library & update Lichess Glicko-2 rating once
  const lastSavedSigRef = useRef<string>('');
  const recordCompletedGame = useCallback(
    (finalMoves: AnalyzedMove[], result: string, reason: string, white: string, black: string, stFen: string) => {
      if (finalMoves.length === 0 || result === '*') return;
      const resolveName = (label: string, side: Color) =>
        isRatedLocalGame && side === playerColor
          ? playerDisplayLabel
          : label === 'You' || label.startsWith('You (')
          ? playerDisplayLabel
          : label;
      const finalWhite = resolveName(white, 'w');
      const finalBlack = resolveName(black, 'b');
      const pgn = buildPgnFromMoves(finalMoves, finalWhite, finalBlack, result, stFen);
      const sig = `${result}|${finalMoves.length}|${finalMoves[finalMoves.length - 1]?.uci}`;
      if (lastSavedSigRef.current === sig) return;
      lastSavedSigRef.current = sig;

      let playerRatingAfter: number | undefined;
      let playerRatingDelta: number | undefined;
      let engineRatingAfter: number | undefined;
      let engineRatingDelta: number | undefined;

      // Update Glicko-2 rating for rated games vs Stockfish (require at least 2 plies)
      if (isRatedLocalGame && finalMoves.length >= 2) {
        const outcome: 1 | 0.5 | 0 =
          result === '1/2-1/2'
            ? 0.5
            : (result === '1-0' && playerColor === 'w') || (result === '0-1' && playerColor === 'b')
            ? 1
            : 0;
        const prevPlayer = playerRatingRef.current;
        const updatedPlayer = updateGlicko2(prevPlayer, activeOpponentElo, outcome);
        const pDelta = updatedPlayer.lastDelta ?? updatedPlayer.rating - prevPlayer.rating;

        const engineBase: PlayerRating = {
          ...DEFAULT_PLAYER_RATING,
          rating: activeOpponentElo,
          rd: 80,
        };
        const engineOutcome = (1 - outcome) as 1 | 0.5 | 0;
        const updatedEngine = updateGlicko2(engineBase, prevPlayer.rating, engineOutcome, prevPlayer.rd);
        const eDelta = updatedEngine.lastDelta ?? updatedEngine.rating - activeOpponentElo;

        playerRatingAfter = updatedPlayer.rating;
        playerRatingDelta = pDelta;
        engineRatingAfter = updatedEngine.rating;
        engineRatingDelta = eDelta;

        setPlayerRating(updatedPlayer);
        setLastRatingChange({
          delta: pDelta,
          newRating: updatedPlayer.rating,
          oppElo: activeOpponentElo,
          oppDelta: eDelta,
          oppNewElo: updatedEngine.rating,
        });
        const sign = pDelta >= 0 ? '+' : '';
        showToast(`Game saved · Rating ${updatedPlayer.rating} (${sign}${pDelta})`);
      } else {
        showToast(`Game saved · ${result}`);
      }

      const latestOpening = [...finalMoves].reverse().find((m) => m.openingName);
      const gameId = `local-${Date.now()}`;
      activeGameIdRef.current = gameId;
      const game: SavedGame = {
        id: gameId,
        title: `${finalWhite} vs ${finalBlack}`,
        white: finalWhite,
        black: finalBlack,
        result,
        resultReason: reason,
        date: new Date().toISOString().slice(0, 10),
        pgn,
        startFen: stFen,
        moveCount: Math.ceil(finalMoves.length / 2),
        source: 'local',
        playerColor,
        engineElo: activeOpponentElo,
        playerRatingAfter,
        playerRatingDelta,
        engineRatingAfter,
        engineRatingDelta,
        openingName: latestOpening?.openingName,
        eco: latestOpening?.eco,
      };
      setSavedGames((prev) => {
        const next = [game, ...prev];
        saveGamesList(next);
        return next;
      });
    },
    [activeOpponentElo, isRatedLocalGame, playerColor, playerDisplayLabel, showToast]
  );

  // Trigger live engine analysis ONLY in Analyze/Review mode (never during active Play!)
  useEffect(() => {
    if (reviewing || isPuzzleView || isLivePlay || showBlindfold) {
      sharedEngine.stop();
      if (isLivePlay) setEngineLines([]);
      return;
    }
    const shouldRun =
      settings.autoAnalyze && (mode === 'analyze' || rightTab === 'lines' || (rightTab === 'analysis' && moves.length > 0 && !gameStarted));

    if (!shouldRun) {
      sharedEngine.stop();
      return;
    }

    setHintMoveUci(null);
    // Clear stale engine lines immediately so the EvalBar snaps to the current position's evaluation
    setEngineLines([]);
    const timer = setTimeout(() => {
      sharedEngine.analyzePosition(currentFen, settings, (lines) => {
        setEngineLines(lines);
      });
    }, 100);

    return () => {
      clearTimeout(timer);
      sharedEngine.stop();
    };
  }, [currentFen, gameStarted, isLivePlay, isPuzzleView, mode, moves.length, reviewing, rightTab, settings, showBlindfold]);

  // Execute a legal move on the main board
  const makeBoardMove = useCallback(
    (from: Square, to: Square, promotion?: PieceSymbol): boolean => {
      const baseMoves = moves.slice(0, currentPly);
      const baseFen = currentPly === 0 ? startFen : baseMoves[baseMoves.length - 1]?.fenAfter ?? startFen;

      const c = new Chess(baseFen);
      let mv;
      try {
        mv = c.move({from, to, promotion});
      } catch {
        return false;
      }
      if (!mv) return false;

      const newFen = c.fen();
      const sanHist = [...baseMoves.map((m) => m.san), mv.san];
      const opening = detectOpening(sanHist);

      const newEntry: AnalyzedMove = {
        ply: baseMoves.length + 1,
        color: mv.color,
        san: mv.san,
        uci: mv.from + mv.to + (mv.promotion ?? ''),
        from: mv.from,
        to: mv.to,
        fenBefore: baseFen,
        fenAfter: newFen,
        openingName: opening?.name,
        eco: opening?.eco,
      };

      const nextMoves = [...baseMoves, newEntry];
      setMoves(nextMoves);
      setCurrentPly(nextMoves.length);
      setSummary(undefined);
      setHintMoveUci(null);
      if (!isLivePlay) {
        setSelectedOpening((prev) => {
          if (!prev) return null;
          const prevTokens = prev.moves.trim().split(/\s+/);
          return sanHist.every((s, idx) => prevTokens[idx] === s) ? prev : null;
        });
      }

      const go = getGameOverInfo(newFen);

      // Add Fischer increment to the side that just moved during a live timed game
      if (isLivePlay && activeTimeControl && activeTimeControl.baseSeconds > 0 && !go.over && activeTimeControl.incrementSeconds > 0) {
        const incMs = activeTimeControl.incrementSeconds * 1000;
        setClocksMs((prev) => (prev ? {...prev, [mv.color]: prev[mv.color] + incMs} : prev));
      }

      // Sound effect
      if (go.over) {
        playChessSound('end', settings.soundEnabled);
        setGameMeta((prev) => ({...prev, result: go.result, reason: go.reason}));
        setGameStarted(false);
        recordCompletedGame(nextMoves, go.result, go.reason, gameMeta.white, gameMeta.black, startFen);
      } else {
        setGameMeta((prev) => (prev.result !== '*' ? {...prev, result: '*', reason: ''} : prev));
        if (c.inCheck()) playChessSound('check', settings.soundEnabled);
        else if (mv.promotion) playChessSound('promote', settings.soundEnabled);
        else if (mv.flags.includes('k') || mv.flags.includes('q')) playChessSound('castle', settings.soundEnabled);
        else if (mv.captured) playChessSound('capture', settings.soundEnabled);
        else playChessSound('move', settings.soundEnabled);
      }

      return true;
    },
    [activeTimeControl, currentPly, gameMeta.black, gameMeta.white, isLivePlay, moves, recordCompletedGame, settings.soundEnabled, startFen]
  );

  // Live Chess Clock countdown during timed games vs Stockfish
  useEffect(() => {
    if (!isLivePlay || !activeTimeControl || activeTimeControl.baseSeconds <= 0) return;
    if (reviewing || gameMeta.result !== '*') return;
    // Start ticking once White makes move 1 (or immediately on move 1 if Stockfish plays White)
    if (moves.length === 0 && currentTurn === playerColor) return;

    let lastAt = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const delta = Math.max(0, now - lastAt);
      lastAt = now;

      const cur = clocksRef.current;
      if (!cur) return;
      const nextVal = Math.max(0, cur[currentTurn] - delta);
      if (nextVal <= 0) {
        setClocksMs({...cur, [currentTurn]: 0});
        sharedEngine.stop();
        const winnerResult = currentTurn === 'w' ? '0-1' : '1-0';
        const loserLabel = currentTurn === 'w' ? 'White' : 'Black';
        const reason = `${loserLabel} lost on time`;
        playChessSound('end', settings.soundEnabled);
        setGameMeta((prev) => ({...prev, result: winnerResult, reason}));
        setGameStarted(false);
        recordCompletedGame(
          movesRef.current,
          winnerResult,
          reason,
          gameMetaRef.current.white,
          gameMetaRef.current.black,
          startFenRef.current
        );
      } else {
        setClocksMs({...cur, [currentTurn]: nextVal});
      }
    }, 100);

    return () => clearInterval(timer);
  }, [activeTimeControl, currentTurn, gameMeta.result, isLivePlay, moves.length, playerColor, recordCompletedGame, reviewing, settings.soundEnabled]);

  // Computer auto-response in Play mode (matched dynamically to current opponent Elo & clock!)
  useEffect(() => {
    if (!isLivePlay || reviewing) return;
    if (currentPly !== moves.length) return;
    if (currentTurn === playerColor) return;

    let cancelled = false;
    setEngineThinking(true);

    const engineSettingsForTurn: EngineSettings = {
      ...settings,
      limitByElo: true,
      engineElo: activeOpponentElo,
      engineSkill: Math.max(0, Math.min(20, Math.round(((activeOpponentElo - 700) / 2100) * 20))),
    };

    const think = async () => {
      await new Promise((r) => setTimeout(r, activeTimeControl ? 140 : 320));
      if (cancelled) return;
      const cNow = clocksRef.current;
      const clockCtx =
        activeTimeControl && activeTimeControl.baseSeconds > 0 && cNow
          ? {
              wtimeMs: cNow.w,
              btimeMs: cNow.b,
              wincMs: activeTimeControl.incrementSeconds * 1000,
              bincMs: activeTimeControl.incrementSeconds * 1000,
              plyCount: moves.length,
            }
          : undefined;
      const uci = await sharedEngine.getBestMove(currentFen, engineSettingsForTurn, clockCtx);
      if (cancelled) return;
      setEngineThinking(false);
      if (uci && uci.length >= 4) {
        makeBoardMove(
          uci.slice(0, 2) as Square,
          uci.slice(2, 4) as Square,
          uci.length > 4 ? (uci[4] as PieceSymbol) : undefined
        );
      }
    };

    think();
    return () => {
      cancelled = true;
      setEngineThinking(false);
    };
  }, [activeOpponentElo, activeTimeControl, currentFen, currentPly, currentTurn, isLivePlay, makeBoardMove, moves.length, playerColor, reviewing, settings]);

  // Execute next queued premove sequentially (or clear queue if navigated away / illegal)
  useEffect(() => {
    if (premoves.length === 0) return;
    if (!isLivePlay || reviewing || currentPly !== moves.length) {
      setPremoves([]);
      return;
    }
    if (currentTurn !== playerColor) return;

    const [nextPm, ...rest] = premoves;
    const timer = setTimeout(() => {
      const ok = makeBoardMove(nextPm.from, nextPm.to, nextPm.promotion);
      setPremoves(ok ? rest : []);
    }, 35);

    return () => clearTimeout(timer);
  }, [currentPly, currentTurn, isLivePlay, makeBoardMove, moves.length, playerColor, premoves, reviewing]);

  // Puzzle initialization helper
  const loadPuzzleIntoBoard = useCallback((p: PuzzleItem) => {
    setPuzzleHintLevel(0);
    setPuzzleStatus('playing');
    setPuzzleStepIdx(0);
    setPuzzleLastMove(undefined);
    setPuzzleOverlayDismissed(false);

    if (p.setupMoveUci && p.setupMoveUci.length >= 4) {
      const c = new Chess(p.fen);
      const mv = uciMoveLegal(p.fen, p.setupMoveUci);
      if (mv) {
        c.move(mv);
        setPuzzleFen(c.fen());
        setPuzzleLastMove({from: mv.from, to: mv.to});
        setOrientation(c.turn());
        return;
      }
    }
    const c = new Chess(p.fen);
    setPuzzleFen(p.fen);
    setOrientation(c.turn());
  }, []);

  const openPuzzlesTab = () => {
    sharedEngine.stop();
    setShowBlindfold(false);
    setShowClock(false);
    setShowBoardEditor(false);
    setRightTab('puzzles');
    loadPuzzleIntoBoard(activePuzzle);
  };

  const resetPracticeBoard = useCallback(() => {
    sharedEngine.stop();
    setSelectedOpening(null);
    setSelectedEndgame(null);
    setStartFen(START_FEN);
    setMoves([]);
    setCurrentPly(0);
    setPremoves([]);
    setSummary(undefined);
    setEngineLines([]);
    setHintMoveUci(null);
    setLastRatingChange(null);
    setActiveTimeControl(null);
    setClocksMs(null);
    setGameStarted(false);
    setMode('play');
    setOrientation('w');
    setGameMeta({
      white: 'White',
      black: 'Black',
      result: '*',
      reason: '',
    });
  }, []);

  const handlePracticeSubTabChange = useCallback(
    (tab: PracticeSubTab) => {
      setPracticeSubTab(tab);
      if (tab === 'openings' && startFenRef.current !== START_FEN) {
        resetPracticeBoard();
      }
    },
    [resetPracticeBoard]
  );

  const openPracticeView = (tab: PracticeSubTab = 'openings') => {
    sharedEngine.stop();
    setGameStarted(false);
    setShowBlindfold(false);
    setShowClock(false);
    setShowBoardEditor(false);
    setPracticeSubTab(tab);
    setRightTab('practice');
    if (tab === 'openings' && startFenRef.current !== START_FEN) {
      resetPracticeBoard();
    }
  };

  const playPracticeExplorerSan = useCallback(
    (san: string) => {
      const fromStart = startFenRef.current === START_FEN;
      const baseMoves = fromStart ? movesRef.current.slice(0, currentPly) : [];
      const baseFen =
        !fromStart || baseMoves.length === 0 ? START_FEN : baseMoves[baseMoves.length - 1]?.fenAfter ?? START_FEN;

      const c = new Chess(baseFen);
      let mv;
      try {
        mv = c.move(san);
      } catch {
        return;
      }
      if (!mv) return;

      const newFen = c.fen();
      const sanHist = [...baseMoves.map((m) => m.san), mv.san];
      const opening = detectOpening(sanHist);
      const newEntry: AnalyzedMove = {
        ply: baseMoves.length + 1,
        color: mv.color,
        san: mv.san,
        uci: mv.from + mv.to + (mv.promotion ?? ''),
        from: mv.from,
        to: mv.to,
        fenBefore: baseFen,
        fenAfter: newFen,
        openingName: opening?.name,
        eco: opening?.eco,
      };
      const nextMoves = [...baseMoves, newEntry];
      setStartFen(START_FEN);
      setMoves(nextMoves);
      setCurrentPly(nextMoves.length);
      setSelectedEndgame(null);
      setSelectedOpening((prev) => {
        if (!prev) return null;
        const prevTokens = prev.moves.trim().split(/\s+/);
        const stillMatches = sanHist.every((s, idx) => prevTokens[idx] === s);
        return stillMatches ? prev : null;
      });
      setSummary(undefined);
      setHintMoveUci(null);
      setGameMeta((prev) => ({...prev, result: '*', reason: ''}));
      playChessSound(mv.captured ? 'capture' : 'move', settings.soundEnabled);
    },
    [currentPly, settings.soundEnabled]
  );

  const openBoardEditor = () => {
    sharedEngine.stop();
    setGameStarted(false);
    setShowBlindfold(false);
    setShowClock(false);
    setShowBoardEditor(true);
  };

  const openBlindfoldView = () => {
    sharedEngine.stop();
    setGameStarted(false);
    setShowClock(false);
    setShowBoardEditor(false);
    setShowBlindfold(true);
  };

  const openClockView = () => {
    sharedEngine.stop();
    setGameStarted(false);
    setShowBlindfold(false);
    setShowBoardEditor(false);
    setShowClock(true);
  };

  const handleSelectOpening = (op: PopularOpening) => {
    sharedEngine.stop();
    const rebuilt = rebuildMovesFromPgn(op.moves, START_FEN);
    if (rebuilt.error) {
      showToast(rebuilt.error);
      return;
    }
    const defaultSide: Color = op.side === 'b' ? 'b' : 'w';
    setSelectedOpening(op);
    setSelectedEndgame(null);
    setStartFen(START_FEN);
    setMoves(rebuilt.moves);
    setCurrentPly(rebuilt.moves.length);
    setPremoves([]);
    setSummary(undefined);
    setEngineLines([]);
    setHintMoveUci(null);
    setLastRatingChange(null);
    setActiveTimeControl(null);
    setClocksMs(null);
    setPlayerColor(defaultSide);
    setOrientation(defaultSide);
    setGameStarted(false);
    setMode('play');
    setGameMeta({
      white: op.eco,
      black: op.name,
      result: '*',
      reason: '',
    });
  };

  const handleSelectEndgame = (eg: EndgameItem) => {
    sharedEngine.stop();
    setSelectedEndgame(eg);
    setSelectedOpening(null);
    setStartFen(eg.fen);
    setMoves([]);
    setCurrentPly(0);
    setPremoves([]);
    setSummary(undefined);
    setEngineLines([]);
    setHintMoveUci(null);
    setLastRatingChange(null);
    setActiveTimeControl(null);
    setClocksMs(null);
    setPlayerColor(eg.playerSide);
    setOrientation(eg.playerSide);
    setGameStarted(false);
    setMode('play');
    setGameMeta({
      white: eg.playerSide === 'w' ? activePlayerName : `Stockfish (${eg.recommendedElo})`,
      black: eg.playerSide === 'b' ? activePlayerName : `Stockfish (${eg.recommendedElo})`,
      result: '*',
      reason: '',
    });
  };

  const startPlayFromPosition = ({
    customFen,
    side,
    engineEloOverride,
    isRated,
  }: {
    customFen?: string;
    side: Color;
    engineEloOverride?: number;
    isRated: boolean;
  }) => {
    sharedEngine.stop();
    const oppElo =
      engineEloOverride ??
      (settings.adaptiveEngine ? getAdaptiveEngineElo(playerRating.rating) : settings.engineElo);

    if (customFen) {
      setStartFen(customFen);
      setMoves([]);
      setCurrentPly(0);
      setSelectedOpening(null);
      setSelectedEndgame(null);
    } else if (currentPly < moves.length) {
      // Allow stepping back to any move in an opening history and playing directly from that ply
      setMoves((prev) => prev.slice(0, currentPly));
    }

    setPremoves([]);
    setSummary(undefined);
    setEngineLines([]);
    setMoveFilter('all');
    setHintMoveUci(null);
    setLastRatingChange(null);
    setPlayerColor(side);
    setOrientation(side);
    setActiveOpponentElo(oppElo);
    setIsRatedLocalGame(isRated);
    setShowBoardEditor(false);
    setShowBlindfold(false);
    setShowClock(false);
    setMode('play');
    setRightTab('analysis');
    const tc = setupTimeControl.baseSeconds > 0 ? setupTimeControl : null;
    setActiveTimeControl(tc);
    setClocksMs(tc ? {w: tc.baseSeconds * 1000, b: tc.baseSeconds * 1000} : null);
    const pLabel = isRated ? `${activePlayerName} (${formatLichessRating(playerRating)})` : activePlayerName;
    const eLabel = `Stockfish (${oppElo})`;
    setGameMeta({
      white: side === 'w' ? pLabel : eLabel,
      black: side === 'b' ? pLabel : eLabel,
      result: '*',
      reason: '',
    });
    lastSavedSigRef.current = '';
    activeGameIdRef.current = null;
    setGameStarted(true);
    showToast(`Playing ${side === 'w' ? 'White' : 'Black'} vs Stockfish (${oppElo})`);
  };

  // Handle puzzle move
  const handlePuzzleMove = (from: Square, to: Square, promotion?: PieceSymbol): boolean => {
    if (puzzleStatus !== 'playing') return false;
    const expectedUci = activePuzzle.solutionUci[puzzleStepIdx];
    if (!expectedUci) return false;

    const playedUci = from + to + (promotion ?? '');
    const c = new Chess(puzzleFen);
    let mv;
    try {
      mv = c.move({from, to, promotion});
    } catch {
      return false;
    }
    if (!mv) return false;

    setPuzzleFen(c.fen());
    setPuzzleLastMove({from, to});
    setPuzzleHintLevel(0);

    const matches =
      playedUci.slice(0, 4) === expectedUci.slice(0, 4) &&
      (expectedUci.length <= 4 || playedUci[4] === expectedUci[4]);

    if (!matches && !c.isCheckmate()) {
      playChessSound('puzzle-fail', settings.soundEnabled);
      setPuzzleStatus('wrong');
      setPuzzleStats((prev) => {
        const next = {...prev, streak: 0};
        savePuzzleStats(next);
        return next;
      });
      return true;
    }

    const nextIdx = puzzleStepIdx + 1;
    if (nextIdx >= activePuzzle.solutionUci.length || c.isCheckmate()) {
      playChessSound('puzzle-ok', settings.soundEnabled);
      setPuzzleStatus('solved');
      setPuzzleStats((prev) => {
        const already = prev.solvedIds.includes(activePuzzle.id);
        const streak = prev.streak + 1;
        const next: PuzzleStats = {
          streak,
          bestStreak: Math.max(prev.bestStreak, streak),
          solvedCount: already ? prev.solvedCount : prev.solvedCount + 1,
          solvedIds: already ? prev.solvedIds : [...prev.solvedIds, activePuzzle.id],
        };
        savePuzzleStats(next);
        return next;
      });
      return true;
    }

    // Play opponent's automatic reply move
    playChessSound('move', settings.soundEnabled);
    setPuzzleStepIdx(nextIdx);
    const replyUci = activePuzzle.solutionUci[nextIdx];
    setTimeout(() => {
      const legal = uciMoveLegal(c.fen(), replyUci);
      if (legal) {
        c.move(legal);
        setPuzzleFen(c.fen());
        setPuzzleLastMove({from: legal.from, to: legal.to});
        setPuzzleStepIdx(nextIdx + 1);
        playChessSound('move', settings.soundEnabled);
      }
    }, 360);
    return true;
  };

  const handlePullLatestData = async (jumpToNewPuzzle = false) => {
    if (!isOnline) {
      showToast('Offline — using saved & built-in offline puzzles.');
      return;
    }
    setLoadingDaily(true);
    try {
      const fresh = await pullLatestOnlinePuzzles();
      if (fresh.length === 0) {
        showToast('Could not reach puzzle servers — offline puzzles remain ready.');
        return;
      }

      const nowIso = new Date().toISOString();
      saveLastSyncTime(nowIso);
      setLastSyncAt(nowIso);

      let addedCount = 0;
      setPuzzleList((prev) => {
        const existingIds = new Set(prev.map((p) => p.id));
        const brandNew = fresh.filter((p) => !existingIds.has(p.id));
        addedCount = brandNew.length;
        const next = [...brandNew, ...prev];
        // Always persist online-sourced puzzles cleanly for offline reuse
        const cachedOnly = next.filter((p) => p.source !== 'curated');
        saveCachedPuzzles(cachedOnly);
        if (jumpToNewPuzzle) {
          const target = brandNew[0] ?? fresh[0];
          const targetIdx = next.findIndex((p) => p.id === target.id);
          if (targetIdx >= 0) {
            setPuzzleIdx(targetIdx);
            loadPuzzleIntoBoard(next[targetIdx]);
          }
        }
        return next;
      });

      showToast(
        addedCount > 0
          ? `Pulled ${addedCount} new puzzle${addedCount === 1 ? '' : 's'} & cached offline`
          : 'Synced! Latest daily puzzles are already cached offline'
      );
    } finally {
      setLoadingDaily(false);
    }
  };

  // Start / New Game (only on explicit user click!)
  const handleStartNewGame = (choice: 'w' | 'b' | 'random' = setupColorChoice) => {
    sharedEngine.stop();
    const resolvedColor: Color = choice === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : choice;
    const oppElo = settings.adaptiveEngine
      ? getAdaptiveEngineElo(playerRating.rating)
      : settings.engineElo;

    setStartFen(START_FEN);
    setMoves([]);
    setCurrentPly(0);
    setPremoves([]);
    setSummary(undefined);
    setEngineLines([]);
    setMoveFilter('all');
    setHintMoveUci(null);
    setLastRatingChange(null);
    setPlayerColor(resolvedColor);
    setOrientation(resolvedColor);
    setActiveOpponentElo(oppElo);
    setIsRatedLocalGame(true);
    setMode('play');
    setRightTab('analysis');
    const tc = setupTimeControl.baseSeconds > 0 ? setupTimeControl : null;
    setActiveTimeControl(tc);
    setClocksMs(tc ? {w: tc.baseSeconds * 1000, b: tc.baseSeconds * 1000} : null);
    const pLabel = `${activePlayerName} (${formatLichessRating(playerRating)})`;
    const eLabel = `Stockfish (${oppElo})`;
    setGameMeta({
      white: resolvedColor === 'w' ? pLabel : eLabel,
      black: resolvedColor === 'b' ? pLabel : eLabel,
      result: '*',
      reason: '',
    });
    setGameStarted(true);
    lastSavedSigRef.current = '';
    activeGameIdRef.current = null;
    showToast(
      `Playing ${tc ? tc.label + ' ' : ''}as ${resolvedColor === 'w' ? 'White' : 'Black'} vs Stockfish (${oppElo})`
    );
  };

  const handleUndo = () => {
    if (moves.length === 0) return;
    sharedEngine.stop();
    setPremoves([]);
    const dropCount = isLivePlay && currentTurn === playerColor && moves.length >= 2 ? 2 : 1;
    const nextPly = Math.max(0, moves.length - dropCount);
    setMoves((prev) => prev.slice(0, nextPly));
    setCurrentPly(nextPly);
    setGameMeta((prev) => ({...prev, result: '*', reason: ''}));
    setSummary(undefined);
  };

  const handleResign = () => {
    if (gameMeta.result !== '*' || moves.length === 0) return;
    setPremoves([]);
    const result = playerColor === 'w' ? '0-1' : '1-0';
    const reason = `${playerColor === 'w' ? 'White' : 'Black'} resigned`;
    setGameMeta((prev) => ({...prev, result, reason}));
    setGameStarted(false);
    playChessSound('end', settings.soundEnabled);
    recordCompletedGame(moves, result, reason, gameMeta.white, gameMeta.black, startFen);
  };

  const handleOfferDraw = async () => {
    if (gameMeta.result !== '*' || offeringDraw) return;
    if (moves.length < 6) {
      showToast('Play a few more moves before offering a draw.');
      return;
    }
    setOfferingDraw(true);
    try {
      const engineSide: Color = playerColor === 'w' ? 'b' : 'w';
      const lines = await sharedEngine.evaluateOnce(currentFen, Math.min(10, settings.reviewDepth), 1, settings);
      const score = lines[0]?.score;
      const engineCp = evalToNumericCp(score) * (engineSide === 'w' ? 1 : -1);
      // Accept draw if position is equal or within a +0.65 pawn buffer for the engine
      if (engineCp <= 65) {
        const reason = 'Draw by agreement';
        setGameMeta((prev) => ({...prev, result: '1/2-1/2', reason}));
        setGameStarted(false);
        playChessSound('end', settings.soundEnabled);
        recordCompletedGame(moves, '1/2-1/2', reason, gameMeta.white, gameMeta.black, startFen);
      } else {
        showToast('Stockfish declined the draw (advantage > +0.65).');
      }
    } catch {
      showToast('Could not evaluate draw offer right now.');
    } finally {
      setOfferingDraw(false);
    }
  };

  // Full Game Review (progressive Stockfish evaluation + Brilliant / Great / Only Move / Excellent / Blunder classification!)
  const runFullGameReview = async () => {
    if (moves.length === 0) {
      showToast('Play or import a game first');
      return;
    }
    if (reviewing) {
      cancelReviewRef.current = true;
      return;
    }

    setMode('analyze');
    setGameStarted(false);
    setReviewing(true);
    cancelReviewRef.current = false;
    setReviewProgress({done: 0, total: moves.length});
    sharedEngine.stop();

    const updated = moves.map((m) => ({...m}));
    const depth = settings.reviewDepth;
    const fenList = [startFen, ...updated.map((m) => m.fenAfter)];
    const evalResults: EngineLine[][] = [];

    for (let i = 0; i < fenList.length; i++) {
      if (cancelReviewRef.current) break;
      const lines = await sharedEngine.evaluateOnce(fenList[i], depth, 2, settings);
      evalResults.push(lines);

      if (i > 0) {
        const idx = i - 1;
        const m = updated[idx];
        const beforeLines = evalResults[i - 1] ?? [];
        const afterLines = evalResults[i] ?? [];
        const evalBefore = beforeLines[0]?.score ?? {cp: 0, mate: null};
        const evalAfter = afterLines[0]?.score ?? {cp: 0, mate: null};
        const bestLine = beforeLines[0];
        const secondBestEval = beforeLines[1]?.score;
        const prevCls = idx > 0 ? updated[idx - 1].classification : undefined;
        const prevWasError = prevCls === 'blunder' || prevCls === 'mistake' || prevCls === 'inaccuracy';

        const classified = classifyMove({
          color: m.color,
          fenBefore: m.fenBefore,
          uci: m.uci,
          sanHistoryUpToMove: updated.slice(0, idx + 1).map((x) => x.san),
          evalBefore,
          evalAfter,
          bestMoveUci: bestLine?.pvUci[0],
          secondBestEval,
          prevMoveWasBlunderOrMistake: prevWasError,
        });

        // Compute tactical tags for move list clarity
        const tac = detectMoveTactics(m.fenBefore, m.uci);
        const tacticalTags: string[] = [];
        if (classified.isForced) tacticalTags.push('Forced');
        else if (classified.isOnlyMove) tacticalTags.push('Only move');
        if (tac) {
          const topEv = tac.events.find((e) =>
            ['checkmate', 'fork', 'pin', 'skewer', 'discovered-check', 'double-check', 'sacrifice', 'back-rank', 'promotion'].includes(e.kind)
          );
          if (topEv) {
            const labelMap: Record<string, string> = {
              checkmate: 'Mate',
              fork: 'Fork',
              pin: 'Pin',
              skewer: 'Skewer',
              'discovered-check': 'Discovered',
              'double-check': 'Double check',
              sacrifice: 'Sacrifice',
              'back-rank': 'Back-rank',
              promotion: 'Promotion',
            };
            if (labelMap[topEv.kind]) tacticalTags.push(labelMap[topEv.kind]);
          }
        }

        updated[idx] = {
          ...m,
          evalBefore,
          evalAfter,
          bestMoveUci: bestLine?.pvUci[0],
          bestMoveSan: bestLine?.pvSan[0],
          bestLinePvUci: bestLine?.pvUci,
          bestLinePvSan: bestLine?.pvSan,
          bestLineScore: bestLine?.score,
          tacticalTags,
          ...classified,
        };

        setMoves([...updated]);
        setReviewProgress({done: i, total: updated.length});
      }
    }

    setReviewing(false);
    if (!cancelReviewRef.current) {
      const stats = computeGameSummary(updated);
      setSummary(stats);
      setRightTab('analysis');
      const gameOpening = [...updated].reverse().find((m) => m.openingName);
      // Persist review metrics (accuracy, est Elo, brilliant/blunder counts, opening) onto saved completed game
      const targetId = activeGameIdRef.current;
      if (targetId && gameMeta.result !== '*') {
        setSavedGames((prev) => {
          const idx = prev.findIndex((g) => g.id === targetId);
          if (idx < 0) return prev;
          const next = prev.map((g, i) =>
            i === idx
              ? {
                  ...g,
                  summary: stats,
                  openingName: gameOpening?.openingName ?? g.openingName,
                  eco: gameOpening?.eco ?? g.eco,
                }
              : g
          );
          saveGamesList(next);
          return next;
        });
      }
      showToast(`Review done · Accuracy ${stats.whiteAccuracy}% / ${stats.blackAccuracy}%`);
    }
  };

  // Load saved / imported game
  const handleLoadGame = (game: SavedGame, jumpToEnd = false) => {
    sharedEngine.stop();
    setWatchingLiveGameId(null);
    const res = rebuildMovesFromPgn(game.pgn, game.startFen);
    if (res.error) {
      showToast(res.error);
      return;
    }
    setStartFen(res.startFen);
    setPremoves([]);
    setMoves(
      game.analyzedMoves && game.analyzedMoves.length === res.moves.length
        ? game.analyzedMoves
        : res.moves
    );
    setSummary(game.summary);
    setCurrentPly(jumpToEnd ? res.moves.length : res.moves.length > 0 ? Math.min(1, res.moves.length) : 0);
    setGameMeta({
      white: game.white,
      black: game.black,
      result: game.result,
      reason: game.resultReason ?? '',
    });
    if (game.playerColor) {
      setOrientation(game.playerColor);
      setPlayerColor(game.playerColor);
    }
    setIsRatedLocalGame(false);
    setLastRatingChange(null);
    if (game.clocksMs) {
      const tcCfg = game.clockConfig;
      setActiveTimeControl(
        tcCfg
          ? {
              id: `live-${tcCfg.baseSeconds}+${tcCfg.incrementSeconds}`,
              label: `${Math.round(tcCfg.baseSeconds / 60)}+${tcCfg.incrementSeconds}`,
              category: tcCfg.baseSeconds < 180 ? 'bullet' : tcCfg.baseSeconds < 600 ? 'blitz' : 'rapid',
              baseSeconds: tcCfg.baseSeconds,
              incrementSeconds: tcCfg.incrementSeconds,
            }
          : {id: 'live-clock', label: 'Live', category: 'blitz', baseSeconds: 180, incrementSeconds: 0}
      );
      setClocksMs(game.clocksMs);
    } else {
      setActiveTimeControl(null);
      setClocksMs(null);
    }
    activeGameIdRef.current = game.source === 'local' ? game.id : null;
    setGameStarted(false);
    setMode('analyze');
    setMoveFilter('all');
    setRightTab('analysis');
    showToast(`Loaded ${game.title}`);
  };

  const handleWatchLiveBoard = (game: SavedGame, liveGameId?: string) => {
    handleLoadGame(game, true);
    if (liveGameId) {
      setWatchingLiveGameId(liveGameId);
    }
  };

  // Auto-refresh live board moves & exact server clocks every 4s when watching a live online game
  useEffect(() => {
    if (!watchingLiveGameId || !isOnline || mode !== 'analyze' || isPuzzleView || isPracticeView) return;
    let active = true;
    const timer = setInterval(async () => {
      const updated = await fetchLiveGameById(watchingLiveGameId);
      if (!active || !updated) return;
      if (updated.clocksMs) {
        setClocksMs(updated.clocksMs);
      }
      const res = rebuildMovesFromPgn(updated.pgn);
      if (!res.error) {
        setMoves((prev) => {
          if (res.moves.length <= prev.length && updated.result === gameMetaRef.current.result) return prev;
          setCurrentPly((cp) => (cp === prev.length ? res.moves.length : cp));
          setGameMeta((gm) => ({...gm, result: updated.result}));
          return res.moves;
        });
      }
      if (!updated.isLive) {
        setWatchingLiveGameId(null);
      }
    }, 4000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [isOnline, isPracticeView, isPuzzleView, mode, watchingLiveGameId]);

  // Smooth local countdown for watched live online boards
  useEffect(() => {
    if (
      !watchingLiveGameId ||
      !isOnline ||
      mode !== 'analyze' ||
      isPuzzleView ||
      isPracticeView ||
      gameMeta.result !== '*' ||
      moves.length < 2
    ) {
      return;
    }
    const activeSide: Color = moves.length % 2 === 0 ? 'w' : 'b';
    let lastAt = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const delta = Math.max(0, now - lastAt);
      lastAt = now;
      setClocksMs((prev) => (prev ? {...prev, [activeSide]: Math.max(0, prev[activeSide] - delta)} : prev));
    }, 250);
    return () => clearInterval(timer);
  }, [gameMeta.result, isOnline, isPracticeView, isPuzzleView, mode, moves.length, watchingLiveGameId]);

  const handleImportGame = (game: SavedGame) => {
    handleLoadGame(game);
  };

  const handleLoadFen = (fen: string) => {
    try {
      new Chess(fen);
    } catch {
      showToast('Invalid FEN string');
      return;
    }
    sharedEngine.stop();
    setStartFen(fen);
    setPremoves([]);
    setMoves([]);
    setCurrentPly(0);
    setSummary(undefined);
    setIsRatedLocalGame(false);
    setLastRatingChange(null);
    setActiveTimeControl(null);
    setClocksMs(null);
    activeGameIdRef.current = null;
    setGameMeta({white: 'White', black: 'Black', result: '*', reason: ''});
    setGameStarted(false);
    setMode('analyze');
    setRightTab('analysis');
    showToast('FEN position loaded');
  };

  const handleExportCurrentPgn = () => {
    const pgn = buildPgnFromMoves(moves, gameMeta.white, gameMeta.black, gameMeta.result, startFen);
    navigator.clipboard
      ?.writeText(pgn)
      .then(() => showToast('PGN copied to clipboard'))
      .catch(() => showToast('Could not access clipboard'));
  };

  const handleHint = async () => {
    if (isLivePlay) return; // Strictly keep live play spoiler-free!
    if (isPuzzleView) {
      setPuzzleHintLevel((lvl) => (lvl < 2 ? ((lvl + 1) as 0 | 1 | 2) : 2));
      return;
    }
    if (engineLines.length > 0 && engineLines[0].pvUci[0]) {
      setHintMoveUci(engineLines[0].pvUci[0]);
      showToast(`Hint: ${engineLines[0].pvSan[0] ?? engineLines[0].pvUci[0]}`);
      return;
    }
    const uci = await sharedEngine.getBestMove(currentFen, {...settings, limitByElo: false, engineSkill: 20});
    if (uci) {
      setHintMoveUci(uci);
      const san = uciPvToSan(currentFen, [uci])[0];
      showToast(`Hint: ${san ?? uci}`);
    }
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowLeft') navigateToPly((p) => p - 1);
      else if (e.key === 'ArrowRight') navigateToPly((p) => p + 1);
      else if (e.key === 'Home') navigateToPly(0);
      else if (e.key === 'End') navigateToPly(moves.length);
      else if (e.key.toLowerCase() === 'f') setOrientation((o) => (o === 'w' ? 'b' : 'w'));
      else if (e.key.toLowerCase() === 'h' && !isLivePlay) handleHint();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Scroll ONLY the inner Moves container (NEVER scroll the page window!)
  useEffect(() => {
    if (rightTab !== 'moves') return;
    const container = movesScrollRef.current;
    if (!container) return;
    const el = container.querySelector<HTMLElement>(`[data-ply="${currentPly}"]`);
    if (el) {
      const top = el.offsetTop;
      const bottom = top + el.offsetHeight;
      if (top < container.scrollTop) {
        container.scrollTop = top - 8;
      } else if (bottom > container.scrollTop + container.clientHeight) {
        container.scrollTop = bottom - container.clientHeight + 8;
      }
    }
  }, [currentPly, rightTab]);

  // Plain-English Coaching Report & Live Line Narrative (only computed outside live Play)
  const coachReport = useMemo(() => {
    if (isLivePlay || !currentMove) return null;
    return buildMoveCoachReport(currentMove, engineLines);
  }, [currentMove, engineLines, isLivePlay]);

  const topLineNarrative = useMemo(() => {
    if (isLivePlay) return null;
    const top = engineLines[0];
    if (!top || top.pvUci.length === 0) return null;
    return explainPvLine(currentFen, top.pvUci, top.score, 5);
  }, [currentFen, engineLines, isLivePlay]);

  // Classification counts for filter bar
  const classificationCounts = useMemo(() => {
    const counts: Partial<Record<MoveClassification, number>> = {};
    for (const m of moves) {
      if (m.classification) counts[m.classification] = (counts[m.classification] ?? 0) + 1;
    }
    return counts;
  }, [moves]);

  // Filtered move list
  const filteredMoves = useMemo(() => {
    if (moveFilter === 'all') return moves;
    return moves.filter((m) => m.classification === moveFilter);
  }, [moveFilter, moves]);

  // Player strip labels based on board orientation (never show stale "You")
  const topColor: Color = orientation === 'w' ? 'b' : 'w';
  const bottomColor: Color = orientation;
  const resolveDisplayLabel = (color: Color) => {
    const raw = color === 'w' ? gameMeta.white : gameMeta.black;
    if (isRatedLocalGame && color === playerColor) return playerDisplayLabel;
    if (raw === 'You' || raw.startsWith('You (')) return playerDisplayLabel;
    return raw;
  };
  const topLabel = resolveDisplayLabel(topColor);
  const bottomLabel = resolveDisplayLabel(bottomColor);

  const renderCapturedStrip = (color: Color) => {
    const list = color === 'w' ? captured.whiteCaptured : captured.blackCaptured;
    const adv = color === 'w' ? captured.diff : -captured.diff;
    return (
      <div className="flex items-center gap-1 min-h-[18px] text-[13px] leading-none text-slate-500 dark:text-slate-400">
        <span className="tracking-tighter">{list.map((p) => PIECE_GLYPHS[color === 'w' ? 'b' : 'w'][p]).join('')}</span>
        {adv > 0 && <span className="text-[11px] font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-300">+{adv}</span>}
      </div>
    );
  };

  // Puzzle start FEN, SAN preview, 2-step gentle hint & auto plain-English explanation
  const puzzleStartFen = useMemo(() => {
    if (activePuzzle.setupMoveUci) {
      const c = new Chess(activePuzzle.fen);
      const mv = uciMoveLegal(activePuzzle.fen, activePuzzle.setupMoveUci);
      if (mv) {
        c.move(mv);
        return c.fen();
      }
    }
    return activePuzzle.fen;
  }, [activePuzzle]);

  const puzzleSolutionSan = useMemo(
    () => uciPvToSan(puzzleStartFen, activePuzzle.solutionUci),
    [activePuzzle, puzzleStartFen]
  );

  const puzzleAutoExplanation = useMemo(() => {
    const nar = explainPvLine(puzzleStartFen, activePuzzle.solutionUci, {cp: 600, mate: null}, 5);
    return nar.steps.length > 0 ? nar.paragraph : activePuzzle.explanation;
  }, [activePuzzle, puzzleStartFen]);

  const puzzleHintText = useMemo(() => {
    const expected = activePuzzle.solutionUci[puzzleStepIdx];
    if (!expected || expected.length < 2) return undefined;
    const fromSq = expected.slice(0, 2) as Square;
    try {
      const c = new Chess(puzzleFen);
      const p = c.get(fromSq);
      if (puzzleHintLevel === 1 && p) {
        return `Look closely at your ${PIECE_FULL_NAME[p.type]} on ${fromSq}. Can it create a forcing threat?`;
      }
      if (puzzleHintLevel === 2) {
        const mvSan = uciPvToSan(puzzleFen, [expected])[0];
        return mvSan ? `Try playing ${mvSan} (highlighted with the amber arrow).` : 'Follow the amber arrow on the board.';
      }
    } catch {
      return undefined;
    }
    return undefined;
  }, [activePuzzle.solutionUci, puzzleFen, puzzleHintLevel, puzzleStepIdx]);

  const totalPuzzlePlayerMoves = Math.ceil(activePuzzle.solutionUci.length / 2);
  const currentPuzzlePlayerStep = Math.min(totalPuzzlePlayerMoves, Math.floor(puzzleStepIdx / 2) + 1);

  // Determine board interaction props (strictly spoiler-free in Live Play!)
  const boardFen = isPuzzleView ? puzzleFen : currentFen;
  const boardLastMove = isPuzzleView
    ? puzzleLastMove
    : currentMove
    ? {from: currentMove.from, to: currentMove.to}
    : undefined;
  const boardHint = isPuzzleView
    ? puzzleHintLevel >= 2
      ? activePuzzle.solutionUci[puzzleStepIdx] ?? null
      : null
    : isLivePlay
    ? null
    : hintMoveUci;
  const boardInteractive = isPuzzleView
    ? puzzleStatus === 'playing'
    : gameMeta.result === '*' &&
      (mode === 'analyze' || gameStarted || (isPracticeView && practiceSubTab === 'openings'));
  const boardMovableColor: Color | undefined = isPuzzleView
    ? undefined
    : isLivePlay
    ? playerColor
    : undefined;

  // Show evaluation bar strictly in Analysis / Review mode (never blocking the board while playing)
  const showEvalBar = !isPuzzleView && !isPracticeView && !showBlindfold && !showClock && !showBoardEditor && mode === 'analyze';

  return (
    <div className="min-h-[100dvh] lg:h-[100dvh] lg:overflow-hidden flex flex-col bg-slate-50 text-slate-900 dark:bg-[#0b0f17] dark:text-slate-100">
      {/* Clean 3-Zone Top Bar — Shatranj + icon-only Settings */}
      <header className="shrink-0 h-14 px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8 border-b border-slate-200 dark:border-slate-800/90 bg-white/85 dark:bg-[#0f141e]/90 backdrop-blur-md">
        <button
          type="button"
          onClick={() => {
            setShowBlindfold(false);
            setShowClock(false);
            setShowBoardEditor(false);
            setMode('play');
            setRightTab('analysis');
          }}
          className="inline-flex items-center gap-2 font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
        >
          <ShatranjIcon className="w-6 h-6 shrink-0" />
          <span>Shatranj</span>
        </button>

        <nav className="hidden sm:flex items-center gap-4 lg:gap-6 text-sm font-medium text-slate-600 dark:text-slate-400">
          <button
            type="button"
            onClick={() => {
              setShowBlindfold(false);
              setShowClock(false);
              setShowBoardEditor(false);
              setMode('play');
              if (rightTab === 'puzzles' || rightTab === 'games' || rightTab === 'practice') setRightTab('analysis');
            }}
            className={`whitespace-nowrap shrink-0 transition-colors ${
              !showBlindfold && !showClock && !showBoardEditor && mode === 'play' && !isPuzzleView && !isPracticeView && rightTab !== 'games'
                ? 'text-slate-900 dark:text-white underline decoration-emerald-500 decoration-2 underline-offset-8'
                : 'hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Play
          </button>
          <button
            type="button"
            onClick={() => {
              setShowBlindfold(false);
              setShowClock(false);
              setShowBoardEditor(false);
              setMode('analyze');
              setGameStarted(false);
              if (rightTab === 'puzzles' || rightTab === 'games' || rightTab === 'practice') setRightTab('analysis');
            }}
            className={`whitespace-nowrap shrink-0 transition-colors ${
              !showBlindfold && !showClock && !showBoardEditor && mode === 'analyze' && !isPuzzleView && !isPracticeView && rightTab !== 'games'
                ? 'text-slate-900 dark:text-white underline decoration-emerald-500 decoration-2 underline-offset-8'
                : 'hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Analyze
          </button>
          <button
            type="button"
            onClick={() => openPracticeView('openings')}
            className={`whitespace-nowrap shrink-0 transition-colors ${
              isPracticeView || showBoardEditor
                ? 'text-slate-900 dark:text-white underline decoration-emerald-500 decoration-2 underline-offset-8'
                : 'hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Practice
          </button>
          <button
            type="button"
            onClick={openPuzzlesTab}
            className={`whitespace-nowrap shrink-0 transition-colors ${
              isPuzzleView
                ? 'text-slate-900 dark:text-white underline decoration-emerald-500 decoration-2 underline-offset-8'
                : 'hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Puzzles
          </button>

          <button
            type="button"
            onClick={openBlindfoldView}
            className={`whitespace-nowrap shrink-0 transition-colors ${
              showBlindfold
                ? 'text-slate-900 dark:text-white underline decoration-emerald-500 decoration-2 underline-offset-8'
                : 'hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Blindfold
          </button>
          <button
            type="button"
            onClick={openClockView}
            className={`whitespace-nowrap shrink-0 transition-colors ${
              showClock
                ? 'text-slate-900 dark:text-white underline decoration-emerald-500 decoration-2 underline-offset-8'
                : 'hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Clock
          </button>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          {/* Compact collapsible mode selector on mobile — replaces duplicate stacked nav bar */}
          <button
            type="button"
            onClick={() => setNavMenuOpen((o) => !o)}
            aria-expanded={navMenuOpen}
            aria-label="Switch section"
            className="sm:hidden inline-flex items-center gap-1 min-h-[38px] px-3 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors shrink-0"
          >
            <span>
              {showBoardEditor
                ? 'Board Setup'
                : showClock
                ? 'Clock'
                : showBlindfold
                ? 'Blindfold'
                : isPracticeView
                ? 'Practice'
                : isPuzzleView
                ? 'Puzzles'
                : rightTab === 'games'
                ? 'Games'
                : mode === 'analyze'
                ? 'Analyze'
                : 'Play'}
            </span>
            {navMenuOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {!isOnline ? (
            <span
              title="Offline mode"
              className="inline-flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400 whitespace-nowrap"
            >
              <WifiOff className="w-3.5 h-3.5" />
            </span>
          ) : (
            <button
              type="button"
              onClick={() => handlePullLatestData(isPuzzleView)}
              disabled={loadingDaily}
              aria-label="Pull latest puzzles & data"
              title="Pull latest puzzles & data"
              className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors shrink-0"
            >
              {loadingDaily ? (
                <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
              ) : (
                <CloudDownload className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setShowBlindfold(false);
              setShowClock(false);
              setShowBoardEditor(false);
              setRightTab('games');
            }}
            aria-label="Games & Feed"
            title="Games & Feed"
            className={`inline-flex items-center justify-center min-h-[38px] min-w-[38px] rounded-lg transition-colors shrink-0 ${
              !showBlindfold && !showClock && !showBoardEditor && rightTab === 'games'
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Rss className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Settings"
            title="Settings"
            className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors shrink-0"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Collapsible mobile navigation menu (hidden by default so the board sits right at the top) */}
      {navMenuOpen && (
        <nav className="sm:hidden shrink-0 grid grid-cols-4 gap-1.5 px-3 py-2.5 border-b border-slate-200 dark:border-slate-800/90 bg-slate-50 dark:bg-[#111826]">
          {(
            [
              ['play', 'Play', !showBlindfold && !showClock && !showBoardEditor && mode === 'play' && !isPuzzleView && !isPracticeView && rightTab !== 'games'],
              ['analyze', 'Analyze', !showBlindfold && !showClock && !showBoardEditor && mode === 'analyze' && !isPuzzleView && !isPracticeView && rightTab !== 'games'],
              ['practice', 'Practice', isPracticeView || showBoardEditor],
              ['puzzles', 'Puzzles', isPuzzleView],
              ['games', 'Games', !showBlindfold && !showClock && !showBoardEditor && rightTab === 'games'],
              ['blindfold', 'Blindfold', showBlindfold],
              ['clock', 'Clock', showClock],
            ] as const
          ).map(([key, label, active]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setNavMenuOpen(false);
                if (key === 'play') {
                  setShowBlindfold(false);
                  setShowClock(false);
                  setShowBoardEditor(false);
                  setMode('play');
                  if (rightTab === 'puzzles' || rightTab === 'games' || rightTab === 'practice') setRightTab('analysis');
                } else if (key === 'analyze') {
                  setShowBlindfold(false);
                  setShowClock(false);
                  setShowBoardEditor(false);
                  setMode('analyze');
                  setGameStarted(false);
                  if (rightTab === 'puzzles' || rightTab === 'games' || rightTab === 'practice') setRightTab('analysis');
                } else if (key === 'practice') {
                  openPracticeView('openings');
                } else if (key === 'puzzles') {
                  openPuzzlesTab();
                } else if (key === 'games') {
                  setShowBlindfold(false);
                  setShowClock(false);
                  setShowBoardEditor(false);
                  setRightTab('games');
                } else if (key === 'blindfold') {
                  openBlindfoldView();
                } else {
                  openClockView();
                }
              }}
              className={`min-h-[38px] px-2 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors border ${
                active
                  ? 'bg-emerald-600 border-emerald-600 text-white'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>
      )}

      {/* Custom Board Editor OR Offline Chess Clock OR Blindfold Studio OR Main Chess Layout */}
      {showBoardEditor ? (
        <div className="flex-1 min-h-0 overflow-y-auto">
          <BoardEditorView
            initialFen={currentFen}
            defaultOpponentElo={effectiveEngineElo}
            onBack={() => setShowBoardEditor(false)}
            onPlayPosition={(fen, side, eloOverride) =>
              startPlayFromPosition({
                customFen: fen,
                side,
                engineEloOverride: eloOverride,
                isRated: false,
              })
            }
            onAnalyzePosition={(fen, orient) => {
              setShowBoardEditor(false);
              setStartFen(fen);
              setMoves([]);
              setCurrentPly(0);
              setPremoves([]);
              setSummary(undefined);
              setSelectedOpening(null);
              setSelectedEndgame(null);
              setIsRatedLocalGame(false);
              setLastRatingChange(null);
              setActiveTimeControl(null);
              setClocksMs(null);
              setOrientation(orient);
              setPlayerColor(orient);
              setGameMeta({white: 'White', black: 'Black', result: '*', reason: ''});
              setGameStarted(false);
              setMode('analyze');
              setRightTab('analysis');
            }}
          />
        </div>
      ) : showClock ? (
        <div className="flex-1 min-h-0 overflow-y-auto">
          <ChessClockView soundEnabled={settings.soundEnabled} />
        </div>
      ) : showBlindfold ? (
        <div className="flex-1 min-h-0 overflow-y-auto">
          <BlindfoldView
            settings={settings}
            engineElo={effectiveEngineElo}
            playerName={activePlayerName}
          />
        </div>
      ) : (
      <main className="flex-1 min-h-0 max-w-[1440px] w-full mx-auto px-3 sm:px-5 py-3 sm:py-4 flex flex-col lg:flex-row gap-4 lg:gap-6 items-stretch">
        {/* LEFT COLUMN: Left Eval Bar + Board + Player Strips + Full-Width Navigation Controls */}
        <section className="flex flex-col justify-center shrink-0 lg:flex-1 lg:max-w-[calc(100dvh-158px)] lg:mx-auto w-full">
          {/* Top Player Bar */}
          <div className="flex items-center justify-between gap-2 mb-1.5 px-0.5 min-h-[26px]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs sm:text-sm font-semibold truncate">
                {isPuzzleView ? 'Tactical Puzzle' : topLabel}
              </span>
              {!isPuzzleView && engineThinking && currentTurn === topColor && (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500 shrink-0" />
              )}
              {!isPuzzleView && renderCapturedStrip(topColor)}
            </div>
            <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
              {!isPuzzleView && !isLivePlay && activeOpening && (
                <span className="truncate max-w-[180px] hidden sm:inline">{activeOpening.name}</span>
              )}
              {!isPuzzleView && clocksMs && activeTimeControl && (
                <div
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md font-mono text-xs sm:text-sm font-bold tabular-nums border ${
                    (isLivePlay && currentTurn === topColor) ||
                    (Boolean(watchingLiveGameId) && gameMeta.result === '*' && (moves.length % 2 === 0 ? 'w' : 'b') === topColor)
                      ? clocksMs[topColor] < 15_000
                        ? 'bg-rose-600 border-rose-500 text-white'
                        : 'bg-emerald-600 border-emerald-500 text-white'
                      : 'bg-slate-100 dark:bg-slate-800/90 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {formatClockMs(clocksMs[topColor])}
                </div>
              )}
            </div>
          </div>

          {/* Board with Vertical Evaluation Bar strictly in Analysis / Review mode */}
          <div className="flex items-stretch gap-1.5 sm:gap-2 w-full">
            {showEvalBar && (
              <EvalBar score={activeEval} orientation={orientation} />
            )}
            <div className="relative flex-1 min-w-0">
              <ChessBoard
                fen={boardFen}
                orientation={orientation}
                themeId="slate"
                interactive={boardInteractive}
                movableColor={boardMovableColor}
                allowPremove={isLivePlay && currentPly === moves.length}
                premoves={premoves}
                onPremovesChange={setPremoves}
                lastMove={boardLastMove}
                lastMoveClassification={isPuzzleView || isLivePlay ? undefined : currentMove?.classification}
                showBadges={settings.showBadges && !isPuzzleView && !isLivePlay}
                showEngineArrows={settings.showArrows && !isPuzzleView && !isLivePlay && (mode === 'analyze' || Boolean(hintMoveUci))}
                engineLines={isLivePlay ? [] : mode === 'analyze' || !gameStarted ? engineLines : []}
                hintMoveUci={boardHint}
                onMove={isPuzzleView ? handlePuzzleMove : (f, t, p) => makeBoardMove(f, t, p)}
              />

              {/* Compact On-Board Puzzle Action Bar (Stay or Next >) once solved or missed */}
              {isPuzzleView && (puzzleStatus === 'solved' || puzzleStatus === 'wrong') && !puzzleOverlayDismissed && (
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-900/92 text-white backdrop-blur-md shadow-xl border border-white/15 whitespace-nowrap">
                  <span className={`text-xs font-semibold ${puzzleStatus === 'solved' ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {puzzleStatus === 'solved' ? 'Solved!' : 'Try again?'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPuzzleOverlayDismissed(true)}
                    className="px-2.5 py-1 rounded-md text-xs font-medium bg-white/10 hover:bg-white/20 transition-colors"
                  >
                    Stay
                  </button>
                  {puzzleStatus === 'wrong' && (
                    <button
                      type="button"
                      onClick={() => loadPuzzleIntoBoard(activePuzzle)}
                      className="px-2.5 py-1 rounded-md text-xs font-medium bg-white/10 hover:bg-white/20 transition-colors"
                    >
                      Retry
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const next = (puzzleIdx + 1) % puzzleList.length;
                      setPuzzleIdx(next);
                      loadPuzzleIntoBoard(puzzleList[next]);
                    }}
                    title="Next puzzle"
                    aria-label="Next puzzle"
                    className="inline-flex items-center gap-0.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Bottom Player Bar */}
          <div className="flex items-center justify-between gap-2 mt-1.5 mb-2.5 px-0.5 min-h-[26px]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs sm:text-sm font-semibold truncate">
                {isPuzzleView ? `${currentTurn === 'w' ? 'White' : 'Black'} to move` : bottomLabel}
              </span>
              {!isPuzzleView && engineThinking && currentTurn === bottomColor && (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500 shrink-0" />
              )}
              {!isPuzzleView && renderCapturedStrip(bottomColor)}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {gameMeta.reason ? gameMeta.reason : currentPly > 0 ? `Move ${Math.ceil(currentPly / 2)}` : 'Ready'}
              </div>
              {!isPuzzleView && clocksMs && activeTimeControl && (
                <div
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md font-mono text-xs sm:text-sm font-bold tabular-nums border ${
                    (isLivePlay && currentTurn === bottomColor) ||
                    (Boolean(watchingLiveGameId) && gameMeta.result === '*' && (moves.length % 2 === 0 ? 'w' : 'b') === bottomColor)
                      ? clocksMs[bottomColor] < 15_000
                        ? 'bg-rose-600 border-rose-500 text-white'
                        : 'bg-emerald-600 border-emerald-500 text-white'
                      : 'bg-slate-100 dark:bg-slate-800/90 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {formatClockMs(clocksMs[bottomColor])}
                </div>
              )}
            </div>
          </div>

          {/* FULL-WIDTH Touch-Friendly Navigation Control Bar */}
          <div className={`w-full grid gap-1.5 ${isLivePlay ? 'grid-cols-6' : 'grid-cols-7'}`}>
            <button
              type="button"
              onClick={() => navigateToPly(0)}
              disabled={isPuzzleView || currentPly === 0}
              title="First move (Home)"
              aria-label="First move"
              className="min-h-[44px] flex items-center justify-center rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 transition-colors"
            >
              <ChevronFirst className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => navigateToPly((p) => p - 1)}
              disabled={isPuzzleView || currentPly === 0}
              title="Previous move (Left arrow)"
              aria-label="Previous move"
              className="min-h-[44px] flex items-center justify-center rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 transition-colors"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => navigateToPly((p) => p + 1)}
              disabled={isPuzzleView || currentPly >= moves.length}
              title="Next move (Right arrow)"
              aria-label="Next move"
              className="min-h-[44px] flex items-center justify-center rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 transition-colors"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => navigateToPly(moves.length)}
              disabled={isPuzzleView || currentPly >= moves.length}
              title="Last move (End)"
              aria-label="Last move"
              className="min-h-[44px] flex items-center justify-center rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 transition-colors"
            >
              <ChevronLast className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
              title="Flip board (F)"
              aria-label="Flip board"
              className="min-h-[44px] flex items-center justify-center rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <FlipVertical2 className="w-4 h-4" />
            </button>

            {/* Hide Hint button completely while actively playing */}
            {!isLivePlay && (
              <button
                type="button"
                onClick={handleHint}
                title="Hint (H)"
                aria-label="Hint"
                className="min-h-[44px] flex items-center justify-center rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-amber-500/15 hover:text-amber-600 dark:hover:text-amber-400 transition-colors"
              >
                <Lightbulb className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={runFullGameReview}
              disabled={moves.length === 0 && !reviewing}
              title={reviewing ? 'Stop review' : isLivePlay ? 'Finish & analyze game' : 'Analyze full game'}
              aria-label={reviewing ? 'Stop review' : 'Analyze full game'}
              className={`min-h-[44px] flex items-center justify-center rounded-lg border text-xs font-semibold transition-colors ${
                reviewing
                  ? 'bg-rose-500/15 border-rose-500/40 text-rose-600 dark:text-rose-400'
                  : 'bg-emerald-600 hover:bg-emerald-500 border-emerald-600 text-white disabled:opacity-40'
              }`}
            >
              {reviewing ? <StopIcon className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
            </button>
          </div>
        </section>

        {/* RIGHT COLUMN: Fixed-height Tabbed Studio Panel */}
        <aside className="flex-1 min-h-[420px] lg:min-h-0 lg:w-[440px] lg:max-w-[480px] xl:max-w-[520px] flex flex-col rounded-2xl bg-white dark:bg-[#111722] border border-slate-200 dark:border-slate-800/90 overflow-hidden shadow-sm">
          {/* Context-aware sub-tabs — never duplicate top-bar Games / Puzzles / Practice */}
          {!isPuzzleView && rightTab !== 'games' && rightTab !== 'practice' && !(mode === 'play' && !gameStarted && moves.length === 0) && (
            <div
              className={`shrink-0 grid gap-1 p-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 ${
                isLivePlay ? 'grid-cols-2' : 'grid-cols-3'
              }`}
            >
              {(
                (isLivePlay
                  ? [
                      ['analysis', 'Match'],
                      ['moves', `Moves (${moves.length})`],
                    ]
                  : [
                      ['analysis', 'Coach'],
                      ['moves', 'Moves'],
                      ['lines', 'Lines'],
                    ]) as Array<[RightPanelTab, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setRightTab(id)}
                  className={`min-h-[36px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    rightTab === id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {/* Review Progress Bar */}
          {reviewing && (
            <div className="shrink-0 px-4 py-2 bg-emerald-500/10 border-b border-emerald-500/20 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Reviewing move {reviewProgress.done} / {reviewProgress.total}
              </div>
              <button
                type="button"
                onClick={() => {
                  cancelReviewRef.current = true;
                }}
                className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline"
              >
                Stop
              </button>
            </div>
          )}

          {/* Panel Body */}
          <div className="flex-1 min-h-0">
            {/* TAB 1: MATCH (during active Play) OR COACH (during Analyze/Review/Idle) */}
            {rightTab === 'analysis' && (
              <div className="h-full overflow-y-auto thin-scroll p-4 space-y-4">
                {/* Explicit Start / Resume Game Bar when game has NOT been started yet */}
                {!gameStarted && mode === 'play' && (
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold">
                        {moves.length > 0 && gameMeta.result === '*'
                          ? 'Game paused — ready to continue'
                          : `${activePlayerName} (${formatLichessRating(playerRating)})`}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                        vs {effectiveEngineElo}
                      </span>
                    </div>

                    {lastRatingChange && gameMeta.result !== '*' && (
                      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs">
                        <span className="text-slate-600 dark:text-slate-300">Rating change</span>
                        <div className="font-mono font-semibold tabular-nums text-right leading-tight">
                          <div>
                            {lastRatingChange.newRating}{' '}
                            <span className={lastRatingChange.delta >= 0 ? 'text-emerald-500' : 'text-rose-500'}>
                              ({lastRatingChange.delta >= 0 ? '+' : ''}
                              {lastRatingChange.delta})
                            </span>
                          </div>
                          <div className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                            SF {lastRatingChange.oppNewElo}{' '}
                            <span className={lastRatingChange.oppDelta >= 0 ? 'text-emerald-500' : 'text-rose-500'}>
                              ({lastRatingChange.oppDelta >= 0 ? '+' : ''}
                              {lastRatingChange.oppDelta})
                            </span>
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="flex items-center gap-1.5">
                      {(
                        [
                          ['w', 'White'],
                          ['random', 'Random'],
                          ['b', 'Black'],
                        ] as const
                      ).map(([c, lbl]) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setSetupColorChoice(c)}
                          className={`flex-1 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                            setupColorChoice === c
                              ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>

                    {/* Time Control Selector (Untimed / Bullet / Blitz / Rapid / Custom + increment) */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1 font-medium">
                          <Clock className="w-3 h-3" />
                          Time control
                        </span>
                        <span className="font-mono text-slate-700 dark:text-slate-200 font-semibold">
                          {setupTimeControl.baseSeconds === 0
                            ? 'Untimed'
                            : `${setupTimeControl.category.charAt(0).toUpperCase() + setupTimeControl.category.slice(1)} · ${setupTimeControl.label}`}
                        </span>
                      </div>

                      <div className="grid grid-cols-4 gap-1">
                        {[
                          TIME_CONTROL_PRESETS[0], // Untimed
                          TIME_CONTROL_PRESETS[1], // 1+0 Bullet
                          TIME_CONTROL_PRESETS[4], // 3+0 Blitz
                          TIME_CONTROL_PRESETS[5], // 3+2 Blitz
                          TIME_CONTROL_PRESETS[6], // 5+0 Blitz
                          TIME_CONTROL_PRESETS[8], // 10+0 Rapid
                          TIME_CONTROL_PRESETS[9], // 10+5 Rapid
                        ].map((tc) => {
                          const active = !showCustomTime && setupTimeControl.id === tc.id;
                          return (
                            <button
                              key={tc.id}
                              type="button"
                              onClick={() => {
                                setShowCustomTime(false);
                                setSetupTimeControl(tc);
                                setSettings((prev) => ({...prev, timeControl: tc}));
                              }}
                              className={`py-1.5 px-1 rounded-md text-[11px] font-medium border transition-colors ${
                                active
                                  ? 'bg-emerald-600 border-emerald-600 text-white font-semibold'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                            >
                              {tc.label}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => {
                            const nextOpen = !showCustomTime;
                            setShowCustomTime(nextOpen);
                            if (nextOpen) {
                              const tc: TimeControlConfig = {
                                id: `${customMinutes}+${customIncrement}`,
                                label: `${customMinutes}+${customIncrement}`,
                                category: customMinutes < 3 ? 'bullet' : customMinutes < 10 ? 'blitz' : 'rapid',
                                baseSeconds: customMinutes * 60,
                                incrementSeconds: customIncrement,
                              };
                              setSetupTimeControl(tc);
                              setSettings((prev) => ({...prev, timeControl: tc}));
                            }
                          }}
                          className={`py-1.5 px-1 rounded-md text-[11px] font-medium border transition-colors ${
                            showCustomTime || !['untimed', '1+0', '3+0', '3+2', '5+0', '10+0', '10+5'].includes(setupTimeControl.id)
                              ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent font-semibold'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          Custom
                        </button>
                      </div>

                      {showCustomTime && (
                        <div className="flex items-center gap-2 pt-1">
                          <label className="flex-1 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                            <span>Min</span>
                            <input
                              type="number"
                              min={1}
                              max={60}
                              value={customMinutes}
                              onChange={(e) => {
                                const mins = Math.max(1, Math.min(60, Number(e.target.value) || 1));
                                setCustomMinutes(mins);
                                const tc: TimeControlConfig = {
                                  id: `${mins}+${customIncrement}`,
                                  label: `${mins}+${customIncrement}`,
                                  category: mins < 3 ? 'bullet' : mins < 10 ? 'blitz' : 'rapid',
                                  baseSeconds: mins * 60,
                                  incrementSeconds: customIncrement,
                                };
                                setSetupTimeControl(tc);
                                setSettings((prev) => ({...prev, timeControl: tc}));
                              }}
                              className="w-full px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100"
                            />
                          </label>
                          <label className="flex-1 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                            <span>+Sec</span>
                            <input
                              type="number"
                              min={0}
                              max={30}
                              value={customIncrement}
                              onChange={(e) => {
                                const inc = Math.max(0, Math.min(30, Number(e.target.value) || 0));
                                setCustomIncrement(inc);
                                const tc: TimeControlConfig = {
                                  id: `${customMinutes}+${inc}`,
                                  label: `${customMinutes}+${inc}`,
                                  category: customMinutes < 3 ? 'bullet' : customMinutes < 10 ? 'blitz' : 'rapid',
                                  baseSeconds: customMinutes * 60,
                                  incrementSeconds: inc,
                                };
                                setSetupTimeControl(tc);
                                setSettings((prev) => ({...prev, timeControl: tc}));
                              }}
                              className="w-full px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100"
                            />
                          </label>
                        </div>
                      )}
                    </div>

                    <div className="flex gap-2">
                      {moves.length > 0 && gameMeta.result === '*' ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setGameStarted(true);
                              setMode('play');
                              showToast('Game resumed');
                            }}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[40px] rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
                          >
                            <Play className="w-3.5 h-3.5" />
                            Resume Game
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStartNewGame()}
                            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            New
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleStartNewGame()}
                          className="w-full inline-flex items-center justify-center gap-1.5 min-h-[40px] rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
                        >
                          <Play className="w-3.5 h-3.5" />
                          Start Rated Game
                        </button>
                      )}
                    </div>

                    {/* Quick Practice Shortcuts: Openings, Endgames & Custom Position Setup */}
                    <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-slate-200/80 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => openPracticeView('openings')}
                        className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        <BookOpen className="w-3 h-3 text-emerald-500" />
                        Openings
                      </button>
                      <button
                        type="button"
                        onClick={() => openPracticeView('endgames')}
                        className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        <Crown className="w-3 h-3 text-amber-500" />
                        Endgames
                      </button>
                      <button
                        type="button"
                        onClick={openBoardEditor}
                        className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        <Grid className="w-3 h-3 text-sky-500" />
                        Custom Board
                      </button>
                    </div>
                  </div>
                )}

                {/* LIVE PLAY FOCUS MODE — zero lines, zero hints, zero spoilers! */}
                {isLivePlay && (
                  <div className="space-y-4">
                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold">Live match in progress</span>
                        {premoves.length > 0 ? (
                          <button
                            type="button"
                            onClick={() => setPremoves([])}
                            title={premoves.map((pm, idx) => `${idx + 1}. ${pm.from}→${pm.to}`).join('  ')}
                            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30 text-[11px] font-mono font-semibold hover:bg-sky-500/25 transition-colors"
                          >
                            <span>
                              {premoves.length === 1
                                ? `Premove ${premoves[0].from}→${premoves[0].to}${premoves[0].promotion ? `=${premoves[0].promotion.toUpperCase()}` : ''}`
                                : `Premoves (${premoves.length}/${MAX_PREMOVES})`}
                            </span>
                            <span className="opacity-70">×</span>
                          </button>
                        ) : (
                          <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {currentTurn === playerColor ? 'Your turn' : 'Thinking…'}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        Engine lines, hints, and evaluations are tucked away while you play so you build real calculation instincts. Analyze or review anytime once you finish.
                      </p>
                      <div className="grid grid-cols-2 gap-2 pt-2">
                        <button
                          type="button"
                          onClick={handleUndo}
                          disabled={moves.length === 0}
                          className="inline-flex items-center justify-center gap-1.5 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors"
                        >
                          <Undo2 className="w-3.5 h-3.5" />
                          Undo
                        </button>
                        <button
                          type="button"
                          onClick={handleOfferDraw}
                          disabled={moves.length < 6 || offeringDraw}
                          title={moves.length < 6 ? 'Play at least 3 full moves first' : 'Offer a draw'}
                          className="inline-flex items-center justify-center gap-1.5 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-amber-500/10 hover:text-amber-600 dark:hover:text-amber-400 disabled:opacity-40 transition-colors"
                        >
                          {offeringDraw ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Handshake className="w-3.5 h-3.5" />
                          )}
                          Offer Draw
                        </button>
                        <button
                          type="button"
                          onClick={handleResign}
                          disabled={moves.length === 0}
                          className="inline-flex items-center justify-center gap-1.5 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 disabled:opacity-40 transition-colors"
                        >
                          <Flag className="w-3.5 h-3.5" />
                          Resign
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStartNewGame()}
                          title="Start a new game (current game won't be saved)"
                          className="inline-flex items-center justify-center gap-1.5 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          New Game
                        </button>
                      </div>
                    </div>

                    {moves.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          Moves played ({Math.ceil(moves.length / 2)})
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {moves.map((m) => (
                            <button
                              key={m.ply}
                              type="button"
                              onClick={() => navigateToPly(m.ply)}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-mono transition-colors ${
                                currentPly === m.ply
                                  ? 'bg-emerald-600 text-white font-semibold'
                                  : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              {m.color === 'w' && <span className="text-[10px] opacity-60">{Math.ceil(m.ply / 2)}.</span>}
                              <span>{m.san}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* LEARNING / ANALYSIS VIEW (only outside live play) */}
                {!isLivePlay && (
                  <>
                    {/* Opening banner — visible on both mobile & desktop in Analysis/Review */}
                    {activeOpening && (
                      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-xs">
                        <span className="font-semibold text-emerald-800 dark:text-emerald-300 truncate">
                          {activeOpening.name}
                        </span>
                        {activeOpening.eco && (
                          <span className="font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                            {activeOpening.eco}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Full Game Accuracy Summary (after Review) */}
                    {summary && (
                      <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 overflow-hidden">
                        <button
                          type="button"
                          onClick={() => setSummaryOpen((o) => !o)}
                          aria-expanded={summaryOpen}
                          className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs hover:bg-slate-100/70 dark:hover:bg-slate-800/50 transition-colors"
                        >
                          <span className="font-semibold text-slate-900 dark:text-white">Game Summary</span>
                          <span className="inline-flex items-center gap-2 text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            <span>W {summary.whiteAccuracy}%</span>
                            <span>·</span>
                            <span>B {summary.blackAccuracy}%</span>
                            {summaryOpen ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </span>
                        </button>

                        {summaryOpen && (
                          <div className="px-3.5 pb-3.5 pt-1 space-y-3 border-t border-slate-200/80 dark:border-slate-800">
                            <div className="grid grid-cols-2 gap-3 text-center pt-1.5">
                              <div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">White accuracy</div>
                                <div className="font-display text-xl font-bold tabular-nums">{summary.whiteAccuracy}%</div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">~{summary.whiteEstElo} Elo</div>
                              </div>
                              <div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">Black accuracy</div>
                                <div className="font-display text-xl font-bold tabular-nums">{summary.blackAccuracy}%</div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">~{summary.blackEstElo} Elo</div>
                              </div>
                            </div>

                            {/* Complete Consistent Move Categories */}
                            <div className="grid grid-cols-2 gap-1.5 pt-2.5 border-t border-slate-200 dark:border-slate-800">
                              {FILTER_ORDER.filter((cls) => (classificationCounts[cls] ?? 0) > 0).map((cls) => {
                                const meta = CLASSIFICATION_META[cls];
                                const count = classificationCounts[cls] ?? 0;
                                return (
                                  <button
                                    key={cls}
                                    type="button"
                                    onClick={() => {
                                      setMoveFilter(cls);
                                      setRightTab('moves');
                                    }}
                                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-emerald-500/70 transition-colors"
                                  >
                                    <span className="inline-flex items-center gap-1.5 min-w-0">
                                      <ClassificationBadge classification={cls} size="sm" />
                                      <span className="truncate">{meta.label}</span>
                                    </span>
                                    <span className="font-mono text-xs font-semibold tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                                      {count}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Plain-English Coach Explanation Card */}
                    {coachReport ? (
                      <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {coachReport.classification && (
                              <ClassificationBadge classification={coachReport.classification} size="md" />
                            )}
                            <div className="min-w-0">
                              <h3 className="font-display text-sm font-semibold truncate">{coachReport.title}</h3>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 flex-wrap">
                                {coachReport.evalShiftText && (
                                  <span className="font-mono tabular-nums">{coachReport.evalShiftText}</span>
                                )}
                                {coachReport.evalShiftText && <span aria-hidden="true">·</span>}
                                <span>{coachReport.materialSummary}</span>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Special Tactical / Only-Move / Forced labels */}
                        {coachReport.specialLabels.length > 0 && (
                          <div className="flex items-center gap-1.5 flex-wrap text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                            {coachReport.specialLabels.map((lbl, i) => (
                              <React.Fragment key={lbl}>
                                {i > 0 && <span aria-hidden="true" className="text-slate-400">·</span>}
                                <span>{lbl}</span>
                              </React.Fragment>
                            ))}
                          </div>
                        )}

                        <p className="text-[13px] leading-relaxed text-slate-700 dark:text-slate-200">
                          {coachReport.summary}
                        </p>

                        {coachReport.whyPlayedIssue && (
                          <div className="p-3 rounded-lg bg-rose-500/8 border border-rose-500/20 text-xs leading-relaxed text-rose-800 dark:text-rose-200">
                            {coachReport.whyPlayedIssue}
                          </div>
                        )}

                        {(coachReport.bestLineNarrative || topLineNarrative) && (
                          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                                {(coachReport.bestLineNarrative ?? topLineNarrative)!.headline}
                              </span>
                              <button
                                type="button"
                                onClick={() => setShowLineSteps((v) => !v)}
                                className="text-[11px] text-slate-500 hover:text-slate-900 dark:hover:text-white underline underline-offset-2"
                              >
                                {showLineSteps ? 'Hide steps' : 'Show steps'}
                              </button>
                            </div>

                            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                              {(coachReport.bestLineNarrative ?? topLineNarrative)!.paragraph}
                            </p>

                            {showLineSteps && (
                              <ol className="space-y-1.5 pt-1">
                                {(coachReport.bestLineNarrative ?? topLineNarrative)!.steps.map((st) => (
                                  <li
                                    key={`${st.plyIndex}-${st.uci}`}
                                    className="flex items-start gap-2 text-[11px] leading-snug text-slate-600 dark:text-slate-300"
                                  >
                                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 shrink-0 min-w-[46px]">
                                      {st.moveLabel}
                                    </span>
                                    <span className="flex-1">{st.explanation}</span>
                                    {st.badge && (
                                      <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                                        {st.badge}
                                      </span>
                                    )}
                                  </li>
                                ))}
                              </ol>
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-display text-sm font-semibold">Coach</h3>
                          <button
                            type="button"
                            onClick={() => handleStartNewGame()}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            New Game
                          </button>
                        </div>
                        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                          {topLineNarrative
                            ? topLineNarrative.paragraph
                            : 'Start a rated game against Stockfish, import a game from Lichess or Chess.com, or switch to Analyze for step-by-step tactical explanations.'}
                        </p>
                      </div>
                    )}

                    {/* Top 3 Engine Lines preview */}
                    {engineLines.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="font-medium">
                            {engineStatus.name} {engineLines[0]?.depth ? `· Depth ${engineLines[0].depth}` : ''}
                          </span>
                          <button
                            type="button"
                            onClick={() => setRightTab('lines')}
                            className="hover:text-emerald-500 font-medium"
                          >
                            All {settings.multiPv} lines
                          </button>
                        </div>
                        <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                          {engineLines.slice(0, 3).map((line) => (
                            <button
                              key={line.multipv}
                              type="button"
                              onClick={() => {
                                const first = line.pvUci[0];
                                if (first && first.length >= 4 && mode === 'analyze') {
                                  makeBoardMove(
                                    first.slice(0, 2) as Square,
                                    first.slice(2, 4) as Square,
                                    first.length > 4 ? (first[4] as PieceSymbol) : undefined
                                  );
                                } else if (first) {
                                  setHintMoveUci(first);
                                }
                              }}
                              className="w-full text-left px-2.5 py-2 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors flex items-center gap-2.5"
                            >
                              <span className="font-mono text-xs font-semibold tabular-nums min-w-[38px] text-emerald-600 dark:text-emerald-400">
                                {formatEval(line.score)}
                              </span>
                              <span className="font-mono text-xs text-slate-700 dark:text-slate-300 truncate">
                                {line.pvSan.slice(0, 6).join(' ')}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Collapsible recent moves */}
                    {moves.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                          <button
                            type="button"
                            onClick={() => setQuickMovesOpen((o) => !o)}
                            aria-expanded={quickMovesOpen}
                            className="inline-flex items-center gap-1 font-medium hover:text-slate-900 dark:hover:text-white transition-colors"
                          >
                            <span>Moves ({Math.ceil(moves.length / 2)})</span>
                            {quickMovesOpen ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setRightTab('moves')}
                            className="hover:text-emerald-500 font-medium"
                          >
                            Filter &amp; graph
                          </button>
                        </div>
                        {quickMovesOpen && (
                          <div className="flex flex-wrap gap-1">
                            {moves.map((m) => (
                              <button
                                key={m.ply}
                                type="button"
                                onClick={() => navigateToPly(m.ply)}
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-mono transition-colors ${
                                  currentPly === m.ply
                                    ? 'bg-emerald-600 text-white font-semibold'
                                    : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                                }`}
                              >
                                {m.color === 'w' && (
                                  <span className="text-[10px] opacity-60">{Math.ceil(m.ply / 2)}.</span>
                                )}
                                <span>{m.san}</span>
                                {m.classification && (
                                  <ClassificationBadge classification={m.classification} size="xs" />
                                )}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* TAB 2: MOVES & FILTERABLE CLASSIFICATIONS (ALL CATEGORIES CONSISTENT) */}
            {rightTab === 'moves' && (
              <div className="h-full flex flex-col min-h-0">
                {!isLivePlay && (
                  <div className="shrink-0 p-3 space-y-3 border-b border-slate-200 dark:border-slate-800">
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() => setEvalChartOpen((o) => !o)}
                        aria-expanded={evalChartOpen}
                        className="w-full flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
                      >
                        <span>Evaluation graph</span>
                        {evalChartOpen ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                      {evalChartOpen && (
                        <EvalChart moves={moves} currentPly={currentPly} onSelectPly={navigateToPly} />
                      )}
                    </div>

                    {(() => {
                      const nonEmptyFilters = FILTER_ORDER.filter((cls) => (classificationCounts[cls] ?? 0) > 0);
                      const visibleFilters = showAllFilters
                        ? FILTER_ORDER
                        : FILTER_ORDER.filter((cls) => (classificationCounts[cls] ?? 0) > 0 || moveFilter === cls);
                      const hasEmpty = nonEmptyFilters.length < FILTER_ORDER.length;

                      return (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setMoveFilter('all')}
                              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                                moveFilter === 'all'
                                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                              }`}
                            >
                              All moves ({moves.length})
                            </button>
                            {hasEmpty && nonEmptyFilters.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setShowAllFilters((prev) => !prev)}
                                className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
                              >
                                {showAllFilters ? 'Hide empty' : `Show all (${FILTER_ORDER.length})`}
                              </button>
                            )}
                          </div>

                          {visibleFilters.length > 0 ? (
                            <div className="grid grid-cols-2 gap-1.5">
                              {visibleFilters.map((cls) => {
                                const cnt = classificationCounts[cls] ?? 0;
                                const meta = CLASSIFICATION_META[cls];
                                const active = moveFilter === cls;
                                return (
                                  <button
                                    key={cls}
                                    type="button"
                                    onClick={() => setMoveFilter((prev) => (prev === cls ? 'all' : cls))}
                                    className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors border ${
                                      active
                                        ? 'border-emerald-500 bg-emerald-500/15 text-slate-900 dark:text-white'
                                        : 'border-slate-200/80 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                                    } ${cnt === 0 ? 'opacity-45' : ''}`}
                                  >
                                    <span className="inline-flex items-center gap-1.5 min-w-0">
                                      <ClassificationBadge classification={cls} size="sm" />
                                      <span className="truncate">{meta.label}</span>
                                    </span>
                                    <span className="font-mono text-xs font-semibold tabular-nums shrink-0">
                                      {cnt}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          ) : (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              Run full game review to filter by Brilliant, Blunders, and more.
                            </p>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                )}

                <div ref={movesScrollRef} className="flex-1 overflow-y-auto thin-scroll p-3">
                  {moves.length === 0 ? (
                    <div className="h-32 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
                      No moves played yet.
                    </div>
                  ) : !isLivePlay && filteredMoves.length === 0 ? (
                    <div className="h-32 flex flex-col items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>No {moveFilter} moves found in this game.</span>
                      {!summary && (
                        <button
                          type="button"
                          onClick={runFullGameReview}
                          className="text-emerald-600 dark:text-emerald-400 font-medium hover:underline"
                        >
                          Run full game review
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                      {(isLivePlay ? moves : filteredMoves).map((m) => (
                        <button
                          key={m.ply}
                          data-ply={m.ply}
                          type="button"
                          onClick={() => {
                            navigateToPly(m.ply);
                            if (!isLivePlay) setRightTab('analysis');
                          }}
                          className={`w-full text-left px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 transition-colors ${
                            currentPly === m.ply
                              ? 'bg-emerald-500/15 text-slate-900 dark:text-white'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono text-[11px] tabular-nums text-slate-400 w-7 shrink-0">
                              {Math.ceil(m.ply / 2)}
                              {m.color === 'w' ? '.' : '…'}
                            </span>
                            <span className="font-mono text-sm font-semibold w-14 shrink-0">{m.san}</span>
                            {!isLivePlay && m.classification && (
                              <ClassificationBadge classification={m.classification} showLabel size="xs" />
                            )}
                            {!isLivePlay && m.tacticalTags && m.tacticalTags.length > 0 && (
                              <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400 truncate">
                                · {m.tacticalTags.join(', ')}
                              </span>
                            )}
                          </div>
                          {!isLivePlay && (
                            <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                              {m.evalAfter ? formatEval(m.evalAfter) : ''}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: MULTI-PV ENGINE LINES (hidden during active Play!) */}
            {rightTab === 'lines' && (
              <div className="h-full overflow-y-auto thin-scroll p-4 space-y-4">
                {isLivePlay ? (
                  <div className="p-6 text-center space-y-3 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                    <div className="text-sm font-semibold">Lines hidden during play</div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Finish your game or switch to Analyze mode to explore Stockfish’s top lines and explanations.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('analyze');
                        setGameStarted(false);
                      }}
                      className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
                    >
                      Switch to Analyze
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold">{engineStatus.name}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {engineStatus.state === 'analyzing'
                            ? `Calculating depth ${engineStatus.depth ?? '…'}`
                            : engineLines[0]?.depth
                            ? `Depth ${engineLines[0].depth}`
                            : 'Paused — click analyze'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setSettings((s) => ({...s, multiPv: n}))}
                            className={`w-7 h-7 rounded-md text-xs font-mono font-semibold transition-colors ${
                              settings.multiPv === n
                                ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-sm'
                                : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                            }`}
                            title={`Show top ${n} line${n === 1 ? '' : 's'}`}
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                    </div>

                    {engineLines.length === 0 ? (
                      <div className="p-6 text-center space-y-3 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Turn on analysis to view the top {settings.multiPv} engine continuations with plain-English explanations.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setMode('analyze');
                            setGameStarted(false);
                            sharedEngine.analyzePosition(currentFen, settings, (lines) => setEngineLines(lines));
                          }}
                          className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
                        >
                          Analyze position
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {engineLines.map((line) => {
                          const narrative = explainPvLine(currentFen, line.pvUci, line.score, 4);
                          return (
                            <div
                              key={line.multipv}
                              className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono text-xs font-bold tabular-nums px-1.5 py-0.5 rounded bg-slate-900 text-white dark:bg-white dark:text-slate-900">
                                    {formatEval(line.score)}
                                  </span>
                                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                    Line {line.multipv} · d{line.depth}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const first = line.pvUci[0];
                                    if (first && first.length >= 4) {
                                      setMode('analyze');
                                      setGameStarted(false);
                                      makeBoardMove(
                                        first.slice(0, 2) as Square,
                                        first.slice(2, 4) as Square,
                                        first.length > 4 ? (first[4] as PieceSymbol) : undefined
                                      );
                                    }
                                  }}
                                  className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap"
                                >
                                  Play move
                                </button>
                              </div>

                              <div className="font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200 break-words">
                                {line.pvSan.slice(0, 10).join(' ')}
                              </div>

                              <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                                {narrative.paragraph}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* TAB 4: GAMES & IMPORT */}
            {rightTab === 'games' && (
              <GamesTab
                savedGames={savedGames}
                hasPartialGame={false}
                partialLabel=""
                isOnline={isOnline}
                showLiveTournaments={settings.showLiveTournaments}
                onToggleLiveTournaments={(enabled) =>
                  setSettings((prev) => ({...prev, showLiveTournaments: enabled}))
                }
                followedPlayers={followedPlayers}
                onToggleFollow={handleToggleFollow}
                onUpdatePlayerHandles={handleUpdatePlayerHandles}
                onWatchLiveBoard={handleWatchLiveBoard}
                onResumePartial={() => {
                  setRightTab('analysis');
                  setMode('play');
                }}
                onLoadGame={handleLoadGame}
                onDeleteGame={(id) => {
                  setSavedGames((prev) => {
                    const next = prev.filter((g) => g.id !== id);
                    saveGamesList(next);
                    return next;
                  });
                }}
                onImportGame={handleImportGame}
                onLoadFen={handleLoadFen}
                onExportCurrentPgn={handleExportCurrentPgn}
              />
            )}

            {/* TAB 5: PUZZLES STREAK */}
            {rightTab === 'puzzles' && (
              <PuzzlesTab
                puzzle={activePuzzle}
                status={puzzleStatus}
                stats={puzzleStats}
                loadingDaily={loadingDaily}
                isOnline={isOnline}
                totalPuzzleCount={puzzleList.length}
                cachedOnlineCount={puzzleList.filter((p) => p.source !== 'curated').length}
                hintLevel={puzzleHintLevel}
                hintText={puzzleHintText}
                autoExplanation={puzzleAutoExplanation}
                currentStepNumber={currentPuzzlePlayerStep}
                totalSteps={totalPuzzlePlayerMoves}
                onHint={() => setPuzzleHintLevel((lvl) => (lvl < 2 ? ((lvl + 1) as 0 | 1 | 2) : 2))}
                onRetry={() => loadPuzzleIntoBoard(activePuzzle)}
                onNext={() => {
                  const next = (puzzleIdx + 1) % puzzleList.length;
                  setPuzzleIdx(next);
                  loadPuzzleIntoBoard(puzzleList[next]);
                }}
                onPullLatestPuzzles={() => handlePullLatestData(true)}
                onShowSolution={() => setPuzzleStatus('solved')}
                solutionSanPreview={puzzleSolutionSan}
                turnColor={currentTurn}
              />
            )}
            {/* TAB 6: PRACTICE (OPENINGS, ENDGAMES & BOARD SETUP) */}
            {rightTab === 'practice' && (
              <PracticeTab
                subTab={practiceSubTab}
                onSubTabChange={handlePracticeSubTabChange}
                defaultOpponentElo={effectiveEngineElo}
                isStartPosition={startFen === START_FEN}
                moves={moves}
                currentPly={currentPly}
                selectedOpening={selectedOpening}
                selectedEndgame={selectedEndgame}
                onSelectOpening={handleSelectOpening}
                onSelectEndgame={handleSelectEndgame}
                onSelectPly={navigateToPly}
                onPlayExplorerSan={playPracticeExplorerSan}
                onResetPracticeBoard={resetPracticeBoard}
                onPlayCurrentPosition={(side, eloOverride, isRated) =>
                  startPlayFromPosition({
                    side,
                    engineEloOverride: eloOverride,
                    isRated: Boolean(isRated),
                  })
                }
                onAnalyzeCurrentPosition={() => {
                  setMode('analyze');
                  setGameStarted(false);
                  setRightTab('analysis');
                }}
                onOpenBoardEditor={openBoardEditor}
              />
            )}
          </div>
        </aside>
      </main>
      )}

      {/* Settings Modal */}
      <SettingsModal
        open={settingsOpen}
        settings={settings}
        playerRating={playerRating}
        isOnline={isOnline}
        syncingData={loadingDaily}
        lastSyncAt={lastSyncAt}
        cachedPuzzlesCount={puzzleList.filter((p) => p.source !== 'curated').length}
        onSyncLatestData={() => handlePullLatestData(false)}
        onChange={setSettings}
        onResetRating={() => {
          setPlayerRating(DEFAULT_PLAYER_RATING);
          savePlayerRating(DEFAULT_PLAYER_RATING);
          setLastRatingChange(null);
          showToast('Rating reset to 700?');
        }}
        onExportProfile={() => {
          const backup = exportProfileBackup();
          const blob = new Blob([JSON.stringify(backup, null, 2)], {type: 'application/json;charset=utf-8'});
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `shatranj-profile-${new Date().toISOString().slice(0, 10)}.json`;
          a.click();
          URL.revokeObjectURL(url);
          showToast('Profile backup downloaded');
        }}
        onImportProfile={(file) => {
          const reader = new FileReader();
          reader.onload = () => {
            const res = importProfileBackup(String(reader.result ?? ''));
            if (!res.ok) {
              showToast(res.error);
              return;
            }
            setSettings(res.backup.settings);
            setPlayerRating(res.backup.rating);
            setSavedGames(res.backup.games);
            setPuzzleStats(res.backup.puzzleStats);
            setFollowedPlayers(res.backup.followedPlayers ?? loadFollowedPlayers());
            setLastRatingChange(null);
            const followedCount = (res.backup.followedPlayers ?? []).length;
            showToast(
              `Imported ${res.backup.settings.playerName || 'profile'} (${res.backup.games.length} games, ${followedCount} followed)`
            );
          };
          reader.onerror = () => showToast('Could not read backup file.');
          reader.readAsText(file);
        }}
        onClose={() => setSettingsOpen(false)}
      />

      {/* Quiet Toast Feedback */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-900 text-xs font-medium shadow-lg whitespace-nowrap"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
