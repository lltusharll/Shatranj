import {describe, expect, it} from 'vitest';
import {
  buildPersonalCoachInsight,
  countRecentCleanGamesForPattern,
  mapPatternToPuzzleTheme,
} from './coachPlan';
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

// Position where White's blunder allows Black knight fork Nf2 attacking king g1? No: Nc2/Ne2/Nd3 etc.
// Simple verified fork position: Black knight on d4 attacks White rook on c2 and White king?
// Let's use a crisp fork on after-board: White plays h3, Black knight on f3 attacks White king on g1 and rook on e1?
// Knight on f3 attacks: d2, d4, e1, e5, g1, g5, h2, h4 -> king on g1 and queen on d2!
const FORK_AFTER_FEN = '4k3/8/8/8/8/5n2/3Q4/6K1 b - - 0 10';
const CLEAN_FEN = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

describe('coachPlan', () => {
  it('maps tactical mistake patterns to the right puzzle themes', () => {
    expect(mapPatternToPuzzleTheme('fork')).toBe('fork');
    expect(mapPatternToPuzzleTheme('pin-skewer')).toBe('pin');
    expect(mapPatternToPuzzleTheme('back-rank-mate')).toBe('backRankMate');
    expect(mapPatternToPuzzleTheme('missed-mate')).toBe('mateIn2');
    expect(mapPatternToPuzzleTheme('endgame-error')).toBe('endgame');
    expect(mapPatternToPuzzleTheme('positional-drift')).toBe('all');
  });

  it('returns starter plan with realistic 3-minute steps when no games are reviewed yet', () => {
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
    expect(res.plan3.some((s) => /play & review/i.test(s.title))).toBe(false);
    expect(res.goal.target).toBe(1);
    expect(res.skills.length).toBeGreaterThanOrEqual(3);
  });

  it('counts clean games strictly from complete analyzedMoves in chronological order (not topMoments)', () => {
    const cleanGame = (id: string, date: string): SavedGame => ({
      id,
      title: id,
      white: 'Me',
      black: 'Opp',
      result: '1-0',
      date,
      pgn: '1. e4 e5',
      moveCount: 2,
      source: 'local',
      playerColor: 'w',
      analyzedMoves: [
        {
          ply: 1,
          san: 'e4',
          uci: 'e2e4',
          from: 'e2',
          to: 'e4',
          fenBefore: CLEAN_FEN,
          fenAfter: CLEAN_FEN,
          color: 'w',
          classification: 'best',
        },
      ],
    });

    const forkBlunderGame: SavedGame = {
      id: 'g-fork',
      title: 'Fork Game',
      white: 'Me',
      black: 'Opp',
      result: '0-1',
      date: '2026-12-29',
      pgn: '1. h3',
      moveCount: 1,
      source: 'local',
      playerColor: 'w',
      analyzedMoves: [
        {
          ply: 1,
          san: 'h3',
          uci: 'h2h3',
          from: 'h2',
          to: 'h3',
          fenBefore: FORK_AFTER_FEN,
          fenAfter: FORK_AFTER_FEN,
          color: 'w',
          classification: 'blunder',
          winProbLoss: 30,
        },
      ],
    };

    const unreviewedGame: SavedGame = {
      id: 'g-unrev',
      title: 'Unreviewed',
      white: 'Me',
      black: 'Opp',
      result: '1-0',
      date: '2026-12-31',
      pgn: '1. e4 e5',
      moveCount: 2,
      source: 'local',
      playerColor: 'w',
    };

    const incompleteGame: SavedGame = {
      id: 'g-inc',
      title: 'Incomplete',
      white: 'Me',
      black: 'Opp',
      result: '1-0',
      date: '2026-12-31',
      pgn: '1. e4 e5 2. Nf3 Nc6',
      moveCount: 4,
      source: 'local',
      playerColor: 'w',
      analyzedMoves: [
        {ply: 1, san: 'e4', uci: 'e2e4', from: 'e2', to: 'e4', fenBefore: CLEAN_FEN, fenAfter: CLEAN_FEN, color: 'w', classification: 'best'},
        {ply: 3, san: 'Nf3', uci: 'g1f3', from: 'g1', to: 'f3', fenBefore: CLEAN_FEN, fenAfter: CLEAN_FEN, color: 'w'},
      ],
    };

    // Unsorted order: older clean game + newer fork game + newer unreviewed/incomplete games
    const games = [
      cleanGame('g-old-clean', '2026-12-01'),
      unreviewedGame,
      incompleteGame,
      cleanGame('g-new-clean-1', '2026-12-28'),
      forkBlunderGame,
      cleanGame('g-new-clean-2', '2026-12-30'),
    ];

    // Window of 3 newest COMPLETE reviewed games = [g-new-clean-2, g-fork, g-new-clean-1]
    // g-fork MUST NOT count as clean even without topMoments!
    expect(countRecentCleanGamesForPattern(games, 'fork', 3)).toBe(2);
  });

  it('marks skills insufficient instead of improving when sample size is small', () => {
    const report = makeEmptyReport({
      totalGamesPool: 1,
      reviewedGamesPool: 1,
      filteredGamesCount: 1,
      blunders: 0,
      errorsPerGame: 0,
      patternStats: [],
      phaseStats: [{phase: 'endgame', label: 'Endgame', moves: 3, errors: 0, blunders: 0, errorRate: 0, totalWinLoss: 0, avgWinLoss: 0}],
    });
    const res = buildPersonalCoachInsight(report, [], {
      solvedCount: 0,
      solvedIds: [],
      attempts: 0,
      streak: 0,
      bestStreak: 0,
      rating: 1200,
    });
    expect(res.skills.every((s) => s.status === 'insufficient')).toBe(true);
    expect(res.skills.some((s) => s.status === 'improving')).toBe(false);
  });

  it('does not falsely attribute a global report trend to individual skills without per-skill game data', () => {
    const report = makeEmptyReport({
      totalGamesPool: 6,
      reviewedGamesPool: 6,
      filteredGamesCount: 6,
      blunders: 1,
      errorsPerGame: 0.3,
      phaseStats: [
        {phase: 'opening', label: 'Opening', moves: 30, errors: 0, blunders: 0, errorRate: 0, totalWinLoss: 0, avgWinLoss: 0},
        {phase: 'endgame', label: 'Endgame', moves: 24, errors: 0, blunders: 0, errorRate: 0, totalWinLoss: 0, avgWinLoss: 0},
      ],
      trend: {
        available: true,
        earlierGames: 3,
        recentGames: 3,
        earlierErrorsPerGame: 2.0,
        recentErrorsPerGame: 0.7,
        earlierAvgAccuracy: 72,
        recentAvgAccuracy: 86,
        errorDelta: -1.3,
        accuracyDelta: 14,
      },
    });
    const res = buildPersonalCoachInsight(report, [], {
      solvedCount: 10,
      solvedIds: [],
      attempts: 12,
      streak: 3,
      bestStreak: 5,
      rating: 1300,
    });
    expect(res.skills.find((s) => s.id === 'tactics')?.status).toBe('insufficient');
    expect(res.skills.find((s) => s.id === 'endgame')?.status).toBe('insufficient');
    expect(res.confidence.level).toBe('low');
  });
});
