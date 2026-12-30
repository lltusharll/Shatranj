import React, {useMemo, useState} from 'react';
import {
  ChevronRight,
  Cloud,
  CloudOff,
  Filter,
  RotateCcw,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  AnalyzedMistakeMoment,
  buildCombinedMistakeReport,
  DEFAULT_MISTAKE_FILTERS,
  GamePhase,
  MISTAKE_PATTERN_META,
  MistakeFilters,
  MistakePatternId,
  MistakeSeverity,
} from '../chess/mistakeAnalyzer';
import {ClassificationBadge} from './ClassificationBadge';
import {SavedGame} from '../chess/types';

export interface MistakeOpenContext {
  moment: AnalyzedMistakeMoment;
  queue: AnalyzedMistakeMoment[];
  index: number;
}

interface GameMistakeReportProps {
  games: SavedGame[];
  playerRating: number;
  cloudSynced: boolean;
  isOnline: boolean;
  hydratingReviews?: boolean;
  filters?: MistakeFilters;
  onFiltersChange?: (next: MistakeFilters) => void;
  momentsLimit?: number;
  onMomentsLimitChange?: (next: number) => void;
  showFilters?: boolean;
  onToggleFilters?: () => void;
  activeMomentId?: string | null;
  onOpenMoment: (game: SavedGame, ply: number, context?: MistakeOpenContext) => void;
  onStartRetryQuiz?: (moments: AnalyzedMistakeMoment[]) => void;
  onGoToReviewOnline: () => void;
}

const PIECE_GLYPH: Record<string, string> = {
  q: '♕',
  r: '♖',
  b: '♗',
  n: '♘',
  p: '♙',
  k: '♔',
};

function formatThinkSec(ms?: number): string | null {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return null;
  if (ms < 10_000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.round(ms / 1000)}s`;
}

function severityAccent(sev: MistakeSeverity): string {
  switch (sev) {
    case 'blunder':
      return '#dc2626';
    case 'mistake':
      return '#d97706';
    case 'miss':
      return '#ea580c';
    case 'inaccuracy':
    default:
      return '#64748b';
  }
}

export const GameMistakeReport: React.FC<GameMistakeReportProps> = ({
  games,
  playerRating,
  cloudSynced,
  isOnline,
  hydratingReviews = false,
  filters: controlledFilters,
  onFiltersChange,
  momentsLimit: controlledMomentsLimit,
  onMomentsLimitChange,
  showFilters: controlledShowFilters,
  onToggleFilters,
  activeMomentId = null,
  onOpenMoment,
  onStartRetryQuiz,
  onGoToReviewOnline,
}) => {
  const [internalFilters, setInternalFilters] = useState<MistakeFilters>(DEFAULT_MISTAKE_FILTERS);
  const [internalShowFilters, setInternalShowFilters] = useState(true);
  const [internalMomentsLimit, setInternalMomentsLimit] = useState(15);

  const filters = controlledFilters ?? internalFilters;
  const showFilters = controlledShowFilters ?? internalShowFilters;
  const momentsLimit = controlledMomentsLimit ?? internalMomentsLimit;

  const applyFilters = (updater: MistakeFilters | ((prev: MistakeFilters) => MistakeFilters)) => {
    const next = typeof updater === 'function' ? updater(filters) : updater;
    if (onFiltersChange) onFiltersChange(next);
    else setInternalFilters(next);
  };

  const applyMomentsLimit = (updater: number | ((prev: number) => number)) => {
    const next = typeof updater === 'function' ? updater(momentsLimit) : updater;
    if (onMomentsLimitChange) onMomentsLimitChange(next);
    else setInternalMomentsLimit(next);
  };

  const toggleFiltersPanel = () => {
    if (onToggleFilters) onToggleFilters();
    else setInternalShowFilters((s) => !s);
  };

  const report = useMemo(
    () => buildCombinedMistakeReport(games, filters, playerRating),
    [games, filters, playerRating]
  );

  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (filters.source !== 'all') n += 1;
    if (filters.color !== 'all') n += 1;
    if (filters.phase !== 'all') n += 1;
    if (filters.severity !== 'all') n += 1;
    if (filters.result !== 'all') n += 1;
    if (filters.recentLimit !== 'all') n += 1;
    if (filters.ratingBucket !== 'all') n += 1;
    if (filters.pattern !== 'all') n += 1;
    return n;
  }, [filters]);

  const updateFilter = <K extends keyof MistakeFilters>(key: K, value: MistakeFilters[K]) => {
    applyFilters((prev) => ({...prev, [key]: value}));
    applyMomentsLimit(15);
  };

  const resetFilters = () => {
    applyFilters(DEFAULT_MISTAKE_FILTERS);
    applyMomentsLimit(15);
  };

  const maxPatternLoss = Math.max(
    1,
    ...report.patternStats.map((p) => p.totalWinLoss)
  );
  const topPattern = report.patternStats[0];

  // Loading state while hydrating IndexedDB review cache
  if (hydratingReviews && report.reviewedGamesPool === 0) {
    return (
      <div className="py-10 px-2 text-center space-y-2">
        <div className="text-xs font-semibold">Loading your reviewed games…</div>
        <p className="text-[11px] app-muted">
          Reading move-by-move analysis from your local review cache.
        </p>
      </div>
    );
  }

  // Empty state when no reviewed games exist yet
  if (report.reviewedGamesPool === 0) {
    return (
      <div className="py-10 px-2 text-center space-y-3">
        <div className="text-sm font-semibold">No reviewed games yet</div>
        <p className="text-xs app-muted max-w-xs mx-auto leading-relaxed">
          {report.summaryOnlyGamesPool > 0
            ? `${report.summaryOnlyGamesPool} game${report.summaryOnlyGamesPool === 1 ? ' has' : 's have'} saved summary stats, but no cached move-by-move analysis on this device. Re-run review to unlock hanging pieces, forks, pins, and your improvement plan.`
            : report.totalGamesPool > 0
            ? `You have ${report.totalGamesPool} loaded game${report.totalGamesPool === 1 ? '' : 's'}, waiting for engine review. Review them to see hanging pieces, forks, pins, opening leaks, and your improvement plan.`
            : 'Play a game or sync your Chess.com / Lichess games, then run review to unlock your combined mistake breakdown.'}
        </p>
        <div className="flex items-center justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={onGoToReviewOnline}
            className="min-h-[36px] px-4 rounded-xl app-primary-btn text-xs font-semibold"
          >
            {report.totalGamesPool > 0 ? 'Go to Games & Review' : 'Import Online Games'}
          </button>
        </div>
        <div className="pt-3 inline-flex items-center gap-1.5 text-[11px] app-muted">
          {cloudSynced && isOnline ? (
            <>
              <Cloud className="w-3.5 h-3.5" style={{color: 'var(--app-primary)'}} />
              <span>Reviews sync to your cloud account</span>
            </>
          ) : (
            <>
              <CloudOff className="w-3.5 h-3.5" />
              <span>Local only — sign in to sync games &amp; reviews to cloud</span>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header status strip */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b app-border-subtle">
        <div className="min-w-0">
          <div className="text-xs font-semibold flex items-center gap-1.5">
            <span>Combined Game Analysis</span>
            <span className="font-mono text-[11px] font-normal app-muted tabular-nums">
              ({report.reviewedGamesPool}/{report.totalGamesPool} reviewed)
            </span>
          </div>
          <div className="text-[11px] app-muted flex items-center gap-1 mt-0.5">
            {cloudSynced && isOnline ? (
              <>
                <Cloud className="w-3 h-3 shrink-0" style={{color: 'var(--app-primary)'}} />
                <span>Synced across devices</span>
              </>
            ) : (
              <>
                <CloudOff className="w-3 h-3 shrink-0" />
                <span>Local only — sign in to sync</span>
              </>
            )}
            {report.unreviewedGamesPool > 0 && (
              <>
                <span>·</span>
                <button
                  type="button"
                  onClick={onGoToReviewOnline}
                  className="hover:underline font-medium"
                  style={{color: 'var(--app-primary)'}}
                >
                  Review {report.unreviewedGamesPool} more
                </button>
              </>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={toggleFiltersPanel}
          className="h-8 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 app-surface-subtle app-hover shrink-0"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
        </button>
      </div>

      {/* Multi-dimensional filter panel */}
      {showFilters && (
        <div className="space-y-2.5 pb-4 border-b app-border-subtle">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <label className="space-y-1">
              <span className="block text-[10.5px] font-medium app-muted">Source</span>
              <select
                value={filters.source}
                onChange={(e) => updateFilter('source', e.target.value as MistakeFilters['source'])}
                className="w-full h-8 px-2 rounded-lg text-xs app-input"
              >
                <option value="all">All sources ({report.totalGamesPool})</option>
                <option value="local">This App ({report.sourceCounts.local})</option>
                <option value="chess.com">Chess.com ({report.sourceCounts['chess.com']})</option>
                <option value="lichess">Lichess ({report.sourceCounts.lichess})</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-[10.5px] font-medium app-muted">Color</span>
              <select
                value={filters.color}
                onChange={(e) => updateFilter('color', e.target.value as MistakeFilters['color'])}
                className="w-full h-8 px-2 rounded-lg text-xs app-input"
              >
                <option value="all">Both colors</option>
                <option value="w">White</option>
                <option value="b">Black</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-[10.5px] font-medium app-muted">Phase</span>
              <select
                value={filters.phase}
                onChange={(e) => updateFilter('phase', e.target.value as 'all' | GamePhase)}
                className="w-full h-8 px-2 rounded-lg text-xs app-input"
              >
                <option value="all">All phases</option>
                <option value="opening">Opening (1–12)</option>
                <option value="middlegame">Middlegame</option>
                <option value="endgame">Endgame</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-[10.5px] font-medium app-muted">Severity</span>
              <select
                value={filters.severity}
                onChange={(e) => updateFilter('severity', e.target.value as 'all' | MistakeSeverity)}
                className="w-full h-8 px-2 rounded-lg text-xs app-input"
              >
                <option value="all">All errors</option>
                <option value="blunder">Blunders only</option>
                <option value="mistake">Mistakes only</option>
                <option value="miss">Misses only</option>
                <option value="inaccuracy">Inaccuracies only</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-[10.5px] font-medium app-muted">Result</span>
              <select
                value={filters.result}
                onChange={(e) => updateFilter('result', e.target.value as MistakeFilters['result'])}
                className="w-full h-8 px-2 rounded-lg text-xs app-input"
              >
                <option value="all">All results</option>
                <option value="L">Losses only</option>
                <option value="D">Draws only</option>
                <option value="W">Wins only</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-[10.5px] font-medium app-muted">Window</span>
              <select
                value={String(filters.recentLimit)}
                onChange={(e) =>
                  updateFilter(
                    'recentLimit',
                    e.target.value === 'all' ? 'all' : (Number(e.target.value) as 10 | 25 | 50 | 100)
                  )
                }
                className="w-full h-8 px-2 rounded-lg text-xs app-input"
              >
                <option value="all">All reviewed</option>
                <option value="10">Last 10 games</option>
                <option value="25">Last 25 games</option>
                <option value="50">Last 50 games</option>
                <option value="100">Last 100 games</option>
              </select>
            </label>
          </div>

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <label className="flex items-center gap-2 min-w-0">
              <span className="text-[10.5px] font-medium app-muted shrink-0">Opponent:</span>
              <select
                value={filters.ratingBucket}
                onChange={(e) =>
                  updateFilter('ratingBucket', e.target.value as MistakeFilters['ratingBucket'])
                }
                className="h-7 px-2 rounded-md text-[11px] app-input"
              >
                <option value="all">Any rating</option>
                <option value="lower">Lower rated</option>
                <option value="similar">Similar (±75)</option>
                <option value="higher">Higher rated</option>
              </select>
            </label>

            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={resetFilters}
                className="h-7 px-2 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 app-muted hover:text-[var(--app-text)] app-hover"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* No matches after filtering */}
      {report.filteredGamesCount === 0 ? (
        <div className="py-8 text-center space-y-2">
          <div className="text-xs font-semibold">No reviewed games match these filters</div>
          <button
            type="button"
            onClick={resetFilters}
            className="text-xs font-semibold hover:underline"
            style={{color: 'var(--app-primary)'}}
          >
            Reset filters
          </button>
        </div>
      ) : (
        <>
          {/* Summary metrics strip (single flat grid, hairline divider) */}
          <div className="grid grid-cols-4 gap-2 pb-4 border-b app-border-subtle">
            <div>
              <div className="text-[10.5px] app-muted">Games</div>
              <div className="font-mono text-lg font-bold tabular-nums leading-tight">
                {report.filteredGamesCount}
              </div>
              <div className="text-[10px] app-muted font-mono tabular-nums">
                {report.filteredReviewedMoves}m
              </div>
            </div>
            <div>
              <div className="text-[10.5px] app-muted">Accuracy</div>
              <div className="font-mono text-lg font-bold tabular-nums leading-tight">
                {report.avgAccuracy !== null ? `${report.avgAccuracy.toFixed(1)}%` : '—'}
              </div>
              <div className="text-[10px] app-muted font-mono tabular-nums">
                {report.trend.available && report.trend.accuracyDelta !== null
                  ? `${report.trend.accuracyDelta >= 0 ? '+' : ''}${report.trend.accuracyDelta.toFixed(1)}%`
                  : 'avg'}
              </div>
            </div>
            <div>
              <div className="text-[10.5px] app-muted">Blunders</div>
              <div
                className="font-mono text-lg font-bold tabular-nums leading-tight"
                style={{color: report.blunders > 0 ? '#dc2626' : undefined}}
              >
                {report.blunders}
              </div>
              <div className="text-[10px] app-muted font-mono tabular-nums">
                {report.mistakes}m · {report.misses}ms
              </div>
            </div>
            <div>
              <div className="text-[10.5px] app-muted">Win% lost</div>
              <div className="font-mono text-lg font-bold tabular-nums leading-tight">
                {report.avgWinLossPerGame.toFixed(0)}
              </div>
              <div className="text-[10px] app-muted font-mono tabular-nums">
                /game
              </div>
            </div>
          </div>

          {/* Trend callout when enough games exist */}
          {report.trend.available && (
            <div className="flex items-center justify-between gap-3 py-2 border-b app-border-subtle text-xs">
              <div className="flex items-center gap-2 min-w-0">
                {report.trend.errorDelta <= 0 ? (
                  <TrendingDown className="w-4 h-4 text-emerald-500 shrink-0" />
                ) : (
                  <TrendingUp className="w-4 h-4 text-amber-500 shrink-0" />
                )}
                <span className="truncate">
                  {report.trend.errorDelta <= 0
                    ? `Errors down in your last ${report.trend.recentGames} games`
                    : `Errors up in your last ${report.trend.recentGames} games`}
                </span>
              </div>
              <span className="font-mono text-[11px] font-semibold tabular-nums shrink-0 app-muted">
                {report.trend.earlierErrorsPerGame} → {report.trend.recentErrorsPerGame}/g
              </span>
            </div>
          )}

          {/* Actionable Improvement Plan */}
          {report.actionPlan.length > 0 && (
            <section className="space-y-2.5 pb-4 border-b app-border-subtle">
              <div className="flex items-baseline justify-between">
                <h3 className="text-xs font-bold tracking-tight">What to Improve First</h3>
                {topPattern && (
                  <span className="text-[10.5px] app-muted">
                    Top leak: <strong className="font-semibold text-[var(--app-text)]">{topPattern.shortLabel}</strong>
                  </span>
                )}
              </div>
              <div className="divide-y app-border-subtle">
                {report.actionPlan.map((item) => (
                  <div key={item.rank} className="py-2.5 first:pt-1 last:pb-0 space-y-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          item.patternId && updateFilter('pattern', item.patternId)
                        }
                        className="text-xs font-semibold text-left hover:underline"
                      >
                        {item.rank}. {item.title}
                      </button>
                      <span className="font-mono text-[11px] font-semibold tabular-nums shrink-0 text-rose-500">
                        {item.metric}
                      </span>
                    </div>
                    <p className="text-[11px] app-muted leading-snug">{item.reason}</p>
                    <p className="text-[11px] leading-snug opacity-90">{item.drill}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Pattern Breakdown (interactive drill-down bars) */}
          <section className="space-y-2.5 pb-4 border-b app-border-subtle">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold tracking-tight">Mistake Types</h3>
              {filters.pattern !== 'all' ? (
                <button
                  type="button"
                  onClick={() => updateFilter('pattern', 'all')}
                  className="text-[11px] font-semibold inline-flex items-center gap-1 hover:underline"
                  style={{color: 'var(--app-primary)'}}
                >
                  <Filter className="w-3 h-3" />
                  <span>Clear: {MISTAKE_PATTERN_META[filters.pattern].shortLabel}</span>
                </button>
              ) : (
                <span className="text-[10.5px] app-muted">Tap a row to filter examples</span>
              )}
            </div>

            {report.patternStats.length === 0 ? (
              <p className="text-xs app-muted py-2">No errors detected under the current filters.</p>
            ) : (
              <div className="space-y-1.5">
                {report.patternStats.map((row) => {
                  const selected = filters.pattern === row.id;
                  const widthPct = Math.max(4, Math.round((row.totalWinLoss / maxPatternLoss) * 100));
                  return (
                    <button
                      key={row.id}
                      type="button"
                      onClick={() =>
                        updateFilter('pattern', selected ? 'all' : (row.id as MistakePatternId))
                      }
                      className="w-full text-left py-1.5 px-2 -mx-2 rounded-lg transition-colors app-hover"
                      style={
                        selected
                          ? {backgroundColor: 'var(--app-primary-soft)'}
                          : undefined
                      }
                    >
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="font-semibold truncate">{row.label}</span>
                        <span className="font-mono text-[11px] tabular-nums shrink-0 flex items-center gap-2">
                          <span className="app-muted">
                            {row.count} ({row.sharePct}%)
                          </span>
                          <span className="font-bold text-rose-500 w-10 text-right">
                            -{row.totalWinLoss.toFixed(0)}%
                          </span>
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 w-full rounded-full app-surface-subtle overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${widthPct}%`,
                            backgroundColor:
                              row.blunderCount > 0 ? '#dc2626' : 'var(--app-primary)',
                            opacity: selected ? 1 : 0.85,
                          }}
                        />
                      </div>
                      <div className="mt-0.5 flex items-center justify-between text-[10px] app-muted">
                        <span className="truncate">{row.summary}</span>
                        <span className="font-mono tabular-nums shrink-0 ml-2">
                          {row.blunderCount}?? · avg -{row.avgWinLoss}%
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Phase & Piece Vulnerability (side-by-side clean tables) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pb-4 border-b app-border-subtle">
            <section className="space-y-2">
              <h3 className="text-xs font-bold tracking-tight">By Game Phase</h3>
              <div className="divide-y app-border-subtle">
                {report.phaseStats.map((ph) => (
                  <button
                    key={ph.phase}
                    type="button"
                    onClick={() =>
                      updateFilter('phase', filters.phase === ph.phase ? 'all' : ph.phase)
                    }
                    className="w-full py-1.5 flex items-center justify-between text-xs text-left app-hover rounded px-1 -mx-1"
                  >
                    <div>
                      <div className="font-semibold">{ph.label}</div>
                      <div className="text-[10px] app-muted font-mono tabular-nums">
                        {ph.errors}/{ph.moves} moves · {ph.blunders} blunders
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div className="font-bold">{ph.errorRate}%</div>
                      <div className="text-[10px] text-rose-500">-{ph.totalWinLoss.toFixed(0)}%</div>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            <section className="space-y-2">
              <h3 className="text-xs font-bold tracking-tight">Pieces Blundered Most</h3>
              {report.pieceStats.length === 0 ? (
                <p className="text-[11px] app-muted">—</p>
              ) : (
                <div className="divide-y app-border-subtle">
                  {report.pieceStats.map((pc) => (
                    <div key={pc.piece} className="py-1.5 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className="text-base leading-none opacity-85 w-4 text-center">
                          {PIECE_GLYPH[pc.piece] ?? '♙'}
                        </span>
                        <div>
                          <div className="font-semibold">{pc.label}</div>
                          <div className="text-[10px] app-muted font-mono tabular-nums">
                            {pc.errors} err ({pc.sharePct}%) · {pc.blunders}??
                          </div>
                        </div>
                      </div>
                      <span className="font-mono font-bold text-rose-500 tabular-nums">
                        -{pc.totalWinLoss.toFixed(0)}%
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* White vs Black split */}
          <section className="grid grid-cols-2 gap-4 pb-4 border-b app-border-subtle">
            {([
              {color: 'w' as const, label: 'As White', glyph: '♔', stat: report.colorSplit.white},
              {color: 'b' as const, label: 'As Black', glyph: '♚', stat: report.colorSplit.black},
            ]).map((item) => (
              <button
                key={item.color}
                type="button"
                onClick={() =>
                  updateFilter('color', filters.color === item.color ? 'all' : item.color)
                }
                className="text-left space-y-1 p-1 -m-1 rounded-lg app-hover"
              >
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="text-sm leading-none">{item.glyph}</span>
                    <span>{item.label}</span>
                  </span>
                  <span className="font-mono text-[10.5px] app-muted tabular-nums">
                    {item.stat.games}g
                  </span>
                </div>
                <div className="font-mono text-base font-bold tabular-nums">
                  {item.stat.avgAccuracy !== null ? `${item.stat.avgAccuracy.toFixed(1)}%` : '—'}
                </div>
                <div className="text-[10.5px] app-muted font-mono tabular-nums">
                  {item.stat.errorsPerGame} err/g · -{item.stat.avgWinLossPerGame.toFixed(0)}% win/g
                </div>
              </button>
            ))}
          </section>

          {/* Opening leaks table */}
          {report.openingLeaks.length > 0 && (
            <section className="space-y-2 pb-4 border-b app-border-subtle">
              <h3 className="text-xs font-bold tracking-tight">Weakest Openings</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="text-[10px] app-muted border-b app-border-subtle">
                      <th className="py-1.5 pr-2 font-medium">Opening</th>
                      <th className="py-1.5 px-1.5 font-medium text-right">W-D-L</th>
                      <th className="py-1.5 px-1.5 font-medium text-right">Acc</th>
                      <th className="py-1.5 pl-1.5 font-medium text-right">Win lost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y app-border-subtle text-[11px]">
                    {report.openingLeaks.map((op) => (
                      <tr key={op.key}>
                        <td className="py-2 pr-2 min-w-0 max-w-[170px]">
                          <div className="font-semibold truncate">
                            {op.eco ? `${op.eco} ` : ''}{op.name}
                          </div>
                          <div className="text-[10px] app-muted font-mono tabular-nums">
                            {op.games}g · {op.errorsPerGame} err/g · {op.blunders}??
                          </div>
                        </td>
                        <td className="py-2 px-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                          {op.wins}-{op.draws}-{op.losses}
                        </td>
                        <td className="py-2 px-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                          {op.avgAccuracy !== null ? `${op.avgAccuracy.toFixed(0)}%` : '—'}
                        </td>
                        <td className="py-2 pl-1.5 text-right font-mono font-bold text-rose-500 tabular-nums whitespace-nowrap">
                          -{op.totalWinLoss.toFixed(0)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Top Costly Moments — clickable to inspect exact ply on the board */}
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="text-xs font-bold tracking-tight">
                Key Moments to Fix ({report.topMoments.length})
              </h3>
              <div className="flex items-center gap-2">
                {onStartRetryQuiz &&
                  report.topMoments.some((m) => Boolean(m.fenBefore && m.bestMoveUci)) && (
                    <button
                      type="button"
                      onClick={() =>
                        onStartRetryQuiz(
                          report.topMoments.filter((m) => Boolean(m.fenBefore && m.bestMoveUci))
                        )
                      }
                      className="min-h-[28px] px-2.5 rounded-lg app-primary-btn text-[11px] font-semibold inline-flex items-center gap-1 hover:opacity-90"
                      title="Practice these positions without spoilers"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Retry quiz</span>
                    </button>
                  )}
                <span className="text-[10.5px] app-muted">Tap to open</span>
              </div>
            </div>

            {report.topMoments.length === 0 ? (
              <p className="text-xs app-muted py-3">No positions match the active filters.</p>
            ) : (
              <div className="divide-y app-border-subtle">
                {report.topMoments.slice(0, momentsLimit).map((m: AnalyzedMistakeMoment, idx: number) => {
                  const thinkStr = formatThinkSec(m.thinkTimeMs);
                  const isLastOpened = Boolean(activeMomentId && activeMomentId === m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        onOpenMoment(m.game, m.ply, {
                          moment: m,
                          queue: report.topMoments,
                          index: idx,
                        })
                      }
                      className="w-full py-2.5 flex items-center justify-between gap-2 text-left app-hover rounded-lg px-2 -mx-2 transition-colors"
                      style={
                        isLastOpened
                          ? {backgroundColor: 'var(--app-primary-soft)'}
                          : undefined
                      }
                    >
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <div className="pt-0.5 shrink-0">
                          <ClassificationBadge classification={m.classification} size="sm" />
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-xs font-semibold flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono tabular-nums">
                              {m.moveNumber}.{m.color === 'b' ? '..' : ''} {m.san}
                            </span>
                            {m.bestMoveSan && m.bestMoveSan !== m.san && (
                              <span className="text-[11px] font-normal app-muted font-mono">
                                → best {m.bestMoveSan}
                              </span>
                            )}
                            {isLastOpened && (
                              <span
                                className="text-[10px] font-semibold"
                                style={{color: 'var(--app-primary)'}}
                              >
                                · Last opened
                              </span>
                            )}
                          </div>
                          <div className="text-[10.5px] app-muted truncate flex items-center gap-1.5">
                            <span
                              className="font-semibold"
                              style={{color: severityAccent(m.classification)}}
                            >
                              {MISTAKE_PATTERN_META[m.pattern].label}
                            </span>
                            <span>·</span>
                            <span className="truncate">vs {m.opponentName}</span>
                            {thinkStr && (
                              <>
                                <span>·</span>
                                <span className="font-mono tabular-nums">{thinkStr}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-mono text-xs font-bold text-rose-500 tabular-nums">
                          -{m.winProbLoss.toFixed(0)}%
                        </span>
                        <ChevronRight className="w-3.5 h-3.5 app-muted" />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {report.topMoments.length > momentsLimit && (
              <button
                type="button"
                onClick={() => applyMomentsLimit((n) => n + 20)}
                className="w-full py-2 text-xs font-semibold app-muted hover:text-[var(--app-text)] app-hover rounded-lg transition-colors"
              >
                Show more moments ({report.topMoments.length - momentsLimit} left)
              </button>
            )}
          </section>
        </>
      )}
    </div>
  );
};
