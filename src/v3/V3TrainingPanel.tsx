import React, {useState} from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Brain,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Lightbulb,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Swords,
  Trash2,
} from 'lucide-react';
import {Square} from 'chess.js';
import {
  BLIND_CALC_DRILLS,
  BlindCalcDrill,
  OPENING_TRAPS,
  OpeningTrap,
  QUIZ_CATEGORIES,
  QuizCategory,
  STRATEGY_QUIZZES,
  StrategyQuiz,
} from '../chess/trainingData';
import {TrainingProgress} from '../chess/drillsStorage';

export type TrainingSubTab = 'calc' | 'quizzes' | 'traps';
export type TrapMode = 'execute' | 'refute';

interface V3TrainingPanelProps {
  subTab: TrainingSubTab;
  onSubTabChange: (tab: TrainingSubTab) => void;
  progress: TrainingProgress;

  // Blind Calculation state
  calcDrill: BlindCalcDrill;
  calcIndex: number;
  calcTotal: number;
  onSelectCalcIndex: (index: number) => void;
  calcUserSans: string[];
  calcPendingFrom: Square | null;
  calcErrorMsg: string | null;
  calcStatus: 'composing' | 'solved' | 'wrong';
  calcReplayStep: number | null;
  onAddCalcSan: (san: string) => void;
  onBackspaceCalc: () => void;
  onClearCalc: () => void;
  onVerifyCalc: () => void;
  onCalcReplayStepChange: (step: number | null) => void;

  // Topic Quizzes state
  quiz: StrategyQuiz;
  quizCategory: QuizCategory | 'All';
  onQuizCategoryChange: (cat: QuizCategory | 'All') => void;
  quizFilteredCount: number;
  quizFilteredIndex: number;
  onSelectQuizIndex: (idx: number) => void;
  quizStatus: 'playing' | 'correct' | 'wrong';
  quizSelectedChoice: number | null;
  quizShowIdeas: boolean;
  onSelectQuizChoice: (idx: number) => void;
  onToggleQuizIdeas: () => void;
  onRetryQuiz: () => void;
  onNextQuiz: () => void;

  // Opening Traps & Refutations state
  trap: OpeningTrap;
  trapIndex: number;
  trapMode: TrapMode;
  onSelectTrapIndex: (idx: number) => void;
  onTrapModeChange: (mode: TrapMode) => void;
  trapStatus: 'playing' | 'solved' | 'wrong';
  trapStepIndex: number;
  trapTotalSteps: number;
  trapShowHint: boolean;
  trapPromptText: string;
  onToggleTrapHint: () => void;
  onRestartTrap: () => void;
  onNextTrap: () => void;
}

export const V3TrainingPanel: React.FC<V3TrainingPanelProps> = ({
  subTab,
  onSubTabChange,
  progress,
  calcDrill,
  calcIndex,
  calcTotal,
  onSelectCalcIndex,
  calcUserSans,
  calcPendingFrom,
  calcErrorMsg,
  calcStatus,
  calcReplayStep,
  onAddCalcSan,
  onBackspaceCalc,
  onClearCalc,
  onVerifyCalc,
  onCalcReplayStepChange,
  quiz,
  quizCategory,
  onQuizCategoryChange,
  quizFilteredCount,
  quizFilteredIndex,
  onSelectQuizIndex,
  quizStatus,
  quizSelectedChoice,
  quizShowIdeas,
  onSelectQuizChoice,
  onToggleQuizIdeas,
  onRetryQuiz,
  onNextQuiz,
  trap,
  trapIndex,
  trapMode,
  onSelectTrapIndex,
  onTrapModeChange,
  trapStatus,
  trapStepIndex,
  trapTotalSteps,
  trapShowHint,
  trapPromptText,
  onToggleTrapHint,
  onRestartTrap,
  onNextTrap,
}) => {
  const [sanInput, setSanInput] = useState('');

  const handleSubmitSan = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = sanInput.trim();
    if (!clean) return;
    onAddCalcSan(clean);
    setSanInput('');
  };

  return (
    <div className="space-y-4">
      {/* Sub-navigation tabs */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl v3-surface-subtle">
        {[
          {id: 'calc' as const, label: 'Calculate', icon: <Brain className="w-3.5 h-3.5" />},
          {id: 'quizzes' as const, label: 'Quizzes', icon: <Sparkles className="w-3.5 h-3.5" />},
          {id: 'traps' as const, label: 'Traps', icon: <ShieldAlert className="w-3.5 h-3.5" />},
        ].map((item) => {
          const active = subTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSubTabChange(item.id)}
              className="min-h-[36px] px-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              style={
                active
                  ? {backgroundColor: 'var(--v3-primary)', color: 'var(--v3-primary-ink)'}
                  : {color: 'var(--v3-muted)'}
              }
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* ================= BLIND CALCULATION VARIATION TRAINER ================= */}
      {subTab === 'calc' && (
        <div className="space-y-3.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold">
              #{calcIndex + 1}/{calcTotal} · {calcDrill.title}
            </span>
            <span className="font-mono text-[11px]" style={{color: 'var(--v3-muted)'}}>
              Solved {progress.calcSolvedIds.length}/{BLIND_CALC_DRILLS.length} · Streak {progress.calcStreak}
            </span>
          </div>

          <div className="p-3 rounded-2xl v3-surface-subtle space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold" style={{color: 'var(--v3-primary)'}}>
                {calcDrill.side === 'w' ? 'White to move' : 'Black to move'} · {calcDrill.solutionSan.length}-ply line
              </span>
              <span className="text-[11px]" style={{color: 'var(--v3-muted)'}}>
                {calcDrill.theme}
              </span>
            </div>
            <p className="text-xs leading-relaxed" style={{color: 'var(--v3-muted)'}}>
              Calculate the full forced line in your head without moving pieces. Tap source &amp; destination squares on the frozen board (or enter SAN below).
            </p>
            {calcPendingFrom && (
              <div className="text-[11px] font-semibold" style={{color: 'var(--v3-primary)'}}>
                From square: <span className="font-mono uppercase">{calcPendingFrom}</span> — tap target square on board
              </div>
            )}
          </div>

          {/* Composed candidate line */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium" style={{color: 'var(--v3-muted)'}}>
                Your mental variation ({calcUserSans.length}/{calcDrill.solutionSan.length} plies)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onBackspaceCalc}
                  disabled={calcUserSans.length === 0 || calcStatus !== 'composing'}
                  className="min-h-[28px] px-2 rounded-lg v3-surface-subtle text-[11px] font-semibold disabled:opacity-40"
                >
                  Undo ply
                </button>
                <button
                  type="button"
                  onClick={onClearCalc}
                  aria-label="Clear variation"
                  className="min-h-[28px] px-2 rounded-lg v3-surface-subtle text-[11px] font-semibold inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            <div className="min-h-[46px] p-2.5 rounded-2xl v3-card border flex flex-wrap items-center gap-1.5 font-mono text-xs" style={{borderColor: 'var(--v3-border-subtle)'}}>
              {calcUserSans.length === 0 ? (
                <span className="text-[11px] font-sans" style={{color: 'var(--v3-muted)'}}>
                  Tap squares on the frozen board or type SAN…
                </span>
              ) : (
                calcUserSans.map((san, idx) => (
                  <span key={`${idx}-${san}`} className="px-2 py-0.5 rounded-lg v3-surface-subtle font-semibold">
                    {idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}. ` : ''}
                    {san}
                  </span>
                ))
              )}
            </div>

            {calcErrorMsg && <p className="text-[11px] text-rose-500 font-medium">{calcErrorMsg}</p>}

            {calcStatus === 'composing' && (
              <form onSubmit={handleSubmitSan} className="flex gap-1.5">
                <input
                  type="text"
                  value={sanInput}
                  onChange={(e) => setSanInput(e.target.value)}
                  placeholder="Enter SAN (e.g. Bxf7+, Ke7)"
                  className="flex-1 min-w-0 min-h-[38px] px-3 rounded-xl font-mono text-xs v3-input"
                />
                <button
                  type="submit"
                  className="min-h-[38px] px-3 rounded-xl text-xs font-semibold v3-secondary-btn shrink-0"
                >
                  Add
                </button>
              </form>
            )}
          </div>

          {calcStatus === 'composing' ? (
            <button
              type="button"
              onClick={onVerifyCalc}
              disabled={calcUserSans.length === 0}
              className="w-full min-h-[42px] rounded-2xl text-xs font-semibold v3-primary-btn disabled:opacity-45 inline-flex items-center justify-center gap-1.5"
            >
              <Check className="w-4 h-4" />
              <span>Verify Variation</span>
            </button>
          ) : (
            <div
              className={`p-3 rounded-2xl border space-y-2.5 ${
                calcStatus === 'solved'
                  ? 'bg-emerald-500/10 border-emerald-500/30'
                  : 'bg-rose-500/10 border-rose-500/30'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs font-bold">
                <span className={calcStatus === 'solved' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}>
                  {calcStatus === 'solved' ? 'Calculation Verified!' : 'Line Mismatch'}
                </span>
                <span className="font-mono text-[11px]">
                  Solution: {calcDrill.solutionSan.join(' ')}
                </span>
              </div>
              <p className="text-xs leading-relaxed opacity-90">{calcDrill.explanation}</p>

              {/* Visual Replay Controls */}
              <div className="flex items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      const cur = calcReplayStep ?? 0;
                      onCalcReplayStepChange(Math.max(0, cur - 1));
                    }}
                    disabled={(calcReplayStep ?? 0) === 0}
                    className="min-h-[32px] px-2.5 rounded-xl v3-card text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-35"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Step</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const cur = calcReplayStep ?? 0;
                      onCalcReplayStepChange(Math.min(calcDrill.solutionSan.length, cur + 1));
                    }}
                    disabled={(calcReplayStep ?? 0) >= calcDrill.solutionSan.length}
                    className="min-h-[32px] px-2.5 rounded-xl v3-card text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-35"
                  >
                    <span>Play Line</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  {calcStatus === 'wrong' && (
                    <button
                      type="button"
                      onClick={onClearCalc}
                      className="min-h-[32px] px-3 rounded-xl v3-secondary-btn text-xs font-semibold"
                    >
                      Retry
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onSelectCalcIndex((calcIndex + 1) % calcTotal)}
                    className="min-h-[32px] px-3 rounded-xl v3-primary-btn text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <span>Next</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Drill index quick list */}
          <div className="space-y-1 max-h-[160px] overflow-y-auto thin-scroll pr-0.5">
            {BLIND_CALC_DRILLS.map((d, i) => {
              const solved = progress.calcSolvedIds.includes(d.id);
              const active = i === calcIndex;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onSelectCalcIndex(i)}
                  className="w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-xs transition-colors"
                  style={
                    active
                      ? {backgroundColor: 'var(--v3-primary-soft)', color: 'var(--v3-primary)'}
                      : {backgroundColor: 'var(--v3-surface-subtle)'}
                  }
                >
                  <span className="font-semibold truncate">
                    {i + 1}. {d.title}
                  </span>
                  <span className="text-[11px] shrink-0 flex items-center gap-1" style={{color: 'var(--v3-muted)'}}>
                    <span>{d.solutionSan.length}p</span>
                    {solved && <Check className="w-3.5 h-3.5 text-emerald-500" />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ================= MULTI-TOPIC STRATEGY & ENDGAME QUIZZES ================= */}
      {subTab === 'quizzes' && (
        <div className="space-y-3.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold">
              {quiz.category} · {quizFilteredIndex + 1}/{quizFilteredCount}
            </span>
            <span className="font-mono text-[11px]" style={{color: 'var(--v3-muted)'}}>
              Mastered {progress.quizSolvedIds.length}/{STRATEGY_QUIZZES.length}
            </span>
          </div>

          {/* Topic filter strip */}
          <div className="flex items-center gap-1 overflow-x-auto thin-scroll pb-1">
            {(['All', ...QUIZ_CATEGORIES] as const).map((cat) => {
              const active = quizCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => onQuizCategoryChange(cat)}
                  className="min-h-[30px] px-2.5 rounded-xl text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors"
                  style={
                    active
                      ? {backgroundColor: 'var(--v3-primary)', color: 'var(--v3-primary-ink)'}
                      : {backgroundColor: 'var(--v3-surface-subtle)', color: 'var(--v3-muted)'}
                  }
                >
                  {cat}
                </button>
              );
            })}
          </div>

          <div className="p-3 rounded-2xl v3-surface-subtle space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold">{quiz.title}</h3>
              {progress.quizSolvedIds.includes(quiz.id) && (
                <Check className="w-4 h-4 text-emerald-500 shrink-0" />
              )}
            </div>
            <p className="text-xs leading-relaxed" style={{color: 'var(--v3-text)'}}>
              {quiz.prompt}
            </p>
          </div>

          {quiz.kind === 'choice' && quiz.choices ? (
            <div className="space-y-1.5">
              {quiz.choices.map((choice, idx) => {
                const isSelected = quizSelectedChoice === idx;
                const isCorrect = idx === quiz.correctChoiceIndex;
                let cls = 'v3-card hover:opacity-90 border';
                let style: React.CSSProperties = {borderColor: 'var(--v3-border-subtle)'};
                if (quizStatus !== 'playing') {
                  if (isCorrect) {
                    cls = 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300';
                    style = {};
                  } else if (isSelected && !isCorrect) {
                    cls = 'bg-rose-500/15 border border-rose-500/40 text-rose-600 dark:text-rose-400';
                    style = {};
                  }
                }
                return (
                  <button
                    key={choice}
                    type="button"
                    disabled={quizStatus !== 'playing'}
                    onClick={() => onSelectQuizChoice(idx)}
                    className={`w-full p-3 rounded-2xl text-left text-xs font-medium transition-colors flex items-start gap-2.5 ${cls}`}
                    style={style}
                  >
                    <span className="font-mono font-bold opacity-60 shrink-0">
                      {String.fromCharCode(65 + idx)}.
                    </span>
                    <span className="leading-snug">{choice}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="p-3 rounded-2xl border text-xs flex items-center justify-between gap-2" style={{borderColor: 'var(--v3-border-subtle)'}}>
              <span className="font-medium" style={{color: 'var(--v3-muted)'}}>
                {quizStatus === 'playing'
                  ? `Play ${quiz.orientation === 'w' ? 'White' : 'Black'}'s best move directly on the board`
                  : quizStatus === 'correct'
                  ? `Played ${quiz.solutionSan}!`
                  : `Best was ${quiz.solutionSan}`}
              </span>
              {(quiz.highlights?.length || quiz.arrows?.length) ? (
                <button
                  type="button"
                  onClick={onToggleQuizIdeas}
                  className="min-h-[30px] px-2.5 rounded-xl v3-surface-subtle text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
                >
                  <Eye className="w-3.5 h-3.5" style={{color: 'var(--v3-primary)'}} />
                  <span>{quizShowIdeas ? 'Hide Ideas' : 'Key Squares'}</span>
                </button>
              ) : null}
            </div>
          )}

          {quizStatus !== 'playing' && (
            <div
              className={`p-3 rounded-2xl border space-y-2.5 ${
                quizStatus === 'correct'
                  ? 'bg-emerald-500/10 border-emerald-500/30'
                  : 'bg-rose-500/10 border-rose-500/30'
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`text-xs font-bold ${
                    quizStatus === 'correct'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-500'
                  }`}
                >
                  {quizStatus === 'correct' ? 'Correct Concept!' : 'Not Quite'}
                </span>
                {(quiz.highlights?.length || quiz.arrows?.length) && quiz.kind === 'choice' ? (
                  <button
                    type="button"
                    onClick={onToggleQuizIdeas}
                    className="text-[11px] font-semibold hover:underline"
                    style={{color: 'var(--v3-primary)'}}
                  >
                    {quizShowIdeas ? 'Hide Arrows' : 'Show Board Ideas'}
                  </button>
                ) : null}
              </div>
              <p className="text-xs leading-relaxed opacity-90">{quiz.explanation}</p>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onSelectQuizIndex((quizFilteredIndex - 1 + quizFilteredCount) % quizFilteredCount)}
              className="min-h-[38px] px-3 rounded-xl v3-surface-subtle text-xs font-semibold inline-flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </button>
            {quizStatus === 'wrong' && (
              <button
                type="button"
                onClick={onRetryQuiz}
                className="min-h-[38px] px-3 rounded-xl v3-secondary-btn text-xs font-semibold inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            )}
            <button
              type="button"
              onClick={onNextQuiz}
              className="min-h-[38px] px-4 rounded-xl v3-primary-btn text-xs font-semibold inline-flex items-center gap-1 ml-auto"
            >
              <span>Next Quiz</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* ================= OPENING TRAP & REFUTATION DRILLS ================= */}
      {subTab === 'traps' && (
        <div className="space-y-3.5">
          {/* Role switch: Execute vs Refute */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onTrapModeChange('execute')}
              className="min-h-[38px] px-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              style={
                trapMode === 'execute'
                  ? {backgroundColor: 'var(--v3-primary)', color: 'var(--v3-primary-ink)'}
                  : {backgroundColor: 'var(--v3-surface-subtle)', color: 'var(--v3-text)'}
              }
            >
              <Swords className="w-3.5 h-3.5" />
              <span>Execute Trap</span>
            </button>
            <button
              type="button"
              onClick={() => onTrapModeChange('refute')}
              className="min-h-[38px] px-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              style={
                trapMode === 'refute'
                  ? {backgroundColor: 'var(--v3-primary)', color: 'var(--v3-primary-ink)'}
                  : {backgroundColor: 'var(--v3-surface-subtle)', color: 'var(--v3-text)'}
              }
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Refute Trap</span>
            </button>
          </div>

          <div className="p-3 rounded-2xl v3-surface-subtle space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold">
                {trap.eco} · {trap.name}
              </span>
              <span className="font-mono text-[11px]" style={{color: 'var(--v3-muted)'}}>
                Step {Math.min(trapStepIndex, trapTotalSteps)}/{trapTotalSteps}
              </span>
            </div>
            <p className="text-xs leading-relaxed" style={{color: 'var(--v3-muted)'}}>
              {trapMode === 'execute' ? trap.summary : trap.keyIdea}
            </p>
            <div className="text-xs font-semibold pt-0.5" style={{color: 'var(--v3-primary)'}}>
              {trapPromptText}
            </div>
          </div>

          {trapStatus === 'solved' && (
            <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-2">
              <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                {trapMode === 'execute' ? 'Trap Executed!' : 'Trap Refuted!'}
              </div>
              <p className="text-xs leading-relaxed opacity-90">
                {trapMode === 'execute' ? trap.keyIdea : trap.summary}
              </p>
            </div>
          )}

          {trapStatus === 'wrong' && (
            <div className="p-2.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-rose-500">
                Not the trap move — try again or use Hint.
              </span>
              <button
                type="button"
                onClick={onRestartTrap}
                className="min-h-[30px] px-2.5 rounded-lg v3-secondary-btn font-semibold shrink-0"
              >
                Reset
              </button>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onToggleTrapHint}
              className="min-h-[36px] px-3 rounded-xl v3-surface-subtle text-xs font-semibold inline-flex items-center gap-1"
            >
              <Lightbulb className="w-3.5 h-3.5" style={{color: 'var(--v3-primary)'}} />
              <span>{trapShowHint ? 'Hide Hint' : 'Hint'}</span>
            </button>
            <button
              type="button"
              onClick={onRestartTrap}
              className="min-h-[36px] px-3 rounded-xl v3-surface-subtle text-xs font-semibold inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restart</span>
            </button>
            <button
              type="button"
              onClick={onNextTrap}
              className="min-h-[36px] px-3.5 rounded-xl v3-primary-btn text-xs font-semibold inline-flex items-center gap-1 ml-auto"
            >
              <span>Next Trap</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Trap catalog list */}
          <div className="space-y-1 max-h-[190px] overflow-y-auto thin-scroll pr-0.5">
            {OPENING_TRAPS.map((t, i) => {
              const execDone = progress.trapExecutedIds.includes(t.id);
              const refDone = progress.trapRefutedIds.includes(t.id);
              const active = i === trapIndex;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onSelectTrapIndex(i)}
                  className="w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-xs transition-colors"
                  style={
                    active
                      ? {backgroundColor: 'var(--v3-primary-soft)', color: 'var(--v3-primary)'}
                      : {backgroundColor: 'var(--v3-surface-subtle)'}
                  }
                >
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{t.name}</div>
                    <div className="text-[11px]" style={{color: 'var(--v3-muted)'}}>
                      {t.eco} · {t.trapSide === 'w' ? 'White Trap' : 'Black Trap'}
                    </div>
                  </div>
                  <div className="text-[10px] font-mono shrink-0 flex items-center gap-1.5" style={{color: 'var(--v3-muted)'}}>
                    {execDone && <span className="text-emerald-500 font-bold">Exec ✓</span>}
                    {refDone && <span className="text-emerald-500 font-bold">Ref ✓</span>}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
