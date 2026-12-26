/**
 * Prepared, Stockfish-grounded prompt builders for external or self-hosted LLM providers.
 * No API keys or shared model endpoints are embedded in this module.
 */

export const COACH_SYSTEM_INSTRUCTION = `You are a Stockfish-grounded Chess Coach.
Rules:
1. NEVER invent tactics, mates, or evaluations that contradict the Stockfish data provided in the prompt. Always ground your explanation in the exact Stockfish eval, classification, and Principal Variation (PV) lines given to you.
2. Explain chess concepts clearly in plain, encouraging English suitable for an improving club player. Focus on concrete motifs (forks, pins, skewers, back-rank weakness, king safety, hanging pieces, pawn structure, endgame activity, tempo) rather than reciting long engine lines.
3. Keep answers concise and scannable (2-5 short sentences or 3-4 crisp bullets).
4. When "Recalled games/mistakes from player history" are supplied from the player's vector store, mention any genuinely relevant pattern (e.g., recurring blunder motif or opening leak). Ignore irrelevant snippets.
5. Never claim to be calculating deeply yourself; refer to "Stockfish's line" or "the evaluation".`;

export interface CoachContextPayload {
  fen?: string;
  pgn?: string;
  turn?: 'w' | 'b';
  openingName?: string;
  lastMove?: {
    ply?: number;
    san?: string;
    uci?: string;
    classification?: string;
    evalBefore?: string;
    evalAfter?: string;
    bestMoveSan?: string;
    bestLinePvSan?: string[];
  };
  engineLines?: Array<{
    multipv: number;
    scoreText: string;
    pvSan: string[];
  }>;
  recalledMemories?: Array<{
    title: string;
    text: string;
    kind: string;
    score?: number;
  }>;
  playerRating?: number;
}

export function formatCoachContext(ctx: CoachContextPayload): string {
  const parts: string[] = [];
  if (ctx.fen) parts.push(`Current FEN: ${ctx.fen}`);
  if (ctx.turn) parts.push(`Side to move: ${ctx.turn === 'w' ? 'White' : 'Black'}`);
  if (ctx.openingName) parts.push(`Opening: ${ctx.openingName}`);
  if (ctx.playerRating) parts.push(`Player Glicko-2 Rating: ${ctx.playerRating}`);

  if (ctx.lastMove?.san) {
    parts.push(
      `Last move: ${ctx.lastMove.san}${
        ctx.lastMove.classification ? ` (classified as: ${ctx.lastMove.classification})` : ''
      }`
    );
    if (ctx.lastMove.evalBefore || ctx.lastMove.evalAfter) {
      parts.push(
        `Eval shift: ${ctx.lastMove.evalBefore ?? '?'} -> ${ctx.lastMove.evalAfter ?? '?'}`
      );
    }
    if (ctx.lastMove.bestMoveSan) {
      parts.push(`Stockfish best move before this ply: ${ctx.lastMove.bestMoveSan}`);
    }
    if (ctx.lastMove.bestLinePvSan?.length) {
      parts.push(`Best PV: ${ctx.lastMove.bestLinePvSan.slice(0, 6).join(' ')}`);
    }
  }

  if (Array.isArray(ctx.engineLines) && ctx.engineLines.length > 0) {
    parts.push('Top Stockfish lines for current position:');
    for (const l of ctx.engineLines.slice(0, 3)) {
      parts.push(`  #${l.multipv} (${l.scoreText}): ${l.pvSan.slice(0, 7).join(' ')}`);
    }
  }

  if (ctx.pgn) {
    parts.push(`Recent PGN: ${ctx.pgn.slice(-600)}`);
  }

  if (Array.isArray(ctx.recalledMemories) && ctx.recalledMemories.length > 0) {
    parts.push('Recalled games/mistakes from player history (local vector search):');
    for (const m of ctx.recalledMemories.slice(0, 4)) {
      parts.push(`  - [${m.kind}] ${m.title}: ${m.text}`);
    }
  }

  return parts.join('\n');
}

export function buildExplainMovePrompt(ctx: CoachContextPayload): string {
  return [
    'Explain the key idea of the last move (or current position if no move yet) and why Stockfish recommends the top line.',
    '',
    formatCoachContext(ctx),
  ].join('\n');
}

export function buildCoachQuestionPrompt(
  question: string,
  ctx: CoachContextPayload,
  history: Array<{role: 'user' | 'assistant'; text: string}> = []
): string {
  const historyBlock = history.length
    ? '\n\nRecent conversation:\n' +
      history
        .slice(-6)
        .map((h) => `${h.role === 'user' ? 'Student' : 'Coach'}: ${h.text}`)
        .join('\n')
    : '';

  return [formatCoachContext(ctx), historyBlock, `\nStudent question: ${question.trim()}`].join('\n');
}

export function buildGameReviewPrompt(params: {
  title: string;
  openingName?: string;
  whiteAccuracy?: number;
  blackAccuracy?: number;
  keyMoments: string[];
  pgn: string;
}): string {
  return [
    `Review this completed chess game and identify 2-3 high-leverage habits to practice next.`,
    `Game: ${params.title}`,
    params.openingName ? `Opening: ${params.openingName}` : '',
    params.whiteAccuracy != null && params.blackAccuracy != null
      ? `Accuracy: White ${params.whiteAccuracy.toFixed(1)}% · Black ${params.blackAccuracy.toFixed(1)}%`
      : '',
    params.keyMoments.length > 0
      ? `Key critical moments:\n${params.keyMoments.map((k) => `  - ${k}`).join('\n')}`
      : '',
    `PGN:\n${params.pgn.slice(0, 1800)}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

/**
 * Combines the system instruction and task prompt into a single clipboard-ready prompt
 * that users can paste directly into whichever LLM provider or local model they use.
 */
export function buildFullPromptBundle(
  userRequest: string,
  ctx: CoachContextPayload,
  history: Array<{role: 'user' | 'assistant'; text: string}> = []
): string {
  const body =
    userRequest.trim().length > 0
      ? buildCoachQuestionPrompt(userRequest, ctx, history)
      : buildExplainMovePrompt(ctx);

  return [
    '=== SYSTEM INSTRUCTION ===',
    COACH_SYSTEM_INSTRUCTION,
    '',
    '=== POSITION & STOCKFISH CONTEXT ===',
    body,
  ].join('\n');
}
