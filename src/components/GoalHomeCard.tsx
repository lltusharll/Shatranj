import React from 'react';
import {ArrowRight, Brain, Play, Search, Target} from 'lucide-react';
import {PersonalCoachInsight} from '../chess/coachPlan';

interface GoalHomeCardProps {
  insight: PersonalCoachInsight;
  streak: number;
  variant?: 'overlay' | 'panel';
  onPlayNow: () => void;
  onContinueTraining: () => void;
  onAnalyzeGame: () => void;
  onOpenCoach: () => void;
  onSwitchToClassic: () => void;
  onExploreBoard?: () => void;
}

export const GoalHomeCard: React.FC<GoalHomeCardProps> = ({
  insight,
  streak,
  variant = 'panel',
  onPlayNow,
  onContinueTraining,
  onAnalyzeGame,
  onOpenCoach,
  onSwitchToClassic,
  onExploreBoard,
}) => {
  const goalPct = Math.min(100, Math.round((insight.goal.current / Math.max(1, insight.goal.target)) * 100));
  const isOverlay = variant === 'overlay';

  return (
    <div
      className={
        isOverlay
          ? 'rounded-2xl app-modal border app-border shadow-2xl p-4 sm:p-5 space-y-3 max-w-[320px] w-full text-left'
          : 'space-y-3 pb-3.5 border-b'
      }
      style={isOverlay ? undefined : {borderColor: 'var(--app-border-subtle)'}}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold" style={{color: 'var(--app-primary)'}}>
            <Target className="w-3.5 h-3.5 shrink-0" />
            <span>Today&apos;s Focus</span>
            {streak > 0 && <span className="font-mono opacity-80">· {streak}d</span>}
          </div>
          <h2 className={`font-display font-bold leading-snug mt-0.5 truncate ${isOverlay ? 'text-base' : 'text-sm'}`}>
            {insight.weaknessLabel}
          </h2>
          {isOverlay && (
            <p className="text-[11px] app-muted leading-snug mt-0.5 line-clamp-2">
              {insight.headline}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onSwitchToClassic}
          className="text-[11px] font-medium app-muted hover:underline shrink-0"
          title="Switch back to Classic home"
        >
          Classic
        </button>
      </div>

      {/* Active Goal bar */}
      <button
        type="button"
        onClick={onOpenCoach}
        className="w-full text-left rounded-xl app-surface-subtle p-2.5 space-y-1.5 hover:opacity-90 transition-opacity"
      >
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-semibold truncate">{insight.goal.title}</span>
          <span className="font-mono tabular-nums shrink-0" style={{color: 'var(--app-primary)'}}>
            {insight.goal.current}/{insight.goal.target}
          </span>
        </div>
        <div className="h-1.5 w-full rounded-full overflow-hidden bg-black/10 dark:bg-white/10">
          <div
            className="h-full rounded-full transition-all"
            style={{width: `${goalPct}%`, backgroundColor: 'var(--app-primary)'}}
          />
        </div>
        <div className="flex items-center justify-between text-[10px] app-muted">
          <span className="truncate">{insight.plan3[0]?.title ?? 'Open your daily plan'}</span>
          <ArrowRight className="w-3 h-3 shrink-0" />
        </div>
      </button>

      {/* Primary + Secondary Quick Actions */}
      <div className="space-y-1.5">
        <button
          type="button"
          onClick={onPlayNow}
          className={`w-full rounded-xl app-primary-btn font-semibold inline-flex items-center justify-center gap-1.5 shadow-sm hover:opacity-95 transition-opacity ${
            isOverlay ? 'min-h-[42px] text-sm' : 'min-h-[38px] text-xs'
          }`}
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          <span>Play Chess</span>
        </button>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onContinueTraining}
            className="min-h-[36px] rounded-xl app-surface-subtle text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-85 whitespace-nowrap px-2"
          >
            <Brain className="w-3.5 h-3.5 shrink-0" />
            <span>Train</span>
          </button>
          <button
            type="button"
            onClick={onAnalyzeGame}
            className="min-h-[36px] rounded-xl app-surface-subtle text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-85 whitespace-nowrap px-2"
          >
            <Search className="w-3.5 h-3.5 shrink-0" />
            <span>Analyse</span>
          </button>
        </div>
      </div>

      {isOverlay && onExploreBoard && (
        <button
          type="button"
          onClick={onExploreBoard}
          className="w-full py-0.5 text-center text-xs font-medium app-muted hover:text-[var(--app-text)] transition-colors"
        >
          Explore board
        </button>
      )}
    </div>
  );
};
