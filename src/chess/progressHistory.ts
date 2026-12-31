// Pure offline Progress History & Milestone analytics computed from real game reviews,
// puzzle stats, training progress, repertoire mastery, and endgame drill completions.
// Strictly uses full-game analysis coverage and exposes excluded-game sample counts.

import {computeAnalysisCoverage} from './analysisCoverage';
import {EndgameDrillResult, RepertoireMasteryEntry, TrainingProgress} from './drillsStorage';
import {PuzzleStats} from './storage';
import {SavedGame} from './types';

export interface WeeklyProgressPoint {
  label: string;
  games: number;
  blundersPerGame: number;
  avgAccuracy: number | null;
}

export interface WeaknessComparison {
  available: boolean;
  earlierLabel: string;
  recentLabel: string;
  earlierBlundersPerGame: number;
  recentBlundersPerGame: number;
  blunderDelta: number;
  earlierAccuracy: number | null;
  recentAccuracy: number | null;
  accuracyDelta: number | null;
}

export interface EndgameProgressSummary {
  totalAttempts: number;
  totalSuccesses: number;
  successRate: number | null;
  byGoal: Array<{goal: 'Win' | 'Hold Draw' | 'Mate'; attempts: number; successes: number}>;
}

export interface ProgressMilestone {
  id: string;
  label: string;
  detail: string;
  unlocked: boolean;
  progressText: string;
}

export interface ProgressHistoryReport {
  weeklyPoints: WeeklyProgressPoint[];
  comparison: WeaknessComparison;
  endgames: EndgameProgressSummary;
  milestones: ProgressMilestone[];
  totalGames: number;
  reviewedGamesCount: number;
  excludedGamesCount: number;
}

function getGamePlayerStats(game: SavedGame): {blunders: number | null; accuracy: number | null} {
  const side = game.playerColor ?? 'w';
  const coverage = computeAnalysisCoverage(game);
  const acc = side === 'w' ? game.summary?.whiteAccuracy : game.summary?.blackAccuracy;
  const validAcc = typeof acc === 'number' && Number.isFinite(acc) ? acc : null;

  let blunders: number | null = null;
  if (coverage.isComplete) {
    blunders = (game.analyzedMoves ?? []).filter(
      (m) => m.color === side && m.classification === 'blunder'
    ).length;
  } else {
    // Summary-only contract: require an explicit numeric blunder key (never assume omitted = 0
    // unless a complete summary with valid accuracy + classification buckets is present)
    const summaryCounts = side === 'w' ? game.summary?.whiteCounts : game.summary?.blackCounts;
    if (summaryCounts && typeof summaryCounts.blunder === 'number' && validAcc !== null) {
      blunders = summaryCounts.blunder;
    } else if (
      summaryCounts &&
      validAcc !== null &&
      typeof summaryCounts.mistake === 'number' &&
      typeof summaryCounts.inaccuracy === 'number' &&
      typeof summaryCounts.best === 'number'
    ) {
      blunders = 0;
    }
  }

  return {blunders, accuracy: validAcc};
}

function getWeekStartKey(dateStr: string): string | null {
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return null;
  const day = parsed.getUTCDay();
  const diff = (day + 6) % 7;
  const monday = new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate() - diff));
  return monday.toISOString().slice(0, 10);
}

function formatWeekLabel(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate.slice(5);
  return d.toLocaleDateString('en-US', {month: 'short', day: 'numeric', timeZone: 'UTC'});
}

export function computeProgressHistory(
  savedGames: SavedGame[],
  puzzleStats: PuzzleStats,
  trainingProgress: TrainingProgress,
  endgameResults: EndgameDrillResult[],
  repertoireMastery: Record<string, RepertoireMasteryEntry>
): ProgressHistoryReport {
  const analyzedWithBlunders = savedGames
    .map((game) => ({game, stats: getGamePlayerStats(game)}))
    .filter(
      (item): item is {game: SavedGame; stats: {blunders: number; accuracy: number | null}} =>
        item.stats.blunders !== null
    )
    .sort((a, b) => (a.game.date || '').localeCompare(b.game.date || ''));

  const excludedGamesCount = Math.max(0, savedGames.length - analyzedWithBlunders.length);

  // Group into weekly buckets (last 6 active weeks with confirmed blunder data)
  const buckets = new Map<string, {games: number; blunders: number; accSum: number; accCount: number}>();
  for (const {game, stats} of analyzedWithBlunders) {
    const key = game.date ? getWeekStartKey(game.date) : null;
    if (!key) continue;
    const cur = buckets.get(key) ?? {games: 0, blunders: 0, accSum: 0, accCount: 0};
    cur.games += 1;
    cur.blunders += stats.blunders;
    if (stats.accuracy !== null) {
      cur.accSum += stats.accuracy;
      cur.accCount += 1;
    }
    buckets.set(key, cur);
  }

  const weeklyPoints: WeeklyProgressPoint[] = Array.from(buckets.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-6)
    .map(([key, v]) => ({
      label: formatWeekLabel(key),
      games: v.games,
      blundersPerGame: Number((v.blunders / Math.max(1, v.games)).toFixed(1)),
      avgAccuracy: v.accCount > 0 ? Math.round(v.accSum / v.accCount) : null,
    }));

  // Before-vs-after split (earlier half vs recent half, min 4 confirmed reviewed games)
  let comparison: WeaknessComparison = {
    available: false,
    earlierLabel: 'Earlier',
    recentLabel: 'Recent',
    earlierBlundersPerGame: 0,
    recentBlundersPerGame: 0,
    blunderDelta: 0,
    earlierAccuracy: null,
    recentAccuracy: null,
    accuracyDelta: null,
  };
  if (analyzedWithBlunders.length >= 4) {
    const mid = Math.floor(analyzedWithBlunders.length / 2);
    const earlier = analyzedWithBlunders.slice(0, mid);
    const recent = analyzedWithBlunders.slice(mid);
    const agg = (arr: typeof analyzedWithBlunders) => {
      let bSum = 0;
      let aSum = 0;
      let aCnt = 0;
      for (const {stats} of arr) {
        bSum += stats.blunders;
        if (stats.accuracy !== null) {
          aSum += stats.accuracy;
          aCnt += 1;
        }
      }
      return {
        bpg: Number((bSum / arr.length).toFixed(2)),
        acc: aCnt > 0 ? Math.round(aSum / aCnt) : null,
      };
    };
    const e = agg(earlier);
    const r = agg(recent);
    comparison = {
      available: true,
      earlierLabel: `First ${earlier.length}`,
      recentLabel: `Last ${recent.length}`,
      earlierBlundersPerGame: e.bpg,
      recentBlundersPerGame: r.bpg,
      blunderDelta: Number((r.bpg - e.bpg).toFixed(2)),
      earlierAccuracy: e.acc,
      recentAccuracy: r.acc,
      accuracyDelta: e.acc !== null && r.acc !== null ? r.acc - e.acc : null,
    };
  }

  // Endgame drill conversion stats
  const goalMap: Record<'Win' | 'Hold Draw' | 'Mate', {attempts: number; successes: number}> = {
    Win: {attempts: 0, successes: 0},
    'Hold Draw': {attempts: 0, successes: 0},
    Mate: {attempts: 0, successes: 0},
  };
  let totalSuccesses = 0;
  for (const r of endgameResults) {
    goalMap[r.goal].attempts += 1;
    if (r.succeeded) {
      goalMap[r.goal].successes += 1;
      totalSuccesses += 1;
    }
  }
  const endgames: EndgameProgressSummary = {
    totalAttempts: endgameResults.length,
    totalSuccesses,
    successRate:
      endgameResults.length > 0 ? Math.round((totalSuccesses / endgameResults.length) * 100) : null,
    byGoal: (['Win', 'Hold Draw', 'Mate'] as const).map((goal) => ({
      goal,
      attempts: goalMap[goal].attempts,
      successes: goalMap[goal].successes,
    })),
  };

  // Milestones earned purely from confirmed real activity
  const blunderFreeGames = analyzedWithBlunders.filter(({stats}) => stats.blunders === 0).length;
  const perfectOpenings = Object.values(repertoireMastery).filter((e) => e.perfectRuns > 0).length;
  const milestones: ProgressMilestone[] = [
    {
      id: 'first-review',
      label: 'First Review',
      detail: 'Analyse a complete game with Stockfish',
      unlocked: analyzedWithBlunders.length >= 1,
      progressText: `${Math.min(1, analyzedWithBlunders.length)}/1`,
    },
    {
      id: 'clean-game',
      label: 'Blunder-Free',
      detail: 'Finish a fully reviewed game with 0 blunders',
      unlocked: blunderFreeGames >= 1,
      progressText: `${blunderFreeGames} clean`,
    },
    {
      id: 'puzzle-25',
      label: 'Tactics Builder',
      detail: 'Solve 25 tactical puzzles',
      unlocked: puzzleStats.solvedCount >= 25,
      progressText: `${Math.min(25, puzzleStats.solvedCount)}/25`,
    },
    {
      id: 'calc-5',
      label: 'Deep Calculator',
      detail: 'Verify 5 blind calculation drills',
      unlocked: trainingProgress.calcSolvedIds.length >= 5,
      progressText: `${Math.min(5, trainingProgress.calcSolvedIds.length)}/5`,
    },
    {
      id: 'opening-solid',
      label: 'Opening Repaired',
      detail: 'Complete 1 perfect repertoire drill',
      unlocked: perfectOpenings >= 1,
      progressText: `${perfectOpenings} drilled`,
    },
    {
      id: 'endgame-finisher',
      label: 'Endgame Finisher',
      detail: 'Complete 3 endgame goal drills',
      unlocked: totalSuccesses >= 3,
      progressText: `${Math.min(3, totalSuccesses)}/3`,
    },
  ];

  return {
    weeklyPoints,
    comparison,
    endgames,
    milestones,
    totalGames: savedGames.length,
    reviewedGamesCount: analyzedWithBlunders.length,
    excludedGamesCount,
  };
}
