import React, {useState} from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Brain,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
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
  TrapLine,
} from '../chess/trainingData';
import {STUDY_GAMES, StudyGame, StudyGameCategory} from '../chess/studyGamesData';
import type {ChessStudy} from '../chess/studiesStorage';
import {TrainingProgress} from '../chess/drillsStorage';

export type TrainingSubTab = 'quizzes' | 'traps' | 'calc' | 'study';
export type TrapMode = 'execute' | 'refute';

interface TrainingPanelProps {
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
  activeTrapLine: TrapLine;
  trapViewPly: number;
  onSelectTrapIndex: (idx: number) => void;
  onTrapModeChange: (mode: TrapMode) => void;
  onSelectTrapLine: (lineId: string) => void;
  onSelectTrapPly: (ply: number) => void;
  trapStatus: 'playing' | 'solved' | 'wrong';
  trapStepIndex: number;
  trapTotalSteps: number;
  trapShowHint: boolean;
  trapPromptText: string;
  onToggleTrapHint: () => void;
  onRestartTrap: () => void;
  onNextTrap: () => void;

  // Study Games state
  studyCategory: 'all' | 'personal' | StudyGameCategory;
  onStudyCategoryChange: (cat: 'all' | 'personal' | StudyGameCategory) => void;
  studyGames: StudyGame[];
  activeStudyGame: StudyGame;
  studyViewPly: number;
  onSelectStudyGame: (gameId: string) => void;
  onSelectStudyPly: (ply: number) => void;
  onOpenStudyInAnalyze: () => void;
  onOpenPlayerByName?: (name: string) => void;
  personalStudies?: ChessStudy[];
  activePersonalStudyId?: string | null;
  onSelectPersonalStudy?: (id: string) => void;
  onDeletePersonalStudy?: (id: string) => void;
  onOpenPersonalStudyInAnalyze?: (study: ChessStudy) => void;
}

export const TrainingPanel: React.FC<TrainingPanelProps> = ({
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
  activeTrapLine,
  trapViewPly,
  onSelectTrapIndex,
  onTrapModeChange,
  onSelectTrapLine,
  onSelectTrapPly,
  trapStatus,
  trapStepIndex,
  trapTotalSteps,
  trapShowHint,
  trapPromptText,
  onToggleTrapHint,
  onRestartTrap,
  onNextTrap,
  studyCategory,
  onStudyCategoryChange,
  studyGames,
  activeStudyGame,
  studyViewPly,
  onSelectStudyGame,
  onSelectStudyPly,
  onOpenStudyInAnalyze,
  onOpenPlayerByName,
  personalStudies = [],
  activePersonalStudyId = null,
  onSelectPersonalStudy,
  onDeletePersonalStudy,
  onOpenPersonalStudyInAnalyze,
}) => {
  const activePersonalStudy =
    personalStudies.find((s) => s.id === activePersonalStudyId) ?? personalStudies[0] ?? null;
  const [sanInput, setSanInput] = useState('');
  const [calcTier, setCalcTier] = useState<'all' | 'starter' | 'club' | 'advanced'>('all');

  const calcTierMatches = (plyCount: number, tier: 'all' | 'starter' | 'club' | 'advanced') => {
    if (tier === 'starter') return plyCount <= 3;
    if (tier === 'club') return plyCount === 4;
    if (tier === 'advanced') return plyCount >= 5;
    return true;
  };

  const handleSelectTier = (tier: 'all' | 'starter' | 'club' | 'advanced') => {
    setCalcTier(tier);
    const firstIdx = BLIND_CALC_DRILLS.findIndex((d) => calcTierMatches(d.solutionSan.length, tier));
    if (firstIdx >= 0) onSelectCalcIndex(firstIdx);
  };

  const calcAccuracyPlies = (() => {
    let matched = 0;
    const len = Math.min(calcUserSans.length, calcDrill.solutionSan.length);
    for (let i = 0; i < len; i += 1) {
      if (calcUserSans[i].replace(/[+#?!]+$/g, '') === calcDrill.solutionSan[i].replace(/[+#?!]+$/g, '')) {
        matched += 1;
      } else {
        break;
      }
    }
    return matched;
  })();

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
      <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl app-surface-subtle">
        {[
          {id: 'quizzes' as const, label: 'Quizzes', icon: <Sparkles className="w-3.5 h-3.5" />},
          {id: 'traps' as const, label: 'Traps', icon: <ShieldAlert className="w-3.5 h-3.5" />},
          {id: 'calc' as const, label: 'Calc', icon: <Brain className="w-3.5 h-3.5" />},
          {id: 'study' as const, label: 'Study', icon: <BookOpen className="w-3.5 h-3.5" />},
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
                  ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                  : {color: 'var(--app-muted)'}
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
          {/* Depth tier selector */}
          <div className="grid grid-cols-4 gap-1 p-1 rounded-xl app-surface-subtle">
            {[
              {id: 'all' as const, label: 'All'},
              {id: 'starter' as const, label: '2–3 ply'},
              {id: 'club' as const, label: '4 ply'},
              {id: 'advanced' as const, label: '5+ ply'},
            ].map((t) => {
              const active = calcTier === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleSelectTier(t.id)}
                  className="min-h-[28px] px-1.5 rounded-lg text-[10.5px] font-semibold transition-colors whitespace-nowrap"
                  style={
                    active
                      ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                      : {color: 'var(--app-muted)'}
                  }
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold truncate">
              #{calcIndex + 1}/{calcTotal} · {calcDrill.title}
            </span>
            <span className="font-mono text-[11px] shrink-0" style={{color: 'var(--app-muted)'}}>
              {progress.calcSolvedIds.length}/{BLIND_CALC_DRILLS.length}
              {(progress.calcBestDepth ?? 0) > 0 ? ` · Max ${progress.calcBestDepth}p` : ''}
            </span>
          </div>

          <div className="p-3 rounded-2xl app-surface-subtle space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold" style={{color: 'var(--app-primary)'}}>
                {calcDrill.side === 'w' ? 'White to move' : 'Black to move'} · {calcDrill.solutionSan.length}-ply line
              </span>
              <span className="text-[11px]" style={{color: 'var(--app-muted)'}}>
                {calcDrill.theme}
              </span>
            </div>
            <p className="text-xs leading-relaxed" style={{color: 'var(--app-muted)'}}>
              Calculate the full forced line in your head without moving pieces. Tap squares on the board or enter SAN below — live progress &amp; feedback stay visible under the board.
            </p>
            {calcPendingFrom && (
              <div className="text-[11px] font-semibold" style={{color: 'var(--app-primary)'}}>
                From square: <span className="font-mono uppercase">{calcPendingFrom}</span> — tap target square on board
              </div>
            )}
          </div>

          {/* Composed candidate line */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium" style={{color: 'var(--app-muted)'}}>
                Your mental variation ({calcUserSans.length}/{calcDrill.solutionSan.length} plies)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onBackspaceCalc}
                  disabled={calcUserSans.length === 0 || calcStatus !== 'composing'}
                  className="min-h-[28px] px-2 rounded-lg app-surface-subtle text-[11px] font-semibold disabled:opacity-40"
                >
                  Undo ply
                </button>
                <button
                  type="button"
                  onClick={onClearCalc}
                  aria-label="Clear variation"
                  className="min-h-[28px] px-2 rounded-lg app-surface-subtle text-[11px] font-semibold inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            <div className="min-h-[46px] p-2.5 rounded-2xl app-card border flex flex-wrap items-center gap-1.5 font-mono text-xs" style={{borderColor: 'var(--app-border-subtle)'}}>
              {calcUserSans.length === 0 ? (
                <span className="text-[11px] font-sans" style={{color: 'var(--app-muted)'}}>
                  Tap squares on the frozen board or type SAN…
                </span>
              ) : (
                calcUserSans.map((san, idx) => (
                  <span key={`${idx}-${san}`} className="px-2 py-0.5 rounded-lg app-surface-subtle font-semibold">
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
                  className="flex-1 min-w-0 min-h-[38px] px-3 rounded-xl font-mono text-xs app-input"
                />
                <button
                  type="submit"
                  className="min-h-[38px] px-3 rounded-xl text-xs font-semibold app-secondary-btn shrink-0"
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
              className="w-full min-h-[42px] rounded-2xl text-xs font-semibold app-primary-btn disabled:opacity-45 inline-flex items-center justify-center gap-1.5"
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
                  {calcStatus === 'solved'
                    ? 'Calculation Verified!'
                    : `Matched ${calcAccuracyPlies}/${calcDrill.solutionSan.length} plies`}
                </span>
                <span className="font-mono text-[11px] truncate">
                  {calcDrill.solutionSan.join(' ')}
                </span>
              </div>
              {calcStatus === 'wrong' && calcAccuracyPlies < calcDrill.solutionSan.length && (
                <div className="text-[11px] font-medium opacity-85">
                  First forcing move missed: ply {calcAccuracyPlies + 1}{' '}
                  <span className="font-mono font-bold">{calcDrill.solutionSan[calcAccuracyPlies]}</span>
                  {calcUserSans[calcAccuracyPlies] ? (
                    <>
                      {' '}
                      (you entered <span className="font-mono">{calcUserSans[calcAccuracyPlies]}</span>)
                    </>
                  ) : null}
                </div>
              )}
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
                    className="min-h-[32px] px-2.5 rounded-xl app-card text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-35"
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
                    className="min-h-[32px] px-2.5 rounded-xl app-card text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-35"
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
                      className="min-h-[32px] px-3 rounded-xl app-secondary-btn text-xs font-semibold"
                    >
                      Retry
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onSelectCalcIndex((calcIndex + 1) % calcTotal)}
                    className="min-h-[32px] px-3 rounded-xl app-primary-btn text-xs font-semibold inline-flex items-center gap-1"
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
                      ? {backgroundColor: 'var(--app-primary-soft)', color: 'var(--app-primary)'}
                      : {backgroundColor: 'var(--app-surface-subtle)'}
                  }
                >
                  <span className="font-semibold truncate">
                    {i + 1}. {d.title}
                  </span>
                  <span className="text-[11px] shrink-0 flex items-center gap-1" style={{color: 'var(--app-muted)'}}>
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
            <span className="font-mono text-[11px]" style={{color: 'var(--app-muted)'}}>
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
                      ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                      : {backgroundColor: 'var(--app-surface-subtle)', color: 'var(--app-muted)'}
                  }
                >
                  {cat}
                </button>
              );
            })}
          </div>

          <div className="p-3 rounded-2xl app-surface-subtle space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold">{quiz.title}</h3>
              {progress.quizSolvedIds.includes(quiz.id) && (
                <Check className="w-4 h-4 text-emerald-500 shrink-0" />
              )}
            </div>
            <p className="text-xs leading-relaxed" style={{color: 'var(--app-text)'}}>
              {quiz.prompt}
            </p>
          </div>

          {quiz.kind === 'choice' && quiz.choices ? (
            <div className="space-y-1.5">
              {quiz.choices.map((choice, idx) => {
                const isSelected = quizSelectedChoice === idx;
                const isCorrect = idx === quiz.correctChoiceIndex;
                let cls = 'app-card hover:opacity-90 border';
                let style: React.CSSProperties = {borderColor: 'var(--app-border-subtle)'};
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
            <div className="p-3 rounded-2xl border text-xs flex items-center justify-between gap-2" style={{borderColor: 'var(--app-border-subtle)'}}>
              <span className="font-medium" style={{color: 'var(--app-muted)'}}>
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
                  className="min-h-[30px] px-2.5 rounded-xl app-surface-subtle text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
                >
                  <Eye className="w-3.5 h-3.5" style={{color: 'var(--app-primary)'}} />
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
                    style={{color: 'var(--app-primary)'}}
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
              className="min-h-[38px] px-3 rounded-xl app-surface-subtle text-xs font-semibold inline-flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </button>
            {quizStatus === 'wrong' && (
              <button
                type="button"
                onClick={onRetryQuiz}
                className="min-h-[38px] px-3 rounded-xl app-secondary-btn text-xs font-semibold inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            )}
            <button
              type="button"
              onClick={onNextQuiz}
              className="min-h-[38px] px-4 rounded-xl app-primary-btn text-xs font-semibold inline-flex items-center gap-1 ml-auto"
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
                  ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                  : {backgroundColor: 'var(--app-surface-subtle)', color: 'var(--app-text)'}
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
                  ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                  : {backgroundColor: 'var(--app-surface-subtle)', color: 'var(--app-text)'}
              }
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Refute Trap</span>
            </button>
          </div>

          <div className="p-3 rounded-2xl app-surface-subtle space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold">
                {trap.eco} · {trap.name}
              </span>
              <span className="font-mono text-[11px]" style={{color: 'var(--app-muted)'}}>
                Step {Math.min(trapStepIndex, trapTotalSteps)}/{trapTotalSteps}
              </span>
            </div>
            <p className="text-xs leading-relaxed" style={{color: 'var(--app-muted)'}}>
              {activeTrapLine.summary}
            </p>
            <div className="text-xs font-semibold pt-0.5" style={{color: 'var(--app-primary)'}}>
              {trapPromptText}
            </div>
          </div>

          {/* All Lines for This Trap (Execute + Refute sidelines) */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold" style={{color: 'var(--app-muted)'}}>
              Trap Lines &amp; Defenses ({trap.lines.length})
            </div>
            <div className="space-y-1 max-h-[148px] overflow-y-auto thin-scroll pr-0.5">
              {trap.lines.map((line) => {
                const isSelected = line.id === activeTrapLine.id;
                return (
                  <button
                    key={line.id}
                    type="button"
                    onClick={() => onSelectTrapLine(line.id)}
                    className="w-full px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2 text-left text-xs transition-colors"
                    style={
                      isSelected
                        ? {backgroundColor: 'var(--app-primary-soft)', color: 'var(--app-primary)'}
                        : {backgroundColor: 'var(--app-surface-subtle)'}
                    }
                  >
                    <span className="font-medium truncate">{line.name}</span>
                    <span
                      className={`text-[10px] font-semibold uppercase tracking-wide shrink-0 ${
                        line.kind === 'execute' ? 'text-amber-500' : 'text-emerald-500'
                      }`}
                    >
                      {line.kind === 'execute' ? 'Trap' : 'Refute'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Full Move Sequence from Starting Position (Move 0) */}
          <div className="p-2.5 rounded-2xl app-surface-subtle space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold" style={{color: 'var(--app-muted)'}}>
                Moves from Starting Position
              </span>
              <button
                type="button"
                onClick={() => onSelectTrapPly(0)}
                className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold ${
                  trapViewPly === 0 ? 'app-primary-btn' : 'app-card hover:opacity-80'
                }`}
              >
                Start (0)
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-x-1 gap-y-1 text-xs font-mono">
              {activeTrapLine.movesSan.map((san, idx) => {
                const ply = idx + 1;
                const isCurrent = trapViewPly === ply;
                const isSetup = idx < activeTrapLine.drillStartPly;
                return (
                  <React.Fragment key={`${activeTrapLine.id}-${idx}`}>
                    {idx % 2 === 0 && (
                      <span className="text-[11px] opacity-55 pl-0.5">{Math.floor(idx / 2) + 1}.</span>
                    )}
                    <button
                      type="button"
                      onClick={() => onSelectTrapPly(ply)}
                      className={`px-1.5 py-0.5 rounded transition-colors ${
                        isCurrent
                          ? 'font-bold'
                          : isSetup
                          ? 'opacity-75 hover:opacity-100'
                          : 'font-semibold hover:opacity-90'
                      }`}
                      style={
                        isCurrent
                          ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                          : isSetup
                          ? {backgroundColor: 'transparent'}
                          : {backgroundColor: 'var(--app-card-bg)', color: 'var(--app-text)'}
                      }
                      title={isSetup ? 'Opening setup move' : 'Trap / refutation move'}
                    >
                      {san}
                    </button>
                  </React.Fragment>
                );
              })}
            </div>
          </div>

          {trapStatus === 'solved' && (
            <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-1.5">
              <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                {trapMode === 'execute' ? 'Trap Executed!' : 'Trap Refuted!'}
              </div>
              <p className="text-xs leading-relaxed opacity-90">
                {activeTrapLine.summary}
              </p>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onToggleTrapHint}
              className="min-h-[36px] px-3 rounded-xl app-surface-subtle text-xs font-semibold inline-flex items-center gap-1"
            >
              <Lightbulb className="w-3.5 h-3.5" style={{color: 'var(--app-primary)'}} />
              <span>{trapShowHint ? 'Hide Hint' : 'Hint'}</span>
            </button>
            <button
              type="button"
              onClick={onRestartTrap}
              className="min-h-[36px] px-3 rounded-xl app-surface-subtle text-xs font-semibold inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restart</span>
            </button>
            <button
              type="button"
              onClick={onNextTrap}
              className="min-h-[36px] px-3.5 rounded-xl app-primary-btn text-xs font-semibold inline-flex items-center gap-1 ml-auto"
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
                      ? {backgroundColor: 'var(--app-primary-soft)', color: 'var(--app-primary)'}
                      : {backgroundColor: 'var(--app-surface-subtle)'}
                  }
                >
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{t.name}</div>
                    <div className="text-[11px]" style={{color: 'var(--app-muted)'}}>
                      {t.eco} · {t.trapSide === 'w' ? 'White Trap' : 'Black Trap'}
                    </div>
                  </div>
                  <div className="text-[10px] font-mono shrink-0 flex items-center gap-1.5" style={{color: 'var(--app-muted)'}}>
                    {execDone && <span className="text-emerald-500 font-bold">Exec ✓</span>}
                    {refDone && <span className="text-emerald-500 font-bold">Ref ✓</span>}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ================= STUDY GAMES (ALL-TIME, MIKHAIL TAL, SAMAY RAINA) ================= */}
      {subTab === 'study' && (
        <div className="space-y-3">
          {/* Category filter chips */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', `All (${STUDY_GAMES.length})`],
                ['personal', `My Studies (${personalStudies.length})`],
                ['all_time', `All-Time (${STUDY_GAMES.filter((g) => g.category === 'all_time').length})`],
                ['tal', `Mikhail Tal (${STUDY_GAMES.filter((g) => g.category === 'tal').length})`],
                ['samay', `Samay Raina (${STUDY_GAMES.filter((g) => g.category === 'samay').length})`],
              ] as const
            ).map(([catId, label]) => {
              const active = studyCategory === catId;
              return (
                <button
                  key={catId}
                  type="button"
                  onClick={() => onStudyCategoryChange(catId)}
                  className="min-h-[30px] px-2.5 rounded-xl text-[11px] font-semibold transition-colors whitespace-nowrap"
                  style={
                    active
                      ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                      : {backgroundColor: 'var(--app-surface-subtle)', color: 'var(--app-muted)'}
                  }
                >
                  {label}
                </button>
              );
            })}
          </div>

          {studyCategory === 'personal' ? (
            <div className="space-y-2.5">
              {!activePersonalStudy ? (
                <div className="p-4 rounded-2xl app-surface-subtle text-center space-y-1.5">
                  <div className="text-xs font-semibold">No personal studies yet</div>
                  <p className="text-[11px] app-muted leading-snug">
                    Open any position in Analyze → Moves and tap Save Study to store move notes and side variations here.
                  </p>
                </div>
              ) : (
                <>
                  <div className="p-3 rounded-2xl app-surface-subtle space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold leading-snug truncate">
                          {activePersonalStudy.title}
                        </div>
                        <div className="text-[10.5px] app-muted">
                          {activePersonalStudy.movesSan.length} moves ·{' '}
                          {Object.keys(activePersonalStudy.notesByPly).length} notes ·{' '}
                          {activePersonalStudy.branches.length} branches
                        </div>
                      </div>
                      {onDeletePersonalStudy && (
                        <button
                          type="button"
                          onClick={() => onDeletePersonalStudy(activePersonalStudy.id)}
                          aria-label="Delete study"
                          title="Delete study"
                          className="p-1.5 rounded-lg opacity-60 hover:opacity-100 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {activePersonalStudy.notesByPly[studyViewPly] && (
                      <div className="p-2 rounded-xl app-card text-[11.5px] leading-snug">
                        <span className="font-semibold" style={{color: 'var(--app-primary)'}}>
                          Note (ply {studyViewPly}):{' '}
                        </span>
                        {activePersonalStudy.notesByPly[studyViewPly]}
                      </div>
                    )}

                    {activePersonalStudy.branches.filter((b) => b.anchorPly === studyViewPly).length > 0 && (
                      <div className="space-y-1">
                        {activePersonalStudy.branches
                          .filter((b) => b.anchorPly === studyViewPly)
                          .map((b) => (
                            <div key={b.id} className="px-2 py-1 rounded-lg app-card text-[11px] font-mono">
                              <span className="font-sans font-semibold opacity-75 mr-1">{b.label}:</span>
                              {b.movesSan.join(' ')}
                            </div>
                          ))}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        onOpenPersonalStudyInAnalyze
                          ? onOpenPersonalStudyInAnalyze(activePersonalStudy)
                          : onOpenStudyInAnalyze()
                      }
                      className="w-full min-h-[34px] px-3 rounded-xl app-primary-btn text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open in Analyze &amp; Coach</span>
                    </button>

                    <div className="pt-2 border-t space-y-1.5" style={{borderColor: 'var(--app-border-subtle)'}}>
                      <div className="flex items-center justify-between text-[10.5px]" style={{color: 'var(--app-muted)'}}>
                        <span className="font-semibold">Study moves</span>
                        <span className="font-mono tabular-nums">
                          Move {studyViewPly}/{activePersonalStudy.movesSan.length}
                        </span>
                      </div>
                      <div className="max-h-[120px] overflow-y-auto thin-scroll flex flex-wrap items-center gap-x-1 gap-y-1 text-[11px] font-mono pr-0.5">
                        <button
                          type="button"
                          onClick={() => onSelectStudyPly(0)}
                          className={`px-1.5 py-0.5 rounded font-semibold ${
                            studyViewPly === 0 ? 'app-primary-btn' : 'app-card hover:opacity-85'
                          }`}
                        >
                          Start
                        </button>
                        {activePersonalStudy.movesSan.map((san, idx) => {
                          const ply = idx + 1;
                          const isCurrent = studyViewPly === ply;
                          const hasNote = Boolean(activePersonalStudy.notesByPly[ply]);
                          const hasBranch = activePersonalStudy.branches.some((b) => b.anchorPly === ply);
                          return (
                            <React.Fragment key={`${activePersonalStudy.id}-p-${idx}`}>
                              {idx % 2 === 0 && (
                                <span className="text-[10px] opacity-50 pl-0.5">{Math.floor(idx / 2) + 1}.</span>
                              )}
                              <button
                                type="button"
                                onClick={() => onSelectStudyPly(ply)}
                                className={`px-1.5 py-0.5 rounded transition-colors ${
                                  isCurrent
                                    ? 'font-bold'
                                    : hasNote || hasBranch
                                    ? 'font-semibold underline decoration-dotted'
                                    : 'hover:opacity-90'
                                }`}
                                style={
                                  isCurrent
                                    ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                                    : {backgroundColor: 'var(--app-card-bg)', color: 'var(--app-text)'}
                                }
                              >
                                {san}
                              </button>
                            </React.Fragment>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5 max-h-[240px] overflow-y-auto thin-scroll pr-0.5">
                    {personalStudies.map((s) => {
                      const active = s.id === activePersonalStudy.id;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => onSelectPersonalStudy?.(s.id)}
                          className="w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-xs transition-colors"
                          style={
                            active
                              ? {backgroundColor: 'var(--app-primary-soft)', color: 'var(--app-primary)'}
                              : {backgroundColor: 'var(--app-surface-subtle)'}
                          }
                        >
                          <div className="min-w-0">
                            <div className="font-semibold truncate">{s.title}</div>
                            <div className="text-[10.5px] truncate" style={{color: 'var(--app-muted)'}}>
                              {s.movesSan.length} plies · {Object.keys(s.notesByPly).length} notes · {s.branches.length} branches
                            </div>
                          </div>
                          <span className="text-[10px] font-mono opacity-65 shrink-0">
                            {s.updatedAt.slice(0, 10)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          ) : (
          <>

          {/* Active Study Game Card */}
          <div className="p-3 rounded-2xl app-surface-subtle space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold leading-snug">{activeStudyGame.title}</div>
                <div className="text-[11px] mt-0.5 flex flex-wrap items-center gap-x-1 gap-y-0.5" style={{color: 'var(--app-muted)'}}>
                  {onOpenPlayerByName ? (
                    <button
                      type="button"
                      onClick={() => onOpenPlayerByName(activeStudyGame.white)}
                      className="font-semibold hover:underline"
                      style={{color: 'var(--app-text)'}}
                    >
                      {activeStudyGame.white}
                    </button>
                  ) : (
                    <span className="font-semibold" style={{color: 'var(--app-text)'}}>{activeStudyGame.white}</span>
                  )}
                  <span>vs</span>
                  {onOpenPlayerByName ? (
                    <button
                      type="button"
                      onClick={() => onOpenPlayerByName(activeStudyGame.black)}
                      className="font-semibold hover:underline"
                      style={{color: 'var(--app-text)'}}
                    >
                      {activeStudyGame.black}
                    </button>
                  ) : (
                    <span className="font-semibold" style={{color: 'var(--app-text)'}}>{activeStudyGame.black}</span>
                  )}
                  <span>· {activeStudyGame.result}</span>
                </div>
              </div>
              <span
                className="px-1.5 py-0.5 rounded-lg text-[10px] font-mono font-bold shrink-0"
                style={{backgroundColor: 'var(--app-primary-soft)', color: 'var(--app-primary)'}}
              >
                {activeStudyGame.eco || activeStudyGame.date.slice(0, 4)}
              </span>
            </div>

            <div className="text-[10.5px]" style={{color: 'var(--app-muted)'}}>
              {activeStudyGame.opening} · {activeStudyGame.event} ({activeStudyGame.date})
            </div>

            <p className="text-[11.5px] leading-relaxed opacity-90">
              {activeStudyGame.moveNotes?.[studyViewPly] ?? activeStudyGame.summary}
            </p>

            <button
              type="button"
              onClick={onOpenStudyInAnalyze}
              className="w-full min-h-[34px] px-3 rounded-xl app-primary-btn text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open in Analyze &amp; Coach</span>
            </button>

            {/* Full clickable move history from Start (0) */}
            <div className="pt-2 border-t space-y-1.5" style={{borderColor: 'var(--app-border-subtle)'}}>
              <div className="flex items-center justify-between text-[10.5px]" style={{color: 'var(--app-muted)'}}>
                <span className="font-semibold">All moves from start</span>
                <span className="font-mono tabular-nums">
                  Move {studyViewPly}/{activeStudyGame.movesSan.length}
                </span>
              </div>
              <div className="max-h-[120px] overflow-y-auto thin-scroll flex flex-wrap items-center gap-x-1 gap-y-1 text-[11px] font-mono pr-0.5">
                <button
                  type="button"
                  onClick={() => onSelectStudyPly(0)}
                  className={`px-1.5 py-0.5 rounded font-semibold ${
                    studyViewPly === 0 ? 'app-primary-btn' : 'app-card hover:opacity-85'
                  }`}
                >
                  Start
                </button>
                {activeStudyGame.movesSan.map((san, idx) => {
                  const ply = idx + 1;
                  const isCurrent = studyViewPly === ply;
                  const hasNote = Boolean(activeStudyGame.moveNotes?.[ply]);
                  return (
                    <React.Fragment key={`${activeStudyGame.id}-p-${idx}`}>
                      {idx % 2 === 0 && (
                        <span className="text-[10px] opacity-50 pl-0.5">{Math.floor(idx / 2) + 1}.</span>
                      )}
                      <button
                        type="button"
                        onClick={() => onSelectStudyPly(ply)}
                        className={`px-1.5 py-0.5 rounded transition-colors ${
                          isCurrent ? 'font-bold' : hasNote ? 'font-semibold underline decoration-dotted' : 'hover:opacity-90'
                        }`}
                        style={
                          isCurrent
                            ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                            : {backgroundColor: 'var(--app-card-bg)', color: 'var(--app-text)'}
                        }
                        title={activeStudyGame.moveNotes?.[ply] || `Move ${Math.floor(idx / 2) + 1}`}
                      >
                        {san}
                      </button>
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Study Games catalog list */}
          <div className="space-y-1.5 max-h-[260px] overflow-y-auto thin-scroll pr-0.5">
            {studyGames.map((g) => {
              const active = g.id === activeStudyGame.id;
              const catLabel =
                g.category === 'tal' ? 'Tal' : g.category === 'samay' ? 'Samay' : 'Classic';
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => onSelectStudyGame(g.id)}
                  className="w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-xs transition-colors"
                  style={
                    active
                      ? {backgroundColor: 'var(--app-primary-soft)', color: 'var(--app-primary)'}
                      : {backgroundColor: 'var(--app-surface-subtle)'}
                  }
                >
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{g.title}</div>
                    <div className="text-[10.5px] truncate" style={{color: 'var(--app-muted)'}}>
                      {g.white} vs {g.black} · {g.opening}
                    </div>
                  </div>
                  <div className="flex flex-col items-end shrink-0 gap-0.5">
                    <span className="text-[10px] font-mono font-bold opacity-85">{g.result}</span>
                    <span className="text-[9.5px] opacity-65">{catLabel}</span>
                  </div>
                </button>
              );
            })}
          </div>
          </>
          )}
        </div>
      )}
    </div>
  );
};
