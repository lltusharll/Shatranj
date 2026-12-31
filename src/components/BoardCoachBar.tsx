import React from 'react';
import {Color, Square} from 'chess.js';
import {
  ArrowRight,
  BookOpen,
  Brain,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  Lightbulb,
  Loader2,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {ClassificationBadge} from './ClassificationBadge';
import {AnalyzedMove, MoveClassification} from '../chess/types';
import {TrainingSubTab, TrapMode} from './TrainingPanel';
import {BlindCalcDrill, OpeningTrap, StrategyQuiz, TrapLine} from '../chess/trainingData';
import {StudyGame} from '../chess/studyGamesData';
import type {ProgressiveCoachHint} from '../chess/coachPlan';

export interface LiveCoachFeedback {
  kind?: 'move' | 'position';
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
  classification: MoveClassification;
  severity: 'good' | 'inaccuracy' | 'mistake' | 'blunder';
  blocking: boolean;
  summary: string;
}

export interface RepertoireDrillBoardStatus {
  openingName: string;
  eco: string;
  progressCount: number;
  totalCount: number;
  expectedSan?: string;
  feedback: string | null;
  status: 'playing' | 'correct' | 'wrong' | 'done';
  onUndoMove: () => void;
  onStop: () => void;
}

export interface AnalyzeCoachBarProps {
  currentPly: number;
  moveSan?: string;
  classification?: MoveClassification;
  evalText?: string;
  summary: string;
  bestLineText?: string;
  progressiveHint?: ProgressiveCoachHint;
  repertoireHint?: string;
}

export interface BoardCoachBarProps {
  activeTab: string;
  isMultiplayerGame: boolean;
  isFairPlayActive?: boolean;

  // Play & Analyze Coach + Repertoire Drill
  opponentType: 'engine' | 'human_online' | 'pass_and_play';
  isPlayingVsCpu: boolean;
  currentPly: number;
  totalMovesCount: number;
  moves?: AnalyzedMove[];
  isStandardStart?: boolean;
  initialTurn?: Color;
  initialFullmoveNumber?: number;
  onSelectPly?: (ply: number) => void;
  gameOverText: string | null;
  coachEnabled: boolean;
  coachChecking: boolean;
  coachFeedback: LiveCoachFeedback | null;
  onToggleCoach: () => void;
  onRetryCoachMove: () => void;
  onShowCoachHint: (uci: string) => void;
  onContinueCoach: () => void;
  repertoireDrill: RepertoireDrillBoardStatus | null;

  // Analyze mode
  analyzeCoach: AnalyzeCoachBarProps | null;

  // Puzzles mode
  puzzleStatus: 'playing' | 'solved' | 'wrong';
  puzzleTurn: Color;
  puzzleStepNum: number;
  puzzleTotalSteps: number;
  puzzleHintLevel: 0 | 1 | 2;
  puzzleHintText?: string;
  puzzleExplanation?: string;
  puzzleSolutionSan?: string[];
  onPuzzleHint: () => void;
  onPuzzleRetry: () => void;
  onPuzzleNext: () => void;

  // Training mode
  trainingSubTab: TrainingSubTab;
  // Calc
  calcDrill: BlindCalcDrill;
  calcUserSans: string[];
  calcPendingFrom: Square | null;
  calcErrorMsg: string | null;
  calcStatus: 'composing' | 'solved' | 'wrong';
  calcReplayStep: number | null;
  onBackspaceCalc: () => void;
  onClearCalc: () => void;
  onVerifyCalc: () => void;
  onCalcReplayStepChange: (step: number) => void;
  onNextCalc: () => void;
  // Quizzes
  quiz: StrategyQuiz;
  quizStatus: 'playing' | 'correct' | 'wrong';
  quizSelectedChoice: number | null;
  quizShowIdeas: boolean;
  onSelectQuizChoice: (idx: number) => void;
  onToggleQuizIdeas: () => void;
  onRetryQuiz: () => void;
  onNextQuiz: () => void;
  // Traps
  trap: OpeningTrap;
  trapMode: TrapMode;
  activeTrapLine: TrapLine;
  trapViewPly: number;
  trapStatus: 'playing' | 'solved' | 'wrong';
  trapStepIndex: number;
  trapTotalSteps: number;
  trapShowHint: boolean;
  trapPromptText: string;
  onSelectTrapLine: (lineId: string) => void;
  onSelectTrapPly: (ply: number) => void;
  onToggleTrapHint: () => void;
  onRestartTrap: () => void;
  onNextTrap: () => void;
  // Study
  studyGame?: StudyGame;
  studyViewPly?: number;
  onSelectStudyPly?: (ply: number) => void;
  onOpenStudyInAnalyze?: () => void;
  onOpenPlayerByName?: (name: string) => void;
}

export const BoardCoachBar: React.FC<BoardCoachBarProps> = React.memo(({
  activeTab,
  isMultiplayerGame,
  isFairPlayActive = false,
  opponentType,
  isPlayingVsCpu,
  currentPly,
  totalMovesCount,
  moves = [],
  isStandardStart = true,
  initialTurn = 'w',
  initialFullmoveNumber = 1,
  onSelectPly,
  gameOverText,
  coachEnabled,
  coachChecking,
  coachFeedback,
  onToggleCoach,
  onRetryCoachMove,
  onShowCoachHint,
  onContinueCoach,
  repertoireDrill,
  analyzeCoach,
  puzzleStatus,
  puzzleTurn,
  puzzleStepNum,
  puzzleTotalSteps,
  puzzleHintLevel,
  puzzleHintText,
  puzzleExplanation,
  puzzleSolutionSan,
  onPuzzleHint,
  onPuzzleRetry,
  onPuzzleNext,
  trainingSubTab,
  calcDrill,
  calcUserSans,
  calcPendingFrom,
  calcErrorMsg,
  calcStatus,
  calcReplayStep,
  onBackspaceCalc,
  studyGame,
  studyViewPly = 0,
  onSelectStudyPly,
  onOpenStudyInAnalyze,
  onOpenPlayerByName,
  onClearCalc,
  onVerifyCalc,
  onCalcReplayStepChange,
  onNextCalc,
  quiz,
  quizStatus,
  quizSelectedChoice,
  quizShowIdeas,
  onSelectQuizChoice,
  onToggleQuizIdeas,
  onRetryQuiz,
  onNextQuiz,
  trap,
  trapMode,
  activeTrapLine,
  trapViewPly,
  trapStatus,
  trapStepIndex,
  trapTotalSteps,
  trapShowHint,
  trapPromptText,
  onSelectTrapLine,
  onSelectTrapPly,
  onToggleTrapHint,
  onRestartTrap,
  onNextTrap,
}) => {
  const fairPlayLocked = isFairPlayActive || (isMultiplayerGame && activeTab === 'play');
  const [analyzeHintStep, setAnalyzeHintStep] = React.useState<0 | 1 | 2>(0);
  React.useEffect(() => {
    setAnalyzeHintStep(0);
  }, [analyzeCoach?.currentPly, analyzeCoach?.moveSan]);

  const renderUniversalCoachCard = () => {
    if (coachChecking) {
      return (
        <div
          className="w-full app-surface rounded-2xl px-3 py-2 border flex items-center justify-between gap-2 text-xs shrink-0"
          style={{borderColor: 'var(--app-primary-border)'}}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" style={{color: 'var(--app-primary)'}} />
            <span className="font-medium truncate">
              {currentPly === 0 ? 'Coach is evaluating this position…' : 'Coach is evaluating move…'}
            </span>
          </div>
          <button
            type="button"
            onClick={onToggleCoach}
            className="text-[11px] font-semibold app-muted hover:opacity-100 whitespace-nowrap shrink-0"
          >
            Turn off
          </button>
        </div>
      );
    }

    if (!coachFeedback) {
      return (
        <div
          className="w-full app-surface rounded-2xl px-3 py-2 border flex items-center justify-between gap-2 text-xs shrink-0"
          style={{borderColor: 'var(--app-border-subtle)'}}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-3.5 h-3.5 shrink-0" style={{color: 'var(--app-primary)'}} />
            <span className="leading-snug app-muted">
              <strong style={{color: 'var(--app-text)'}}>Coach ready</strong>
              {' · '}
              Play or step to any move to see live Coach insights.
            </span>
          </div>
          <button
            type="button"
            onClick={onToggleCoach}
            className="text-[11px] font-semibold app-muted hover:opacity-100 whitespace-nowrap shrink-0"
          >
            Turn off
          </button>
        </div>
      );
    }

    const isPositionMode = coachFeedback.kind === 'position';
    const isViewingLatestPlay =
      activeTab === 'play' && isPlayingVsCpu && !gameOverText && currentPly === totalMovesCount;
    const isSuboptimal = !isPositionMode && coachFeedback.severity !== 'good';
    const borderStyle = isPositionMode
      ? 'var(--app-primary-border)'
      : coachFeedback.severity === 'blunder'
      ? 'rgba(244, 63, 94, 0.42)'
      : coachFeedback.severity === 'mistake'
      ? 'rgba(245, 158, 11, 0.42)'
      : coachFeedback.severity === 'inaccuracy'
      ? 'rgba(234, 179, 8, 0.35)'
      : 'var(--app-primary-border)';

    return (
      <div
        className="w-full app-surface rounded-2xl px-3 py-2 border space-y-1.5 shrink-0"
        style={{borderColor: borderStyle}}
      >
        <div className="flex items-center justify-between gap-2 text-xs flex-wrap">
          <div className="flex items-center gap-1.5 min-w-0">
            {isPositionMode ? (
              <>
                <Sparkles className="w-3.5 h-3.5 shrink-0" style={{color: 'var(--app-primary)'}} />
                <span className="font-semibold shrink-0">Position Coach</span>
                {coachFeedback.evalAfterStr && (
                  <span className="font-mono text-[11px] app-muted tabular-nums shrink-0">
                    · {coachFeedback.evalAfterStr}
                  </span>
                )}
                {coachFeedback.bestMoveSan && (
                  <span className="font-mono text-[11px] font-bold truncate" style={{color: 'var(--app-primary)'}}>
                    · Best: {coachFeedback.bestMoveSan}
                  </span>
                )}
              </>
            ) : (
              <>
                <ClassificationBadge classification={coachFeedback.classification} size="sm" showLabel />
                <span className="font-mono text-[11px] app-muted tabular-nums shrink-0">
                  #{Math.ceil(coachFeedback.ply / 2)}
                </span>
                <span className="font-mono font-bold shrink-0">{coachFeedback.userSan}</span>
                <span className="font-mono text-[11px] app-muted tabular-nums truncate">
                  · {coachFeedback.evalBeforeStr} → {coachFeedback.evalAfterStr}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {isSuboptimal && isViewingLatestPlay && (
              <button
                type="button"
                onClick={onRetryCoachMove}
                className="min-h-[26px] px-2 rounded-lg app-primary-btn text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Undo2 className="w-3 h-3" />
                <span>Retry</span>
              </button>
            )}
            {coachFeedback.bestMoveUci &&
              (isPositionMode || (isSuboptimal && coachFeedback.bestMoveUci !== coachFeedback.userUci)) && (
                <button
                  type="button"
                  onClick={() => onShowCoachHint(coachFeedback.bestMoveUci)}
                  className="min-h-[26px] px-2 rounded-lg app-surface-subtle text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                  title={isPositionMode ? `Highlight ${coachFeedback.bestMoveSan}` : `Show best move ${coachFeedback.bestMoveSan}`}
                >
                  <Lightbulb className="w-3 h-3" style={{color: 'var(--app-primary)'}} />
                  <span>Best</span>
                </button>
              )}
            {coachFeedback.blocking && (
              <button
                type="button"
                onClick={onContinueCoach}
                className="min-h-[26px] px-2 rounded-lg app-card border text-[11px] font-semibold whitespace-nowrap"
                style={{borderColor: 'var(--app-border-subtle)'}}
              >
                Continue
              </button>
            )}
          </div>
        </div>

        <p className="text-[11.5px] leading-snug opacity-90">{coachFeedback.summary}</p>

        {coachFeedback.bestLinePvSan.length > 0 && (
          <div className="text-[11px] font-mono app-muted truncate">
            {isPositionMode ? 'Best plan: ' : 'Best continuation: '}
            {coachFeedback.bestLinePvSan.slice(0, 6).join(' ')}
          </div>
        )}
      </div>
    );
  };

  const renderMoveStrip = () => {
    if (!onSelectPly || moves.length === 0) return null;
    const offset = initialTurn === 'b' ? 1 : 0;
    return (
      <div
        className="w-full app-surface rounded-2xl px-3 py-2 border space-y-1 shrink-0"
        style={{borderColor: 'var(--app-border-subtle)'}}
      >
        <div className="flex items-center justify-between text-[10.5px]" style={{color: 'var(--app-muted)'}}>
          <span className="font-semibold">
            {isStandardStart
              ? `Moves from start (${moves.length} plies)`
              : `Moves from loaded position (${moves.length} plies)`}
          </span>
          <span className="font-mono tabular-nums">
            Ply {currentPly}/{moves.length}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-1 gap-y-1 text-[11px] font-mono max-h-[88px] overflow-y-auto thin-scroll pr-0.5">
          <button
            type="button"
            onClick={() => onSelectPly(0)}
            className={`px-1.5 py-0.5 rounded font-semibold transition-colors ${
              currentPly === 0 ? 'app-primary-btn' : 'app-surface-subtle hover:opacity-85'
            }`}
            title={isStandardStart ? 'Jump to starting position (Move 0)' : 'Jump to initial position'}
          >
            Start
          </button>
          {moves.map((mv, idx) => {
            const absHalfMove = idx + offset;
            const moveNo = initialFullmoveNumber + Math.floor(absHalfMove / 2);
            const showWhiteNum = mv.color === 'w';
            const showLeadingBlackNum = idx === 0 && mv.color === 'b';
            const isCurrent = currentPly === mv.ply;
            return (
              <React.Fragment key={`${mv.ply}-${mv.uci}`}>
                {showWhiteNum && <span className="opacity-50 pl-0.5">{moveNo}.</span>}
                {showLeadingBlackNum && <span className="opacity-50 pl-0.5">{moveNo}...</span>}
                <button
                  type="button"
                  onClick={() => onSelectPly(mv.ply)}
                  className={`px-1.5 py-0.5 rounded transition-colors ${
                    isCurrent ? 'font-bold' : 'app-surface-subtle hover:opacity-90'
                  }`}
                  style={
                    isCurrent
                      ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                      : undefined
                  }
                >
                  {mv.san}
                </button>
              </React.Fragment>
            );
          })}
        </div>
      </div>
    );
  };

  // 1. PLAY MODE (Repertoire Drill or Coach + Full Move Strip from Starting Position)
  if (activeTab === 'play') {
    let topNode: React.ReactNode = null;

    if (!fairPlayLocked && repertoireDrill && !isPlayingVsCpu) {
      const toneBorder =
        repertoireDrill.status === 'wrong'
          ? 'rgba(244, 63, 94, 0.35)'
          : repertoireDrill.status === 'done' || repertoireDrill.status === 'correct'
          ? 'rgba(16, 185, 129, 0.35)'
          : 'var(--app-border-subtle)';
      const toneColor =
        repertoireDrill.status === 'wrong'
          ? '#f43f5e'
          : repertoireDrill.status === 'done' || repertoireDrill.status === 'correct'
          ? '#10b981'
          : 'var(--app-primary)';

      topNode = (
        <div
          className="w-full app-surface rounded-2xl px-3 py-2 border space-y-1.5 shrink-0"
          style={{borderColor: toneBorder}}
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 min-w-0">
              <Sparkles className="w-3.5 h-3.5 shrink-0" style={{color: toneColor}} />
              <span className="font-semibold truncate">
                Drill · {repertoireDrill.eco} {repertoireDrill.openingName}
              </span>
              <span className="font-mono text-[11px] app-muted tabular-nums shrink-0">
                {repertoireDrill.progressCount}/{repertoireDrill.totalCount}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {repertoireDrill.status === 'wrong' && (
                <button
                  type="button"
                  onClick={repertoireDrill.onUndoMove}
                  className="min-h-[26px] px-2 rounded-lg app-primary-btn text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Undo2 className="w-3 h-3" />
                  <span>Retry</span>
                </button>
              )}
              <button
                type="button"
                onClick={repertoireDrill.onStop}
                className="min-h-[26px] px-2 rounded-lg app-surface-subtle text-[11px] font-semibold whitespace-nowrap"
              >
                Stop
              </button>
            </div>
          </div>
          <p className="text-[11.5px] leading-snug">
            {repertoireDrill.feedback || 'Play the opening line moves directly on the board.'}
          </p>
        </div>
      );
    } else if (!fairPlayLocked && coachEnabled) {
      topNode = renderUniversalCoachCard();
    }

    const moveStrip = renderMoveStrip();
    if (!topNode && !moveStrip) return null;
    return (
      <>
        {topNode}
        {moveStrip}
      </>
    );
  }

  // 2. ANALYZE MODE (Universal Coach takes priority when turned on; falls back to quick Analyze Coach + Full Move Strip)
  if (activeTab === 'analyze') {
    let topNode: React.ReactNode = null;
    if (!fairPlayLocked) {
      if (coachEnabled) {
        topNode = renderUniversalCoachCard();
      } else if (analyzeCoach) {
        topNode = (
          <div
            className="w-full app-surface rounded-2xl px-3 py-2 border space-y-1.5 shrink-0"
            style={{borderColor: 'var(--app-border-subtle)'}}
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 min-w-0">
                {analyzeCoach.classification ? (
                  <ClassificationBadge classification={analyzeCoach.classification} size="sm" showLabel />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 shrink-0" style={{color: 'var(--app-primary)'}} />
                )}
                {analyzeCoach.moveSan && (
                  <span className="font-mono font-bold shrink-0">{analyzeCoach.moveSan}</span>
                )}
                {analyzeCoach.evalText && (
                  <span className="font-mono text-[11px] app-muted tabular-nums shrink-0">
                    · {analyzeCoach.evalText}
                  </span>
                )}
                {!analyzeCoach.moveSan && !analyzeCoach.evalText && (
                  <span className="font-semibold truncate">Coach</span>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {analyzeCoach.progressiveHint && (
                  <button
                    type="button"
                    onClick={() => setAnalyzeHintStep((s) => (s === 0 ? 1 : s === 1 ? 2 : 0))}
                    className="min-h-[26px] px-2 rounded-lg app-surface-subtle text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                    title="Step-by-step Coach hint"
                  >
                    <Lightbulb className="w-3 h-3" style={{color: 'var(--app-primary)'}} />
                    <span>{analyzeHintStep === 0 ? 'Clue' : analyzeHintStep === 1 ? 'Reveal plan' : 'Hide'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onToggleCoach}
                  className="min-h-[26px] px-2 rounded-lg app-surface-subtle text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                  title="Enable full step-by-step Coach"
                >
                  <span>Coach</span>
                </button>
              </div>
            </div>

            {analyzeCoach.repertoireHint && (
              <div
                className="text-[11px] px-2 py-1 rounded-lg font-medium"
                style={{backgroundColor: 'var(--app-primary-soft)', color: 'var(--app-primary)'}}
              >
                {analyzeCoach.repertoireHint}
              </div>
            )}

            <p className="text-[11.5px] leading-snug opacity-90">{analyzeCoach.summary}</p>
            {analyzeHintStep >= 1 && analyzeCoach.progressiveHint && (
              <div className="text-[11px] px-2 py-1 rounded-lg app-surface-subtle space-y-0.5">
                <div>
                  <span className="font-semibold">Clue: </span>
                  {analyzeCoach.progressiveHint.clue}
                </div>
                {analyzeHintStep >= 2 && (
                  <div className="font-mono text-[10.5px]" style={{color: 'var(--app-primary)'}}>
                    {analyzeCoach.progressiveHint.plan}
                  </div>
                )}
              </div>
            )}
            {analyzeCoach.bestLineText && (!analyzeCoach.progressiveHint || analyzeHintStep >= 2) && (
              <div className="text-[11px] font-mono app-muted truncate">
                Best plan: {analyzeCoach.bestLineText}
              </div>
            )}
          </div>
        );
      }
    }

    const moveStrip = renderMoveStrip();
    if (!topNode && !moveStrip) return null;
    return (
      <>
        {topNode}
        {moveStrip}
      </>
    );
  }

  // 3. PUZZLES MODE
  if (activeTab === 'puzzles') {
    const borderColor =
      puzzleStatus === 'solved'
        ? 'rgba(16, 185, 129, 0.42)'
        : puzzleStatus === 'wrong'
        ? 'rgba(244, 63, 94, 0.4)'
        : 'var(--app-border-subtle)';

    return (
      <div
        className="w-full app-surface rounded-2xl px-3 py-2 border space-y-1 shrink-0"
        style={{borderColor}}
      >
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 min-w-0">
            {puzzleStatus === 'solved' ? (
              <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            ) : puzzleStatus === 'wrong' ? (
              <X className="w-3.5 h-3.5 text-rose-500 shrink-0" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 shrink-0" style={{color: 'var(--app-primary)'}} />
            )}
            <span
              className={`font-semibold truncate ${
                puzzleStatus === 'solved'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : puzzleStatus === 'wrong'
                  ? 'text-rose-500'
                  : ''
              }`}
            >
              {puzzleStatus === 'solved'
                ? 'Puzzle solved!'
                : puzzleStatus === 'wrong'
                ? 'Not quite — try another move on the board'
                : `${puzzleTurn === 'w' ? 'White' : 'Black'} to move${
                    puzzleTotalSteps > 1 ? ` · Step ${puzzleStepNum}/${puzzleTotalSteps}` : ''
                  }`}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {puzzleStatus !== 'solved' && (
              <button
                type="button"
                onClick={onPuzzleHint}
                className="min-h-[26px] px-2 rounded-lg app-surface-subtle text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Lightbulb className="w-3 h-3" style={{color: 'var(--app-primary)'}} />
                <span>{puzzleHintLevel > 0 ? 'More' : 'Hint'}</span>
              </button>
            )}
            {puzzleStatus === 'wrong' && (
              <button
                type="button"
                onClick={onPuzzleRetry}
                className="min-h-[26px] px-2 rounded-lg app-surface-subtle text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}
            {puzzleStatus === 'solved' && (
              <button
                type="button"
                onClick={onPuzzleNext}
                className="min-h-[26px] px-2.5 rounded-lg app-primary-btn text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
              >
                <span>Next</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {puzzleStatus === 'solved' && (
          <p className="text-[11.5px] leading-snug line-clamp-2 opacity-90">
            {puzzleExplanation ||
              (puzzleSolutionSan?.length ? `Winning line: ${puzzleSolutionSan.join(' ')}` : 'Well spotted!')}
          </p>
        )}
        {puzzleStatus === 'wrong' && (
          <p className="text-[11.5px] leading-snug app-muted">
            Look for checks, captures, or double attacks — you can play your next guess directly on the board.
          </p>
        )}
        {puzzleStatus === 'playing' && puzzleHintLevel > 0 && puzzleHintText && (
          <p className="text-[11.5px] leading-snug text-amber-600 dark:text-amber-300 font-medium">
            {puzzleHintText}
          </p>
        )}
      </div>
    );
  }

  // 4. TRAINING MODE
  if (activeTab === 'training') {
    if (trainingSubTab === 'calc') {
      const borderColor =
        calcStatus === 'solved'
          ? 'rgba(16, 185, 129, 0.42)'
          : calcStatus === 'wrong'
          ? 'rgba(244, 63, 94, 0.4)'
          : 'var(--app-border-subtle)';
      return (
        <div
          className="w-full app-surface rounded-2xl px-3 py-2 border space-y-1.5 shrink-0"
          style={{borderColor}}
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 min-w-0">
              <Brain className="w-3.5 h-3.5 shrink-0" style={{color: 'var(--app-primary)'}} />
              <span className="font-semibold truncate">
                {calcStatus === 'solved' ? (
                  <span className="text-emerald-600 dark:text-emerald-400">Calculation verified!</span>
                ) : calcStatus === 'wrong' ? (
                  <span className="text-rose-500">Line mismatch — expected {calcDrill.solutionSan.join(' ')}</span>
                ) : calcPendingFrom ? (
                  <span>
                    From <span className="font-mono uppercase">{calcPendingFrom}</span> → tap destination square
                  </span>
                ) : (
                  <span>
                    Tap source &amp; destination ({calcUserSans.length}/{calcDrill.solutionSan.length} plies)
                  </span>
                )}
              </span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {calcStatus === 'composing' ? (
                <>
                  <button
                    type="button"
                    onClick={onBackspaceCalc}
                    disabled={calcUserSans.length === 0}
                    className="min-h-[26px] px-2 rounded-lg app-surface-subtle text-[11px] font-semibold disabled:opacity-40 whitespace-nowrap"
                  >
                    Undo
                  </button>
                  <button
                    type="button"
                    onClick={onClearCalc}
                    disabled={calcUserSans.length === 0 && !calcPendingFrom}
                    className="min-h-[26px] px-1.5 rounded-lg app-surface-subtle text-[11px] font-semibold disabled:opacity-40"
                    title="Reset variation"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={onVerifyCalc}
                    disabled={calcUserSans.length === 0}
                    className="min-h-[26px] px-2.5 rounded-lg app-primary-btn text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-40 whitespace-nowrap"
                  >
                    <Check className="w-3 h-3" />
                    <span>Verify</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => onCalcReplayStepChange(Math.max(0, (calcReplayStep ?? 0) - 1))}
                    disabled={(calcReplayStep ?? 0) === 0}
                    aria-label="Step back"
                    className="min-h-[26px] min-w-[26px] rounded-lg app-surface-subtle inline-flex items-center justify-center disabled:opacity-35"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onCalcReplayStepChange(Math.min(calcDrill.solutionSan.length, (calcReplayStep ?? 0) + 1))
                    }
                    disabled={(calcReplayStep ?? 0) >= calcDrill.solutionSan.length}
                    aria-label="Play next move"
                    className="min-h-[26px] min-w-[26px] rounded-lg app-surface-subtle inline-flex items-center justify-center disabled:opacity-35"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                  {calcStatus === 'wrong' && (
                    <button
                      type="button"
                      onClick={onClearCalc}
                      className="min-h-[26px] px-2 rounded-lg app-secondary-btn text-[11px] font-semibold whitespace-nowrap"
                    >
                      Retry
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onNextCalc}
                    className="min-h-[26px] px-2.5 rounded-lg app-primary-btn text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <span>Next</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </>
              )}
            </div>
          </div>

          {calcErrorMsg ? (
            <p className="text-[11px] text-rose-500 font-medium">{calcErrorMsg}</p>
          ) : calcStatus === 'composing' ? (
            <div className="flex flex-wrap items-center gap-1 text-[11px] font-mono">
              {calcUserSans.length === 0 ? (
                <span className="font-sans app-muted">
                  Calculate mentally without moving pieces, then verify.
                </span>
              ) : (
                calcUserSans.map((san, idx) => (
                  <span key={`${idx}-${san}`} className="px-1.5 py-0.5 rounded app-surface-subtle font-semibold">
                    {idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}.` : ''}
                    {san}
                  </span>
                ))
              )}
            </div>
          ) : (
            <p className="text-[11.5px] leading-snug line-clamp-2 opacity-90">{calcDrill.explanation}</p>
          )}
        </div>
      );
    }

    if (trainingSubTab === 'quizzes') {
      const borderColor =
        quizStatus === 'correct'
          ? 'rgba(16, 185, 129, 0.42)'
          : quizStatus === 'wrong'
          ? 'rgba(244, 63, 94, 0.4)'
          : 'var(--app-border-subtle)';
      const hasIdeas = Boolean(quiz.highlights?.length || quiz.arrows?.length);

      return (
        <div
          className="w-full app-surface rounded-2xl px-3 py-2 border space-y-1.5 shrink-0"
          style={{borderColor}}
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 min-w-0">
              <Sparkles className="w-3.5 h-3.5 shrink-0" style={{color: 'var(--app-primary)'}} />
              <span className="font-semibold truncate">
                {quizStatus === 'correct' ? (
                  <span className="text-emerald-600 dark:text-emerald-400">
                    Correct! {quiz.solutionSan ? `(${quiz.solutionSan})` : ''}
                  </span>
                ) : quizStatus === 'wrong' ? (
                  <span className="text-rose-500">
                    Not quite {quiz.solutionSan ? `— best was ${quiz.solutionSan}` : ''}
                  </span>
                ) : (
                  <span>
                    {quiz.kind === 'move'
                      ? `Play ${quiz.orientation === 'w' ? 'White' : 'Black'}'s best move on the board`
                      : quiz.prompt}
                  </span>
                )}
              </span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {hasIdeas && (
                <button
                  type="button"
                  onClick={onToggleQuizIdeas}
                  className="min-h-[26px] px-2 rounded-lg app-surface-subtle text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Eye className="w-3 h-3" style={{color: 'var(--app-primary)'}} />
                  <span>{quizShowIdeas ? 'Hide' : 'Ideas'}</span>
                </button>
              )}
              {quizStatus === 'wrong' && (
                <button
                  type="button"
                  onClick={onRetryQuiz}
                  className="min-h-[26px] px-2 rounded-lg app-secondary-btn text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Retry</span>
                </button>
              )}
              {quizStatus !== 'playing' && (
                <button
                  type="button"
                  onClick={onNextQuiz}
                  className="min-h-[26px] px-2.5 rounded-lg app-primary-btn text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <span>Next</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          {quizStatus === 'playing' && quiz.kind === 'choice' && quiz.choices ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
              {quiz.choices.map((c, idx) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => onSelectQuizChoice(idx)}
                  className={`px-2 py-1.5 rounded-xl text-left text-[11px] font-medium app-surface-subtle hover:opacity-85 flex items-start gap-1.5 ${
                    quizSelectedChoice === idx ? 'ring-1 ring-emerald-500' : ''
                  }`}
                >
                  <span className="font-mono font-bold opacity-60">{String.fromCharCode(65 + idx)}.</span>
                  <span className="line-clamp-2 leading-tight">{c}</span>
                </button>
              ))}
            </div>
          ) : quizStatus === 'playing' ? (
            <p className="text-[11.5px] leading-snug app-muted line-clamp-2">{quiz.prompt}</p>
          ) : (
            <p className="text-[11.5px] leading-snug opacity-90 line-clamp-2">{quiz.explanation}</p>
          )}
        </div>
      );
    }

    if (trainingSubTab === 'study' && studyGame) {
      const plyNote = studyGame.moveNotes?.[studyViewPly];
      return (
        <div
          className="w-full app-surface rounded-2xl px-3 py-2 border space-y-2 shrink-0"
          style={{borderColor: 'var(--app-border-subtle)'}}
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 min-w-0">
              <BookOpen className="w-3.5 h-3.5 shrink-0" style={{color: 'var(--app-primary)'}} />
              <span className="font-semibold truncate">{studyGame.title}</span>
              <span className="font-mono text-[11px] app-muted tabular-nums shrink-0">
                {studyViewPly}/{studyGame.movesSan.length}
              </span>
            </div>
            {onOpenStudyInAnalyze && (
              <button
                type="button"
                onClick={onOpenStudyInAnalyze}
                className="min-h-[26px] px-2.5 rounded-lg app-primary-btn text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <ExternalLink className="w-3 h-3" />
                <span>Analyze &amp; Coach</span>
              </button>
            )}
          </div>

          <div className="text-[11px] flex flex-wrap items-center gap-x-1 gap-y-0.5 app-muted">
            {onOpenPlayerByName ? (
              <button
                type="button"
                onClick={() => onOpenPlayerByName(studyGame.white)}
                className="font-semibold hover:underline"
                style={{color: 'var(--app-text)'}}
              >
                {studyGame.white}
              </button>
            ) : (
              <span className="font-semibold" style={{color: 'var(--app-text)'}}>{studyGame.white}</span>
            )}
            <span>vs</span>
            {onOpenPlayerByName ? (
              <button
                type="button"
                onClick={() => onOpenPlayerByName(studyGame.black)}
                className="font-semibold hover:underline"
                style={{color: 'var(--app-text)'}}
              >
                {studyGame.black}
              </button>
            ) : (
              <span className="font-semibold" style={{color: 'var(--app-text)'}}>{studyGame.black}</span>
            )}
            <span>· {studyGame.result} · {studyGame.opening}</span>
          </div>

          <p className="text-[11.5px] leading-snug opacity-90">
            {plyNote ?? studyGame.summary}
          </p>

          {/* Full clickable move list from Start (0) */}
          <div className="pt-1.5 border-t space-y-1" style={{borderColor: 'var(--app-border-subtle)'}}>
            <div className="flex flex-wrap items-center gap-x-1 gap-y-1 text-[11px] font-mono">
              <button
                type="button"
                onClick={() => onSelectStudyPly?.(0)}
                className={`px-1.5 py-0.5 rounded font-semibold ${
                  studyViewPly === 0 ? 'app-primary-btn' : 'app-surface-subtle hover:opacity-85'
                }`}
              >
                Start
              </button>
              {studyGame.movesSan.map((san, idx) => {
                const ply = idx + 1;
                const isCurrent = studyViewPly === ply;
                const hasNote = Boolean(studyGame.moveNotes?.[ply]);
                return (
                  <React.Fragment key={`${studyGame.id}-bar-mv-${idx}`}>
                    {idx % 2 === 0 && (
                      <span className="opacity-50 pl-0.5">{Math.floor(idx / 2) + 1}.</span>
                    )}
                    <button
                      type="button"
                      onClick={() => onSelectStudyPly?.(ply)}
                      className={`px-1.5 py-0.5 rounded transition-colors ${
                        isCurrent
                          ? 'font-bold'
                          : hasNote
                          ? 'font-semibold app-surface-subtle underline decoration-dotted'
                          : 'app-surface-subtle hover:opacity-90'
                      }`}
                      style={
                        isCurrent
                          ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                          : undefined
                      }
                      title={studyGame.moveNotes?.[ply]}
                    >
                      {san}
                    </button>
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        </div>
      );
    }

    // Traps
    const borderColor =
      trapStatus === 'solved'
        ? 'rgba(16, 185, 129, 0.42)'
        : trapStatus === 'wrong'
        ? 'rgba(244, 63, 94, 0.4)'
        : 'var(--app-border-subtle)';

    return (
      <div
        className="w-full app-surface rounded-2xl px-3 py-2 border space-y-2 shrink-0"
        style={{borderColor}}
      >
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 min-w-0">
            <ShieldAlert
              className="w-3.5 h-3.5 shrink-0"
              style={{
                color:
                  trapStatus === 'solved'
                    ? '#10b981'
                    : trapStatus === 'wrong'
                    ? '#f43f5e'
                    : 'var(--app-primary)',
              }}
            />
            <span
              className={`font-semibold truncate ${
                trapStatus === 'solved'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : trapStatus === 'wrong'
                  ? 'text-rose-500'
                  : ''
              }`}
            >
              {trapStatus === 'wrong'
                ? 'Not the trap move — try another move on the board or tap Hint'
                : trapPromptText}
            </span>
            <span className="font-mono text-[11px] app-muted tabular-nums shrink-0">
              {Math.min(trapStepIndex, trapTotalSteps)}/{trapTotalSteps}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {trapStatus !== 'solved' && (
              <button
                type="button"
                onClick={onToggleTrapHint}
                className="min-h-[26px] px-2 rounded-lg app-surface-subtle text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Lightbulb className="w-3 h-3" style={{color: 'var(--app-primary)'}} />
                <span>{trapShowHint ? 'Hide' : 'Hint'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onRestartTrap}
              className="min-h-[26px] px-2 rounded-lg app-surface-subtle text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
            {trapStatus === 'solved' && (
              <button
                type="button"
                onClick={onNextTrap}
                className="min-h-[26px] px-2.5 rounded-lg app-primary-btn text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
              >
                <span>Next</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {/* All variations / lines for this trap */}
        <div className="flex flex-wrap items-center gap-1">
          {trap.lines.map((line) => {
            const active = line.id === activeTrapLine.id;
            return (
              <button
                key={line.id}
                type="button"
                onClick={() => onSelectTrapLine(line.id)}
                className="min-h-[26px] px-2 rounded-lg text-[11px] font-semibold whitespace-nowrap inline-flex items-center gap-1.5 transition-colors"
                style={
                  active
                    ? {backgroundColor: 'var(--app-primary-soft)', color: 'var(--app-primary)'}
                    : {backgroundColor: 'var(--app-surface-subtle)', color: 'var(--app-muted)'}
                }
                title={line.summary}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    line.kind === 'execute' ? 'bg-amber-500' : 'bg-emerald-500'
                  }`}
                />
                <span>{line.name}</span>
              </button>
            );
          })}
        </div>

        {/* Full Move History from Starting Position (Move 0) ALWAYS visible right below variations */}
        <div className="pt-1.5 border-t space-y-1" style={{borderColor: 'var(--app-border-subtle)'}}>
          <div className="flex items-center justify-between text-[10.5px]" style={{color: 'var(--app-muted)'}}>
            <span className="font-semibold">All moves from start ({activeTrapLine.movesSan.length} plies)</span>
            <span className="font-mono tabular-nums">Move {trapViewPly}/{activeTrapLine.movesSan.length}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-1 gap-y-1 text-[11px] font-mono">
            <button
              type="button"
              onClick={() => onSelectTrapPly(0)}
              className={`px-1.5 py-0.5 rounded font-semibold ${
                trapViewPly === 0 ? 'app-primary-btn' : 'app-surface-subtle hover:opacity-85'
              }`}
              title="Jump to starting position (Move 0)"
            >
              Start
            </button>
            {activeTrapLine.movesSan.map((san, idx) => {
              const ply = idx + 1;
              const isCurrent = trapViewPly === ply;
              const isSetup = idx < activeTrapLine.drillStartPly;
              return (
                <React.Fragment key={`${activeTrapLine.id}-mv-${idx}`}>
                  {idx % 2 === 0 && (
                    <span className="opacity-50 pl-0.5">{Math.floor(idx / 2) + 1}.</span>
                  )}
                  <button
                    type="button"
                    onClick={() => onSelectTrapPly(ply)}
                    className={`px-1.5 py-0.5 rounded transition-colors ${
                      isCurrent
                        ? 'font-bold'
                        : isSetup
                        ? 'opacity-80 app-surface-subtle hover:opacity-100'
                        : 'font-semibold app-surface-subtle hover:opacity-90'
                    }`}
                    style={
                      isCurrent
                        ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                        : undefined
                    }
                    title={isSetup ? 'Opening setup move from start' : 'Trap / defense move'}
                  >
                    {san}
                  </button>
                </React.Fragment>
              );
            })}
          </div>
        </div>

        <p className="text-[11.5px] leading-snug opacity-90">
          {activeTrapLine.summary}
        </p>
      </div>
    );
  }

  return null;
});
