import React from 'react';
import {Check, Flame, Puzzle, RotateCcw, Swords} from 'lucide-react';
import {DailyPlanStep, DailyPlanStepId} from '../chess/dailyPlan';

interface DailyPlanCardProps {
  steps: DailyPlanStep[];
  streak: number;
  onSelectStep: (stepId: DailyPlanStepId) => void;
}

export const DailyPlanCard: React.FC<DailyPlanCardProps> = ({
  steps,
  streak,
  onSelectStep,
}) => {
  const completedCount = steps.filter((s) => s.completed).length;
  const allDone = completedCount === steps.length;

  const iconFor = (id: DailyPlanStepId) => {
    switch (id) {
      case 'puzzle':
        return <Puzzle className="w-4 h-4 shrink-0" />;
      case 'mistake':
        return <RotateCcw className="w-4 h-4 shrink-0" />;
      case 'play':
        return <Swords className="w-4 h-4 shrink-0" />;
    }
  };

  return (
    <section
      aria-label="Daily 3-minute plan"
      className="rounded-2xl p-3.5 sm:p-4 border app-border-subtle app-surface-subtle space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-xs font-bold tracking-tight flex items-center gap-2">
            <span>Daily 3-Minute Plan</span>
            <span className="font-mono text-[11px] font-semibold app-muted tabular-nums">
              {completedCount}/{steps.length}
            </span>
          </h2>
          <p className="text-[11px] app-muted">
            {allDone
              ? 'All done for today. Come back tomorrow to grow your streak.'
              : 'Short, focused steps to improve a little every day'}
          </p>
        </div>

        {streak > 0 && (
          <div
            className="shrink-0 inline-flex items-center gap-1 text-xs font-bold font-mono tabular-nums px-2 py-1 rounded-lg"
            style={{
              backgroundColor: 'var(--app-primary-soft)',
              color: 'var(--app-primary)',
            }}
            title={`${streak}-day daily plan streak`}
          >
            <Flame className="w-3.5 h-3.5" />
            <span>{streak}d</span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {steps.map((step) => (
          <button
            key={step.id}
            type="button"
            onClick={() => onSelectStep(step.id)}
            className="min-h-[58px] px-3 py-2.5 rounded-xl border text-left flex items-start gap-2.5 transition-all hover:opacity-90"
            style={
              step.completed
                ? {
                    backgroundColor: 'var(--app-primary-soft)',
                    borderColor: 'var(--app-primary-border)',
                  }
                : {
                    backgroundColor: 'var(--app-surface)',
                    borderColor: 'var(--app-border-subtle)',
                  }
            }
          >
            <span
              className="w-7 h-7 rounded-lg inline-flex items-center justify-center shrink-0 mt-0.5"
              style={
                step.completed
                  ? {
                      backgroundColor: 'var(--app-primary)',
                      color: 'var(--app-primary-ink)',
                    }
                  : {
                      backgroundColor: 'var(--app-primary-soft)',
                      color: 'var(--app-primary)',
                    }
              }
            >
              {step.completed ? <Check className="w-4 h-4" /> : iconFor(step.id)}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold truncate">{step.title}</div>
              <div className="text-[11px] app-muted leading-snug line-clamp-2">
                {step.subtitle}
              </div>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
};

interface DailyPlanStripProps {
  steps: DailyPlanStep[];
  streak: number;
  onSelectStep: (stepId: DailyPlanStepId) => void;
}

/**
 * Compact horizontally swipeable strip placed below the Play stage header
 * and above the board so users can launch daily guided steps right on arrival.
 */
export const DailyPlanStrip: React.FC<DailyPlanStripProps> = ({
  steps,
  streak,
  onSelectStep,
}) => {
  const completedCount = steps.filter((s) => s.completed).length;

  const iconFor = (id: DailyPlanStepId) => {
    switch (id) {
      case 'puzzle':
        return <Puzzle className="w-3.5 h-3.5 shrink-0" />;
      case 'mistake':
        return <RotateCcw className="w-3.5 h-3.5 shrink-0" />;
      case 'play':
        return <Swords className="w-3.5 h-3.5 shrink-0" />;
    }
  };

  return (
    <div
      aria-label="Daily 3-minute plan"
      className="w-full overflow-x-auto no-scrollbar snap-x snap-mandatory flex items-center gap-1.5 py-0.5"
    >
      <div
        className="shrink-0 snap-start px-2 py-1.5 rounded-xl app-surface-subtle text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
        title="Daily 3-Minute Plan progress"
      >
        <span className="app-muted">Today</span>
        <span className="font-mono font-bold tabular-nums" style={{color: 'var(--app-primary)'}}>
          {completedCount}/{steps.length}
        </span>
        {streak > 0 && (
          <span
            className="inline-flex items-center gap-0.5 font-mono font-bold tabular-nums pl-1 border-l app-border-subtle"
            style={{color: 'var(--app-primary)'}}
          >
            <Flame className="w-3 h-3" />
            {streak}d
          </span>
        )}
      </div>

      {steps.map((step) => (
        <button
          key={step.id}
          type="button"
          onClick={() => onSelectStep(step.id)}
          className="shrink-0 snap-start min-h-[34px] px-2.5 py-1 rounded-xl border text-xs inline-flex items-center gap-1.5 whitespace-nowrap transition-opacity hover:opacity-90"
          style={
            step.completed
              ? {
                  backgroundColor: 'var(--app-primary-soft)',
                  borderColor: 'var(--app-primary-border)',
                  color: 'var(--app-primary)',
                }
              : {
                  backgroundColor: 'var(--app-surface)',
                  borderColor: 'var(--app-border-subtle)',
                  color: 'var(--app-text)',
                }
          }
          title={step.subtitle}
        >
          {step.completed ? (
            <Check className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <span style={{color: 'var(--app-primary)'}}>{iconFor(step.id)}</span>
          )}
          <span className="font-semibold text-[11.5px]">{step.title}</span>
        </button>
      ))}
    </div>
  );
};
