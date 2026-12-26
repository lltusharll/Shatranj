import React, {useEffect, useState} from 'react';
import {
  ChevronRight,
  CloudDownload,
  Flame,
  Lightbulb,
  Loader2,
  RefreshCw,
  Repeat,
  Sparkles,
  Target,
  Timer,
  Trophy,
  WifiOff,
} from 'lucide-react';
import {WoodpeckerState} from '../chess/drillsStorage';
import {PuzzleStats} from '../chess/storage';
import {PuzzleItem} from '../chess/types';

export type PuzzleThemeFilter =
  | 'all'
  | 'mateIn1'
  | 'mateIn2'
  | 'backRankMate'
  | 'fork'
  | 'pin'
  | 'endgame';

const THEME_OPTIONS: Array<{id: PuzzleThemeFilter; label: string}> = [
  {id: 'all', label: 'All'},
  {id: 'mateIn1', label: 'Mate in 1'},
  {id: 'mateIn2', label: 'Mate in 2'},
  {id: 'backRankMate', label: 'Back-Rank'},
  {id: 'fork', label: 'Fork'},
  {id: 'pin', label: 'Pin'},
  {id: 'endgame', label: 'Endgame'},
];

interface PuzzlesTabProps {
  puzzle: PuzzleItem;
  status: 'playing' | 'solved' | 'wrong';
  stats: PuzzleStats;
  loadingDaily: boolean;
  isOnline: boolean;
  totalPuzzleCount: number;
  cachedOnlineCount: number;
  hintLevel: 0 | 1 | 2;
  hintText?: string;
  autoExplanation?: string;
  currentStepNumber: number;
  totalSteps: number;
  onHint: () => void;
  onNext: () => void;
  onRetry: () => void;
  onPullLatestPuzzles: () => void;
  onShowSolution: () => void;
  solutionSanPreview?: string[];
  turnColor: 'w' | 'b';
  embedded?: boolean;
  // Adaptive puzzle rating + theme filter + Personal Blunder Trainer + Woodpecker Method
  puzzleMode?: 'tactics' | 'mistakes' | 'woodpecker';
  onPuzzleModeChange?: (mode: 'tactics' | 'mistakes' | 'woodpecker') => void;
  mistakeCount?: number;
  themeFilter?: PuzzleThemeFilter;
  onThemeFilterChange?: (theme: PuzzleThemeFilter) => void;
  woodpeckerState?: WoodpeckerState | null;
  woodpeckerElapsedMs?: number;
  onStartWoodpecker?: (setSize: number) => void;
  onNextWoodpeckerCycle?: () => void;
}

export const PuzzlesTab: React.FC<PuzzlesTabProps> = ({
  puzzle,
  status,
  stats,
  loadingDaily,
  isOnline,
  totalPuzzleCount,
  cachedOnlineCount,
  hintLevel,
  hintText,
  autoExplanation,
  currentStepNumber,
  totalSteps,
  onHint,
  onNext,
  onRetry,
  onPullLatestPuzzles,
  onShowSolution,
  solutionSanPreview,
  turnColor,
  embedded = false,
  puzzleMode = 'tactics',
  onPuzzleModeChange,
  mistakeCount = 0,
  themeFilter = 'all',
  onThemeFilterChange,
  woodpeckerState = null,
  woodpeckerElapsedMs = 0,
  onStartWoodpecker,
  onNextWoodpeckerCycle,
}) => {
  const [hintUnlocked, setHintUnlocked] = useState(false);
  const friendlyTitle =
    puzzle.source === 'lichess'
      ? `Lichess Daily (${puzzle.rating})`
      : puzzle.title;

  useEffect(() => {
    setHintUnlocked(false);
  }, [puzzle.id]);

  const handleNextClick = () => {
    setHintUnlocked(false);
    onNext();
  };

  const myPuzzleRating = Math.round(stats.rating ?? 1200);
  const myPuzzleProv = (stats.rd ?? 350) > 110;
  const lastDelta = stats.lastDelta;

  return (
    <div className={embedded ? 'space-y-3.5' : 'h-full overflow-y-auto thin-scroll p-4 space-y-4'}>
      {/* Mode switcher: Tactics vs My Mistakes vs Woodpecker */}
      {onPuzzleModeChange && (
        <div
          className="grid grid-cols-3 gap-1 p-1 rounded-2xl"
          style={embedded ? {backgroundColor: 'var(--v3-surface-subtle)'} : undefined}
        >
          <button
            type="button"
            onClick={() => onPuzzleModeChange('tactics')}
            className="min-h-[34px] px-1 rounded-xl text-[11px] font-semibold transition-colors truncate"
            style={
              puzzleMode === 'tactics'
                ? {backgroundColor: 'var(--v3-primary, #059669)', color: 'var(--v3-primary-ink, #fff)'}
                : {color: 'var(--v3-muted, #64748b)'}
            }
          >
            Tactics
          </button>
          <button
            type="button"
            onClick={() => onPuzzleModeChange('mistakes')}
            className="min-h-[34px] px-1 rounded-xl text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors truncate"
            style={
              puzzleMode === 'mistakes'
                ? {backgroundColor: 'var(--v3-primary, #059669)', color: 'var(--v3-primary-ink, #fff)'}
                : {color: 'var(--v3-muted, #64748b)'}
            }
          >
            <Target className="w-3 h-3 shrink-0" />
            <span>Mistakes ({mistakeCount})</span>
          </button>
          <button
            type="button"
            onClick={() => onPuzzleModeChange('woodpecker')}
            className="min-h-[34px] px-1 rounded-xl text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors truncate"
            style={
              puzzleMode === 'woodpecker'
                ? {backgroundColor: 'var(--v3-primary, #059669)', color: 'var(--v3-primary-ink, #fff)'}
                : {color: 'var(--v3-muted, #64748b)'}
            }
          >
            <Repeat className="w-3 h-3 shrink-0" />
            <span>Woodpecker</span>
          </button>
        </div>
      )}

      {/* Woodpecker Cycle banner */}
      {puzzleMode === 'woodpecker' && (
        <div
          className="p-2.5 rounded-2xl space-y-2 border text-xs"
          style={{
            backgroundColor: 'var(--v3-surface-subtle, rgba(100,116,139,0.08))',
            borderColor: 'var(--v3-border-subtle, rgba(148,163,184,0.2))',
          }}
        >
          {!woodpeckerState ? (
            <div className="space-y-2">
              <div className="text-[11px] leading-snug" style={{color: 'var(--v3-muted, #64748b)'}}>
                Repeat the same puzzle set across faster cycles to lock patterns into muscle memory.
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onStartWoodpecker?.(8)}
                  className="min-h-[34px] rounded-xl text-xs font-semibold v3-primary-btn"
                >
                  Start 8-Puzzle Set
                </button>
                <button
                  type="button"
                  onClick={() => onStartWoodpecker?.(16)}
                  className="min-h-[34px] rounded-xl text-xs font-semibold bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900"
                >
                  Start 16-Puzzle Set
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold inline-flex items-center gap-1">
                  <Repeat className="w-3.5 h-3.5 text-emerald-500" />
                  Cycle #{woodpeckerState.cycle} · {Math.min(woodpeckerState.currentIndex + 1, woodpeckerState.puzzleIds.length)}/{woodpeckerState.puzzleIds.length}
                </span>
                <span className="font-mono font-bold tabular-nums inline-flex items-center gap-1">
                  <Timer className="w-3.5 h-3.5 text-amber-500" />
                  {Math.floor(woodpeckerElapsedMs / 60000)}:
                  {String(Math.floor((woodpeckerElapsedMs % 60000) / 1000)).padStart(2, '0')}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px]" style={{color: 'var(--v3-muted, #64748b)'}}>
                <span>
                  ✓ {woodpeckerState.solvedCount} · ✗ {woodpeckerState.wrongCount}
                </span>
                {woodpeckerState.bestCycleMs != null && (
                  <span className="font-mono">
                    Best: {Math.floor(woodpeckerState.bestCycleMs / 60000)}:
                    {String(Math.floor((woodpeckerState.bestCycleMs % 60000) / 1000)).padStart(2, '0')}
                  </span>
                )}
              </div>
              {woodpeckerState.currentIndex >= woodpeckerState.puzzleIds.length && (
                <button
                  type="button"
                  onClick={() => onNextWoodpeckerCycle?.()}
                  className="w-full min-h-[34px] rounded-xl text-xs font-semibold v3-primary-btn"
                >
                  Cycle complete! Start Cycle #{woodpeckerState.cycle + 1}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Theme filter chips (when in Tactics mode) */}
      {puzzleMode === 'tactics' && onThemeFilterChange && (
        <div className="flex items-center gap-1.5 overflow-x-auto thin-scroll pb-0.5">
          {THEME_OPTIONS.map((t) => {
            const active = themeFilter === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onThemeFilterChange(t.id)}
                className="min-h-[28px] px-2.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors"
                style={
                  active
                    ? {backgroundColor: 'var(--v3-primary-soft, rgba(16,185,129,0.14))', color: 'var(--v3-primary, #059669)', border: '1px solid var(--v3-primary-border, rgba(16,185,129,0.3))'}
                    : {backgroundColor: 'var(--v3-surface-subtle, rgba(100,116,139,0.08))', color: 'var(--v3-muted, #64748b)'}
                }
              >
                {t.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Metrics Strip (Adaptive Glicko-2 Puzzle Rating + Streak + Best) */}
      <div
        className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800"
        style={embedded ? {borderColor: 'var(--v3-border-subtle)'} : undefined}
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Your Rating</div>
            <div className="font-display text-lg font-bold tabular-nums leading-tight flex items-baseline gap-1">
              <span>
                {myPuzzleRating}
                {myPuzzleProv ? '?' : ''}
              </span>
              {typeof lastDelta === 'number' && lastDelta !== 0 && (
                <span
                  className={`text-[10px] font-mono font-semibold ${
                    lastDelta > 0 ? 'text-emerald-500' : 'text-rose-500'
                  }`}
                >
                  {lastDelta > 0 ? `+${lastDelta}` : lastDelta}
                </span>
              )}
            </div>
          </div>
          <div>
            <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
              <Flame className="w-3 h-3 text-amber-500" />
              Streak
            </div>
            <div className="font-display text-lg font-bold tabular-nums leading-tight">{stats.streak}</div>
          </div>
          <div>
            <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
              <Trophy className="w-3 h-3" style={{color: 'var(--v3-primary, #10b981)'}} />
              Best
            </div>
            <div className="font-display text-lg font-bold tabular-nums leading-tight">{stats.bestStreak}</div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setHintUnlocked(false);
              onRetry();
            }}
            title="Restart puzzle"
            aria-label="Restart puzzle"
            className="min-h-[38px] w-10 flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            style={
              embedded
                ? {backgroundColor: 'var(--v3-surface-subtle)', borderColor: 'var(--v3-border-subtle)'}
                : undefined
            }
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleNextClick}
            title="Next puzzle"
            aria-label="Next puzzle"
            className="min-h-[38px] w-12 flex items-center justify-center rounded-xl transition-opacity hover:opacity-90"
            style={{
              backgroundColor: 'var(--v3-primary, #059669)',
              color: 'var(--v3-primary-ink, #ffffff)',
            }}
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Empty state if user selects My Mistakes before reviewing games */}
      {puzzleMode === 'mistakes' && mistakeCount === 0 ? (
        <div className="py-8 text-center space-y-2">
          <Target className="w-8 h-8 mx-auto opacity-35" />
          <div className="text-xs font-semibold">No personal mistakes saved yet</div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-xs mx-auto leading-relaxed">
            Run a Stockfish <b>Game Review</b> on any saved game in the Analyze tab — your blunders and mistakes will automatically appear here as interactive retry puzzles.
          </p>
        </div>
      ) : (
        <>
          {/* Puzzle Header & Friendly Goal */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold truncate">{friendlyTitle}</h3>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap font-mono">
                {puzzleMode === 'mistakes' ? 'Blunder' : `Elo ${puzzle.rating}`}
              </span>
            </div>

            {totalSteps > 1 && (
              <div className="flex gap-1.5">
                {Array.from({length: totalSteps}).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-1.5 flex-1 rounded-full transition-colors bg-slate-200 dark:bg-slate-800"
                    style={
                      status === 'solved' || idx < currentStepNumber - 1
                        ? {backgroundColor: 'var(--v3-primary, #10b981)'}
                        : idx === currentStepNumber - 1
                        ? {backgroundColor: 'var(--v3-primary-soft, rgba(16,185,129,0.35))'}
                        : undefined
                    }
                  />
                ))}
              </div>
            )}

            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {puzzleMode === 'mistakes'
                ? `${turnColor === 'w' ? 'White' : 'Black'} to play. Find the stronger move you missed in your game.`
                : `${turnColor === 'w' ? 'White' : 'Black'} to play. Look for checks, captures, forks, or undefended pieces.`}
            </p>

            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 flex-wrap">
              {puzzle.themes.slice(0, 3).map((t, i) => (
                <React.Fragment key={t}>
                  {i > 0 && <span aria-hidden="true">·</span>}
                  <span>{t.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())}</span>
                </React.Fragment>
              ))}
            </div>
          </div>

          {/* Hint Card */}
          {(hintUnlocked || hintLevel > 0) && status === 'playing' && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                  {hintLevel === 0 ? 'Hint ready' : hintLevel === 1 ? 'Gentle nudge' : 'Move shown'}
                </span>
                {hintLevel < 2 && (
                  <button
                    type="button"
                    onClick={onHint}
                    className="text-[11px] font-medium text-amber-700 dark:text-amber-300 underline underline-offset-2"
                  >
                    {hintLevel === 0 ? 'Reveal piece' : 'Show arrow'}
                  </button>
                )}
              </div>
              {hintLevel > 0 && (
                <p className="text-xs text-amber-900/90 dark:text-amber-100/90 leading-relaxed">
                  {hintText || 'Follow the highlighted arrow on the board.'}
                </p>
              )}
            </div>
          )}

          {/* Solved Card */}
          {status === 'solved' && (
            <div
              className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2.5"
              style={
                embedded
                  ? {
                      backgroundColor: 'var(--v3-primary-soft)',
                      borderColor: 'var(--v3-primary-border)',
                    }
                  : undefined
              }
            >
              <div
                className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
                style={embedded ? {color: 'var(--v3-primary)'} : undefined}
              >
                <Sparkles className="w-3.5 h-3.5" />
                {stats.streak >= 3 ? `Awesome — ${stats.streak} in a row!` : 'Well spotted! You nailed it.'}
              </div>
              <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                {autoExplanation || puzzle.explanation}
              </p>
              {solutionSanPreview && solutionSanPreview.length > 0 && (
                <div
                  className="font-mono text-[11px] text-slate-600 dark:text-slate-400 pt-1 border-t border-emerald-500/20"
                  style={embedded ? {borderColor: 'var(--v3-primary-border)'} : undefined}
                >
                  Winning line: {solutionSanPreview.join(' ')}
                </div>
              )}
            </div>
          )}

          {/* Wrong Move Card */}
          {status === 'wrong' && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25 space-y-2.5">
              <div className="text-xs font-semibold text-rose-700 dark:text-rose-300">Good try — take another look</div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Look for forcing moves first: checks, captures, or attacks that hit two pieces at once.
              </p>
              <button
                type="button"
                onClick={() => {
                  setHintUnlocked(false);
                  onRetry();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium hover:opacity-90 transition-opacity"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Try again
              </button>
            </div>
          )}

          {/* Bottom controls */}
          <div
            className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800"
            style={embedded ? {borderColor: 'var(--v3-border-subtle)'} : undefined}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                {status === 'playing' && !hintUnlocked && hintLevel === 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setHintUnlocked(true);
                      onHint();
                    }}
                    className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-amber-600 dark:hover:text-amber-400 transition-colors"
                  >
                    <Lightbulb className="w-3.5 h-3.5" />
                    Need a hint?
                  </button>
                )}
                <button
                  type="button"
                  onClick={onShowSolution}
                  className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white underline underline-offset-4 transition-colors"
                >
                  Explanation
                </button>
              </div>

              <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                {totalPuzzleCount} offline{cachedOnlineCount > 0 ? ` · ${cachedOnlineCount} synced` : ''}
              </span>
            </div>

            {puzzleMode === 'tactics' && (
              <button
                type="button"
                onClick={() => {
                  setHintUnlocked(false);
                  onPullLatestPuzzles();
                }}
                disabled={loadingDaily || !isOnline}
                className="w-full inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 hover:opacity-90 disabled:opacity-55 text-xs font-medium text-slate-700 dark:text-slate-200 transition-opacity"
                style={
                  embedded
                    ? {
                        backgroundColor: 'var(--v3-surface-subtle)',
                        borderColor: 'var(--v3-border-subtle)',
                        color: 'var(--v3-text)',
                      }
                    : undefined
                }
              >
                {loadingDaily ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" style={{color: 'var(--v3-primary, #10b981)'}} />
                    <span>Pulling latest puzzles…</span>
                  </>
                ) : !isOnline ? (
                  <>
                    <WifiOff className="w-3.5 h-3.5 opacity-60" />
                    <span>Offline ({totalPuzzleCount} puzzles ready)</span>
                  </>
                ) : (
                  <>
                    <CloudDownload className="w-3.5 h-3.5" style={{color: 'var(--v3-primary, #059669)'}} />
                    <span>Pull Latest Puzzles (Lichess &amp; Chess.com)</span>
                  </>
                )}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
};
