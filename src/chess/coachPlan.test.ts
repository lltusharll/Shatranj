import {describe, expect, it} from 'vitest';
import {buildPersonalCoachInsight, mapPatternToPuzzleTheme} from './coachPlan';
import {CombinedMistakeReport} from './mistakeAnalyzer';
import {SavedGame} from './types';

function makeEmptyReport(overrides: Partial<CombinedMistakeReport> = {}): CombinedMistakeReport {
  return {
    totalGamesPool: 0,
    reviewedGamesPool: 0,
    summaryOnlyGamesPool: 0,
    unreviewedGamesPool: 0,
    filteredGamesCount: 0,
    filteredReviewedMoves: 0,
    totalErrorsAllPatterns: 0,
    totalErrors: 0,
    blunders: 0,
    mistakes: 0,
    misses: 0,
    inaccuracies: 0,
    avgAccuracy: null,
    avgWinLossPerGame: 0,
    errorsPerGame: 0,
    patternStats: [],
    phaseStats: [],
    pieceStats: [],
    colorSplit: {
      white: {games: 0, errors: 0, blunders: 0, errorsPerGame: 0, avgAccuracy: null, avgWinLossPerGame: 0},
      black: {games: 0, errors: 0, blunders: 0, errorsPerGame: 0, avgAccuracy: null, avgWinLossPerGame: 0},
    },
    openingLeaks: [],
    trend: {
      available: false,
      earlierGames: 0,
      recentGames: 0,
      earlierErrorsPerGame: 0,
      recentErrorsPerGame: 0,
      earlierAvgAccuracy: null,
      recentAvgAccuracy: null,
      errorDelta: 0,
      accuracyDelta: null,
    },
    actionPlan: [],
    topMoments: [],
    sourceCounts: {local: 0, 'chess.com': 0, lichess: 0},
    ...overrides,
  };
}

describe('coachPlan', () => {
  it('maps tactical mistake patterns to the right puzzle themes', () => {
    expect(mapPatternToPuzzleTheme('fork')).toBe('fork');
    expect(mapPatternToPuzzleTheme('pin-skewer')).toBe('pin');
    expect(mapPatternToPuzzleTheme('back-rank-mate')).toBe('backRankMate');
    expect(mapPatternToPuzzleTheme('missed-mate')).toBe('mateIn2');
    expect(mapPatternToPuzzleTheme('endgame-error')).toBe('endgame');
    expect(mapPatternToPuzzleTheme('positional-drift')).toBe('all');
  });

  it('returns starter plan when no games are reviewed yet', () => {
    const res = buildPersonalCoachInsight(makeEmptyReport(), [], {
      solvedCount: 4,
      solvedIds: ['p1', 'p2', 'p3', 'p4'],
      attempts: 5,
      streak: 2,
      bestStreak: 3,
      rating: 1200,
    });
    expect(res.hasReviewedData).toBe(false);
    expect(res.plan3.length).toBe(3);
    expect(res.goal.target).toBe(1);
    expect(res.skills.length).toBeGreaterThanOrEqual(3);
  });

  it('targets top recurring pattern and counts clean recent games', () => {
    const gameBase = (id: string): SavedGame => ({
      id,
      title: `Game ${id}`,
      white: 'Me',
      black: 'Opp',
      result: '1-0',
      date: '2026-12-30',
      pgn: '1. e4 e5',
      moveCount: 2,
      source: 'local',
      analyzedMoves: [
        {
          ply: 1,
          san: 'e4',
          uci: 'e2e4',
          from: 'e2',
          to: 'e4',
          fenBefore: '',
          fenAfter: '',
          color: 'w',
          classification: 'best',
        },
      ],
    });

    const g1 = gameBase('g1');
    const g2 = gameBase('g2');
    const g3 = gameBase('g3');

    const report = makeEmptyReport({
      totalGamesPool: 3,
      reviewedGamesPool: 3,
      filteredGamesCount: 3,
      blunders: 1,
      errorsPerGame: 0.7,
      patternStats: [
        {
          id: 'fork',
          label: 'Fork / double attack',
          shortLabel: 'Fork',
          summary: 'Allowed a fork.',
          drill: 'Watch knight jumps.',
          count: 1,
          blunderCount: 1,
          mistakeCount: 0,
          missCount: 0,
          inaccuracyCount: 0,
          sharePct: 100,
          totalWinLoss: 25,
          avgWinLoss: 25,
          priorityScore: 10,
        },
      ],
      topMoments: [
        {
          id: 'm1',
          game: g3,
          ply: 10,
          moveNumber: 5,
          color: 'w',
          san: 'h3',
          uci: 'h2h3',
          bestMoveSan: 'd4',
          classification: 'blunder',
          pattern: 'fork',
          secondaryTags: [],
          winProbLoss: 25,
          phase: 'middlegame',
          piece: 'p',
          opponentName: 'Opp',
          opponentRating: 1300,
          result: 'L',
          fenBefore: '',
          fenAfter: '',
        },
      ],
    });

    const res = buildPersonalCoachInsight(report, [g1, g2, g3], {
      solvedCount: 10,
      solvedIds: [],
      attempts: 12,
      streak: 3,
      bestStreak: 5,
      rating: 1300,
    });

    expect(res.hasReviewedData).toBe(true);
    expect(res.primaryPatternId).toBe('fork');
    expect(res.primaryPuzzleTheme).toBe('fork');
    expect(res.goal.current).toBe(2);
    expect(res.goal.target).toBe(3);
    expect(res.plan3[0].puzzleTheme).toBe('fork');
  });
});
