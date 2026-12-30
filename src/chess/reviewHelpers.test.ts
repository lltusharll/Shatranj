import {describe, expect, it} from 'vitest';
import {buildBlunderPuzzlesFromReview, buildToughestMistakePuzzlesFromGames} from './reviewHelpers';
import {AnalyzedMove, SavedGame} from './types';

const makeMove = (overrides: Partial<AnalyzedMove>): AnalyzedMove => ({
  ply: 1,
  color: 'w',
  san: 'e4',
  uci: 'e2e4',
  from: 'e2',
  to: 'e4',
  fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  fenAfter: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
  classification: 'good',
  winProbLoss: 0,
  ...overrides,
});

describe('mistake puzzle builders', () => {
  it('buildBlunderPuzzlesFromReview avoids spoiling the solution in the title and sorts toughest first', () => {
    const puzzles = buildBlunderPuzzlesFromReview(
      [
        makeMove({
          ply: 10,
          san: 'h3',
          uci: 'h2h3',
          bestMoveSan: 'Bxf7+',
          bestMoveUci: 'c4f7',
          classification: 'mistake',
          winProbLoss: 12,
          fenBefore: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
        }),
        makeMove({
          ply: 20,
          san: 'Qh5',
          uci: 'd1h5',
          bestMoveSan: 'Nd5',
          bestMoveUci: 'c3d5',
          bestLinePvUci: ['c3d5', 'd8d5', 'e4d5'],
          classification: 'blunder',
          winProbLoss: 42,
          fenBefore: 'r1bq1rk1/ppp2ppp/2n2n2/3pp3/4P3/2N2N2/PPPPBPPP/R1BQ1RK1 w - - 0 7',
        }),
      ],
      1200
    );

    expect(puzzles).toHaveLength(2);
    expect(puzzles[0].solutionUci[0]).toBe('c3d5');
    expect(puzzles[0].title).not.toContain('Nd5');
    expect(puzzles[1].title).not.toContain('Bxf7+');
    expect(puzzles[0].rating).toBeGreaterThan(puzzles[1].rating);
  });

  it('buildToughestMistakePuzzlesFromGames pulls player-only mistakes from local & online games sorted toughest first', () => {
    const games: SavedGame[] = [
      {
        id: 'online-1',
        title: 'Me vs Alice',
        moveCount: 16,
        white: 'Me',
        black: 'Alice',
        result: '0-1',
        date: '2026-12-20',
        pgn: '',
        source: 'chess.com',
        playerColor: 'w',
        analyzedMoves: [
          makeMove({
            ply: 15,
            color: 'w',
            san: 'a3',
            uci: 'a2a3',
            bestMoveSan: 'Rd1',
            bestMoveUci: 'a1d1',
            bestLinePvUci: ['a1d1', 'c6d4', 'f3d4'],
            classification: 'blunder',
            winProbLoss: 45,
            winProbBefore: 68,
            winProbAfter: 23,
            fenBefore: 'r1bq1rk1/ppp2ppp/2n2n2/3pp3/4P3/2N2N2/PPPPBPPP/R1BQ1RK1 w - - 0 8',
          }),
          // Opponent's blunder — must NOT be turned into a puzzle for the user
          makeMove({
            ply: 16,
            color: 'b',
            san: 'h6',
            uci: 'h7h6',
            bestMoveSan: 'Be6',
            bestMoveUci: 'c8e6',
            classification: 'blunder',
            winProbLoss: 55,
            fenBefore: 'r1bq1rk1/ppp2ppp/2n2n2/3pp3/4P3/P1N2N2/1PPPBPPP/R1BQ1RK1 b - - 0 8',
          }),
        ],
      },
      {
        id: 'local-1',
        title: 'Bob vs Me',
        moveCount: 8,
        white: 'Bob',
        black: 'Me',
        result: '1-0',
        date: '2026-12-21',
        pgn: '',
        source: 'local',
        playerColor: 'b',
        analyzedMoves: [
          makeMove({
            ply: 8,
            color: 'b',
            san: 'f6',
            uci: 'f7f6',
            bestMoveSan: 'Nxe4',
            bestMoveUci: 'f6e4',
            classification: 'mistake',
            winProbLoss: 14,
            winProbBefore: 52,
            winProbAfter: 38,
            fenBefore: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 2 3',
          }),
        ],
      },
    ];

    const puzzles = buildToughestMistakePuzzlesFromGames(games, 1200);
    expect(puzzles).toHaveLength(2);
    // Online tougher quiet blunder (Rd1, -45%, vs 1650) comes first
    expect(puzzles[0].themes).toContain('Chess.com');
    expect(puzzles[0].title).toContain('Alice');
    expect(puzzles[0].title).not.toContain('Rd1');
    expect(puzzles[0].rating).toBeGreaterThan(puzzles[1].rating);
    // Local easier mistake comes second
    expect(puzzles[1].themes).toContain('Local');
    expect(puzzles[1].title).toContain('Bob');
  });
});
