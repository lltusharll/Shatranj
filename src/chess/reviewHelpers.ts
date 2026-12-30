import {Chess} from 'chess.js';
import {classifyMove} from './classifier';
import {
  AnalyzedMistakeMoment,
  buildCombinedMistakeReport,
  DEFAULT_MISTAKE_FILTERS,
  MISTAKE_PATTERN_META,
} from './mistakeAnalyzer';
import {detectOpening} from './openings';
import {AnalyzedMove, EngineLine, PuzzleItem, SavedGame} from './types';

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
 * tactical puzzles for the Blunder Trainer (spoiler-free titles, toughest first).
 */
export function buildBlunderPuzzlesFromReview(
  analyzedMoves: AnalyzedMove[],
  fallbackRating: number
): PuzzleItem[] {
  const scored: Array<{puzzle: PuzzleItem; toughness: number}> = [];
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
      const loss = Math.max(0, m.winProbLoss ?? (m.classification === 'blunder' ? 28 : 14));
      const quietBonus = m.bestMoveSan && !m.bestMoveSan.includes('x') ? 8 : 0;
      const pvBonus = Math.min(12, pv.length * 3);
      const toughness =
        Math.min(60, loss) +
        (m.classification === 'blunder' ? 18 : 10) +
        quietBonus +
        pvBonus;
      const estRating = Math.max(
        700,
        Math.min(2600, Math.round((fallbackRating || 1200) + (toughness - 42) * 6))
      );
      scored.push({
        toughness,
        puzzle: {
          id: `mistake-${m.ply}-${m.uci}-${m.fenBefore.slice(0, 12)}`,
          title: `Move ${moveNo}: Find a better move`,
          fen: m.fenBefore,
          solutionUci: pv,
          themes: ['mistake', m.classification],
          rating: estRating,
          explanation: `In your game you played ${m.san} (${m.classification}${
            loss > 0 ? `, -${loss.toFixed(0)}% win chance` : ''
          }). Stronger was ${m.bestMoveSan ?? m.bestMoveUci}.`,
          source: 'curated',
        },
      });
    }
  }
  scored.sort((a, b) => b.toughness - a.toughness);
  return scored.map((entry) => entry.puzzle);
}

const PATTERN_TOUGHNESS_BONUS: Record<string, number> = {
  'discovered-attack': 16,
  'missed-mate': 20,
  'back-rank-mate': 18,
  'pin-skewer': 14,
  fork: 12,
  'missed-tactic': 12,
  'endgame-error': 12,
  'king-safety': 10,
  'bad-trade': 6,
  'opening-error': 5,
  'time-trouble': 6,
  'positional-drift': 7,
  'hanging-piece': 4,
};

function getPvForMoment(moment: AnalyzedMistakeMoment): string[] {
  const moveEntry = moment.game.analyzedMoves?.find(
    (m) => m.ply === moment.ply && m.fenBefore === moment.fenBefore
  );
  if (moveEntry?.bestLinePvUci && moveEntry.bestLinePvUci.length > 0) {
    return moveEntry.bestLinePvUci.slice(0, 3);
  }
  return moment.bestMoveUci ? [moment.bestMoveUci] : [];
}

/**
 * Computes a toughness score so the hardest, highest-impact turning points
 * from a player's own games appear first.
 */
export function scoreMistakeToughness(moment: AnalyzedMistakeMoment, pvLength = 1): number {
  const loss = Math.min(60, Math.max(0, moment.winProbLoss || 0));
  const severityBonus =
    moment.classification === 'blunder'
      ? 18
      : moment.classification === 'miss'
      ? 14
      : moment.classification === 'mistake'
      ? 10
      : 3;
  const patternBonus = PATTERN_TOUGHNESS_BONUS[moment.pattern] ?? 6;
  const quietBonus =
    moment.bestMoveSan && !moment.bestMoveSan.includes('x') ? 8 : 0;
  const forcingCheckBonus =
    moment.bestMoveSan && (moment.bestMoveSan.includes('#') || moment.bestMoveSan.includes('+'))
      ? 5
      : 0;
  const pvBonus = Math.min(12, Math.max(0, pvLength - 1) * 4);
  const competitiveBonus =
    typeof moment.winProbBefore === 'number' &&
    moment.winProbBefore >= 25 &&
    moment.winProbBefore <= 85
      ? 6
      : 0;
  const oppBonus =
    typeof moment.opponentRating === 'number' && moment.opponentRating > 1000
      ? Math.min(8, (moment.opponentRating - 1000) / 150)
      : 0;

  return (
    loss +
    severityBonus +
    patternBonus +
    quietBonus +
    forcingCheckBonus +
    pvBonus +
    competitiveBonus +
    oppBonus
  );
}

/**
 * Builds spoiler-free personal puzzles from ALL reviewed games (local, Chess.com,
 * and Lichess), filtered strictly to the player's own moves and sorted
 * toughest first -> easiest last.
 */
export function buildToughestMistakePuzzlesFromGames(
  games: SavedGame[],
  fallbackRating: number,
  maxCount = 60
): PuzzleItem[] {
  const report = buildCombinedMistakeReport(
    games,
    DEFAULT_MISTAKE_FILTERS,
    fallbackRating || 1200
  );

  const seen = new Set<string>();
  const scored: Array<{puzzle: PuzzleItem; toughness: number}> = [];

  for (const moment of report.topMoments) {
    if (!moment.fenBefore || !moment.bestMoveUci) continue;
    if (moment.bestMoveUci.slice(0, 4) === moment.uci.slice(0, 4)) continue;

    const dedupeKey = `${moment.fenBefore.split(' ').slice(0, 4).join(' ')}|${moment.bestMoveUci.slice(0, 4)}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const pv = getPvForMoment(moment);
    if (pv.length === 0) continue;

    const toughness = scoreMistakeToughness(moment, pv.length);
    const estRating = Math.max(
      700,
      Math.min(2600, Math.round((fallbackRating || 1200) + (toughness - 50) * 6))
    );
    const sourceLabel =
      moment.game.source === 'chess.com'
        ? 'Chess.com'
        : moment.game.source === 'lichess'
        ? 'Lichess'
        : 'Local';
    const opp = moment.opponentName || 'Opponent';
    const patternMeta = MISTAKE_PATTERN_META[moment.pattern];

    scored.push({
      toughness,
      puzzle: {
        id: `gm-mistake-${moment.id}`,
        title: `vs ${opp} · Move ${moment.moveNumber}`,
        fen: moment.fenBefore,
        solutionUci: pv,
        themes: [
          patternMeta.shortLabel,
          moment.classification,
          sourceLabel,
        ],
        rating: estRating,
        explanation: `From your ${sourceLabel} game vs ${opp}: you played ${moment.san} (${moment.classification}, -${moment.winProbLoss.toFixed(0)}% win chance). Stronger was ${moment.bestMoveSan ?? moment.bestMoveUci}.`,
        source: 'curated',
      },
    });
  }

  scored.sort((a, b) => b.toughness - a.toughness);
  return scored.slice(0, maxCount).map((entry) => entry.puzzle);
}
