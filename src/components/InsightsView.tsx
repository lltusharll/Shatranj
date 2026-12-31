import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {AlertTriangle, BarChart3, History, User} from 'lucide-react';
import {hydrateGamesFromReviewCache} from '../chess/batchGameReview';
import {buildPersonalCoachInsight, CoachPlanAction} from '../chess/coachPlan';
import {DailyPlanStep, DailyPlanStepId} from '../chess/dailyPlan';
import {
  AnalyzedMistakeMoment,
  buildCombinedMistakeReport,
  DEFAULT_MISTAKE_FILTERS,
  MistakeFilters,
} from '../chess/mistakeAnalyzer';
import {computeComprehensiveAnalytics} from '../chess/playerAnalytics';
import {
  buildBaseProfileFromSeed,
  fetchAndCacheFullProfile,
  FullPlayerProfile,
  getCachedPlayerProfile,
  normalizePlayerKey,
  PlayerProfileSeed,
} from '../chess/playerProfileCache';
import {PlayerRating} from '../chess/rating';
import {PuzzleStats, UserProfile} from '../chess/storage';
import {AnalyzedMove, GameSummaryStats, SavedGame} from '../chess/types';
import {loadEndgameResults, loadRepertoireMastery, loadTrainingProgress} from '../chess/drillsStorage';
import {JournalEntry, loadJournalEntries} from '../chess/performanceJournal';
import {getDuePersonalRepertoireLines, loadPersonalRepertoire} from '../chess/personalRepertoire';
import {computeProgressHistory} from '../chess/progressHistory';
import {loadAcceptedAlternatives} from '../chess/repertoireRepair';
import {buildAdaptiveTrainingSchedule, ScheduledTrainingTask} from '../chess/trainingScheduler';
import {GameMistakeReport, MistakeOpenContext} from './GameMistakeReport';
import {OpeningPerformanceSection} from './MyProfileView';
import {PerformanceJournalCard} from './PerformanceJournalCard';
import {PersonalCoachCard} from './PersonalCoachCard';
import {ProfileStatsSection} from './ProfileStatsSection';
import {ProgressHistoryCard} from './ProgressHistoryCard';

export type InsightsSubTab = 'mistakes' | 'stats';

interface InsightsViewProps {
  profile: UserProfile;
  savedGames: SavedGame[];
  playerRating: PlayerRating;
  puzzleStats: PuzzleStats;
  isOnline: boolean;
  cloudSynced: boolean;
  subTab: InsightsSubTab;
  onSubTabChange: (tab: InsightsSubTab) => void;
  statsScope: 'app' | 'online' | 'all';
  onStatsScopeChange: (scope: 'app' | 'online' | 'all') => void;
  mistakeFilters: MistakeFilters;
  onMistakeFiltersChange: (next: MistakeFilters) => void;
  momentsLimit: number;
  onMomentsLimitChange: (next: number) => void;
  showFilters: boolean;
  onToggleFilters: () => void;
  activeMomentId: string | null;
  onOpenMoment: (game: SavedGame, ply: number, context?: MistakeOpenContext) => void;
  onStartRetryQuiz?: (moments: AnalyzedMistakeMoment[]) => void;
  dailyPlanSteps?: DailyPlanStep[];
  dailyPlanCompletedIds?: DailyPlanStepId[];
  dailyPlanStreak?: number;
  onSelectDailyPlanStep?: (stepId: DailyPlanStepId) => void;
  onSelectCoachAction?: (action: CoachPlanAction, focusMoments: AnalyzedMistakeMoment[]) => void;
  onSelectScheduledTask?: (task: ScheduledTrainingTask) => void;
  onOpenGamesHub: (scope?: 'app' | 'online') => void;
  onOpenProfileEditor: () => void;
  onMergeSavedGames?: (games: SavedGame[]) => void;
  onBatchApplyReviews?: (
    updates: Array<{game: SavedGame; summary: GameSummaryStats; analyzedMoves: AnalyzedMove[]}>
  ) => void;
}

export const InsightsView: React.FC<InsightsViewProps> = ({
  profile,
  savedGames,
  playerRating,
  puzzleStats,
  isOnline,
  cloudSynced,
  subTab,
  onSubTabChange,
  statsScope,
  onStatsScopeChange,
  mistakeFilters,
  onMistakeFiltersChange,
  momentsLimit,
  onMomentsLimitChange,
  showFilters,
  onToggleFilters,
  activeMomentId,
  onOpenMoment,
  onStartRetryQuiz,
  dailyPlanSteps,
  dailyPlanCompletedIds = [],
  dailyPlanStreak = 0,
  onSelectDailyPlanStep,
  onSelectCoachAction,
  onSelectScheduledTask,
  onOpenGamesHub,
  onOpenProfileEditor,
  onMergeSavedGames,
  onBatchApplyReviews,
}) => {
  const [hydratingReviews, setHydratingReviews] = useState(false);
  const hydratedGameIdsRef = useRef<Set<string>>(new Set());
  const [loadingOnline, setLoadingOnline] = useState(false);
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>(loadJournalEntries);

  // Hydrate cached IndexedDB move-by-move reviews whenever Mistakes view opens
  useEffect(() => {
    if (subTab !== 'mistakes' || savedGames.length === 0) return;
    const needsCheck = savedGames.some(
      (g) =>
        !hydratedGameIdsRef.current.has(g.id) &&
        (!g.analyzedMoves || !g.analyzedMoves.some((m) => Boolean(m.classification)))
    );
    if (!needsCheck) return;

    let cancelled = false;
    setHydratingReviews(true);
    const timer = window.setTimeout(() => {
      void hydrateGamesFromReviewCache(savedGames)
        .then(({matchedUpdates}) => {
          if (cancelled) return;
          const fresh = matchedUpdates.filter((item) => !hydratedGameIdsRef.current.has(item.game.id));
          for (const g of savedGames) {
            hydratedGameIdsRef.current.add(g.id);
          }
          if (fresh.length === 0) return;
          if (onBatchApplyReviews) {
            onBatchApplyReviews(fresh);
          } else if (onMergeSavedGames) {
            const patchById = new Map(fresh.map((u) => [u.game.id, u]));
            onMergeSavedGames(
              savedGames.map((g) => {
                const p = patchById.get(g.id);
                return p ? {...g, summary: p.summary, analyzedMoves: p.analyzedMoves} : g;
              })
            );
          }
        })
        .finally(() => {
          if (!cancelled) setHydratingReviews(false);
        });
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [subTab, savedGames, onBatchApplyReviews, onMergeSavedGames]);

  const onlineSeed = useMemo<PlayerProfileSeed | null>(() => {
    if (!profile.chessComUsername && !profile.lichessUsername) return null;
    const key = normalizePlayerKey(`me-${profile.chessComUsername ?? ''}-${profile.lichessUsername ?? ''}`);
    return {
      key,
      id: 'me-online-profile',
      displayName: profile.username || 'Me',
      federation: profile.country,
      chessComUsername: profile.chessComUsername,
      lichessUsername: profile.lichessUsername,
      fide: {},
    };
  }, [profile.username, profile.country, profile.chessComUsername, profile.lichessUsername]);

  const [onlineData, setOnlineData] = useState<FullPlayerProfile | null>(() =>
    onlineSeed ? getCachedPlayerProfile(onlineSeed.key) : null
  );

  const refreshOnline = useCallback(
    async (force = false) => {
      if (!onlineSeed || !isOnline) return;
      setLoadingOnline(true);
      try {
        const res = await fetchAndCacheFullProfile(onlineSeed, true, {
          force,
          personal: true,
          maxGames: 25,
        });
        setOnlineData(res);
      } finally {
        setLoadingOnline(false);
      }
    },
    [onlineSeed, isOnline]
  );

  useEffect(() => {
    if (!onlineSeed) {
      setOnlineData(null);
      return;
    }
    const cached = getCachedPlayerProfile(onlineSeed.key);
    setOnlineData(cached ? buildBaseProfileFromSeed(onlineSeed, cached) : null);
    if (isOnline && subTab === 'stats' && statsScope !== 'app') {
      void refreshOnline(false);
    }
  }, [onlineSeed, isOnline, subTab, statsScope, refreshOnline]);

  const appGames = useMemo(
    () => savedGames.filter((g) => !g.source || g.source === 'local' || g.source === 'pgn'),
    [savedGames]
  );

  const savedOnlineGames = useMemo(
    () => savedGames.filter((g) => g.source === 'chess.com' || g.source === 'lichess'),
    [savedGames]
  );

  const onlineGames = useMemo(() => {
    const byId = new Map<string, SavedGame>();
    for (const g of savedOnlineGames) {
      byId.set(g.id, g);
    }
    const raw = [
      ...(onlineData?.chessCom?.recentGames ?? []),
      ...(onlineData?.lichess?.recentGames ?? []),
    ];
    const ccLow = profile.chessComUsername?.trim().replace(/^@+/, '').toLowerCase();
    const liLow = profile.lichessUsername?.trim().replace(/^@+/, '').toLowerCase();
    for (const g of raw) {
      if (byId.has(g.id)) continue;
      if (g.playerColor) {
        byId.set(g.id, g);
        continue;
      }
      const wLow = g.white.toLowerCase();
      const bLow = g.black.toLowerCase();
      const isBlack =
        (ccLow && bLow.includes(ccLow) && !wLow.includes(ccLow)) ||
        (liLow && bLow.includes(liLow) && !wLow.includes(liLow));
      byId.set(g.id, {...g, playerColor: isBlack ? 'b' : 'w'});
    }
    return Array.from(byId.values()).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [savedOnlineGames, onlineData, profile.chessComUsername, profile.lichessUsername]);

  const analyticsGames = useMemo(() => {
    if (statsScope === 'online') return onlineGames;
    if (statsScope === 'all') {
      return [...appGames, ...onlineGames].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    }
    return appGames;
  }, [statsScope, appGames, onlineGames]);

  const onlineRatingFallback = useMemo(() => {
    const cc = onlineData?.chessCom?.ratings ?? [];
    const li = onlineData?.lichess?.perfs ?? [];
    const pickCc =
      cc.find((r) => r.label === 'Rapid' && r.rating) ??
      cc.find((r) => r.label === 'Blitz' && r.rating) ??
      cc.find((r) => r.rating);
    if (pickCc?.rating) return pickCc.rating;
    const pickLi =
      li.find((p) => p.label === 'Rapid' && p.rating) ??
      li.find((p) => p.label === 'Blitz' && p.rating) ??
      li.find((p) => p.rating);
    return pickLi?.rating ?? null;
  }, [onlineData]);

  const analytics = useMemo(
    () =>
      computeComprehensiveAnalytics(analyticsGames, playerRating, {
        scope: statsScope,
        onlineRatingFallback,
      }),
    [analyticsGames, playerRating, statsScope, onlineRatingFallback]
  );

  const coachReport = useMemo(
    () => buildCombinedMistakeReport(savedGames, DEFAULT_MISTAKE_FILTERS, playerRating.rating),
    [savedGames, playerRating.rating]
  );

  const personalRepertoire = useMemo(
    () => loadPersonalRepertoire(),
    [subTab, savedGames.length]
  );
  const repertoireMastery = useMemo(
    () => loadRepertoireMastery(),
    [subTab, savedGames.length]
  );
  const endgameResults = useMemo(
    () => loadEndgameResults(),
    [subTab, savedGames.length]
  );
  const trainingProgressSnapshot = useMemo(
    () => loadTrainingProgress(),
    [subTab, savedGames.length]
  );

  const coachInsight = useMemo(() => {
    const dueRepCount = getDuePersonalRepertoireLines(
      personalRepertoire,
      repertoireMastery
    ).filter((d) => d.due).length;
    const endgameSuccessRate =
      endgameResults.length > 0
        ? Math.round(
            (endgameResults.filter((r) => r.succeeded).length / endgameResults.length) * 100
          )
        : null;
    return buildPersonalCoachInsight(coachReport, savedGames, puzzleStats, {
      dueRepertoireCount: dueRepCount,
      endgameSuccessRate,
    });
  }, [coachReport, savedGames, puzzleStats, personalRepertoire, repertoireMastery, endgameResults]);

  const adaptiveSchedule = useMemo(
    () =>
      buildAdaptiveTrainingSchedule({
        savedGames,
        mistakeReport: coachReport,
        puzzleStats,
        trainingProgress: trainingProgressSnapshot,
        repertoireMastery,
        personalRepertoire,
        endgameResults,
        acceptedRepertoireLines: loadAcceptedAlternatives(),
      }),
    [
      savedGames,
      coachReport,
      puzzleStats,
      trainingProgressSnapshot,
      repertoireMastery,
      personalRepertoire,
      endgameResults,
    ]
  );

  const historyReport = useMemo(() => {
    if (subTab !== 'stats') return null;
    return computeProgressHistory(
      savedGames,
      puzzleStats,
      trainingProgressSnapshot,
      endgameResults,
      repertoireMastery
    );
  }, [subTab, savedGames, puzzleStats, trainingProgressSnapshot, endgameResults, repertoireMastery]);

  return (
    <div className="space-y-4">
      {/* Compact Header with Direct Mistakes / Stats Switcher & Games Hub Shortcut */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b app-border-subtle">
        <div className="min-w-0">
          <h1 className="font-display text-lg font-bold tracking-tight">Insights</h1>
          <p className="text-xs app-muted">
            {subTab === 'mistakes'
              ? 'Pinpoint recurring patterns and step through key positions on the board'
              : 'Track your accuracy, rating progress, tactical profile, and openings'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onOpenGamesHub(onlineSeed ? 'online' : 'app')}
            className="min-h-[36px] px-3 rounded-xl app-card text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-85 whitespace-nowrap"
            title="View saved games & sync online reviews"
          >
            <History className="w-3.5 h-3.5" />
            <span>Games &amp; Sync</span>
          </button>
          <button
            type="button"
            onClick={onOpenProfileEditor}
            aria-label="Edit linked accounts"
            title="Link Chess.com / Lichess accounts"
            className="min-h-[36px] min-w-[36px] px-2.5 rounded-xl app-card text-xs font-semibold inline-flex items-center justify-center hover:opacity-85"
          >
            <User className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <PersonalCoachCard
        insight={coachInsight}
        completedStepIds={dailyPlanCompletedIds}
        streak={dailyPlanStreak}
        adaptiveSchedule={adaptiveSchedule}
        onSelectAction={(action, focusMoments) => {
          if (onSelectCoachAction) {
            onSelectCoachAction(action, focusMoments);
          } else if (action.dailyStepId && onSelectDailyPlanStep) {
            onSelectDailyPlanStep(action.dailyStepId);
          }
        }}
        onSelectScheduledTask={onSelectScheduledTask}
        onOpenStats={() => onSubTabChange('stats')}
      />

      {/* Primary Segmented Switch: Mistakes | Stats */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl app-surface-subtle max-w-sm">
        <button
          type="button"
          onClick={() => onSubTabChange('mistakes')}
          className="min-h-[38px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          style={
            subTab === 'mistakes'
              ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
              : {color: 'var(--app-muted)'}
          }
        >
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>Mistakes</span>
        </button>
        <button
          type="button"
          onClick={() => onSubTabChange('stats')}
          className="min-h-[38px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          style={
            subTab === 'stats'
              ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
              : {color: 'var(--app-muted)'}
          }
        >
          <BarChart3 className="w-3.5 h-3.5 shrink-0" />
          <span>Stats</span>
        </button>
      </div>

      {subTab === 'mistakes' ? (
        <GameMistakeReport
          games={savedGames}
          playerRating={playerRating.rating}
          cloudSynced={cloudSynced}
          isOnline={isOnline}
          hydratingReviews={hydratingReviews}
          filters={mistakeFilters}
          onFiltersChange={onMistakeFiltersChange}
          momentsLimit={momentsLimit}
          onMomentsLimitChange={onMomentsLimitChange}
          showFilters={showFilters}
          onToggleFilters={onToggleFilters}
          activeMomentId={activeMomentId}
          onOpenMoment={onOpenMoment}
          onStartRetryQuiz={onStartRetryQuiz}
          onGoToReviewOnline={() => onOpenGamesHub(onlineSeed ? 'online' : 'app')}
        />
      ) : (
        <div className="space-y-4">
          <ProfileStatsSection
            analytics={analytics}
            puzzleStats={puzzleStats}
            scope={statsScope}
            onScopeChange={onStatsScopeChange}
            hasOnlineAccounts={Boolean(onlineSeed)}
            isOnline={isOnline}
            loadingOnline={loadingOnline}
            onlineProfile={onlineData}
            onRefreshOnline={() => void refreshOnline(true)}
            onEditProfile={onOpenProfileEditor}
          />
          {historyReport && <ProgressHistoryCard report={historyReport} />}
          <PerformanceJournalCard
            entries={journalEntries}
            onEntriesChange={setJournalEntries}
            savedGames={savedGames}
          />
          <OpeningPerformanceSection games={appGames} />
        </div>
      )}
    </div>
  );
};
