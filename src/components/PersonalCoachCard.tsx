import React, {useState} from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Flame,
  Minus,
  Play,
  Puzzle,
  RotateCcw,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  CoachPlanAction,
  CoachPuzzleTheme,
  CoachSkillStatus,
  PersonalCoachInsight,
} from '../chess/coachPlan';
import {DailyPlanStepId} from '../chess/dailyPlan';
import {AnalyzedMistakeMoment} from '../chess/mistakeAnalyzer';
import type {AdaptiveTrainingSchedule, ScheduledTrainingTask} from '../chess/trainingScheduler';

interface PersonalCoachCardProps {
  insight: PersonalCoachInsight;
  completedStepIds: DailyPlanStepId[];
  streak: number;
  adaptiveSchedule?: AdaptiveTrainingSchedule;
  onSelectAction: (action: CoachPlanAction, focusMoments: AnalyzedMistakeMoment[]) => void;
  onSelectScheduledTask?: (task: ScheduledTrainingTask) => void;
  onOpenStats: () => void;
}

export const PersonalCoachCard: React.FC<PersonalCoachCardProps> = ({
  insight,
  completedStepIds,
  streak,
  adaptiveSchedule,
  onSelectAction,
  onSelectScheduledTask,
  onOpenStats,
}) => {
  const [duration, setDuration] = useState<'3' | '15' | 'queue'>('3');
  const [showSkills, setShowSkills] = useState(false);

  const steps = duration === '3' ? insight.plan3 : insight.plan15;
  const doneSet = new Set(completedStepIds);
  const trackableSteps = insight.plan3.filter((s) => Boolean(s.dailyStepId));
  const completedCount = trackableSteps.filter((s) => s.dailyStepId && doneSet.has(s.dailyStepId)).length;
  const goalPct =
    insight.goal.target > 0
      ? Math.min(100, Math.round((insight.goal.current / insight.goal.target) * 100))
      : 0;
  const confidenceMeta =
    insight.confidence.level === 'high'
      ? {label: 'High confidence', color: '#10b981', bg: 'rgba(16,185,129,0.12)'}
      : insight.confidence.level === 'medium'
      ? {label: 'Medium confidence', color: '#f59e0b', bg: 'rgba(245,158,11,0.14)'}
      : {label: 'Early estimate', color: 'var(--app-muted)', bg: 'var(--app-surface)'};

  const statusMeta = (status: CoachSkillStatus) => {
    if (status === 'improving') {
      return {
        label: 'Improving',
        icon: <TrendingUp className="w-3 h-3" />,
        color: '#10b981',
        bg: 'rgba(16,185,129,0.12)',
      };
    }
    if (status === 'focus') {
      return {
        label: 'Needs focus',
        icon: <TrendingDown className="w-3 h-3" />,
        color: '#f59e0b',
        bg: 'rgba(245,158,11,0.14)',
      };
    }
    if (status === 'insufficient') {
      return {
        label: 'More data needed',
        icon: <Minus className="w-3 h-3" />,
        color: 'var(--app-muted)',
        bg: 'var(--app-surface)',
      };
    }
    return {
      label: 'Stable',
      icon: <Minus className="w-3 h-3" />,
      color: 'var(--app-muted)',
      bg: 'var(--app-surface)',
    };
  };

  const iconForTarget = (target: CoachPlanAction['target']) => {
    if (target === 'puzzles') return <Puzzle className="w-4 h-4" />;
    if (target === 'mistakes') return <RotateCcw className="w-4 h-4" />;
    if (target === 'practice') return <BookOpen className="w-4 h-4" />;
    if (target === 'progress') return <Target className="w-4 h-4" />;
    return <Play className="w-4 h-4" />;
  };

  return (
    <section
      aria-label="Personal Chess Coach"
      className="rounded-3xl p-4 sm:p-5 border app-border-subtle app-surface-subtle space-y-3.5"
    >
      {/* Focus Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div
            className="text-[11px] font-semibold inline-flex items-center gap-1.5"
            style={{color: 'var(--app-primary)'}}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Personal Coach · {insight.weaknessLabel}</span>
          </div>
          <h2 className="font-display text-base font-bold tracking-tight leading-snug">
            {insight.headline}
          </h2>
          <p className="text-xs app-muted leading-relaxed">{insight.reason}</p>
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10.5px]">
            <span
              className="inline-flex items-center px-1.5 py-0.5 rounded-md font-semibold"
              style={{backgroundColor: confidenceMeta.bg, color: confidenceMeta.color}}
            >
              {confidenceMeta.label}
            </span>
            <span className="app-muted">{insight.confidence.explanation}</span>
          </div>
        </div>

        {streak > 0 && (
          <div
            className="shrink-0 inline-flex items-center gap-1 text-xs font-bold font-mono tabular-nums px-2.5 py-1.5 rounded-xl"
            style={{
              backgroundColor: 'var(--app-primary-soft)',
              color: 'var(--app-primary)',
            }}
            title={`${streak}-day training streak`}
          >
            <Flame className="w-3.5 h-3.5" />
            <span>{streak}d</span>
          </div>
        )}
      </div>

      {/* Active Goal Bar */}
      <div className="rounded-2xl p-3 app-card space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-semibold flex items-center gap-1.5 min-w-0">
            <Target className="w-3.5 h-3.5 shrink-0" style={{color: 'var(--app-primary)'}} />
            <span className="truncate">{insight.goal.title}</span>
          </span>
          <span className="font-mono font-bold tabular-nums shrink-0" style={{color: 'var(--app-primary)'}}>
            {insight.goal.current}/{insight.goal.target}
          </span>
        </div>
        <div className="h-1.5 rounded-full overflow-hidden" style={{backgroundColor: 'var(--app-surface-subtle)'}}>
          <div
            className="h-full rounded-full transition-[width] duration-300"
            style={{width: `${goalPct}%`, backgroundColor: 'var(--app-primary)'}}
          />
        </div>
        <div className="flex items-center justify-between gap-2 text-[11px] app-muted">
          <span className="truncate">{insight.goal.hint}</span>
          {insight.hasReviewedData && (
            <span className="font-mono shrink-0 tabular-nums">{insight.blundersPerGame} bl/g</span>
          )}
        </div>
      </div>

      {/* Adaptive Plan Switcher & Steps */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-bold flex items-center gap-2">
            <span>Today&apos;s plan</span>
            {trackableSteps.length > 0 && (
              <span className="font-mono text-[11px] font-semibold app-muted tabular-nums">
                {completedCount}/{trackableSteps.length} tracked
              </span>
            )}
          </div>
          <div className="p-0.5 rounded-xl app-card flex items-center gap-0.5 shrink-0">
            {([
              ['3', '3m'],
              ['15', '15m'],
              ...(adaptiveSchedule ? [['queue', `Queue${adaptiveSchedule.dueCount > 0 ? ` (${adaptiveSchedule.dueCount})` : ''}`]] : []),
            ] as Array<['3' | '15' | 'queue', string]>).map(([modeKey, label]) => (
              <button
                key={modeKey}
                type="button"
                onClick={() => setDuration(modeKey)}
                className="min-h-[26px] px-2.5 rounded-lg text-[11px] font-semibold transition-all"
                style={
                  duration === modeKey
                    ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                    : {color: 'var(--app-muted)'}
                }
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {duration === 'queue' && adaptiveSchedule ? (
          <div className="space-y-1.5">
            {adaptiveSchedule.tasks.map((task) => (
              <button
                key={task.id}
                type="button"
                onClick={() => onSelectScheduledTask?.(task)}
                className="w-full min-h-[54px] px-3 py-2.5 rounded-2xl border text-left flex items-center gap-2.5 transition-all hover:opacity-90"
                style={{
                  backgroundColor: 'var(--app-surface)',
                  borderColor: 'var(--app-border-subtle)',
                }}
              >
                <span
                  className="w-8 h-8 rounded-xl inline-flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: 'var(--app-primary-soft)',
                    color: 'var(--app-primary)',
                  }}
                >
                  {task.category === 'tactics' ? (
                    <Puzzle className="w-4 h-4" />
                  ) : task.category === 'mistakes' ? (
                    <RotateCcw className="w-4 h-4" />
                  ) : task.category === 'repertoire' || task.category === 'endgame' ? (
                    <BookOpen className="w-4 h-4" />
                  ) : (
                    <Target className="w-4 h-4" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-xs font-semibold">
                    <span className="truncate">{task.title}</span>
                    <span
                      className="shrink-0 px-1.5 py-0.5 rounded text-[9.5px] font-mono"
                      style={{backgroundColor: 'var(--app-primary-soft)', color: 'var(--app-primary)'}}
                    >
                      {task.dueLabel}
                    </span>
                  </div>
                  <div className="text-[11px] app-muted leading-snug line-clamp-1">
                    {task.reason} · {task.minutes}m
                  </div>
                </div>
                <ChevronRight className="w-3.5 h-3.5 opacity-45 shrink-0" />
              </button>
            ))}
          </div>
        ) : (
        <div className={duration === '3' ? 'grid grid-cols-1 sm:grid-cols-3 gap-2' : 'space-y-1.5'}>
          {steps.map((step) => {
            const done = Boolean(step.dailyStepId && doneSet.has(step.dailyStepId));
            return (
              <button
                key={step.id}
                type="button"
                onClick={() => {
                  if (step.target === 'progress') onOpenStats();
                  else onSelectAction(step, insight.focusMoments);
                }}
                className="w-full min-h-[54px] px-3 py-2.5 rounded-2xl border text-left flex items-center gap-2.5 transition-all hover:opacity-90"
                style={
                  done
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
                  className="w-8 h-8 rounded-xl inline-flex items-center justify-center shrink-0"
                  style={
                    done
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
                  {done ? <Check className="w-4 h-4" /> : iconForTarget(step.target)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold truncate">
                    {step.title}
                    {duration === '15' && (
                      <span className="font-mono text-[10.5px] font-normal app-muted">
                        {' '}· {step.minutes}m
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] app-muted leading-snug line-clamp-1">
                    {step.detail}
                  </div>
                </div>
                {duration === '15' && <ChevronRight className="w-3.5 h-3.5 opacity-45 shrink-0" />}
              </button>
            );
          })}
        </div>
        )}
      </div>

      {/* Expandable Skill Health Summary */}
      <div className="pt-1 border-t app-border-subtle">
        <button
          type="button"
          aria-expanded={showSkills}
          onClick={() => setShowSkills((v) => !v)}
          className="w-full min-h-[34px] flex items-center justify-between gap-2 text-xs font-semibold hover:opacity-85 transition-opacity"
        >
          <span className="flex items-center gap-1.5">
            <span>Skill health</span>
            <span className="text-[11px] font-normal app-muted">
              ({insight.skills.filter((s) => s.status === 'focus').length} need focus)
            </span>
          </span>
          <ChevronDown
            className={`w-4 h-4 opacity-50 transition-transform ${showSkills ? 'rotate-180' : ''}`}
          />
        </button>

        {showSkills && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
            {insight.skills.map((skill) => {
              const meta = statusMeta(skill.status);
              return (
                <div
                  key={skill.id}
                  className="rounded-xl p-2.5 app-card space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold truncate">{skill.label}</span>
                    <span
                      className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10.5px] font-semibold"
                      style={{backgroundColor: meta.bg, color: meta.color}}
                    >
                      {meta.icon}
                      <span>{meta.label}</span>
                    </span>
                  </div>
                  <p className="text-[11px] app-muted leading-snug">{skill.note}</p>
                  <div className="flex items-center justify-between text-[10.5px] font-mono tabular-nums pt-0.5">
                    <span className="app-muted">{skill.metric}</span>
                    <span style={{color: meta.color}}>{skill.delta}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};

export type {CoachPuzzleTheme};
