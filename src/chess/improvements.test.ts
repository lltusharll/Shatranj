import {describe, expect, it} from 'vitest';
import {buildCombinedMistakeReport, DEFAULT_MISTAKE_FILTERS, MISTAKE_PATTERN_META} from './mistakeAnalyzer';
import {computeProgressHistory} from './progressHistory';
import {buildRepertoireRepairList} from './repertoireRepair';
import {countPiecesInFen} from './tablebase';
import {SavedGame} from './types';

describe('chess improvement modules', () => {
  it('registers overloaded-defender, deflection, and decoy metadata', () => {
    expect(MISTAKE_PATTERN_META['overloaded-defender'].shortLabel).toBe('Overloaded');
    expect(MISTAKE_PATTERN_META.deflection.shortLabel).toBe('Deflection');
    expect(MISTAKE_PATTERN_META.decoy.shortLabel).toBe('Decoy');
  });

  it('detects opening deviations in repertoire repair queue', () => {
    const game: SavedGame = {
      id: 'rep-1',
      title: 'Italian Test',
      white: 'Me',
      black: 'Opp',
      result: '0-1',
      date: '2026-12-30',
      pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. h3',
      moveCount: 7,
      source: 'local',
      playerColor: 'w',
      openingName: 'Italian Game',
      analyzedMoves: [
        {ply: 1, san: 'e4', uci: 'e2e4', from: 'e2', to: 'e4', fenBefore: '', fenAfter: '', color: 'w', classification: 'best'},
        {ply: 2, san: 'e5', uci: 'e7e5', from: 'e7', to: 'e5', fenBefore: '', fenAfter: '', color: 'b', classification: 'best'},
        {ply: 3, san: 'Nf3', uci: 'g1f3', from: 'g1', to: 'f3', fenBefore: '', fenAfter: '', color: 'w', classification: 'best'},
        {ply: 4, san: 'Nc6', uci: 'b8c6', from: 'b8', to: 'c6', fenBefore: '', fenAfter: '', color: 'b', classification: 'best'},
        {ply: 5, san: 'Bc4', uci: 'f1c4', from: 'f1', to: 'c4', fenBefore: '', fenAfter: '', color: 'w', classification: 'best'},
        {ply: 6, san: 'Bc5', uci: 'f8c5', from: 'f8', to: 'c5', fenBefore: '', fenAfter: '', color: 'b', classification: 'best'},
        {ply: 7, san: 'h3', uci: 'h2h3', from: 'h2', to: 'h3', fenBefore: '', fenAfter: '', color: 'w', classification: 'mistake', winProbLoss: 9},
      ],
    };
    const repair = buildRepertoireRepairList([game], {});
    expect(repair.length).toBe(1);
    expect(repair[0].opening.name).toMatch(/Giuoco|Italian/);
    expect(repair[0].deviationsCount).toBe(1);
    expect(repair[0].lastDeviation?.playedSan).toBe('h3');
  });

  it('counts pieces in FEN for tablebase eligibility', () => {
    expect(countPiecesInFen('8/8/8/4k3/8/8/R7/4K3 w - - 0 1')).toBe(3);
    expect(countPiecesInFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toBe(32);
  });

  it('computes before-vs-after progress comparison and milestones', () => {
    const mk = (id: string, date: string, acc: number, blunders: number): SavedGame => ({
      id,
      title: id,
      white: 'Me',
      black: 'Opp',
      result: blunders === 0 ? '1-0' : '0-1',
      date,
      pgn: '1. e4 e5',
      moveCount: 2,
      source: 'local',
      playerColor: 'w',
      summary: {
        whiteAccuracy: acc,
        blackAccuracy: 75,
        whiteEstElo: 1200,
        blackEstElo: 1200,
        whiteCounts: {blunder: blunders},
        blackCounts: {},
      },
    });
    const games = [
      mk('g1', '2026-12-01', 68, 3),
      mk('g2', '2026-12-02', 70, 2),
      mk('g3', '2026-12-15', 82, 1),
      mk('g4', '2026-12-16', 88, 0),
    ];
    const report = computeProgressHistory(
      games,
      {solvedCount: 26, solvedIds: [], attempts: 30, streak: 2, bestStreak: 5, rating: 1250},
      {calcSolvedIds: ['c1'], calcAttempts: 1, calcStreak: 1, quizSolvedIds: [], quizAttempts: 0, trapExecutedIds: [], trapRefutedIds: []},
      [{endgameId: 'mate-r-vs-k', goal: 'Mate', succeeded: true, completedAt: '2026-12-16', elo: 1300}],
      {}
    );
    expect(report.comparison.available).toBe(true);
    expect(report.comparison.blunderDelta).toBeLessThan(0);
    expect(report.comparison.accuracyDelta).toBeGreaterThan(0);
    expect(report.endgames.successRate).toBe(100);
    expect(report.milestones.find((m) => m.id === 'puzzle-25')?.unlocked).toBe(true);
    expect(report.milestones.find((m) => m.id === 'clean-game')?.unlocked).toBe(true);
  });

  it('keeps buildCombinedMistakeReport working cleanly with expanded motifs', () => {
    const empty = buildCombinedMistakeReport([], DEFAULT_MISTAKE_FILTERS, 1200);
    expect(empty.totalErrors).toBe(0);
  });
});
