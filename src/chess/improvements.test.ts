import {describe, expect, it} from 'vitest';
import {
  buildCombinedMistakeReport,
  DEFAULT_MISTAKE_FILTERS,
  diagnoseMovePattern,
  MISTAKE_PATTERN_META,
} from './mistakeAnalyzer';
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

  it('separates harmful repertoire mistakes from playable alternative variations', () => {
    const mistakeGame: SavedGame = {
      id: 'rep-mistake',
      title: 'Italian Mistake',
      white: 'Me',
      black: 'Opp',
      result: '0-1',
      date: '2026-12-30',
      pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. h3',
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
        {ply: 7, san: 'h3', uci: 'h2h3', from: 'h2', to: 'h3', fenBefore: '', fenAfter: '', color: 'w', classification: 'mistake', winProbLoss: 11},
      ],
    };

    const altGame: SavedGame = {
      ...mistakeGame,
      id: 'rep-alt',
      title: 'Italian Playable d3',
      analyzedMoves: [
        ...mistakeGame.analyzedMoves!.slice(0, 6),
        {ply: 7, san: 'd3', uci: 'd2d3', from: 'd2', to: 'd3', fenBefore: '', fenAfter: '', color: 'w', classification: 'good', winProbLoss: 1},
      ],
    };

    const mistakeRepair = buildRepertoireRepairList([mistakeGame], {});
    expect(mistakeRepair[0].mistakeDeviationsCount).toBe(1);
    expect(mistakeRepair[0].lastDeviation?.kind).toBe('mistake');

    const altRepair = buildRepertoireRepairList([altGame], {});
    expect(altRepair[0].mistakeDeviationsCount).toBe(0);
    expect(altRepair[0].alternativeDeviationsCount).toBe(1);
    expect(altRepair[0].lastDeviation?.kind).toBe('alternative');

    // Accepting the playable alternative silences future deviation notices
    const acceptedKey = altRepair[0].lastDeviation!.lineKey;
    const afterAccept = buildRepertoireRepairList([altGame], {}, Date.now(), 4, [acceptedKey]);
    expect(afterAccept[0].alternativeDeviationsCount).toBe(0);
    expect(afterAccept[0].lastDeviation).toBeUndefined();
  });

  it('counts pieces in FEN for tablebase eligibility', () => {
    expect(countPiecesInFen('8/8/8/4k3/8/8/R7/4K3 w - - 0 1')).toBe(3);
    expect(countPiecesInFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toBe(32);
  });

  it('excludes unreviewed and incomplete games from blunder stats and milestones', () => {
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
    const unreviewed: SavedGame = {
      id: 'no-data',
      title: 'No review',
      white: 'Me',
      black: 'Opp',
      result: '1-0',
      date: '2026-12-20',
      pgn: '1. e4 e5',
      moveCount: 2,
      source: 'local',
      playerColor: 'w',
    };
    const incompleteMoves: SavedGame = {
      id: 'partial',
      title: 'Partial review',
      white: 'Me',
      black: 'Opp',
      result: '1-0',
      date: '2026-12-21',
      pgn: '1. e4 e5 2. Nf3 Nc6',
      moveCount: 4,
      source: 'local',
      playerColor: 'w',
      analyzedMoves: [
        {ply: 1, san: 'e4', uci: 'e2e4', from: 'e2', to: 'e4', fenBefore: '', fenAfter: '', color: 'w', classification: 'best'},
        {ply: 3, san: 'Nf3', uci: 'g1f3', from: 'g1', to: 'f3', fenBefore: '', fenAfter: '', color: 'w'},
      ],
    };

    const games = [
      mk('g1', '2026-12-01', 68, 3),
      mk('g2', '2026-12-02', 70, 2),
      mk('g3', '2026-12-15', 82, 1),
      mk('g4', '2026-12-16', 88, 0),
      unreviewed,
      incompleteMoves,
    ];
    const report = computeProgressHistory(
      games,
      {solvedCount: 26, solvedIds: [], attempts: 30, streak: 2, bestStreak: 5, rating: 1250},
      {calcSolvedIds: ['c1'], calcAttempts: 1, calcStreak: 1, quizSolvedIds: [], quizAttempts: 0, trapExecutedIds: [], trapRefutedIds: []},
      [{endgameId: 'mate-r-vs-k', goal: 'Mate', succeeded: true, completedAt: '2026-12-16', elo: 1300}],
      {}
    );
    expect(report.reviewedGamesCount).toBe(4);
    expect(report.comparison.available).toBe(true);
    expect(report.comparison.blunderDelta).toBeLessThan(0);
    expect(report.comparison.accuracyDelta).toBeGreaterThan(0);
    expect(report.endgames.successRate).toBe(100);
    expect(report.milestones.find((m) => m.id === 'puzzle-25')?.unlocked).toBe(true);
    expect(report.milestones.find((m) => m.id === 'clean-game')?.unlocked).toBe(true);

    // Only unreviewed games -> MUST NOT unlock First Review or Blunder-Free
    const emptyReport = computeProgressHistory(
      [unreviewed, incompleteMoves],
      {solvedCount: 0, solvedIds: [], attempts: 0, streak: 0, bestStreak: 0, rating: 1200},
      {calcSolvedIds: [], calcAttempts: 0, calcStreak: 0, quizSolvedIds: [], quizAttempts: 0, trapExecutedIds: [], trapRefutedIds: []},
      [],
      {}
    );
    expect(emptyReport.reviewedGamesCount).toBe(0);
    expect(emptyReport.milestones.find((m) => m.id === 'first-review')?.unlocked).toBe(false);
    expect(emptyReport.milestones.find((m) => m.id === 'clean-game')?.unlocked).toBe(false);
  });

  it('classifies known tactical motifs accurately on verified FEN positions', () => {
    // 1. Fork: Black knight on f3 attacks White king on g1 and queen on d2
    const forkDiag = diagnoseMovePattern({
      ply: 20,
      color: 'w',
      san: 'h3',
      uci: 'h2h3',
      from: 'h2',
      to: 'h3',
      fenBefore: '4k3/8/8/8/8/5n2/3Q4/6K1 w - - 0 10',
      fenAfter: '4k3/8/8/8/8/5n1P/3Q4/6K1 b - - 0 10',
      classification: 'blunder',
      winProbLoss: 30,
    });
    expect(forkDiag.primary).toBe('fork');

    // 2. Pin / Skewer: Black rook on e8 pins White bishop on e3 to White king on e1
    const pinDiag = diagnoseMovePattern({
      ply: 22,
      color: 'w',
      san: 'a3',
      uci: 'a2a3',
      from: 'a2',
      to: 'a3',
      fenBefore: '4r1k1/8/8/8/8/4B3/8/4K3 w - - 0 11',
      fenAfter: '4r1k1/8/8/8/8/P3B3/8/4K3 b - - 0 11',
      classification: 'mistake',
      winProbLoss: 15,
    });
    expect(pinDiag.primary).toBe('pin-skewer');

    // 3. Hanging piece: White knight on e5 is undefended and attacked by Black pawn on d6
    const hangDiag = diagnoseMovePattern({
      ply: 18,
      color: 'w',
      san: 'Ne5',
      uci: 'f3e5',
      from: 'f3',
      to: 'e5',
      fenBefore: '4k3/8/3p4/8/8/5N2/8/4K3 w - - 0 9',
      fenAfter: '4k3/8/3p4/4N3/8/8/8/4K3 b - - 0 9',
      classification: 'blunder',
      winProbLoss: 25,
    });
    expect(hangDiag.primary).toBe('hanging-piece');

    // 4. Missed checkmate
    const missMateDiag = diagnoseMovePattern({
      ply: 40,
      color: 'w',
      san: 'Kh1',
      uci: 'g1h1',
      from: 'g1',
      to: 'h1',
      fenBefore: '6k1/5ppp/8/8/8/8/8/4R1K1 w - - 0 20',
      fenAfter: '6k1/5ppp/8/8/8/8/8/4R2K b - - 0 20',
      evalBefore: {cp: null, mate: 1},
      evalAfter: {cp: 120, mate: null},
      classification: 'miss',
      winProbLoss: 35,
    });
    expect(missMateDiag.primary).toBe('missed-mate');

    // 5. Back-rank / allowed mate
    const allowedMateDiag = diagnoseMovePattern({
      ply: 40,
      color: 'w',
      san: 'a3',
      uci: 'a2a3',
      from: 'a2',
      to: 'a3',
      fenBefore: '4r1k1/8/8/8/8/8/5PPP/6K1 w - - 0 20',
      fenAfter: '4r1k1/8/8/8/8/P7/5PPP/6K1 b - - 0 20',
      evalBefore: {cp: 0, mate: null},
      evalAfter: {cp: null, mate: -1},
      classification: 'blunder',
      winProbLoss: 50,
    });
    expect(allowedMateDiag.primary).toBe('back-rank-mate');

    // 6. Overloaded defender: White queen on d2 solely defends attacked knight on d4 and attacked bishop on g5
    const overloadedDiag = diagnoseMovePattern({
      ply: 24,
      color: 'w',
      san: 'h3',
      uci: 'h2h3',
      from: 'h2',
      to: 'h3',
      fenBefore: '3rk1r1/8/8/6B1/3N4/8/3Q4/6K1 w - - 0 12',
      fenAfter: '3rk1r1/8/8/6B1/3N4/7P/3Q4/6K1 b - - 0 12',
      classification: 'mistake',
      winProbLoss: 12,
    });
    expect(overloadedDiag.primary).toBe('overloaded-defender');

    // 7. Negative case: quiet slight inaccuracy must NOT trigger false tactical labels
    const quietDiag = diagnoseMovePattern({
      ply: 30,
      color: 'w',
      san: 'a3',
      uci: 'a2a3',
      from: 'a2',
      to: 'a3',
      fenBefore: '4k3/ppp2ppp/8/8/8/8/PPP2PPP/4K3 w - - 0 15',
      fenAfter: '4k3/ppp2ppp/8/8/8/P7/1PP2PPP/4K3 b - - 0 15',
      classification: 'inaccuracy',
      winProbLoss: 3,
    });
    expect(quietDiag.primary).toBe('positional-drift');
    expect(quietDiag.secondary).toEqual([]);
  });

  it('keeps buildCombinedMistakeReport working cleanly with expanded motifs', () => {
    const empty = buildCombinedMistakeReport([], DEFAULT_MISTAKE_FILTERS, 1200);
    expect(empty.totalErrors).toBe(0);
  });
});
