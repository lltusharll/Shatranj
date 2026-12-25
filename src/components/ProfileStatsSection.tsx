import React from 'react';
import {
  AlertTriangle,
  Clock,
  Flame,
  Loader2,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
  WifiOff,
} from 'lucide-react';
import {
  AccuracyPoint,
  ComprehensiveAnalytics,
  RatingPoint,
} from '../chess/playerAnalytics';
import {CLASSIFICATION_META} from '../chess/classifier';
import {FullPlayerProfile} from '../chess/playerProfileCache';
import {ClassificationBadge} from './ClassificationBadge';
import {MoveClassification} from '../chess/types';
import {PuzzleStats} from '../chess/storage';

interface ProfileStatsSectionProps {
  analytics: ComprehensiveAnalytics;
  puzzleStats: PuzzleStats;
  scope: 'app' | 'online' | 'all';
  onScopeChange: (s: 'app' | 'online' | 'all') => void;
  hasOnlineAccounts: boolean;
  isOnline?: boolean;
  loadingOnline?: boolean;
  onlineProfile?: FullPlayerProfile | null;
  onRefreshOnline?: () => void;
  onEditProfile?: () => void;
}

const MiniLineChart: React.FC<{
  points: RatingPoint[];
  peak: number;
  low: number;
  scope: 'app' | 'online' | 'all';
}> = ({points, peak, low, scope}) => {
  if (points.length < 2) {
    return (
      <div className="h-[88px] rounded-xl border border-dashed border-slate-200 dark:border-slate-800 flex items-center justify-center text-[11px] text-slate-400 text-center px-3">
        {scope === 'online'
          ? 'At least 2 rated online games are needed to chart your online rating trend.'
          : 'Play 2+ rated games to chart your rating trend.'}
      </div>
    );
  }
  const w = 340;
  const h = 88;
  const pad = 10;
  const minVal = Math.min(low, ...points.map((p) => p.rating)) - 15;
  const maxVal = Math.max(peak, ...points.map((p) => p.rating)) + 15;
  const range = Math.max(1, maxVal - minVal);
  const coords = points.map((p, i) => ({
    x: pad + (i / (points.length - 1)) * (w - pad * 2),
    y: h - pad - ((p.rating - minVal) / range) * (h - pad * 2),
    ...p,
  }));
  const d = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
  const area = `${d} L ${coords[coords.length - 1].x.toFixed(1)} ${h - pad} L ${coords[0].x.toFixed(1)} ${h - pad} Z`;

  return (
    <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-100 dark:border-slate-800/80 p-2.5">
      <div className="flex items-center justify-between text-[10.5px] text-slate-400 mb-1 font-mono tabular-nums">
        <span>Low {low}</span>
        <span>Peak {peak}</span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-[84px] block">
        <defs>
          <linearGradient id="ratingAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10b981" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <path d={area} fill="url(#ratingAreaGrad)" />
        <path d={d} fill="none" stroke="#10b981" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {coords.slice(-1).map((c) => (
          <circle key="last" cx={c.x} cy={c.y} r="3.5" fill="#10b981" stroke="#fff" strokeWidth="1.5" />
        ))}
      </svg>
    </div>
  );
};

const AccuracyChart: React.FC<{points: AccuracyPoint[]; scope: 'app' | 'online' | 'all'}> = ({
  points,
  scope,
}) => {
  if (points.length === 0) {
    return (
      <div className="h-[72px] rounded-xl border border-dashed border-slate-200 dark:border-slate-800 flex items-center justify-center text-[11px] text-slate-400 text-center px-3">
        {scope === 'online'
          ? 'Open any fetched online game in Analysis and run Game Review to populate online accuracy.'
          : 'Run Game Review on your games to track accuracy over time.'}
      </div>
    );
  }
  const w = 340;
  const h = 76;
  const pad = 10;
  const minVal = Math.max(0, Math.min(...points.map((p) => p.accuracy)) - 10);
  const maxVal = Math.min(100, Math.max(...points.map((p) => p.accuracy)) + 5);
  const range = Math.max(10, maxVal - minVal);
  const coords = points.map((p, i) => ({
    x: points.length === 1 ? w / 2 : pad + (i / (points.length - 1)) * (w - pad * 2),
    y: h - pad - ((p.accuracy - minVal) / range) * (h - pad * 2),
    ...p,
  }));
  const d = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
  return (
    <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-100 dark:border-slate-800/80 p-2.5">
      <div className="flex items-center justify-between text-[10.5px] text-slate-400 mb-1 tabular-nums">
        <span>Reviewed accuracy ({points.length} {points.length === 1 ? 'game' : 'games'})</span>
        <span className="font-mono">Last {points[points.length - 1].accuracy.toFixed(1)}%</span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-[72px] block">
        {coords.length > 1 && (
          <path d={d} fill="none" stroke="#38bdf8" strokeWidth="1.8" strokeLinejoin="round" />
        )}
        {coords.map((c) => (
          <circle
            key={c.index}
            cx={c.x}
            cy={c.y}
            r="3.2"
            fill={c.result === 'W' ? '#10b981' : c.result === 'L' ? '#f43f5e' : '#94a3b8'}
            stroke="#0f172a"
            strokeWidth="0.9"
          />
        ))}
      </svg>
    </div>
  );
};

const ALL_CLASSES: MoveClassification[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

export const ProfileStatsSection: React.FC<ProfileStatsSectionProps> = ({
  analytics,
  puzzleStats,
  scope,
  onScopeChange,
  hasOnlineAccounts,
  isOnline = true,
  loadingOnline = false,
  onlineProfile = null,
  onRefreshOnline,
  onEditProfile,
}) => {
  const maxTimeSec = Math.max(
    1,
    analytics.timeStats.avgGoodSec ?? 0,
    analytics.timeStats.avgInaccuracySec ?? 0,
    analytics.timeStats.avgMistakeSec ?? 0,
    analytics.timeStats.avgBlunderSec ?? 0
  );

  const platformSummary = React.useMemo(() => {
    const cards: Array<{
      id: string;
      platform: string;
      control: string;
      rating: number;
      sub: string;
    }> = [];
    if (onlineProfile?.chessCom?.ratings?.length) {
      const top =
        onlineProfile.chessCom.ratings.find((r) => r.label === 'Rapid' && r.rating) ??
        onlineProfile.chessCom.ratings.find((r) => r.label === 'Blitz' && r.rating) ??
        onlineProfile.chessCom.ratings.find((r) => r.rating);
      const totals = onlineProfile.chessCom.ratings.reduce(
        (acc, r) => ({w: acc.w + r.wins, d: acc.d + r.draws, l: acc.l + r.losses}),
        {w: 0, d: 0, l: 0}
      );
      if (top?.rating) {
        cards.push({
          id: 'chesscom',
          platform: 'Chess.com',
          control: top.label,
          rating: top.rating,
          sub: `${totals.w}W · ${totals.d}D · ${totals.l}L all-time`,
        });
      }
    }
    if (onlineProfile?.lichess?.perfs?.length) {
      const top =
        onlineProfile.lichess.perfs.find((p) => p.label === 'Rapid' && p.rating) ??
        onlineProfile.lichess.perfs.find((p) => p.label === 'Blitz' && p.rating) ??
        onlineProfile.lichess.perfs.find((p) => p.rating);
      const totalGames = onlineProfile.lichess.perfs.reduce((sum, p) => sum + (p.games || 0), 0);
      if (top?.rating) {
        cards.push({
          id: 'lichess',
          platform: 'Lichess',
          control: top.label,
          rating: top.rating,
          sub: `${totalGames.toLocaleString()} rated games`,
        });
      }
    }
    return cards;
  }, [onlineProfile]);

  const ratingLabel =
    scope === 'online' ? 'Online Rating' : scope === 'all' ? 'Rating' : 'App Rating';

  return (
    <div className="space-y-5">
      {/* Scope Switcher */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800/80">
          {(
            [
              {id: 'app' as const, label: 'This App'},
              {id: 'online' as const, label: 'Online'},
              {id: 'all' as const, label: 'Combined'},
            ] as const
          ).map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onScopeChange(s.id)}
              className={`min-h-[30px] px-3 rounded-lg text-[11px] font-semibold transition-colors ${
                scope === s.id
                  ? 'bg-white dark:bg-[#131924] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          {scope !== 'app' && hasOnlineAccounts && onRefreshOnline && (
            <button
              type="button"
              onClick={onRefreshOnline}
              disabled={!isOnline || loadingOnline}
              title="Refresh online games"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
            >
              {loadingOnline ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
            </button>
          )}
          <span className="text-[11px] font-mono text-slate-400 tabular-nums">
            {analytics.totalGames} {analytics.totalGames === 1 ? 'game' : 'games'}
          </span>
        </div>
      </div>

      {/* Unlinked account prompt */}
      {scope !== 'app' && !hasOnlineAccounts ? (
        <div className="py-10 px-4 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 text-center space-y-3">
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto leading-relaxed">
            Link your Chess.com or Lichess username in your profile to calculate online game stats, openings, time management, and rating trends.
          </p>
          {onEditProfile && (
            <button
              type="button"
              onClick={onEditProfile}
              className="min-h-[36px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
            >
              Link accounts
            </button>
          )}
        </div>
      ) : scope !== 'app' && hasOnlineAccounts && loadingOnline && analytics.totalGames === 0 ? (
        <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-500" />
          <span>Fetching your online games &amp; stats…</span>
        </div>
      ) : scope !== 'app' && hasOnlineAccounts && analytics.totalGames === 0 && !loadingOnline ? (
        <div className="py-8 px-4 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 text-center space-y-3">
          {!isOnline ? (
            <div className="inline-flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400 font-medium">
              <WifiOff className="w-3.5 h-3.5" />
              <span>You are in Offline mode or disconnected — go online to fetch Chess.com &amp; Lichess games.</span>
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No recent standard Chess games found for your linked Chess.com / Lichess account yet.
            </p>
          )}
          {isOnline && onRefreshOnline && (
            <div>
              <button
                type="button"
                onClick={onRefreshOnline}
                className="min-h-[34px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh online games</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          {scope === 'online' && !isOnline && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-700 dark:text-amber-300">
              <WifiOff className="w-3.5 h-3.5 shrink-0" />
              <span>Offline — showing cached online game stats.</span>
            </div>
          )}

          {/* Platform Overview (Online scope) */}
          {scope === 'online' && platformSummary.length > 0 && (
            <div
              className={`grid gap-2 ${
                platformSummary.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
              }`}
            >
              {platformSummary.map((card) => (
                <div
                  key={card.id}
                  className="p-2.5 rounded-xl bg-emerald-500/8 border border-emerald-500/20 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                      {card.platform} · {card.control}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                      {card.sub}
                    </div>
                  </div>
                  <div className="font-mono text-base font-bold tabular-nums shrink-0 text-emerald-700 dark:text-emerald-300">
                    {card.rating}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Key Actionable Weaknesses / Insights */}
          {analytics.insights.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                <span>Focus Areas &amp; Insights</span>
              </h3>
              <div className="space-y-1.5">
                {analytics.insights.slice(0, 4).map((ins, i) => (
                  <div
                    key={i}
                    className={`p-3 rounded-xl border text-xs space-y-0.5 ${
                      ins.tone === 'rose'
                        ? 'bg-rose-500/8 border-rose-500/20 text-rose-800 dark:text-rose-200'
                        : ins.tone === 'amber'
                        ? 'bg-amber-500/8 border-amber-500/20 text-amber-800 dark:text-amber-200'
                        : 'bg-emerald-500/8 border-emerald-500/20 text-emerald-800 dark:text-emerald-200'
                    }`}
                  >
                    <div className="font-bold">{ins.title}</div>
                    <div className="text-[11px] opacity-85 leading-relaxed">{ins.detail}</div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Core KPI Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-100 dark:border-slate-800/80">
              <div className="text-[10.5px] text-slate-500">{ratingLabel}</div>
              <div className="font-mono text-lg font-bold tabular-nums mt-0.5">
                {analytics.ratingCurrent > 0 ? analytics.ratingCurrent : '—'}
              </div>
              <div className="text-[10px] font-mono text-slate-400">
                {analytics.ratingPeak > 0 ? `Peak ${analytics.ratingPeak}` : 'Recent games'}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-100 dark:border-slate-800/80">
              <div className="text-[10.5px] text-slate-500">Win Rate</div>
              <div className="font-mono text-lg font-bold tabular-nums mt-0.5">{analytics.winRate}%</div>
              <div className="text-[10px] font-mono text-slate-400">
                {analytics.wins}W·{analytics.draws}D·{analytics.losses}L
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-100 dark:border-slate-800/80">
              <div className="text-[10.5px] text-slate-500">Avg Accuracy</div>
              <div className="font-mono text-lg font-bold tabular-nums mt-0.5">
                {analytics.avgAccuracy !== null ? `${analytics.avgAccuracy}%` : '—'}
              </div>
              <div className="text-[10px] font-mono text-slate-400">
                {analytics.avgEstElo ? `Est. ${analytics.avgEstElo}` : `${analytics.reviewedGames} reviewed`}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-100 dark:border-slate-800/80">
              <div className="text-[10.5px] text-slate-500">Score %</div>
              <div className="font-mono text-lg font-bold tabular-nums mt-0.5">{analytics.scorePct}%</div>
              <div className="text-[10px] font-mono text-slate-400">
                Avg {analytics.avgGameLengthMoves}m
              </div>
            </div>
          </div>

      {/* Streaks & Puzzles Ribbon */}
      <div className="grid grid-cols-3 gap-2">
        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-100 dark:border-slate-800/80">
          <div className="text-[10px] text-slate-500 flex items-center gap-1">
            <Flame className="w-3 h-3 text-amber-500" />
            <span>Current Streak</span>
          </div>
          <div className="font-mono text-sm font-bold tabular-nums mt-0.5">
            {analytics.currentStreak.count > 0
              ? `${analytics.currentStreak.count} ${analytics.currentStreak.type}`
              : '—'}
          </div>
        </div>
        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-100 dark:border-slate-800/80">
          <div className="text-[10px] text-slate-500">Best Win Streak</div>
          <div className="font-mono text-sm font-bold tabular-nums mt-0.5">
            {analytics.longestWinStreak}
          </div>
        </div>
        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-100 dark:border-slate-800/80">
          <div className="text-[10px] text-slate-500">Puzzles Solved</div>
          <div className="font-mono text-sm font-bold tabular-nums mt-0.5">
            {puzzleStats.solvedCount}
          </div>
        </div>
      </div>

      {/* Recent Form */}
      {analytics.recentForm.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[11px] font-semibold text-slate-400">Form</span>
          <div className="flex gap-1 flex-wrap">
            {analytics.recentForm.map((f, i) => (
              <span
                key={i}
                className={`w-5 h-5 rounded text-[10px] font-mono font-bold inline-flex items-center justify-center ${
                  f === 'W'
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : f === 'L'
                    ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                    : 'bg-slate-200/70 dark:bg-slate-800 text-slate-500'
                }`}
              >
                {f}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Progress Charts */}
      <section className="space-y-2.5">
        <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
          <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
          <span>Progress Charts</span>
        </h3>
        <MiniLineChart
          points={analytics.ratingSeries}
          peak={analytics.ratingPeak}
          low={analytics.ratingLow}
          scope={scope}
        />
        <AccuracyChart points={analytics.accuracySeries} scope={scope} />
      </section>

      {/* White vs Black Split */}
      <section className="space-y-2">
        <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">White vs Black</h3>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              {label: 'As White', s: analytics.byColor.white, dot: 'bg-white border border-slate-300'},
              {label: 'As Black', s: analytics.byColor.black, dot: 'bg-slate-900 border border-slate-600'},
            ] as const
          ).map(({label, s, dot}) => {
            const done = Math.max(1, s.wins + s.draws + s.losses);
            return (
              <div
                key={label}
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-100 dark:border-slate-800/80 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                    <span className={`w-2.5 h-2.5 rounded-full ${dot}`} />
                    {label}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">{s.games}g</span>
                </div>
                <div className="flex h-1.5 rounded-full overflow-hidden bg-slate-200 dark:bg-slate-800">
                  <div className="bg-emerald-500" style={{width: `${(s.wins / done) * 100}%`}} />
                  <div className="bg-slate-400" style={{width: `${(s.draws / done) * 100}%`}} />
                  <div className="bg-rose-500" style={{width: `${(s.losses / done) * 100}%`}} />
                </div>
                <div className="grid grid-cols-2 gap-y-1 text-[10.5px] tabular-nums">
                  <span className="text-slate-500">Win rate</span>
                  <span className="text-right font-mono font-bold">{s.winRate}%</span>
                  <span className="text-slate-500">Accuracy</span>
                  <span className="text-right font-mono font-semibold">
                    {s.avgAccuracy !== null ? `${s.avgAccuracy}%` : '—'}
                  </span>
                  <span className="text-slate-500">Blunders/g</span>
                  <span className="text-right font-mono">{s.blundersPerGame}</span>
                  <span className="text-slate-500">Avg move</span>
                  <span className="text-right font-mono">
                    {s.avgTimeSec !== null ? `${s.avgTimeSec}s` : '—'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Blunder & Mistake Diagnosis */}
      <section className="space-y-2">
        <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
          <ShieldAlert className="w-3.5 h-3.5 text-rose-500" />
          <span>Blunder &amp; Mistake Diagnosis</span>
        </h3>
        {analytics.blunderTypes.length === 0 ? (
          <div className="p-3.5 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-[11px] text-slate-400 text-center">
            Run Game Review on your games to diagnose what types of blunders and mistakes happen most.
          </div>
        ) : (
          <div className="space-y-2">
            {analytics.blunderTypes.map((bt) => (
              <div
                key={bt.id}
                className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-100 dark:border-slate-800/80 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{bt.label}</span>
                  <span className="font-mono text-[11px] font-bold tabular-nums text-rose-600 dark:text-rose-400">
                    {bt.count} ({bt.sharePct}%)
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div className="h-full bg-rose-500" style={{width: `${bt.sharePct}%`}} />
                </div>
                <div className="flex items-center justify-between gap-2 text-[10.5px] text-slate-500 dark:text-slate-400">
                  <span className="truncate">{bt.desc}</span>
                  {bt.avgTimeSec !== null && (
                    <span className="font-mono shrink-0">{bt.avgTimeSec}s avg</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Time Management Stats */}
      <section className="space-y-2">
        <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-sky-500" />
          <span>Time Management</span>
        </h3>
        {analytics.timeStats.trackedMoves === 0 ? (
          <div className="p-3.5 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-[11px] text-slate-400 text-center">
            Play new games on Shatranj or link timed Chess.com/Lichess games to track time per move and blunder timing.
          </div>
        ) : (
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-100 dark:border-slate-800/80 space-y-3">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div>
                <div className="text-[10px] text-slate-500">Avg / move</div>
                <div className="font-mono text-sm font-bold tabular-nums">
                  {analytics.timeStats.avgMoveSec ?? '—'}s
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Median</div>
                <div className="font-mono text-sm font-bold tabular-nums">
                  {analytics.timeStats.medianMoveSec ?? '—'}s
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Rushed blunders</div>
                <div className="font-mono text-sm font-bold tabular-nums text-amber-600 dark:text-amber-400">
                  {analytics.timeStats.rushedBlunderPct}%
                </div>
              </div>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-800">
              {(
                [
                  {label: 'Good / Best moves', val: analytics.timeStats.avgGoodSec, color: 'bg-emerald-500'},
                  {label: 'Inaccuracies', val: analytics.timeStats.avgInaccuracySec, color: 'bg-yellow-500'},
                  {label: 'Mistakes / Misses', val: analytics.timeStats.avgMistakeSec, color: 'bg-orange-500'},
                  {label: 'Blunders', val: analytics.timeStats.avgBlunderSec, color: 'bg-rose-500'},
                ] as const
              ).map((row) => (
                <div key={row.label} className="grid grid-cols-[112px_1fr_44px] items-center gap-2 text-[11px]">
                  <span className="text-slate-600 dark:text-slate-300 truncate">{row.label}</span>
                  <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full ${row.color}`}
                      style={{width: row.val ? `${Math.min(100, (row.val / maxTimeSec) * 100)}%` : '0%'}}
                    />
                  </div>
                  <span className="font-mono text-right font-semibold tabular-nums">
                    {row.val !== null ? `${row.val}s` : '—'}
                  </span>
                </div>
              ))}
            </div>

            {(analytics.timeStats.fastestBlunderSec !== null ||
              analytics.timeStats.slowestBlunderSec !== null) && (
              <div className="flex items-center justify-between text-[10.5px] text-slate-500 pt-1 border-t border-slate-200/70 dark:border-slate-800 tabular-nums">
                <span>Fastest blunder: {analytics.timeStats.fastestBlunderSec ?? '—'}s</span>
                <span>Slowest blunder: {analytics.timeStats.slowestBlunderSec ?? '—'}s</span>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Game Phase Performance */}
      <section className="space-y-2">
        <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">Phase Breakdown</h3>
        <div className="divide-y divide-slate-100 dark:divide-slate-800/70 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-100 dark:border-slate-800/80 px-3">
          {analytics.phases.map((ph) => (
            <div key={ph.id} className="py-2.5 space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">{ph.label}</span>
                <span className="font-mono text-[11px] tabular-nums text-slate-500">
                  {ph.moves}m · {ph.blunderCount} bl · {ph.avgTimeSec !== null ? `${ph.avgTimeSec}s` : '—'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full ${
                      ph.errorRate >= 25
                        ? 'bg-rose-500'
                        : ph.errorRate >= 12
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                    }`}
                    style={{width: `${Math.min(100, ph.errorRate)}%`}}
                  />
                </div>
                <span className="font-mono text-[10.5px] w-12 text-right text-slate-500 tabular-nums">
                  {ph.errorRate}% err
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Move Classification Counts */}
      {Object.values(analytics.classificationCounts).some((v) => v > 0) && (
        <section className="space-y-2">
          <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">Move Quality Breakdown</h3>
          <div className="grid grid-cols-2 gap-1.5">
            {ALL_CLASSES.map((cls) => {
              const count = analytics.classificationCounts[cls] ?? 0;
              if (count === 0 && (cls === 'brilliant' || cls === 'great' || cls === 'miss')) return null;
              return (
                <div
                  key={cls}
                  className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs"
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <ClassificationBadge classification={cls} size="sm" />
                    <span className="truncate text-slate-600 dark:text-slate-300">
                      {CLASSIFICATION_META[cls].label}
                    </span>
                  </span>
                  <span className="font-mono font-bold tabular-nums">{count}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Openings Repertoire */}
      {analytics.topOpenings.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">Openings Played</h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800/70 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-100 dark:border-slate-800/80 px-3">
            {analytics.topOpenings.map((op) => (
              <div key={op.key} className="py-2.5 space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0 truncate">
                    {op.eco && (
                      <span className="font-mono text-[10px] text-slate-400 mr-1.5">{op.eco}</span>
                    )}
                    <span className="font-semibold">{op.name}</span>
                  </div>
                  <span className="font-mono text-[11px] font-bold tabular-nums shrink-0">
                    {op.scorePct}%
                  </span>
                </div>
                <div className="flex items-center justify-between text-[10.5px] text-slate-500 tabular-nums">
                  <span>
                    {op.games}g · {op.wins}W·{op.draws}D·{op.losses}L ({op.colors.w}W/{op.colors.b}B)
                  </span>
                  {op.avgAccuracy !== null && <span className="font-mono">{op.avgAccuracy}% acc</span>}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Opponent Elo Brackets & Finish Reasons */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {analytics.brackets.some((b) => b.games > 0) && (
          <section className="space-y-1.5">
            <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">By Opponent Strength</h3>
            <div className="space-y-1.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-100 dark:border-slate-800/80 p-3">
              {analytics.brackets.map((b) => (
                <div key={b.id} className="flex items-center justify-between text-[11px] tabular-nums">
                  <span className="text-slate-600 dark:text-slate-300">{b.label}</span>
                  <span className="font-mono font-semibold">
                    {b.games > 0 ? `${b.winRate}% (${b.games}g)` : '—'}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {analytics.resultReasons.length > 0 && (
          <section className="space-y-1.5">
            <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">Game Endings</h3>
            <div className="space-y-1.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-100 dark:border-slate-800/80 p-3">
              {analytics.resultReasons.slice(0, 5).map((r) => (
                <div key={r.label} className="flex items-center justify-between text-[11px] tabular-nums">
                  <span className="text-slate-600 dark:text-slate-300">{r.label}</span>
                  <span className="font-mono font-semibold">
                    {r.count} ({r.pct}%)
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
        </>
      )}
    </div>
  );
};
