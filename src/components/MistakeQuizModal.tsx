import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {Chess, PieceSymbol, Square} from 'chess.js';
import {ArrowRight, CheckCircle2, Eye, HelpCircle, RotateCcw, Sparkles, X} from 'lucide-react';
import {AnalyzedMistakeMoment, MISTAKE_PATTERN_META} from '../chess/mistakeAnalyzer';
import {playChessSound} from '../chess/sound';
import {BoardThemeId} from '../chess/types';
import {ChessBoard} from './ChessBoard';

interface MistakeQuizModalProps {
  open: boolean;
  moments: AnalyzedMistakeMoment[];
  boardTheme: BoardThemeId;
  isDark: boolean;
  soundEnabled: boolean;
  showCoordinates?: boolean;
  showLegalMoves?: boolean;
  autoQueen?: boolean;
  onClose: () => void;
  onComplete?: (score: {solvedFirstTry: number; total: number}) => void;
  onOpenInAnalyze?: (moment: AnalyzedMistakeMoment) => void;
}

type QuizStatus = 'playing' | 'wrong' | 'same-mistake' | 'solved' | 'revealed';

export const MistakeQuizModal: React.FC<MistakeQuizModalProps> = ({
  open,
  moments,
  boardTheme,
  isDark,
  soundEnabled,
  showCoordinates = true,
  showLegalMoves = true,
  autoQueen = false,
  onClose,
  onComplete,
  onOpenInAnalyze,
}) => {
  const queue = useMemo(
    () => moments.filter((m) => Boolean(m.fenBefore && m.bestMoveUci)).slice(0, 10),
    [moments]
  );

  const [index, setIndex] = useState(0);
  const [status, setStatus] = useState<QuizStatus>('playing');
  const [hintShown, setHintShown] = useState(false);
  const [attemptedSan, setAttemptedSan] = useState<string | null>(null);
  const [displayFen, setDisplayFen] = useState<string>('');
  const [lastMove, setLastMove] = useState<{from: string; to: string} | undefined>(undefined);
  const [marker, setMarker] = useState<{
    square: Square;
    status: 'correct' | 'wrong' | 'warning';
    symbol: string;
    title?: string;
  } | null>(null);
  const [solvedFirstTry, setSolvedFirstTry] = useState(0);
  const [hadAttemptMiss, setHadAttemptMiss] = useState(false);
  const [finished, setFinished] = useState(false);
  const [announcement, setAnnouncement] = useState('');

  const current = queue[index];

  useEffect(() => {
    if (!open) return;
    setIndex(0);
    setSolvedFirstTry(0);
    setFinished(false);
  }, [open, queue]);

  useEffect(() => {
    if (!open || !current) return;
    setDisplayFen(current.fenBefore);
    setStatus('playing');
    setHintShown(false);
    setAttemptedSan(null);
    setLastMove(undefined);
    setMarker(null);
    setHadAttemptMiss(false);
    setAnnouncement(
      `Position ${index + 1} of ${queue.length}. ${
        current.color === 'w' ? 'White' : 'Black'
      } to move. Find a better move.`
    );
  }, [open, current, index, queue.length]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const handleMove = useCallback(
    (from: Square, to: Square, promotion?: PieceSymbol): boolean => {
      if (!current || status === 'solved' || status === 'revealed') return false;
      try {
        const chess = new Chess(current.fenBefore);
        const mv = chess.move({from, to, promotion});
        if (!mv) return false;

        const playedUci = `${mv.from}${mv.to}${mv.promotion ?? ''}`.toLowerCase();
        const bestUci = (current.bestMoveUci ?? '').toLowerCase();
        const mistakeUci = (current.uci ?? '').toLowerCase();

        if (bestUci && (playedUci === bestUci || playedUci.slice(0, 4) === bestUci.slice(0, 4))) {
          setDisplayFen(chess.fen());
          setLastMove({from: mv.from, to: mv.to});
          setAttemptedSan(mv.san);
          setMarker({square: mv.to, status: 'correct', symbol: '!', title: 'Best move!'});
          setStatus('solved');
          if (!hadAttemptMiss) {
            setSolvedFirstTry((n) => n + 1);
          }
          playChessSound('puzzle-ok', soundEnabled);
          setAnnouncement(`Correct! ${mv.san} was the best move.`);
          return true;
        }

        if (mistakeUci && playedUci === mistakeUci) {
          setAttemptedSan(mv.san);
          setHadAttemptMiss(true);
          setMarker({
            square: mv.to,
            status: 'wrong',
            symbol: '??',
            title: 'Move from your game',
          });
          setStatus('same-mistake');
          playChessSound('puzzle-fail', soundEnabled);
          setAnnouncement(`${mv.san} is the move played in your game. Try a different move.`);
          return false;
        }

        setAttemptedSan(mv.san);
        setHadAttemptMiss(true);
        setMarker({square: mv.to, status: 'warning', symbol: '?', title: 'Not the best move'});
        setStatus('wrong');
        playChessSound('puzzle-fail', soundEnabled);
        setAnnouncement(`${mv.san} is not the strongest move. Try again or reveal the answer.`);
        return false;
      } catch {
        return false;
      }
    },
    [current, hadAttemptMiss, soundEnabled, status]
  );

  const handleReveal = () => {
    if (!current || !current.bestMoveUci) return;
    setHadAttemptMiss(true);
    try {
      const chess = new Chess(current.fenBefore);
      const from = current.bestMoveUci.slice(0, 2) as Square;
      const to = current.bestMoveUci.slice(2, 4) as Square;
      const promo =
        current.bestMoveUci.length > 4
          ? (current.bestMoveUci[4] as PieceSymbol)
          : undefined;
      const mv = chess.move({from, to, promotion: promo});
      if (mv) {
        setDisplayFen(chess.fen());
        setLastMove({from: mv.from, to: mv.to});
        setMarker({square: mv.to, status: 'correct', symbol: '★', title: `Best: ${mv.san}`});
        setAnnouncement(`Best move was ${mv.san}.`);
      }
    } catch {
      // ignore invalid move replay
    }
    setStatus('revealed');
  };

  const handleRetry = () => {
    if (!current) return;
    setDisplayFen(current.fenBefore);
    setLastMove(undefined);
    setMarker(null);
    setStatus('playing');
  };

  const handleNext = () => {
    if (index + 1 >= queue.length) {
      setFinished(true);
      onComplete?.({solvedFirstTry, total: queue.length});
      return;
    }
    setIndex((i) => i + 1);
  };

  if (!open) return null;

  if (queue.length === 0) {
    return (
      <div
        className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
        onClick={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Retry Your Mistakes"
          className="w-full max-w-sm rounded-3xl app-modal border app-border p-6 text-center space-y-4 shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <h2 className="font-display text-lg font-bold">No mistakes ready yet</h2>
          <p className="text-xs app-muted leading-relaxed">
            Finish and review a game first so we can turn your key moments into spoiler-free quizzes.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[42px] rounded-xl app-primary-btn text-sm font-semibold"
          >
            Got it
          </button>
        </div>
      </div>
    );
  }

  if (finished) {
    return (
      <div
        className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
        onClick={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Quiz complete"
          className="w-full max-w-sm rounded-3xl app-modal border app-border p-6 text-center space-y-4 shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div
            className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
            style={{backgroundColor: 'var(--app-primary-soft)', color: 'var(--app-primary)'}}
          >
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold">Quiz complete</h2>
            <p className="text-sm font-mono font-bold tabular-nums" style={{color: 'var(--app-primary)'}}>
              {solvedFirstTry} / {queue.length} nailed on first try
            </p>
            <p className="text-xs app-muted">
              Replaying your own turning points is the fastest way to stop repeating them.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setIndex(0);
                setSolvedFirstTry(0);
                setFinished(false);
              }}
              className="flex-1 min-h-[42px] rounded-xl app-surface-subtle text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[42px] rounded-xl app-primary-btn text-xs font-semibold"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    );
  }

  const patternMeta = current ? MISTAKE_PATTERN_META[current.pattern] : null;
  const isDoneThis = status === 'solved' || status === 'revealed';

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Retry Your Mistake Quiz"
        className="w-full max-w-[460px] rounded-3xl app-modal border app-border shadow-2xl overflow-hidden flex flex-col max-h-[94dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {announcement}
        </div>

        {/* Header */}
        <div className="px-4 py-3 border-b app-border-subtle flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <div className="font-display text-sm font-bold flex items-center gap-2">
              <span>Retry Your Mistake</span>
              <span className="font-mono text-xs app-muted tabular-nums">
                {index + 1}/{queue.length}
              </span>
            </div>
            <div className="text-[11px] app-muted truncate">
              {current.color === 'w' ? 'White' : 'Black'} to move · vs {current.opponentName}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quiz"
            className="w-8 h-8 rounded-lg inline-flex items-center justify-center app-muted app-hover"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Spoiler-free Board */}
        <div className="p-3 sm:p-4 space-y-3 overflow-y-auto thin-scroll">
          <div className="w-full aspect-square rounded-xl overflow-hidden">
            <ChessBoard
              fen={displayFen || current.fenBefore}
              orientation={current.color}
              themeId={boardTheme}
              isDark={isDark}
              interactive={!isDoneThis}
              movableColor={current.color}
              showCoordinates={showCoordinates}
              showLegalMoves={showLegalMoves}
              autoQueen={autoQueen}
              showBadges={false}
              showEngineArrows={false}
              lastMove={lastMove}
              feedbackMarker={marker}
              hintMoveUci={status === 'revealed' ? current.bestMoveUci ?? null : null}
              onMove={handleMove}
            />
          </div>

          {/* Feedback banner — strictly spoiler-free until solved or revealed */}
          <div
            className="rounded-xl px-3 py-2.5 text-xs border app-border-subtle space-y-1"
            style={
              status === 'solved'
                ? {backgroundColor: 'rgba(16,185,129,0.12)', borderColor: 'rgba(16,185,129,0.4)'}
                : status === 'same-mistake' || status === 'wrong'
                ? {backgroundColor: 'rgba(245,158,11,0.12)', borderColor: 'rgba(245,158,11,0.4)'}
                : {backgroundColor: 'var(--app-surface-subtle)'}
            }
          >
            {status === 'playing' && (
              <div className="font-medium">
                Find a stronger move than what happened in your game.
              </div>
            )}
            {status === 'same-mistake' && (
              <div className="font-medium">
                <span className="font-mono font-bold">{attemptedSan}</span> is the exact move from
                your game. Try finding a better one.
              </div>
            )}
            {status === 'wrong' && (
              <div className="font-medium">
                <span className="font-mono font-bold">{attemptedSan}</span> isn&apos;t the strongest
                reply here. Look closer and try again.
              </div>
            )}
            {status === 'solved' && (
              <div className="space-y-0.5">
                <div className="font-semibold text-emerald-600 dark:text-emerald-400">
                  Nice find! {attemptedSan} was the best move.
                </div>
                <div className="app-muted">
                  In your game you played <span className="font-mono font-semibold">{current.san}</span>{' '}
                  (-{current.winProbLoss.toFixed(0)}% win chance)
                  {patternMeta ? ` · ${patternMeta.label}` : ''}.
                </div>
              </div>
            )}
            {status === 'revealed' && (
              <div className="space-y-0.5">
                <div className="font-semibold">
                  Best move: <span className="font-mono">{current.bestMoveSan}</span>
                </div>
                <div className="app-muted">
                  You played <span className="font-mono font-semibold">{current.san}</span>{' '}
                  (-{current.winProbLoss.toFixed(0)}% win chance)
                  {patternMeta ? ` · ${patternMeta.label}` : ''}.
                </div>
              </div>
            )}
            {hintShown && !isDoneThis && patternMeta && (
              <div className="text-[11px] app-muted pt-0.5">
                Hint: Watch out for <span className="font-semibold">{patternMeta.label.toLowerCase()}</span>.
              </div>
            )}
          </div>

          {/* Action Bar */}
          <div className="flex items-center gap-2">
            {!isDoneThis ? (
              <>
                <button
                  type="button"
                  onClick={() => setHintShown(true)}
                  disabled={hintShown}
                  className="min-h-[38px] px-3 rounded-xl app-surface-subtle text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-45"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  <span>Hint</span>
                </button>
                {(status === 'wrong' || status === 'same-mistake') && (
                  <button
                    type="button"
                    onClick={handleRetry}
                    className="min-h-[38px] px-3 rounded-xl app-surface-subtle text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleReveal}
                  className="ml-auto min-h-[38px] px-3 rounded-xl app-surface-subtle text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Reveal</span>
                </button>
              </>
            ) : (
              <>
                {onOpenInAnalyze && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenInAnalyze(current);
                    }}
                    className="min-h-[40px] px-3 rounded-xl app-surface-subtle text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5" style={{color: 'var(--app-primary)'}} />
                    <span>Analyze</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleNext}
                  className="ml-auto flex-1 max-w-[180px] min-h-[40px] px-4 rounded-xl app-primary-btn text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <span>{index + 1 >= queue.length ? 'Finish' : 'Next'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
