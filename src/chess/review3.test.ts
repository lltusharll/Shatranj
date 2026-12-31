import {describe, expect, it} from 'vitest';
import {
  computeAnalysisCoverage,
  countPliesFromPgn,
  expectedPlayerMoveCount,
} from './analysisCoverage';
import {
  buildPersonalCoachInsight,
  computeSkillTrends,
  countRecentCleanGamesForPattern,
} from './coachPlan';
import {CombinedMistakeReport} from './mistakeAnalyzer';
import {computeProgressHistory} from './progressHistory';
import {buildRepertoireRepairList} from './repertoireRepair';
import {AnalyzedMove, SavedGame} from './types';

const CLEAN_FEN = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const FORK_FEN = '4k3/8/8/8/8/5n2/3Q4/6K1 w - - 0 10';
const FORK_AFTER_FEN = '4k3/8/8/8/8/5n1P/3Q4/6K1 b - - 0 10';

function makeMove(
  ply: number,
  color: 'w' | 'b',
  overrides: Partial<AnalyzedMove> = {}
): AnalyzedMove {
  return {
    ply,
    san: 'e4',
    uci: 'e2e4',
    from: 'e2',
    to: 'e4',
    fenBefore: CLEAN_FEN,
    fenAfter: CLEAN_FEN,
    color,
    classification: 'best',
    ...overrides,
  };
}

function makeFullGame(
  id: string,
  date: string,
  playerColor: 'w' | 'b',
  whiteMoves: AnalyzedMove[]
): SavedGame {
  const plies = whiteMoves.length * 2;
  const moves: AnalyzedMove[] = [];
  for (let i = 0; i < whiteMoves.length; i += 1) {
    moves.push(whiteMoves[i]);
    moves.push(makeMove(i * 2 + 2, playerColor === 'w' ? 'b' : 'w'));
  }
  return {
    id,
    title: id,
    white: 'Me',
    black: 'Opp',
    result: '1-0',
    date,
    pgn: Array.from({length: whiteMoves.length}, (_, i) => `${i + 1}. e4 e5`).join(' '),
    moveCount: plies,
    source: 'local',
    playerColor,
    analyzedMoves: moves,
  };
}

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

describe('third code review fixes', () => {
  it('validates analysis coverage against full game move count (not subset)', () => {
    // 40 full moves = 80 plies (40 White moves), only 10 White moves analyzed & classified
    const partialGame: SavedGame = {
      id: 'partial-40',
      title: 'Partial 40',
      white: 'Me',
      black: 'Opp',
      result: '1-0',
      date: '2026-12-30',
      pgn: Array.from({length: 40}, (_, i) => `${i + 1}. e4 e5`).join(' '),
      moveCount: 80,
      source: 'local',
      playerColor: 'w',
      analyzedMoves: Array.from({length: 10}, (_, i) => makeMove(i * 2 + 1, 'w')),
    };

    const partialCov = computeAnalysisCoverage(partialGame);
    expect(partialCov.expectedPlayerMoves).toBe(40);
    expect(partialCov.classifiedPlayerMoves).toBe(10);
    expect(partialCov.coveragePct).toBe(25);
    expect(partialCov.isComplete).toBe(false);
    // Must NOT qualify as a clean game for coaching goals!
    expect(countRecentCleanGamesForPattern([partialGame], 'fork', 3)).toBe(0);

    // PGN stripping headers/comments/variations
    const pgn = '[Event "Test"]\n{opening comment} 1. e4 (1. d4 d5) e5 2. Nf3 Nc6 1-0';
    expect(countPliesFromPgn(pgn)).toBe(4);
    expect(expectedPlayerMoveCount(5, 'w')).toBe(3);
    expect(expectedPlayerMoveCount(5, 'b')).toBe(2);

    // Black side full game check
    const blackMoves = Array.from({length: 6}, (_, i) => makeMove(i * 2 + 2, 'b'));
    const fullBlack: SavedGame = {
      id: 'full-black',
      title: 'Full Black',
      white: 'Opp',
      black: 'Me',
      result: '0-1',
      date: '2026-12-30',
      pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. d3 Nf6 5. O-O O-O 6. c3 d6',
      moveCount: 12,
      source: 'local',
      playerColor: 'b',
      analyzedMoves: blackMoves,
    };
    const blackCov = computeAnalysisCoverage(fullBlack);
    expect(blackCov.isComplete).toBe(true);
    expect(blackCov.coveragePct).toBe(100);
  });

  it('tracks independent per-skill trends without masking flat tactics behind improving openings', () => {
    const games: SavedGame[] = [];
    // 3 earlier games: 2 opening mistakes + 1 fork blunder in middlegame
    for (let i = 0; i < 3; i += 1) {
      const wMoves: AnalyzedMove[] = [];
      for (let m = 0; m < 14; m += 1) {
        const ply = m * 2 + 1;
        if (m === 2 || m === 4) {
          wMoves.push(makeMove(ply, 'w', {classification: 'mistake', winProbLoss: 12}));
        } else if (m === 10) {
          wMoves.push(
            makeMove(ply, 'w', {
              san: 'h3',
              uci: 'h2h3',
              from: 'h2',
              to: 'h3',
              fenBefore: FORK_FEN,
              fenAfter: FORK_AFTER_FEN,
              classification: 'blunder',
              winProbLoss: 30,
            })
          );
        } else {
          wMoves.push(makeMove(ply, 'w'));
        }
      }
      games.push(makeFullGame(`early-${i}`, `2026-11-0${i + 1}`, 'w', wMoves));
    }

    // 3 recent games: 0 opening mistakes, STILL 1 fork blunder in middlegame
    for (let i = 0; i < 3; i += 1) {
      const wMoves: AnalyzedMove[] = [];
      for (let m = 0; m < 14; m += 1) {
        const ply = m * 2 + 1;
        if (m === 10) {
          wMoves.push(
            makeMove(ply, 'w', {
              san: 'h3',
              uci: 'h2h3',
              from: 'h2',
              to: 'h3',
              fenBefore: FORK_FEN,
              fenAfter: FORK_AFTER_FEN,
              classification: 'blunder',
              winProbLoss: 30,
            })
          );
        } else {
          wMoves.push(makeMove(ply, 'w'));
        }
      }
      games.push(makeFullGame(`recent-${i}`, `2026-12-0${i + 1}`, 'w', wMoves));
    }

    const trends = computeSkillTrends(games);
    expect(trends.opening.status).toBe('improving');
    expect(trends.tactics.status).not.toBe('improving');
    expect(trends.tactics.status).toBe('focus');

    // Also verify high confidence with 6 full games & >= 60 analyzed moves
    const insight = buildPersonalCoachInsight(
      makeEmptyReport({
        reviewedGamesPool: 6,
        filteredGamesCount: 6,
        filteredReviewedMoves: 84,
      }),
      games,
      {solvedCount: 5, solvedIds: [], attempts: 8, streak: 1, bestStreak: 2, rating: 1200}
    );
    expect(insight.confidence.level).toBe('high');

    // Medium confidence with 3 full games & 30 moves
    const medInsight = buildPersonalCoachInsight(
      makeEmptyReport({
        reviewedGamesPool: 3,
        filteredGamesCount: 3,
        filteredReviewedMoves: 30,
      }),
      games.slice(0, 3),
      {solvedCount: 5, solvedIds: [], attempts: 8, streak: 1, bestStreak: 2, rating: 1200}
    );
    expect(medInsight.confidence.level).toBe('medium');
  });

  it('classifies unanalysed opening deviations as unverified instead of playable alternative', () => {
    const unverifiedGame: SavedGame = {
      id: 'rep-unverified',
      title: 'Unverified Italian Deviation',
      white: 'Me',
      black: 'Opp',
      result: '1-0',
      date: '2026-12-30',
      pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. h3',
      moveCount: 7,
      source: 'local',
      playerColor: 'w',
      openingName: 'Italian Game',
      analyzedMoves: [
        {ply: 1, san: 'e4', uci: 'e2e4', from: 'e2', to: 'e4', fenBefore: '', fenAfter: '', color: 'w'},
        {ply: 2, san: 'e5', uci: 'e7e5', from: 'e7', to: 'e5', fenBefore: '', fenAfter: '', color: 'b'},
        {ply: 3, san: 'Nf3', uci: 'g1f3', from: 'g1', to: 'f3', fenBefore: '', fenAfter: '', color: 'w'},
        {ply: 4, san: 'Nc6', uci: 'b8c6', from: 'b8', to: 'c6', fenBefore: '', fenAfter: '', color: 'b'},
        {ply: 5, san: 'Bc4', uci: 'f1c4', from: 'f1', to: 'c4', fenBefore: '', fenAfter: '', color: 'w'},
        {ply: 6, san: 'Bc5', uci: 'f8c5', from: 'f8', to: 'c5', fenBefore: '', fenAfter: '', color: 'b'},
        {ply: 7, san: 'h3', uci: 'h2h3', from: 'h2', to: 'h3', fenBefore: '', fenAfter: '', color: 'w'},
      ],
    };

    const items = buildRepertoireRepairList([unverifiedGame], {});
    expect(items).toHaveLength(1);
    expect(items[0].lastDeviation?.kind).toBe('unverified');
    expect(items[0].unverifiedDeviationsCount).toBe(1);
    expect(items[0].alternativeDeviationsCount).toBe(0);
    expect(items[0].mistakeDeviationsCount).toBe(0);
  });

  it('rejects incomplete summary-only games missing blunder keys and reports excludedGamesCount', () => {
    const missingBlunderKey: SavedGame = {
      id: 'sum-incomplete',
      title: 'Missing Blunder Key',
      white: 'Me',
      black: 'Opp',
      result: '1-0',
      date: '2026-12-29',
      pgn: '1. e4 e5',
      moveCount: 2,
      source: 'local',
      playerColor: 'w',
      summary: {
        whiteAccuracy: 88,
        blackAccuracy: 74,
        whiteEstElo: 1400,
        blackEstElo: 1200,
        whiteCounts: {best: 1},
        blackCounts: {},
      },
    };
    const fullSummaryZeroBlunders: SavedGame = {
      id: 'sum-complete-zero',
      title: 'Complete Zero Blunders',
      white: 'Me',
      black: 'Opp',
      result: '1-0',
      date: '2026-12-30',
      pgn: '1. e4 e5',
      moveCount: 2,
      source: 'local',
      playerColor: 'w',
      summary: {
        whiteAccuracy: 92,
        blackAccuracy: 70,
        whiteEstElo: 1500,
        blackEstElo: 1100,
        whiteCounts: {best: 1, inaccuracy: 0, mistake: 0},
        blackCounts: {},
      },
    };

    const report = computeProgressHistory(
      [missingBlunderKey, fullSummaryZeroBlunders],
      {solvedCount: 0, solvedIds: [], attempts: 0, streak: 0, bestStreak: 0, rating: 1200},
      {calcSolvedIds: [], calcAttempts: 0, calcStreak: 0, quizSolvedIds: [], quizAttempts: 0, trapExecutedIds: [], trapRefutedIds: []},
      [],
      {}
    );
    expect(report.totalGames).toBe(2);
    expect(report.reviewedGamesCount).toBe(1);
    expect(report.excludedGamesCount).toBe(1);
  });
});
