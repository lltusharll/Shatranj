import {Chess} from 'chess.js';

export const INITIAL_CHESS_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export interface ValidatedRoomMoveEntry {
  ply: number;
  san: string;
  uci: string;
  from: string;
  to: string;
  promotion?: string;
  color: 'w' | 'b';
}

export interface IncomingMoveValidationPayload {
  ply: number;
  san: string;
  uci: string;
  from: string;
  to: string;
  promotion?: string;
  color: 'w' | 'b';
  nextFen: string;
  nextTurn: 'w' | 'b';
  whiteTimeMs: number;
  blackTimeMs: number;
  isGameOver?: boolean;
  winner?: string;
  reason?: string;
}

export interface RoomStateForValidation {
  status: 'waiting' | 'active' | 'completed' | 'aborted';
  fen: string;
  turn: 'w' | 'b';
  whiteUid: string;
  blackUid: string;
  whiteTimeMs: number;
  blackTimeMs: number;
  timeControl: {
    baseMinutes: number;
    incrementSeconds: number;
  };
  moves: ValidatedRoomMoveEntry[];
  movesCount?: number;
}

export interface MoveValidationResult {
  ok: boolean;
  error?: string;
  code?:
    | 'ROOM_NOT_ACTIVE'
    | 'UNAUTHORIZED_PLAYER'
    | 'OUT_OF_TURN'
    | 'INVALID_PLY'
    | 'CORRUPT_HISTORY'
    | 'INVALID_FEN'
    | 'ILLEGAL_MOVE'
    | 'MISMATCHED_MOVE_DATA'
    | 'INVALID_CLOCK'
    | 'INVALID_GAME_OVER';
  normalized?: {
    ply: number;
    san: string;
    uci: string;
    from: string;
    to: string;
    promotion?: string;
    color: 'w' | 'b';
    fenBefore: string;
    fenAfter: string;
    nextTurn: 'w' | 'b';
    whiteTimeMs: number;
    blackTimeMs: number;
    isGameOver: boolean;
    winner?: '1-0' | '0-1' | '1/2-1/2';
    reason?: string;
  };
}

export function verifyHistoricalMovesIntegrity(
  moves: ValidatedRoomMoveEntry[],
  expectedFen?: string
): {ok: true; chess: Chess; fen: string} | {ok: false; error: string; code: 'CORRUPT_HISTORY' | 'INVALID_FEN'} {
  let chess: Chess;
  try {
    chess = new Chess(INITIAL_CHESS_FEN);
  } catch {
    return {ok: false, error: 'Failed to initialize standard starting position.', code: 'INVALID_FEN'};
  }

  for (let i = 0; i < moves.length; i++) {
    const entry = moves[i];
    if (!entry || typeof entry !== 'object') {
      return {ok: false, error: `Historical move at index ${i} is missing.`, code: 'CORRUPT_HISTORY'};
    }
    if (entry.ply !== i + 1) {
      return {ok: false, error: `Historical move ply mismatch at index ${i}.`, code: 'CORRUPT_HISTORY'};
    }
    if (entry.color !== chess.turn()) {
      return {ok: false, error: `Historical move ${entry.ply} has invalid side to move.`, code: 'CORRUPT_HISTORY'};
    }
    try {
      const mv = chess.move({
        from: entry.from,
        to: entry.to,
        ...(entry.promotion ? {promotion: entry.promotion} : {}),
      });
      if (!mv) {
        return {ok: false, error: `Historical move ${entry.ply} is illegal.`, code: 'CORRUPT_HISTORY'};
      }
      const actualUci = `${mv.from}${mv.to}${mv.promotion ?? ''}`;
      if (mv.san !== entry.san || actualUci !== entry.uci) {
        return {ok: false, error: `Historical move ${entry.ply} SAN/UCI mismatch.`, code: 'CORRUPT_HISTORY'};
      }
    } catch {
      return {ok: false, error: `Historical move ${entry.ply} failed replay.`, code: 'CORRUPT_HISTORY'};
    }
  }

  const replayedFen = chess.fen();
  if (expectedFen && expectedFen !== replayedFen) {
    return {
      ok: false,
      error: 'Room FEN does not match replayed move history.',
      code: 'CORRUPT_HISTORY',
    };
  }

  return {ok: true, chess, fen: replayedFen};
}

export function validateMultiplayerMove(params: {
  room: RoomStateForValidation;
  move: IncomingMoveValidationPayload;
  actorUid?: string;
}): MoveValidationResult {
  const {room, move, actorUid} = params;

  if (!room || room.status !== 'active') {
    return {ok: false, error: 'Game room is not active.', code: 'ROOM_NOT_ACTIVE'};
  }

  if (actorUid) {
    const isWhite = room.whiteUid === actorUid;
    const isBlack = room.blackUid === actorUid;
    if (!isWhite && !isBlack) {
      return {ok: false, error: 'Caller is not a participant in this room.', code: 'UNAUTHORIZED_PLAYER'};
    }
    if ((room.turn === 'w' && !isWhite) || (room.turn === 'b' && !isBlack)) {
      return {ok: false, error: 'It is not this player’s turn.', code: 'OUT_OF_TURN'};
    }
  }

  if (move.color !== room.turn) {
    return {ok: false, error: 'Move color does not match active room turn.', code: 'OUT_OF_TURN'};
  }

  const history = Array.isArray(room.moves) ? room.moves : [];
  if (typeof room.movesCount === 'number' && room.movesCount !== history.length) {
    return {ok: false, error: 'Room move count does not match history length.', code: 'CORRUPT_HISTORY'};
  }

  if (!Number.isInteger(move.ply) || move.ply !== history.length + 1) {
    return {ok: false, error: 'Invalid move ply number.', code: 'INVALID_PLY'};
  }

  // Validate stored room FEN structurally and verify exact replay of historical moves
  try {
    new Chess(room.fen);
  } catch {
    return {ok: false, error: 'Current room FEN is invalid.', code: 'INVALID_FEN'};
  }

  const historyCheck = verifyHistoricalMovesIntegrity(history, room.fen);
  if (!historyCheck.ok) {
    return {ok: false, error: historyCheck.error, code: historyCheck.code};
  }

  const chess = historyCheck.chess;
  const fenBefore = historyCheck.fen;

  // Validate incoming nextFen syntax early too
  try {
    new Chess(move.nextFen);
  } catch {
    return {ok: false, error: 'Submitted nextFen is not a valid FEN string.', code: 'INVALID_FEN'};
  }

  // Validate clock values
  const maxClockMs = 10_800_000;
  if (
    !Number.isFinite(move.whiteTimeMs) ||
    !Number.isFinite(move.blackTimeMs) ||
    move.whiteTimeMs < 0 ||
    move.blackTimeMs < 0 ||
    move.whiteTimeMs > maxClockMs ||
    move.blackTimeMs > maxClockMs
  ) {
    return {ok: false, error: 'Invalid clock values.', code: 'INVALID_CLOCK'};
  }

  const incrementMs = Math.max(0, Math.round((room.timeControl?.incrementSeconds ?? 0) * 1000));
  if (room.turn === 'w') {
    if (move.blackTimeMs !== room.blackTimeMs) {
      return {ok: false, error: 'Inactive Black clock cannot change on White move.', code: 'INVALID_CLOCK'};
    }
    if (move.whiteTimeMs > room.whiteTimeMs + incrementMs) {
      return {ok: false, error: 'White clock exceeded previous time + increment.', code: 'INVALID_CLOCK'};
    }
  } else {
    if (move.whiteTimeMs !== room.whiteTimeMs) {
      return {ok: false, error: 'Inactive White clock cannot change on Black move.', code: 'INVALID_CLOCK'};
    }
    if (move.blackTimeMs > room.blackTimeMs + incrementMs) {
      return {ok: false, error: 'Black clock exceeded previous time + increment.', code: 'INVALID_CLOCK'};
    }
  }

  // Execute the candidate move cleanly with chess.js
  let executed;
  try {
    executed = chess.move({
      from: move.from,
      to: move.to,
      ...(move.promotion ? {promotion: move.promotion} : {}),
    });
  } catch {
    executed = null;
  }

  if (!executed) {
    return {ok: false, error: 'Illegal chess move for the current board position.', code: 'ILLEGAL_MOVE'};
  }

  const actualUci = `${executed.from}${executed.to}${executed.promotion ?? ''}`;
  const actualFenAfter = chess.fen();
  const actualNextTurn = chess.turn();

  if (
    executed.color !== move.color ||
    executed.san !== move.san ||
    actualUci !== move.uci ||
    actualNextTurn !== move.nextTurn ||
    actualFenAfter !== move.nextFen
  ) {
    return {
      ok: false,
      error: 'Submitted SAN, UCI, turn, or nextFen does not match the legal move result.',
      code: 'MISMATCHED_MOVE_DATA',
    };
  }

  const expectedOver = chess.isGameOver();
  const expectedWinner: '1-0' | '0-1' | '1/2-1/2' | undefined = expectedOver
    ? chess.isCheckmate()
      ? executed.color === 'w'
        ? '1-0'
        : '0-1'
      : '1/2-1/2'
    : undefined;
  const expectedReason = expectedOver
    ? chess.isCheckmate()
      ? 'Checkmate'
      : chess.isStalemate()
      ? 'Stalemate'
      : 'Draw'
    : undefined;

  if (Boolean(move.isGameOver) !== expectedOver) {
    return {
      ok: false,
      error: expectedOver
        ? 'Move completes the game, so isGameOver must be true.'
        : 'Game is not over, so isGameOver cannot be true.',
      code: 'INVALID_GAME_OVER',
    };
  }

  if (expectedOver && move.winner && move.winner !== expectedWinner) {
    return {
      ok: false,
      error: 'Submitted winner does not match chess outcome.',
      code: 'INVALID_GAME_OVER',
    };
  }

  return {
    ok: true,
    normalized: {
      ply: move.ply,
      san: executed.san,
      uci: actualUci,
      from: executed.from,
      to: executed.to,
      ...(executed.promotion ? {promotion: executed.promotion} : {}),
      color: executed.color,
      fenBefore,
      fenAfter: actualFenAfter,
      nextTurn: actualNextTurn,
      whiteTimeMs: move.whiteTimeMs,
      blackTimeMs: move.blackTimeMs,
      isGameOver: expectedOver,
      ...(expectedWinner ? {winner: expectedWinner} : {}),
      ...(expectedReason ? {reason: expectedReason} : {}),
    },
  };
}
