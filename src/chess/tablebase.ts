// On-demand Lichess Syzygy Tablebase helper for 7-piece or fewer endgames.
// Only invoked when the user explicitly clicks "Tablebase Check" while online.

export interface TablebaseMove {
  uci: string;
  san: string;
  category: 'win' | 'maybe-win' | 'cursed-win' | 'draw' | 'blessed-loss' | 'maybe-loss' | 'loss';
  dtz: number | null;
  dtm: number | null;
}

export interface TablebaseResult {
  category: TablebaseMove['category'];
  dtz: number | null;
  dtm: number | null;
  pieceCount: number;
  bestMoves: TablebaseMove[];
}

export function countPiecesInFen(fen: string): number {
  const board = fen.split(' ')[0] ?? '';
  let count = 0;
  for (let i = 0; i < board.length; i += 1) {
    const ch = board[i];
    if (/[pnbrqkPNBRQK]/.test(ch)) count += 1;
  }
  return count;
}

export function formatTablebaseCategory(cat: TablebaseMove['category']): {label: string; tone: string} {
  switch (cat) {
    case 'win':
    case 'maybe-win':
      return {label: 'Winning', tone: 'text-emerald-600 dark:text-emerald-400'};
    case 'cursed-win':
      return {label: '50-move draw (cursed win)', tone: 'text-amber-600 dark:text-amber-400'};
    case 'draw':
      return {label: 'Theoretical draw', tone: 'text-sky-600 dark:text-sky-400'};
    case 'blessed-loss':
      return {label: 'Holdable (blessed loss)', tone: 'text-sky-600 dark:text-sky-400'};
    case 'loss':
    case 'maybe-loss':
      return {label: 'Losing with best play', tone: 'text-rose-500'};
    default:
      return {label: 'Unknown', tone: 'app-muted'};
  }
}

export async function queryLichessTablebase(
  fen: string,
  externalSignal?: AbortSignal
): Promise<TablebaseResult> {
  const pieceCount = countPiecesInFen(fen);
  if (pieceCount > 7) {
    throw new Error(`Tablebase supports up to 7 pieces (${pieceCount} currently on the board).`);
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Connect to the internet to query the Syzygy tablebase.');
  }

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    externalSignal.addEventListener('abort', onExternalAbort, {once: true});
  }
  const timer = window.setTimeout(() => controller.abort(), 6500);
  try {
    const url = `https://tablebase.lichess.ovh/standard?fen=${encodeURIComponent(fen)}`;
    const res = await fetch(url, {signal: controller.signal});
    if (!res.ok) {
      throw new Error(`Tablebase unavailable right now (HTTP ${res.status}).`);
    }
    const data = (await res.json()) as {
      category?: TablebaseMove['category'];
      dtz?: number | null;
      dtm?: number | null;
      moves?: Array<{
        uci?: string;
        san?: string;
        category?: TablebaseMove['category'];
        dtz?: number | null;
        dtm?: number | null;
      }>;
    };
    const bestMoves: TablebaseMove[] = (data.moves ?? []).slice(0, 4).map((m) => ({
      uci: m.uci ?? '',
      san: m.san ?? m.uci ?? '',
      category: m.category ?? 'draw',
      dtz: typeof m.dtz === 'number' ? m.dtz : null,
      dtm: typeof m.dtm === 'number' ? m.dtm : null,
    }));
    return {
      category: data.category ?? 'draw',
      dtz: typeof data.dtz === 'number' ? data.dtz : null,
      dtm: typeof data.dtm === 'number' ? data.dtm : null,
      pieceCount,
      bestMoves,
    };
  } finally {
    window.clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}
