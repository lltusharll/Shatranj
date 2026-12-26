import React, {useEffect, useRef, useState} from 'react';
import {Square} from 'chess.js';
import {BookOpen, ChevronDown, ChevronRight, ChevronUp, Eye, Flame, Play, RotateCcw, Timer} from 'lucide-react';
import {
  BLINDFOLD_TECHNIQUES,
  BlindfoldDrill,
  FlashRecallDrill,
  generateFlashRecallDrill,
  generateVisualizationDrill,
  QUIZ_DRILL_LABELS,
  QuizDrillKind,
  randomSquare,
} from '../chess/blindfold';
import {playChessSound} from '../chess/sound';
import {
  BlindfoldSessionEntry,
  BlindfoldStats,
  DEFAULT_BLINDFOLD_STATS,
  loadBlindfoldStats,
  saveBlindfoldStats,
} from '../chess/storage';
import {BoardThemeId, Color, PieceSymbol, resolveBoardTheme} from '../chess/types';
import {useIsDarkMode} from '../chess/useIsDarkMode';
import {ChessPiece} from './ChessPieces';

interface BlindfoldDrillsProps {
  soundEnabled: boolean;
  boardTheme?: BoardThemeId;
  onStatsChange?: () => void;
}

type DrillMode = 'rush' | 'memory' | 'quiz' | 'techniques';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];
const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

export const BlindfoldDrills: React.FC<BlindfoldDrillsProps> = ({soundEnabled, boardTheme = 'slate', onStatsChange}) => {
  const [mode, setMode] = useState<DrillMode>('rush');
  const [orientation, setOrientation] = useState<Color>('w');
  const [hideCoords, setHideCoords] = useState<boolean>(false);
  const [stats, setStats] = useState<BlindfoldStats>(() => loadBlindfoldStats());
  const [showHistory, setShowHistory] = useState<boolean>(false);

  // 1. Timed Coordinate Rush state (click the named square before time runs out!)
  const [rushDuration, setRushDuration] = useState<15 | 30 | 60>(30);
  const [rushActive, setRushActive] = useState<boolean>(false);
  const [rushTimeLeft, setRushTimeLeft] = useState<number>(30);
  const [rushTarget, setRushTarget] = useState<Square>(() => randomSquare());
  const [rushScore, setRushScore] = useState<number>(0);
  const [rushMisses, setRushMisses] = useState<number>(0);
  const [rushFlash, setRushFlash] = useState<{sq: Square; ok: boolean} | null>(null);
  const [rushFinished, setRushFinished] = useState<boolean>(false);
  const flashTimerRef = useRef<number | null>(null);

  // 2. Memory Flash Recall state (peek pieces briefly -> board clears -> click where target was)
  const [flashSeconds, setFlashSeconds] = useState<2 | 3 | 5>(3);
  const [flashDrill, setFlashDrill] = useState<FlashRecallDrill>(() => generateFlashRecallDrill(5));
  const [flashPhase, setFlashPhase] = useState<'ready' | 'showing' | 'recall' | 'result'>('ready');
  const [flashGuess, setFlashGuess] = useState<Square | null>(null);

  // 3. Quiz Drills (7 visualization drill types)
  const [quizKind, setQuizKind] = useState<QuizDrillKind | 'mixed'>('mixed');
  const [quiz, setQuiz] = useState<BlindfoldDrill>(() => generateVisualizationDrill());
  const [quizChoice, setQuizChoice] = useState<string | null>(null);

  // Persist stats whenever updated
  useEffect(() => {
    saveBlindfoldStats(stats);
    onStatsChange?.();
  }, [stats, onStatsChange]);

  const appendSession = (prev: BlindfoldStats, entry: Omit<BlindfoldSessionEntry, 'date'>) => [
    {date: new Date().toISOString().slice(0, 10), ...entry},
    ...prev.recentSessions,
  ].slice(0, 15);

  // Countdown timer for Timed Coordinate Rush
  useEffect(() => {
    if (!rushActive) return;
    if (rushTimeLeft <= 0) {
      setRushActive(false);
      setRushFinished(true);
      const attempts = rushScore + rushMisses;
      const acc = attempts > 0 ? Math.round((rushScore / attempts) * 100) : 100;
      setStats((prev) => ({
        ...prev,
        coordRush: {
          games: prev.coordRush.games + 1,
          bestScore: Math.max(prev.coordRush.bestScore, rushScore),
          totalCorrect: prev.coordRush.totalCorrect + rushScore,
          totalAttempts: prev.coordRush.totalAttempts + attempts,
        },
        recentSessions: appendSession(prev, {
          kind: 'rush',
          label: `Coord Rush (${rushDuration}s)`,
          scoreText: `${rushScore} · ${acc}%`,
        }),
      }));
      return;
    }
    const id = window.setTimeout(() => setRushTimeLeft((t) => t - 1), 1000);
    return () => window.clearTimeout(id);
  }, [rushActive, rushDuration, rushMisses, rushScore, rushTimeLeft]);

  // Memory flash timer
  useEffect(() => {
    if (flashPhase !== 'showing') return;
    const id = window.setTimeout(() => setFlashPhase('recall'), flashSeconds * 1000);
    return () => window.clearTimeout(id);
  }, [flashPhase, flashSeconds]);

  const startRush = () => {
    setRushScore(0);
    setRushMisses(0);
    setRushFinished(false);
    setRushTimeLeft(rushDuration);
    setRushTarget(randomSquare());
    setRushFlash(null);
    setRushActive(true);
  };

  const handleRushSquareClick = (sq: Square) => {
    if (!rushActive) return;
    const ok = sq === rushTarget;
    setRushFlash({sq, ok});
    if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => setRushFlash(null), 260);

    if (ok) {
      setRushScore((s) => s + 1);
      playChessSound('puzzle-ok', soundEnabled);
      let next = randomSquare();
      while (next === rushTarget) next = randomSquare();
      setRushTarget(next);
    } else {
      setRushMisses((m) => m + 1);
      playChessSound('puzzle-fail', soundEnabled);
    }
  };

  const startMemoryRound = () => {
    const next = generateFlashRecallDrill(5);
    setFlashDrill(next);
    setFlashGuess(null);
    setFlashPhase('showing');
  };

  const handleMemorySquareClick = (sq: Square) => {
    if (flashPhase !== 'recall') return;
    const ok = sq === flashDrill.target.sq;
    setFlashGuess(sq);
    setFlashPhase('result');
    playChessSound(ok ? 'puzzle-ok' : 'puzzle-fail', soundEnabled);

    setStats((prev) => {
      const nextStreak = ok ? prev.memoryFlash.streak + 1 : 0;
      return {
        ...prev,
        memoryFlash: {
          rounds: prev.memoryFlash.rounds + 1,
          correct: prev.memoryFlash.correct + (ok ? 1 : 0),
          streak: nextStreak,
          bestStreak: Math.max(prev.memoryFlash.bestStreak, nextStreak),
        },
        recentSessions: appendSession(prev, {
          kind: 'memory',
          label: `Memory Flash (${flashSeconds}s)`,
          scoreText: ok ? `Hit ${flashDrill.target.sq}` : `Missed ${flashDrill.target.sq}`,
        }),
      };
    });
  };

  const nextQuiz = (kind = quizKind) => {
    setQuizChoice(null);
    setQuiz(generateVisualizationDrill(kind === 'mixed' ? undefined : kind));
  };

  const handleQuizAnswer = (opt: string) => {
    const ok = opt === quiz.answer;
    setQuizChoice(opt);
    playChessSound(ok ? 'puzzle-ok' : 'puzzle-fail', soundEnabled);

    setStats((prev) => {
      const nextStreak = ok ? prev.quizzes.streak + 1 : 0;
      const k = quiz.kind;
      const prevKind = prev.quizzes.byKind[k] ?? {answered: 0, correct: 0};
      const kindLabel = QUIZ_DRILL_LABELS.find((x) => x.id === k)?.label ?? k;
      return {
        ...prev,
        quizzes: {
          answered: prev.quizzes.answered + 1,
          correct: prev.quizzes.correct + (ok ? 1 : 0),
          streak: nextStreak,
          bestStreak: Math.max(prev.quizzes.bestStreak, nextStreak),
          byKind: {
            ...prev.quizzes.byKind,
            [k]: {
              answered: prevKind.answered + 1,
              correct: prevKind.correct + (ok ? 1 : 0),
            },
          },
        },
        recentSessions: appendSession(prev, {
          kind: 'quiz',
          label: kindLabel,
          scoreText: ok ? 'Correct' : `Ans: ${quiz.answer}`,
        }),
      };
    });
  };

  const isDark = useIsDarkMode();
  const orderedFiles = orientation === 'w' ? FILES : [...FILES].reverse();
  const orderedRanks = orientation === 'w' ? RANKS : [...RANKS].reverse();
  const theme = resolveBoardTheme(boardTheme, isDark);

  const renderInteractiveBoard = (
    onSquareClick: (sq: Square) => void,
    options?: {
      pieces?: Array<{sq: Square; type: PieceSymbol; color: Color}>;
      flash?: {sq: Square; ok: boolean} | null;
      highlightCorrect?: Square;
      highlightWrong?: Square;
      clickable?: boolean;
    }
  ) => (
    <div className="w-full max-w-[380px] aspect-square mx-auto rounded-xl overflow-hidden shadow-md ring-1 ring-slate-900/15 dark:ring-white/10 select-none">
      <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
        {orderedRanks.map((rank, rIdx) =>
          orderedFiles.map((file, fIdx) => {
            const sq = (file + rank) as Square;
            const fileIdx = FILES.indexOf(file);
            const rankNum = Number(rank);
            const isLight = (fileIdx + rankNum) % 2 === 0;
            const piece = options?.pieces?.find((p) => p.sq === sq);
            let bg = isLight ? theme.light : theme.dark;
            if (options?.flash && options.flash.sq === sq) {
              bg = options.flash.ok ? '#10b981' : '#ef4444';
            } else if (options?.highlightCorrect === sq) {
              bg = '#10b981';
            } else if (options?.highlightWrong === sq) {
              bg = '#ef4444';
            }

            return (
              <button
                key={sq}
                type="button"
                disabled={!options?.clickable}
                onClick={() => onSquareClick(sq)}
                aria-label={hideCoords ? 'Board square' : sq}
                style={{backgroundColor: bg}}
                className={`relative flex items-center justify-center w-full h-full transition-colors ${
                  options?.clickable ? 'hover:brightness-105 active:brightness-95 cursor-pointer' : 'cursor-default'
                }`}
              >
                {!hideCoords && fIdx === 0 && (
                  <span
                    className="absolute top-[2px] left-[3px] text-[9px] font-semibold leading-none pointer-events-none"
                    style={{color: isLight ? theme.coordLight : theme.coordDark}}
                  >
                    {rank}
                  </span>
                )}
                {!hideCoords && rIdx === 7 && (
                  <span
                    className="absolute bottom-[2px] right-[3px] text-[9px] font-semibold leading-none pointer-events-none"
                    style={{color: isLight ? theme.coordLight : theme.coordDark}}
                  >
                    {file}
                  </span>
                )}
                {piece && (
                  <div className="w-[84%] h-[84%] flex items-center justify-center pointer-events-none">
                    <ChessPiece type={piece.type} color={piece.color} />
                  </div>
                )}
              </button>
            );
          })
        )}
      </div>
    </div>
  );

  const rushAccuracyPct =
    rushScore + rushMisses > 0 ? Math.round((rushScore / (rushScore + rushMisses)) * 100) : 100;
  const memAccuracyPct =
    stats.memoryFlash.rounds > 0
      ? Math.round((stats.memoryFlash.correct / stats.memoryFlash.rounds) * 100)
      : 0;
  const quizAccuracyPct =
    stats.quizzes.answered > 0
      ? Math.round((stats.quizzes.correct / stats.quizzes.answered) * 100)
      : 0;
  const totalDrills = stats.coordRush.games + stats.memoryFlash.rounds + stats.quizzes.answered;

  return (
    <div className="max-w-2xl mx-auto w-full space-y-4">
      {/* Compact Saved Drill Stats Summary + Toggleable High-Level History */}
      <div className="p-3.5 rounded-xl bg-white dark:bg-[#111722] border border-slate-200 dark:border-slate-800 space-y-2.5">
        <div className="grid grid-cols-4 gap-2 text-center">
          <div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Coord Best</div>
            <div className="font-display text-base font-bold tabular-nums">{stats.coordRush.bestScore}</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Memory</div>
            <div className="font-display text-base font-bold tabular-nums">
              {stats.memoryFlash.rounds > 0 ? `${memAccuracyPct}%` : '—'}
            </div>
            <div className="text-[9px] text-slate-400 tabular-nums">Best {stats.memoryFlash.bestStreak}</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Quizzes</div>
            <div className="font-display text-base font-bold tabular-nums">
              {stats.quizzes.answered > 0 ? `${quizAccuracyPct}%` : '—'}
            </div>
            <div className="text-[9px] text-slate-400 tabular-nums">Best {stats.quizzes.bestStreak}</div>
          </div>
          <div className="flex flex-col items-center justify-center">
            <button
              type="button"
              onClick={() => setShowHistory((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
            >
              <span>History ({totalDrills})</span>
              {showHistory ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {showHistory && (
          <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
            {Object.keys(stats.quizzes.byKind).length > 0 && (
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                {Object.entries(stats.quizzes.byKind).map(([kindId, entry]) => {
                  const lbl = QUIZ_DRILL_LABELS.find((x) => x.id === kindId)?.label ?? kindId;
                  const pct = entry.answered > 0 ? Math.round((entry.correct / entry.answered) * 100) : 0;
                  return (
                    <span key={kindId} className="tabular-nums">
                      <span className="font-medium">{lbl}:</span> {entry.correct}/{entry.answered} ({pct}%)
                    </span>
                  );
                })}
              </div>
            )}

            {stats.recentSessions.length === 0 ? (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                No drill activity recorded yet. Complete any drill to track your progress.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-36 overflow-y-auto thin-scroll">
                {stats.recentSessions.map((item, idx) => (
                  <div key={`${item.date}-${idx}`} className="flex items-center justify-between py-1.5 text-[11px]">
                    <span className="text-slate-700 dark:text-slate-200 font-medium">{item.label}</span>
                    <span className="flex items-center gap-2 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      <span>{item.scoreText}</span>
                      <span className="text-[10px]">{item.date}</span>
                    </span>
                  </div>
                ))}
              </div>
            )}

            {totalDrills > 0 && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    try {
                      localStorage.removeItem('shatranj_coord_rush_best_v1');
                    } catch {
                      // ignore
                    }
                    setStats(DEFAULT_BLINDFOLD_STATS);
                  }}
                  className="text-[10px] text-slate-400 hover:text-rose-500 transition-colors"
                >
                  Reset drill stats
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Drill Type Switcher */}
      <div className="flex flex-wrap items-center justify-center gap-1.5 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80">
        {(
          [
            ['rush', 'Timed Coords'],
            ['memory', 'Memory Flash'],
            ['quiz', '7 Mental Quizzes'],
            ['techniques', 'Techniques'],
          ] as Array<[DrillMode, string]>
        ).map(([id, lbl]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setRushActive(false);
              setMode(id);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              mode === id
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {/* 1. TIMED COORDINATE RUSH */}
      {mode === 'rush' && (
        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#111722] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1 font-mono font-semibold tabular-nums">
                <Timer className="w-3.5 h-3.5 text-emerald-500" />
                {rushTimeLeft}s
              </span>
              <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400 font-semibold">
                Score: {rushScore}
              </span>
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Best: {stats.coordRush.bestScore}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {([15, 30, 60] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  disabled={rushActive}
                  onClick={() => {
                    setRushDuration(sec);
                    setRushTimeLeft(sec);
                  }}
                  className={`px-2 py-1 rounded text-[11px] font-mono transition-colors ${
                    rushDuration === sec
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                  }`}
                >
                  {sec}s
                </button>
              ))}
              <button
                type="button"
                onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
                className="px-2 py-1 rounded text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
              >
                {orientation === 'w' ? 'White' : 'Black'}
              </button>
              <button
                type="button"
                onClick={() => setHideCoords((v) => !v)}
                className={`px-2 py-1 rounded text-[11px] font-medium transition-colors ${
                  hideCoords
                    ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {hideCoords ? 'Labels Off' : 'Labels On'}
              </button>
            </div>
          </div>

          <div className="text-center py-1">
            {rushActive ? (
              <div className="space-y-0.5">
                <div className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Tap this square
                </div>
                <div className="font-display text-4xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400">
                  {rushTarget}
                </div>
              </div>
            ) : rushFinished ? (
              <div className="space-y-1.5">
                <div className="font-display text-lg font-bold">
                  {rushScore} correct · {rushAccuracyPct}% accuracy
                </div>
                <button
                  type="button"
                  onClick={startRush}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Play again
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={startRush}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
              >
                <Play className="w-3.5 h-3.5" />
                Start {rushDuration}s Coordinate Rush
              </button>
            )}
          </div>

          {renderInteractiveBoard(handleRushSquareClick, {
            clickable: rushActive,
            flash: rushFlash,
          })}
        </div>
      )}

      {/* 2. MEMORY FLASH RECALL DRILL */}
      {mode === 'memory' && (
        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#111722] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <Flame className="w-3.5 h-3.5 text-amber-500" />
              <span className="tabular-nums">
                Streak: {stats.memoryFlash.streak} (Best {stats.memoryFlash.bestStreak})
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-slate-500">Peek time:</span>
              {([2, 3, 5] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setFlashSeconds(sec)}
                  className={`px-2 py-1 rounded text-[11px] font-mono ${
                    flashSeconds === sec
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>

          <div className="text-center min-h-[44px] flex flex-col items-center justify-center">
            {flashPhase === 'ready' && (
              <button
                type="button"
                onClick={startMemoryRound}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
              >
                <Eye className="w-3.5 h-3.5" />
                Flash {flashDrill.pieces.length} pieces for {flashSeconds}s
              </button>
            )}
            {flashPhase === 'showing' && (
              <p className="text-sm font-semibold text-amber-600 dark:text-amber-400">
                Memorize every piece! Hiding in {flashSeconds}s…
              </p>
            )}
            {flashPhase === 'recall' && (
              <p className="text-sm font-semibold">
                Tap the square where{' '}
                <span className="text-emerald-600 dark:text-emerald-400">
                  {flashDrill.target.color === 'w' ? 'White’s' : 'Black’s'} {PIECE_NAMES[flashDrill.target.type]}
                </span>{' '}
                was!
              </p>
            )}
            {flashPhase === 'result' && (
              <div className="space-y-2">
                <p className={`text-sm font-semibold ${flashGuess === flashDrill.target.sq ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  {flashGuess === flashDrill.target.sq
                    ? `Exact match! It was on ${flashDrill.target.sq}.`
                    : `It was on ${flashDrill.target.sq} (you tapped ${flashGuess}).`}
                </p>
                <button
                  type="button"
                  onClick={startMemoryRound}
                  className="inline-flex items-center gap-1 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                >
                  Next flash <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {renderInteractiveBoard(handleMemorySquareClick, {
            pieces: flashPhase === 'showing' || flashPhase === 'result' ? flashDrill.pieces : [],
            clickable: flashPhase === 'recall',
            highlightCorrect: flashPhase === 'result' ? flashDrill.target.sq : undefined,
            highlightWrong:
              flashPhase === 'result' && flashGuess && flashGuess !== flashDrill.target.sq
                ? flashGuess
                : undefined,
          })}
        </div>
      )}

      {/* 3. SEVEN MENTAL VISUALIZATION QUIZZES */}
      {mode === 'quiz' && (
        <div className="p-5 rounded-2xl bg-white dark:bg-[#111722] border border-slate-200 dark:border-slate-800 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-sm font-semibold shrink-0">
              <Flame className="w-4 h-4 text-amber-500" />
              <span className="tabular-nums">
                {stats.quizzes.streak} (Best {stats.quizzes.bestStreak})
              </span>
            </div>
            <div className="flex items-center gap-1 overflow-x-auto thin-scroll pb-0.5">
              {QUIZ_DRILL_LABELS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setQuizKind(item.id);
                    nextQuiz(item.id);
                  }}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                    quizKind === item.id
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                      : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="py-2 text-center space-y-2.5">
            {quiz.contextText && (
              <div className="font-mono text-sm font-semibold px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-900 text-slate-800 dark:text-slate-200">
                {quiz.contextText}
              </div>
            )}
            <p className="font-display text-lg font-semibold">{quiz.question}</p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {quiz.options.map((opt) => {
              const isCorrect = opt === quiz.answer;
              const picked = quizChoice !== null;
              const cls = !picked
                ? 'bg-slate-100 dark:bg-slate-800 hover:bg-emerald-500/15 hover:border-emerald-500 border-transparent'
                : isCorrect
                ? 'bg-emerald-600 text-white border-emerald-600'
                : quizChoice === opt
                ? 'bg-rose-500 text-white border-rose-500'
                : 'bg-slate-100 dark:bg-slate-800 opacity-50 border-transparent';
              return (
                <button
                  key={opt}
                  type="button"
                  disabled={picked}
                  onClick={() => handleQuizAnswer(opt)}
                  className={`min-h-[50px] rounded-xl border text-sm font-semibold transition-colors ${cls}`}
                >
                  {opt}
                </button>
              );
            })}
          </div>

          {quizChoice && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className={`text-xs font-semibold ${quizChoice === quiz.answer ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                {quizChoice === quiz.answer ? 'Nice visualization!' : `Not quite — the answer is ${quiz.answer}.`}
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">{quiz.explanation}</p>
              <button
                type="button"
                onClick={() => nextQuiz()}
                title="Next drill"
                aria-label="Next drill"
                className="w-full min-h-[40px] flex items-center justify-center rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* 4. BLINDFOLD TECHNIQUES & HABITS */}
      {mode === 'techniques' && (
        <div className="grid sm:grid-cols-2 gap-3">
          {BLINDFOLD_TECHNIQUES.map((t) => (
            <div
              key={t.title}
              className="p-4 rounded-xl bg-white dark:bg-[#111722] border border-slate-200 dark:border-slate-800 space-y-1.5"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                {t.title}
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">{t.tip}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
