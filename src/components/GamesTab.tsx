import React, {useState} from 'react';
import {Download, Globe, Loader2, Play, Sparkles, Trash2, Upload} from 'lucide-react';
import {fetchChessComGames, fetchLichessGames, parsePgnToSavedGame} from '../chess/importer';
import {MoveClassification, SavedGame} from '../chess/types';

interface GamesTabProps {
  savedGames: SavedGame[];
  hasPartialGame: boolean;
  partialLabel: string;
  onResumePartial: () => void;
  onLoadGame: (game: SavedGame) => void;
  onDeleteGame: (id: string) => void;
  onImportGame: (game: SavedGame) => void;
  onLoadFen: (fen: string) => void;
  onExportCurrentPgn: () => void;
}

export const GamesTab: React.FC<GamesTabProps> = ({
  savedGames,
  hasPartialGame,
  partialLabel,
  onResumePartial,
  onLoadGame,
  onDeleteGame,
  onImportGame,
  onLoadFen,
  onExportCurrentPgn,
}) => {
  const [importSource, setImportSource] = useState<'chess.com' | 'lichess' | 'pgn'>('lichess');
  const [username, setUsername] = useState('');
  const [pgnText, setPgnText] = useState('');
  const [fenText, setFenText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fetchedGames, setFetchedGames] = useState<SavedGame[]>([]);

  const handleFetchUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFetchedGames([]);
    setLoading(true);
    try {
      const list =
        importSource === 'chess.com'
          ? await fetchChessComGames(username, 12)
          : await fetchLichessGames(username, 12);
      setFetchedGames(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not fetch games.');
    } finally {
      setLoading(false);
    }
  };

  const handleLoadPgn = () => {
    setError(null);
    const parsed = parsePgnToSavedGame(pgnText, 'pgn');
    if (parsed.error || !parsed.game) {
      setError(parsed.error ?? 'Invalid PGN.');
      return;
    }
    setPgnText('');
    onImportGame(parsed.game);
  };

  const handleLoadFen = () => {
    setError(null);
    const clean = fenText.trim();
    if (!clean) {
      setError('Paste a FEN position string first.');
      return;
    }
    onLoadFen(clean);
    setFenText('');
  };

  return (
    <div className="h-full overflow-y-auto thin-scroll p-4 space-y-5">
      {/* Resume Partial Game */}
      {hasPartialGame && (
        <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">Active game saved</div>
            <div className="text-[11px] text-slate-600 dark:text-slate-400 truncate">{partialLabel}</div>
          </div>
          <button
            type="button"
            onClick={onResumePartial}
            className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition-colors whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" />
            Resume
          </button>
        </div>
      )}

      {/* Import from Lichess / Chess.com / PGN */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">Import games</h3>
          <button
            type="button"
            onClick={onExportCurrentPgn}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors whitespace-nowrap"
          >
            <Download className="w-3 h-3" />
            Copy PGN
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
          {(
            [
              ['lichess', 'Lichess'],
              ['chess.com', 'Chess.com'],
              ['pgn', 'PGN / FEN'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setImportSource(id);
                setError(null);
                setFetchedGames([]);
              }}
              className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                importSource === id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {importSource === 'pgn' ? (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <textarea
                rows={4}
                value={pgnText}
                onChange={(e) => setPgnText(e.target.value)}
                placeholder="Paste PGN moves here..."
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 resize-none"
              />
              <button
                type="button"
                onClick={handleLoadPgn}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 transition-opacity"
              >
                <Upload className="w-3.5 h-3.5" />
                Load PGN for analysis
              </button>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={fenText}
                onChange={(e) => setFenText(e.target.value)}
                placeholder="Or paste FEN string..."
                className="flex-1 min-w-0 px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
              <button
                type="button"
                onClick={handleLoadFen}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                Load FEN
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleFetchUser} className="flex gap-2">
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={`${importSource === 'lichess' ? 'Lichess' : 'Chess.com'} username`}
              className="flex-1 min-w-0 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
            <button
              type="submit"
              disabled={loading || !username.trim()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-medium transition-colors whitespace-nowrap"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}
              Fetch
            </button>
          </form>
        )}

        {error && (
          <p className="text-xs text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        {fetchedGames.length > 0 && (
          <div className="space-y-1.5 pt-1">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Recent games from {importSource === 'lichess' ? 'Lichess' : 'Chess.com'} — tap to analyze
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              {fetchedGames.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => onImportGame(g)}
                  className="w-full text-left px-3 py-2.5 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium truncate">{g.title}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {g.date} · {g.moveCount} moves
                    </div>
                  </div>
                  <span className="font-mono text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-300 shrink-0">
                    {g.result}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      <hr className="border-slate-200 dark:border-slate-800" />

      {/* Saved Games History Table (strictly excludes partial & imported games) */}
      {(() => {
        const completedGames = savedGames.filter(
          (g) => g.source === 'local' && g.result && g.result !== '*'
        );
        const getOutcome = (g: SavedGame): 'win' | 'loss' | 'draw' | 'other' => {
          if (g.result === '1/2-1/2') return 'draw';
          if (g.playerColor) {
            if ((g.result === '1-0' && g.playerColor === 'w') || (g.result === '0-1' && g.playerColor === 'b')) {
              return 'win';
            }
            if (g.result === '1-0' || g.result === '0-1') return 'loss';
          }
          return 'other';
        };

        const wins = completedGames.filter((g) => getOutcome(g) === 'win').length;
        const draws = completedGames.filter((g) => getOutcome(g) === 'draw').length;
        const losses = completedGames.filter((g) => getOutcome(g) === 'loss').length;

        const handleExportAll = () => {
          const allPgn = completedGames.map((g) => g.pgn.trim()).filter(Boolean).join('\n\n\n');
          if (!allPgn) return;
          const blob = new Blob([allPgn], {type: 'application/x-chess-pgn;charset=utf-8'});
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `shatranj-games-${new Date().toISOString().slice(0, 10)}.pgn`;
          a.click();
          URL.revokeObjectURL(url);
        };

        const cols: Array<{cls: MoveClassification; short: string; title: string; colorClass: string}> = [
          {cls: 'brilliant', short: '!!', title: 'Brilliant', colorClass: 'text-cyan-500'},
          {cls: 'great', short: '!', title: 'Great', colorClass: 'text-sky-500'},
          {cls: 'best', short: '★', title: 'Best', colorClass: 'text-emerald-500'},
          {cls: 'inaccuracy', short: '?!', title: 'Inaccuracy', colorClass: 'text-amber-500'},
          {cls: 'mistake', short: '?', title: 'Mistake', colorClass: 'text-orange-500'},
          {cls: 'blunder', short: '??', title: 'Blunder', colorClass: 'text-rose-500'},
        ];

        const outcomeStyle: Record<'win' | 'loss' | 'draw' | 'other', {row: string; badge: string; label: string}> = {
          win: {
            row: 'bg-emerald-500/7 hover:bg-emerald-500/12 border-l-4 border-l-emerald-500',
            badge: 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300',
            label: 'WIN',
          },
          loss: {
            row: 'bg-rose-500/7 hover:bg-rose-500/12 border-l-4 border-l-rose-500',
            badge: 'bg-rose-500/20 text-rose-700 dark:text-rose-300',
            label: 'LOSS',
          },
          draw: {
            row: 'bg-amber-500/7 hover:bg-amber-500/12 border-l-4 border-l-amber-500',
            badge: 'bg-amber-500/20 text-amber-700 dark:text-amber-300',
            label: 'DRAW',
          },
          other: {
            row: 'bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/70 border-l-4 border-l-slate-300 dark:border-l-slate-700',
            badge: 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
            label: 'EXT',
          },
        };

        return (
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">Completed games</h3>
                <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  ({completedGames.length})
                </span>
              </div>
              {completedGames.length > 0 && (
                <div className="flex items-center gap-2.5 text-[11px] font-mono tabular-nums">
                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{wins}W</span>
                  <span className="text-amber-600 dark:text-amber-400 font-semibold">{draws}D</span>
                  <span className="text-rose-600 dark:text-rose-400 font-semibold">{losses}L</span>
                  <button
                    type="button"
                    onClick={handleExportAll}
                    title="Download all completed games as PGN"
                    className="inline-flex items-center gap-1 font-sans text-[11px] font-medium text-slate-500 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
                  >
                    <Download className="w-3 h-3" />
                    Export
                  </button>
                </div>
              )}
            </div>

            {completedGames.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                Finished, resigned, and drawn games you play here appear automatically (partial and imported games are excluded).
              </p>
            ) : (
              <div className="overflow-x-auto thin-scroll border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full min-w-[570px] text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="py-2 pl-2.5 pr-2">Res</th>
                      <th className="py-2 px-2">Game / Opening</th>
                      <th className="py-2 px-1.5 text-center" title="Post-game rating & change (You / Engine)">Rating</th>
                      <th className="py-2 px-1.5 text-center">Acc%</th>
                      <th className="py-2 px-1.5 text-center" title="Performance Elo from review">Perf</th>
                      {cols.map((c) => (
                        <th key={c.cls} className={`py-2 px-1 text-center font-mono ${c.colorClass}`} title={c.title}>
                          {c.short}
                        </th>
                      ))}
                      <th className="py-2 pr-2 pl-1 w-7" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
                    {completedGames.map((g) => {
                      const out = getOutcome(g);
                      const st = outcomeStyle[out];
                      const countBoth = (cls: MoveClassification) =>
                        (g.summary?.whiteCounts[cls] ?? 0) + (g.summary?.blackCounts[cls] ?? 0);
                      const formatSigned = (d: number) => (d > 0 ? `+${d}` : `${d}`);
                      const deltaClass = (d: number) =>
                        d > 0
                          ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                          : d < 0
                          ? 'text-rose-600 dark:text-rose-400 font-semibold'
                          : 'text-slate-400';
                      return (
                        <tr key={g.id} className={`${st.row} transition-colors`}>
                          <td className="py-2 pl-2 pr-1.5 align-top whitespace-nowrap">
                            <div className={`inline-block px-1.5 py-0.5 rounded text-[9px] font-bold tracking-wide ${st.badge}`}>
                              {out === 'other' ? g.result : st.label}
                            </div>
                            <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                              {g.result}
                            </div>
                          </td>

                          <td className="py-2 px-2 align-top max-w-[170px]">
                            <button
                              type="button"
                              onClick={() => onLoadGame(g)}
                              className="w-full text-left group"
                            >
                              <div className="text-[11px] font-semibold truncate group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                                {g.title}
                              </div>
                              {g.openingName && (
                                <div className="text-[10px] text-emerald-700 dark:text-emerald-400 truncate">
                                  {g.eco ? `${g.eco} · ` : ''}{g.openingName}
                                </div>
                              )}
                              <div className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
                                {g.date} · {g.moveCount}m{g.resultReason ? ` · ${g.resultReason}` : ''}
                              </div>
                            </button>
                          </td>

                          <td className="py-2 px-1.5 text-center align-middle font-mono text-[10px] tabular-nums whitespace-nowrap">
                            {g.playerRatingAfter !== undefined ? (
                              <div className="leading-tight space-y-0.5">
                                <div>
                                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                                    {g.playerRatingAfter}
                                  </span>{' '}
                                  <span className={deltaClass(g.playerRatingDelta ?? 0)}>
                                    {formatSigned(g.playerRatingDelta ?? 0)}
                                  </span>
                                </div>
                                {g.engineRatingAfter !== undefined && (
                                  <div className="text-[9.5px] text-slate-500 dark:text-slate-400">
                                    <span>SF {g.engineRatingAfter}</span>{' '}
                                    <span className={deltaClass(g.engineRatingDelta ?? 0)}>
                                      {formatSigned(g.engineRatingDelta ?? 0)}
                                    </span>
                                  </div>
                                )}
                              </div>
                            ) : g.engineElo ? (
                              <span className="text-slate-400">SF {g.engineElo}</span>
                            ) : (
                              '—'
                            )}
                          </td>

                          <td className="py-2 px-1.5 text-center align-middle font-mono text-[10px] tabular-nums whitespace-nowrap">
                            {g.summary ? (
                              <>
                                <span className="font-semibold text-slate-900 dark:text-slate-100">{g.summary.whiteAccuracy}</span>
                                <span className="text-slate-400">/</span>
                                <span className="font-semibold text-slate-900 dark:text-slate-100">{g.summary.blackAccuracy}</span>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onLoadGame(g)}
                                title="Open & review game"
                                className="inline-flex items-center text-slate-400 hover:text-emerald-500"
                              >
                                <Sparkles className="w-3 h-3" />
                              </button>
                            )}
                          </td>

                          <td className="py-2 px-1.5 text-center align-middle font-mono text-[10px] tabular-nums whitespace-nowrap text-slate-600 dark:text-slate-300">
                            {g.summary ? `${g.summary.whiteEstElo}/${g.summary.blackEstElo}` : '—'}
                          </td>

                          {cols.map((c) => {
                            const val = g.summary ? countBoth(c.cls) : 0;
                            return (
                              <td
                                key={c.cls}
                                className={`py-2 px-1 text-center align-middle font-mono text-[10px] tabular-nums ${
                                  g.summary && val > 0 ? `font-bold ${c.colorClass}` : 'text-slate-300 dark:text-slate-700'
                                }`}
                              >
                                {g.summary ? val : '–'}
                              </td>
                            );
                          })}

                          <td className="py-2 pr-1.5 pl-1 text-right align-middle">
                            <button
                              type="button"
                              onClick={() => onDeleteGame(g.id)}
                              className="min-h-[26px] min-w-[26px] inline-flex items-center justify-center rounded text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                              aria-label="Delete saved game"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      })()}
    </div>
  );
};
