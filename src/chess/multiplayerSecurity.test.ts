import fs from 'fs';
import path from 'path';
import {describe, expect, it} from 'vitest';
import {Chess} from 'chess.js';
import {
  INITIAL_CHESS_FEN,
  validateMultiplayerMove,
  verifyHistoricalMovesIntegrity,
  type RoomStateForValidation,
  type ValidatedRoomMoveEntry,
} from './moveValidator';
import {createMultiplayerValidationHandler} from '../server/multiplayerValidation';

function makeBaseRoom(overrides: Partial<RoomStateForValidation> = {}): RoomStateForValidation {
  return {
    status: 'active',
    fen: INITIAL_CHESS_FEN,
    turn: 'w',
    whiteUid: 'uid-white',
    blackUid: 'uid-black',
    whiteTimeMs: 300_000,
    blackTimeMs: 300_000,
    timeControl: {baseMinutes: 5, incrementSeconds: 3},
    moves: [],
    movesCount: 0,
    ...overrides,
  };
}

function playSequence(sans: string[]): {fen: string; moves: ValidatedRoomMoveEntry[]; chess: Chess} {
  const chess = new Chess(INITIAL_CHESS_FEN);
  const moves: ValidatedRoomMoveEntry[] = [];
  sans.forEach((san, idx) => {
    const mv = chess.move(san);
    if (!mv) throw new Error(`Failed setup move ${san}`);
    moves.push({
      ply: idx + 1,
      san: mv.san,
      uci: `${mv.from}${mv.to}${mv.promotion ?? ''}`,
      from: mv.from,
      to: mv.to,
      ...(mv.promotion ? {promotion: mv.promotion} : {}),
      color: mv.color,
    });
  });
  return {fen: chess.fen(), moves, chess};
}

function makeMockRes() {
  const res: {
    statusCode: number;
    body: any;
    status: (code: number) => typeof res;
    json: (payload: any) => typeof res;
  } = {
    statusCode: 200,
    body: null,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: any) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

describe('multiplayer move validation & security', () => {
  it('accepts valid legal moves and completes Fool’s Mate cleanly', () => {
    const setup = playSequence(['f3', 'e5', 'g4']);
    const room = makeBaseRoom({
      fen: setup.fen,
      turn: 'b',
      moves: setup.moves,
      movesCount: 3,
      whiteTimeMs: 290_000,
      blackTimeMs: 295_000,
    });

    const probe = new Chess(setup.fen);
    const mateMove = probe.move('Qh4#')!;

    const res = validateMultiplayerMove({
      room,
      actorUid: 'uid-black',
      move: {
        ply: 4,
        san: mateMove.san,
        uci: `${mateMove.from}${mateMove.to}`,
        from: mateMove.from,
        to: mateMove.to,
        color: 'b',
        nextFen: probe.fen(),
        nextTurn: 'w',
        whiteTimeMs: 290_000,
        blackTimeMs: 297_000, // -1000ms + 3000ms increment <= 298_000
        isGameOver: true,
        winner: '0-1',
        reason: 'Checkmate',
      },
    });

    expect(res.ok).toBe(true);
    expect(res.normalized).toMatchObject({
      ply: 4,
      san: 'Qh4#',
      uci: 'd8h4',
      color: 'b',
      fenBefore: setup.fen,
      fenAfter: probe.fen(),
      nextTurn: 'w',
      isGameOver: true,
      winner: '0-1',
      reason: 'Checkmate',
    });
  });

  it('rejects out-of-turn moves by opponent or mismatched color', () => {
    const room = makeBaseRoom({turn: 'w'});
    const probe = new Chess();
    const mv = probe.move('e4')!;

    const wrongActor = validateMultiplayerMove({
      room,
      actorUid: 'uid-black',
      move: {
        ply: 1,
        san: mv.san,
        uci: 'e2e4',
        from: 'e2',
        to: 'e4',
        color: 'w',
        nextFen: probe.fen(),
        nextTurn: 'b',
        whiteTimeMs: 298_000,
        blackTimeMs: 300_000,
      },
    });
    expect(wrongActor.ok).toBe(false);
    expect(wrongActor.code).toBe('OUT_OF_TURN');
  });

  it('rejects unauthorized non-participant actors', () => {
    const room = makeBaseRoom();
    const probe = new Chess();
    const mv = probe.move('e4')!;

    const outsider = validateMultiplayerMove({
      room,
      actorUid: 'uid-intruder',
      move: {
        ply: 1,
        san: mv.san,
        uci: 'e2e4',
        from: 'e2',
        to: 'e4',
        color: 'w',
        nextFen: probe.fen(),
        nextTurn: 'b',
        whiteTimeMs: 299_000,
        blackTimeMs: 300_000,
      },
    });
    expect(outsider.ok).toBe(false);
    expect(outsider.code).toBe('UNAUTHORIZED_PLAYER');
  });

  it('rejects illegal chess moves even if FEN claims it succeeded', () => {
    const room = makeBaseRoom();
    const illegal = validateMultiplayerMove({
      room,
      actorUid: 'uid-white',
      move: {
        ply: 1,
        san: 'Ke5',
        uci: 'e1e5',
        from: 'e1',
        to: 'e5',
        color: 'w',
        nextFen: 'rnbqkbnr/pppppppp/8/4K3/8/8/PPPPPPPP/RNBQ1BNR b kq - 1 1',
        nextTurn: 'b',
        whiteTimeMs: 299_000,
        blackTimeMs: 300_000,
      },
    });
    expect(illegal.ok).toBe(false);
    expect(illegal.code).toBe('ILLEGAL_MOVE');
  });

  it('detects modified historical moves in middle of game history', () => {
    const setup = playSequence(['e4', 'e5', 'Nf3', 'Nc6']);
    const tamperedMoves = setup.moves.map((m, idx) =>
      idx === 1 ? {...m, san: 'c5', uci: 'c7c5', from: 'c7', to: 'c5'} : m
    );

    const historyCheck = verifyHistoricalMovesIntegrity(tamperedMoves, setup.fen);
    expect(historyCheck.ok).toBe(false);

    const probe = new Chess(setup.fen);
    const mv = probe.move('Bb5')!;
    const moveRes = validateMultiplayerMove({
      room: makeBaseRoom({
        fen: setup.fen,
        turn: 'w',
        moves: tamperedMoves,
        movesCount: 4,
      }),
      actorUid: 'uid-white',
      move: {
        ply: 5,
        san: mv.san,
        uci: 'f1b5',
        from: 'f1',
        to: 'b5',
        color: 'w',
        nextFen: probe.fen(),
        nextTurn: 'b',
        whiteTimeMs: 298_000,
        blackTimeMs: 300_000,
      },
    });
    expect(moveRes.ok).toBe(false);
    expect(moveRes.code).toBe('CORRUPT_HISTORY');
  });

  it('rejects invalid FEN syntax and mismatched nextFen positions', () => {
    const room = makeBaseRoom();
    const badSyntax = validateMultiplayerMove({
      room,
      actorUid: 'uid-white',
      move: {
        ply: 1,
        san: 'e4',
        uci: 'e2e4',
        from: 'e2',
        to: 'e4',
        color: 'w',
        nextFen: 'not-a-valid-fen',
        nextTurn: 'b',
        whiteTimeMs: 299_000,
        blackTimeMs: 300_000,
      },
    });
    expect(badSyntax.ok).toBe(false);
    expect(badSyntax.code).toBe('INVALID_FEN');

    // Syntax-valid FEN that does not match e4
    const probeWrong = new Chess();
    probeWrong.move('d4');
    const mismatchFen = validateMultiplayerMove({
      room,
      actorUid: 'uid-white',
      move: {
        ply: 1,
        san: 'e4',
        uci: 'e2e4',
        from: 'e2',
        to: 'e4',
        color: 'w',
        nextFen: probeWrong.fen(),
        nextTurn: 'b',
        whiteTimeMs: 299_000,
        blackTimeMs: 300_000,
      },
    });
    expect(mismatchFen.ok).toBe(false);
    expect(mismatchFen.code).toBe('MISMATCHED_MOVE_DATA');
  });

  it('rejects invalid clock tampering (inflated own time or modified opponent clock)', () => {
    const room = makeBaseRoom();
    const probe = new Chess();
    const mv = probe.move('e4')!;

    const inflatedClock = validateMultiplayerMove({
      room,
      actorUid: 'uid-white',
      move: {
        ply: 1,
        san: mv.san,
        uci: 'e2e4',
        from: 'e2',
        to: 'e4',
        color: 'w',
        nextFen: probe.fen(),
        nextTurn: 'b',
        whiteTimeMs: 310_000, // exceeds 300_000 + 3_000 increment
        blackTimeMs: 300_000,
      },
    });
    expect(inflatedClock.ok).toBe(false);
    expect(inflatedClock.code).toBe('INVALID_CLOCK');

    const alteredOpponentClock = validateMultiplayerMove({
      room,
      actorUid: 'uid-white',
      move: {
        ply: 1,
        san: mv.san,
        uci: 'e2e4',
        from: 'e2',
        to: 'e4',
        color: 'w',
        nextFen: probe.fen(),
        nextTurn: 'b',
        whiteTimeMs: 299_000,
        blackTimeMs: 120_000, // altered Black's clock on White's turn
      },
    });
    expect(alteredOpponentClock.ok).toBe(false);
    expect(alteredOpponentClock.code).toBe('INVALID_CLOCK');
  });

  it('enforces auth token verification and move legality in the Express validation handler', async () => {
    const handler = createMultiplayerValidationHandler(async (token) =>
      token === 'valid-white-token' ? {uid: 'uid-white'} : null
    );
    const probe = new Chess();
    const mv = probe.move('e4')!;
    const room = makeBaseRoom();
    const validMove = {
      ply: 1,
      san: mv.san,
      uci: 'e2e4',
      from: 'e2',
      to: 'e4',
      color: 'w',
      nextFen: probe.fen(),
      nextTurn: 'b',
      whiteTimeMs: 299_000,
      blackTimeMs: 300_000,
    };

    // Missing Bearer token -> 401
    const unauthRes = makeMockRes();
    await handler({headers: {}, body: {room, move: validMove}} as any, unauthRes as any);
    expect(unauthRes.statusCode).toBe(401);

    // Invalid Bearer token -> 401
    const forgedRes = makeMockRes();
    await handler(
      {headers: {authorization: 'Bearer forged-token'}, body: {room, move: validMove}} as any,
      forgedRes as any
    );
    expect(forgedRes.statusCode).toBe(401);

    // Valid token + valid move -> 200
    const okRes = makeMockRes();
    await handler(
      {headers: {authorization: 'Bearer valid-white-token'}, body: {room, move: validMove}} as any,
      okRes as any
    );
    expect(okRes.statusCode).toBe(200);
    expect(okRes.body.ok).toBe(true);
    expect(okRes.body.actorUid).toBe('uid-white');
  });

  it('locks historical moves as strictly immutable in firestore.rules and firebase-blueprint.json', () => {
    const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
    const blueprint = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8')
    );

    expect(rules).toContain('match /moves/{ply}');
    expect(rules).toContain('allow update, delete: if false;');
    expect(rules).toContain('existsAfter(/databases/$(database)/documents/gameRooms/$(roomId)/moves/');
    expect(blueprint.entities.RoomMove).toBeTruthy();
    expect(blueprint.firestore['/gameRooms/{roomId}/moves/{ply}']?.schema).toBe('RoomMove');
  });
});
