import React from 'react';
import {Award, CheckCircle2, Crown, TrendingDown, TrendingUp} from 'lucide-react';
import {ProgressHistoryReport} from '../chess/progressHistory';

interface ProgressHistoryCardProps {
  report: ProgressHistoryReport;
}

export const ProgressHistoryCard: React.FC<ProgressHistoryCardProps> = ({report}) => {
  const {weeklyPoints, comparison, endgames, milestones, reviewedGamesCount, excludedGamesCount} = report;
  const maxBpg = Math.max(1, ...weeklyPoints.map((p) => p.blundersPerGame));
  const unlockedCount = milestones.filter((m) => m.unlocked).length;

  return (
    <section className="rounded-3xl app-card p-4 space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-display text-sm font-bold tracking-tight">Improvement History</h2>
          <p className="text-xs app-muted">
            {reviewedGamesCount > 0
              ? `Measured across ${reviewedGamesCount} fully reviewed game${reviewedGamesCount === 1 ? '' : 's'} and completed drills`
              : 'Review complete games and finish drills to chart your progress'}
          </p>
          {excludedGamesCount > 0 && (
            <p className="text-[11px] app-muted mt-0.5">
              {excludedGamesCount} game{excludedGamesCount === 1 ? '' : 's'} excluded due to incomplete analysis
            </p>
          )}
        </div>
        <span
          className="px-2.5 py-1 rounded-xl text-[11px] font-semibold tabular-nums shrink-0"
          style={{backgroundColor: 'var(--app-primary-soft)', color: 'var(--app-primary)'}}
        >
          {unlockedCount}/{milestones.length} badges
        </span>
      </div>

      {/* Before vs After comparison */}
      {comparison.available && (
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-2xl app-surface-subtle p-3 space-y-0.5">
            <div className="text-[11px] app-muted flex items-center justify-between gap-1">
              <span>Blunders / game</span>
              {comparison.blunderDelta <= 0 ? (
                <TrendingDown className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <TrendingUp className="w-3.5 h-3.5 text-rose-500" />
              )}
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="font-display text-lg font-bold tabular-nums">
                {comparison.recentBlundersPerGame.toFixed(1)}
              </span>
              <span className="text-[11px] app-muted tabular-nums">
                vs {comparison.earlierBlundersPerGame.toFixed(1)}
              </span>
            </div>
            <div
              className={`text-[11px] font-semibold tabular-nums ${
                comparison.blunderDelta < 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : comparison.blunderDelta > 0
                  ? 'text-rose-500'
                  : 'app-muted'
              }`}
            >
              {comparison.blunderDelta === 0
                ? 'Holding steady'
                : `${comparison.blunderDelta > 0 ? '+' : ''}${comparison.blunderDelta.toFixed(1)} (${comparison.earlierLabel} → ${comparison.recentLabel})`}
            </div>
          </div>

          <div className="rounded-2xl app-surface-subtle p-3 space-y-0.5">
            <div className="text-[11px] app-muted flex items-center justify-between gap-1">
              <span>Accuracy</span>
              {comparison.accuracyDelta !== null && comparison.accuracyDelta >= 0 ? (
                <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <TrendingDown className="w-3.5 h-3.5 app-muted" />
              )}
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="font-display text-lg font-bold tabular-nums">
                {comparison.recentAccuracy !== null ? `${comparison.recentAccuracy}%` : '—'}
              </span>
              {comparison.earlierAccuracy !== null && (
                <span className="text-[11px] app-muted tabular-nums">
                  vs {comparison.earlierAccuracy}%
                </span>
              )}
            </div>
            <div
              className={`text-[11px] font-semibold tabular-nums ${
                comparison.accuracyDelta !== null && comparison.accuracyDelta > 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : comparison.accuracyDelta !== null && comparison.accuracyDelta < 0
                  ? 'text-rose-500'
                  : 'app-muted'
              }`}
            >
              {comparison.accuracyDelta === null
                ? 'Review more games'
                : comparison.accuracyDelta === 0
                ? 'Steady accuracy'
                : `${comparison.accuracyDelta > 0 ? '+' : ''}${comparison.accuracyDelta}% shift`}
            </div>
          </div>
        </div>
      )}

      {/* Weekly Blunders / Game Bar Chart */}
      {weeklyPoints.length >= 2 && (
        <div className="rounded-2xl app-surface-subtle p-3 space-y-2.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold">Weekly blunders per game</span>
            <span className="app-muted">Lower is cleaner</span>
          </div>
          <div className="grid gap-2" style={{gridTemplateColumns: `repeat(${weeklyPoints.length}, minmax(0, 1fr))`}}>
            {weeklyPoints.map((pt) => {
              const pct = Math.max(8, Math.round((pt.blundersPerGame / maxBpg) * 100));
              return (
                <div key={pt.label} className="flex flex-col items-center gap-1 min-w-0">
                  <span className="text-[10px] font-mono font-semibold tabular-nums">
                    {pt.blundersPerGame.toFixed(1)}
                  </span>
                  <div className="w-full h-16 rounded-lg bg-black/5 dark:bg-white/5 flex items-end overflow-hidden p-0.5">
                    <div
                      className="w-full rounded-md transition-all"
                      style={{
                        height: `${pct}%`,
                        backgroundColor: 'var(--app-primary)',
                        opacity: pt.blundersPerGame === 0 ? 0.4 : 0.85,
                      }}
                    />
                  </div>
                  <span className="text-[10px] app-muted truncate w-full text-center">{pt.label}</span>
                  {pt.avgAccuracy !== null && (
                    <span className="text-[9px] font-mono app-muted tabular-nums">{pt.avgAccuracy}%</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Endgame Conversion Tracker */}
      <div className="rounded-2xl app-surface-subtle p-3 space-y-2">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-semibold inline-flex items-center gap-1.5">
            <Crown className="w-3.5 h-3.5" style={{color: 'var(--app-primary)'}} />
            <span>Endgame conversion</span>
          </span>
          <span className="font-mono text-[11px] tabular-nums app-muted">
            {endgames.totalAttempts > 0
              ? `${endgames.totalSuccesses}/${endgames.totalAttempts} (${endgames.successRate}%)`
              : 'No drills logged yet'}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {endgames.byGoal.map((row) => (
            <div key={row.goal} className="rounded-xl app-card px-2 py-1.5 text-center">
              <div className="text-[10px] app-muted truncate">{row.goal}</div>
              <div className="text-xs font-bold font-mono tabular-nums">
                {row.attempts > 0 ? `${row.successes}/${row.attempts}` : '—'}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Earned Milestones */}
      <div className="space-y-2">
        <div className="text-[11px] font-semibold app-muted inline-flex items-center gap-1.5">
          <Award className="w-3.5 h-3.5" />
          <span>Milestones</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {milestones.map((m) => (
            <div
              key={m.id}
              className="rounded-2xl p-2.5 border space-y-1 transition-opacity"
              style={{
                borderColor: m.unlocked ? 'var(--app-primary)' : 'var(--app-border-subtle)',
                backgroundColor: m.unlocked ? 'var(--app-primary-soft)' : 'transparent',
                opacity: m.unlocked ? 1 : 0.72,
              }}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-semibold truncate">{m.label}</span>
                {m.unlocked && (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" style={{color: 'var(--app-primary)'}} />
                )}
              </div>
              <p className="text-[10px] leading-snug app-muted">{m.detail}</p>
              <div className="text-[10px] font-mono font-semibold tabular-nums" style={{color: m.unlocked ? 'var(--app-primary)' : 'var(--app-muted)'}}>
                {m.progressText}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
