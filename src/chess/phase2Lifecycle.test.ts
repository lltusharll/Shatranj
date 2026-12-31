import {afterEach, describe, expect, it, vi} from 'vitest';
import {
  extractMoveClocksMs,
  formatLiveClock,
  replayPgnSafely,
  START_POSITION_FEN,
} from './liveClockUtils';
import {ChessEngineManager} from './engine';
import {DEFAULT_SETTINGS, EngineStatus} from './types';

describe('liveClockUtils', () => {
  it('formats live clocks across hours, minutes, tenths, and clamped negatives', () => {
    expect(formatLiveClock(-500)).toBe('0:00.0');
    expect(formatLiveClock(9450)).toBe('0:09.4');
    expect(formatLiveClock(10_000)).toBe('0:10');
    expect(formatLiveClock(125_000)).toBe('2:05');
    expect(formatLiveClock(3_661_000)).toBe('1:01:01');
  });

  it('extracts [%clk] tags from standard and adjacent Lichess comment blocks', () => {
    const pgn = `[Event "Live"]
[White "A"]
[Black "B"]
[Result "*"]

1. e4 { [%eval 0.2] } { [%clk 0:05:00] } 1... e5 { [%clk 0:04:58] } 2. Nf3 { [%clk 0:04:55] } *`;
    expect(extractMoveClocksMs(pgn)).toEqual([300_000, 298_000, 295_000]);
    expect(extractMoveClocksMs('   ')).toEqual([]);
  });

  it('replays Lichess broadcast PGNs safely with adjacent comments and nested variations', () => {
    const pgn = `[Event "Round 1"]
[White "Carlsen, M"]
[Black "Nakamura, H"]
[Result "*"]

1. e4 { [%eval 0.18] } { [%clk 1:30:00] } 1... c5 { [%clk 1:29:50] } (1... e5 2. Nf3) 2. Nf3! $1 { [%clk 1:29:40] } *`;
    const result = replayPgnSafely(pgn);
    expect(result).not.toBeNull();
    expect(result!.startFen).toBe(START_POSITION_FEN);
    expect(result!.history.map((m) => m.san)).toEqual(['e4', 'c5', 'Nf3']);
    expect(result!.moveClocksMs).toEqual([5_400_000, 5_390_000, 5_380_000]);
  });

  it('uses fallbackFen when PGN has no moves and returns null for empty input', () => {
    const fen = '8/8/8/4k3/8/8/4K3/4R3 w - - 0 1';
    const emptyHeaderPgn = `[Event "Endgame"]
[White "A"]
[Black "B"]
[Result "*"]

*`;
    const res = replayPgnSafely(emptyHeaderPgn, fen);
    expect(res).not.toBeNull();
    expect(res!.startFen).toBe(fen);
    expect(res!.history).toHaveLength(0);
    expect(replayPgnSafely('')).toBeNull();
  });
});

class MockWorker {
  onmessage: ((e: {data: string}) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  onmessageerror: ((e: unknown) => void) | null = null;
  terminated = false;

  postMessage(msg: string) {
    if (msg === 'uci') {
      queueMicrotask(() => this.onmessage?.({data: 'uciok'}));
    } else if (msg === 'isready') {
      queueMicrotask(() => this.onmessage?.({data: 'readyok'}));
    }
  }

  terminate() {
    this.terminated = true;
  }

  crash() {
    this.onerror?.(new Error('OOM'));
  }

  triggerMessageError() {
    this.onmessageerror?.(new Error('deserialization error'));
  }
}

describe('ChessEngineManager worker crash recovery', () => {
  const originalWorker = globalThis.Worker;
  let created: MockWorker[] = [];

  afterEach(() => {
    created = [];
    globalThis.Worker = originalWorker;
    vi.restoreAllMocks();
  });

  it('marks worker unready, emits error, terminates dead worker, and restarts on next ensureReady()', async () => {
    globalThis.Worker = class extends MockWorker {
      constructor() {
        super();
        created.push(this);
      }
    } as unknown as typeof Worker;

    const manager = new ChessEngineManager();
    const statuses: EngineStatus[] = [];
    manager.setStatusListener((s) => statuses.push(s));

    const settings = {...DEFAULT_SETTINGS, backend: 'auto' as const, evalSource: 'local' as const};
    expect(await manager.ensureReady(settings)).toBe(true);
    expect(manager.isReady()).toBe(true);
    expect(created).toHaveLength(1);

    // Simulate runtime crash after boot (e.g., Android OOM)
    created[0].crash();
    expect(created[0].terminated).toBe(true);
    expect(manager.isReady()).toBe(false);
    expect(statuses.at(-1)?.state).toBe('error');

    // Subsequent ensureReady() should spin up a fresh worker cleanly
    expect(await manager.ensureReady(settings)).toBe(true);
    expect(manager.isReady()).toBe(true);
    expect(created).toHaveLength(2);
    expect(statuses.at(-1)?.state).toBe('ready');

    // Simulate messageerror after boot
    created[1].triggerMessageError();
    expect(created[1].terminated).toBe(true);
    expect(manager.isReady()).toBe(false);
    expect(statuses.at(-1)?.state).toBe('error');
  });
});
