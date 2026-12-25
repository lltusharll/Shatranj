import React, {useEffect, useState} from 'react';
import {ChevronRight, CloudDownload, Flame, Lightbulb, Loader2, RefreshCw, Sparkles, Trophy, WifiOff} from 'lucide-react';
import {PuzzleStats} from '../chess/storage';
import {PuzzleItem} from '../chess/types';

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
}) => {
  const [hintUnlocked, setHintUnlocked] = useState(false);
  const friendlyTitle =
    puzzle.source === 'lichess'
      ? `Lichess Daily (${puzzle.rating})`
      : puzzle.source === 'chesscom'
      ? puzzle.title
      : puzzle.title;

  useEffect(() => {
    setHintUnlocked(false);
  }, [puzzle.id]);

  const handleNextClick = () => {
    setHintUnlocked(false);
    onNext();
  };

  return (
    <div className={embedded ? 'space-y-4' : 'h-full overflow-y-auto thin-scroll p-4 space-y-4'}>
      {/* Streak Metrics Strip + Top Quick Controls (Retry / Next >) */}
      <div
        className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800"
        style={embedded ? {borderColor: 'var(--v3-border-subtle)'} : undefined}
      >
        <div className="flex items-center gap-4 min-w-0">
          <div>
            <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
              <Flame className="w-3 h-3 text-amber-500" />
              Streak
            </div>
            <div className="font-display text-xl font-bold tabular-nums leading-tight">{stats.streak}</div>
          </div>
          <div>
            <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
              <Trophy className="w-3 h-3" style={{color: 'var(--v3-primary, #10b981)'}} />
              Best
            </div>
            <div className="font-display text-xl font-bold tabular-nums leading-tight">{stats.bestStreak}</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Elo</div>
            <div className="font-display text-xl font-bold tabular-nums leading-tight">{puzzle.rating}</div>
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

      {/* Puzzle Header & Friendly Goal */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold">{friendlyTitle}</h3>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
            {totalSteps > 1 ? `Move ${currentStepNumber} of ${totalSteps}` : 'One strong move'}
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
          {turnColor === 'w' ? 'White to play.' : 'Black to play.'} Take your time — look for checks, captures, forks, or undefended pieces.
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

      {/* Hint Card (hidden completely by default until user asks for one!) */}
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

      {/* Bottom controls + Offline-cached Pull Latest Puzzles CTA */}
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
      </div>
    </div>
  );
};
