import {Chess} from 'chess.js';
import {classifyMove} from './classifier';
import {detectOpening} from './openings';
import {AnalyzedMove, EngineLine, PuzzleItem} from './types';

export interface GameOverDisplay {
  rawResult: string;
  scoreDisplay: string;
  headline: string;
  reason: string;
}

/**
 * Maximum ply to probe opening book detection during move review.
 * Beyond move 14 (ply 28), positions are almost never in the curated opening book,
 * so skipping lookups avoids redundant string matching on every middlegame/endgame ply.
 */
const MAX_OPENING_DETECT_PLY = 28;

/**
 * Parses a game-over status string (e.g. "Checkmate · 1-0") or watched live result
 * into display-ready score, headline, and reason fields.
 */
export function parseGameOverDisplay(
  gameOverText: string | null,
  watchedResult?: string | null
): GameOverDisplay {
  let rawResult = '';
  let reason = '';

  if (gameOverText) {
    const parts = gameOverText.split('·').map((s) => s.trim());
    rawResult = parts.find((p) => /^(1-0|0-1|1\/2-1\/2)$/.test(p)) ?? '';
    reason = parts.filter((p) => p !== rawResult).join(' · ');
  } else if (watchedResult) {
    rawResult = watchedResult;
    reason = 'Game finished';
  }

  const scoreDisplay =
    rawResult === '1-0'
      ? '1 – 0'
      : rawResult === '0-1'
      ? '0 – 1'
      : rawResult === '1/2-1/2'
      ? '½ – ½'
      : rawResult || 'Done';

  const headline =
    rawResult === '1-0'
      ? 'White wins'
      : rawResult === '0-1'
      ? 'Black wins'
      : rawResult === '1/2-1/2'
      ? 'Draw'
      : 'Game over';

  return {rawResult, scoreDisplay, headline, reason};
}

/**
 * Enriches a single move with engine evaluations, classification metadata,
 * best-line PV, and (when within the opening phase) ECO opening metadata.
 */
export function enrichReviewedMove(params: {
  move: AnalyzedMove;
  beforeLines: EngineLine[];
  afterLines: EngineLine[];
  sanHistoryUpToMove: string[];
  isStandardStart: boolean;
}): AnalyzedMove {
  const {move, beforeLines, afterLines, sanHistoryUpToMove, isStandardStart} = params;

  const evalBefore = beforeLines[0]?.score ?? move.evalBefore;
  const bestMoveUci = beforeLines[0]?.pvUci[0] ?? move.uci;
  const secondBestEval = beforeLines[1]?.score;
  const evalAfter = afterLines[0]?.score ?? move.evalAfter;

  const classified =
    evalBefore && evalAfter
      ? classifyMove({
          color: move.color,
          fenBefore: move.fenBefore,
          uci: move.uci,
          sanHistoryUpToMove,
          evalBefore,
          evalAfter,
          bestMoveUci,
          secondBestEval,
        })
      : undefined;

  const openingAtMove =
    isStandardStart && sanHistoryUpToMove.length <= MAX_OPENING_DETECT_PLY
      ? detectOpening(sanHistoryUpToMove)
      : null;

  return {
    ...move,
    evalBefore,
    evalAfter,
    bestMoveUci: beforeLines[0]?.pvUci[0],
    bestMoveSan: beforeLines[0]?.pvSan[0],
    classification: classified?.classification,
    winProbBefore: classified?.winProbBefore,
    winProbAfter: classified?.winProbAfter,
    winProbLoss: classified?.winProbLoss,
    isOnlyMove: classified?.isOnlyMove,
    isForced: classified?.isForced,
    bestLinePvSan: beforeLines[0]?.pvSan,
    bestLinePvUci: beforeLines[0]?.pvUci,
    bestLineScore: beforeLines[0]?.score,
    openingName: openingAtMove?.name,
    eco: openingAtMove?.eco,
  };
}

/**
 * Safely reconstructs PGN text from an analyzed move list and initial FEN
 * for indexing completed reviews in IndexedDB.
 */
export function buildPgnFromMoves(
  moves: AnalyzedMove[],
  initialFen: string,
  standardStartFen: string
): string {
  const chess = new Chess(initialFen === standardStartFen ? undefined : initialFen);
  for (const mv of moves) {
    try {
      chess.move(mv.san);
    } catch {
      break;
    }
  }
  return chess.pgn();
}

/**
 * Extracts blunders and mistakes from a completed game review into personal
 * tactical puzzles for the Blunder Trainer.
 */
export function buildBlunderPuzzlesFromReview(
  analyzedMoves: AnalyzedMove[],
  fallbackRating: number
): PuzzleItem[] {
  const puzzles: PuzzleItem[] = [];
  for (const m of analyzedMoves) {
    if (
      (m.classification === 'blunder' || m.classification === 'mistake') &&
      m.bestMoveUci &&
      m.bestMoveUci.slice(0, 4) !== m.uci.slice(0, 4)
    ) {
      const pv =
        m.bestLinePvUci && m.bestLinePvUci.length > 0
          ? m.bestLinePvUci.slice(0, 3)
          : [m.bestMoveUci];
      const moveNo = Math.ceil(m.ply / 2);
      puzzles.push({
        id: `mistake-${m.ply}-${m.uci}-${m.fenBefore.slice(0, 12)}`,
        title: `Move ${moveNo}: Find ${m.bestMoveSan ?? m.bestMoveUci}`,
        fen: m.fenBefore,
        solutionUci: pv,
        themes: ['mistake', m.classification],
        rating: fallbackRating || 1200,
        explanation: `In your game you played ${m.san} (${m.classification}). Stronger was ${m.bestMoveSan ?? m.bestMoveUci}.`,
        source: 'curated',
      });
    }
  }
  return puzzles;
}
