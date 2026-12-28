import React, {useEffect, useState} from 'react';
import {ExternalLink, Link2, Loader2, Play, UserSearch, X} from 'lucide-react';
import {
  ChessComPlayerBundle,
  computeRecentGamesRecord,
  fetchChessComPlayerBundle,
  fetchLichessPlayerBundle,
  fetchPlayerRecentChessComGames,
  LichessPlayerBundle,
} from '../chess/playerLookup';
import {FollowedPlayer, SavedGame} from '../chess/types';

interface PlayerQuickProfileProps {
  player: FollowedPlayer;
  isOnline: boolean;
  onClose: () => void;
  onLoadGame: (game: SavedGame) => void;
  onEditHandles: () => void;
  onOpenFindPlayer: () => void;
}

type AppTab = 'chess.com' | 'lichess';

const FORM_BADGE: Record<'W' | 'D' | 'L' | '?', string> = {
  W: 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300',
  D: 'bg-amber-500/20 text-amber-700 dark:text-amber-300',
  L: 'bg-rose-500/20 text-rose-700 dark:text-rose-300',
  '?': 'bg-slate-200 dark:bg-slate-800 text-slate-500',
};

export const PlayerQuickProfile: React.FC<PlayerQuickProfileProps> = ({
  player,
  isOnline,
  onClose,
  onLoadGame,
  onEditHandles,
  onOpenFindPlayer,
}) => {
  const hasCc = Boolean(player.chessComUsername?.trim());
  const hasLi = Boolean(player.lichessUsername?.trim());

  const [activeTab, setActiveTab] = useState<AppTab>(hasCc ? 'chess.com' : 'lichess');
  const [ccLoading, setCcLoading] = useState(false);
  const [ccBundle, setCcBundle] = useState<ChessComPlayerBundle | null>(null);
  const [ccGames, setCcGames] = useState<SavedGame[]>([]);
  const [ccError, setCcError] = useState<string | null>(null);

  const [liLoading, setLiLoading] = useState(false);
  const [liBundle, setLiBundle] = useState<LichessPlayerBundle | null>(null);
  const [liError, setLiError] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(player.chessComUsername?.trim() ? 'chess.com' : 'lichess');
  }, [player.id, player.chessComUsername, player.lichessUsername]);

  useEffect(() => {
    let cancelled = false;
    if (!isOnline) return;

    const ccUser = player.chessComUsername?.trim();
    if (ccUser) {
      setCcLoading(true);
      setCcError(null);
      setCcBundle(null);
      setCcGames([]);
      Promise.allSettled([
        fetchChessComPlayerBundle(ccUser),
        fetchPlayerRecentChessComGames(ccUser, 10),
      ]).then(([bundleRes, gamesRes]) => {
        if (cancelled) return;
        if (bundleRes.status === 'fulfilled') setCcBundle(bundleRes.value);
        else setCcError('Could not load Chess.com profile.');
        if (gamesRes.status === 'fulfilled') setCcGames(gamesRes.value);
        setCcLoading(false);
      });
    } else {
      setCcBundle(null);
      setCcGames([]);
      setCcLoading(false);
      setCcError(null);
    }

    const liUser = player.lichessUsername?.trim();
    if (liUser) {
      setLiLoading(true);
      setLiError(null);
      setLiBundle(null);
      fetchLichessPlayerBundle(liUser)
        .then((bundle) => {
          if (cancelled) return;
          if (bundle) setLiBundle(bundle);
          else setLiError('Could not load Lichess profile.');
        })
        .catch(() => {
          if (!cancelled) setLiError('Could not load Lichess profile.');
        })
        .finally(() => {
          if (!cancelled) setLiLoading(false);
        });
    } else {
      setLiBundle(null);
      setLiLoading(false);
      setLiError(null);
    }

    return () => {
      cancelled = true;
    };
  }, [isOnline, player.chessComUsername, player.id, player.lichessUsername]);

  const ccRecord = computeRecentGamesRecord(ccGames);
  const liRecord = computeRecentGamesRecord(liBundle?.recentGames ?? []);

  return (
    <div className="rounded-xl border app-border app-drawer overflow-hidden shadow-sm">
      {/* Header */}
      <div className="px-3 py-2.5 app-accent-soft border-b app-border-subtle flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {player.avatarUrl || ccBundle?.avatar ? (
            <img
              src={player.avatarUrl || ccBundle?.avatar}
              alt={player.displayName}
              className="w-8 h-8 rounded-lg object-cover border app-border shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-lg app-accent-soft flex items-center justify-center font-display font-bold text-[11px] shrink-0">
              {player.title || player.displayName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              {player.title && (
                <span className="px-1 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-mono text-[9.5px] font-bold">
                  {player.title}
                </span>
              )}
              <span className="text-xs font-bold truncate">
                {player.displayName}
              </span>
            </div>
            <div className="text-[10px] app-muted truncate">
              {[
                player.fideId ? `FIDE ${player.fideId}` : null,
                player.ratingsSnapshot?.fideStandard ? `Std ${player.ratingsSnapshot.fideStandard}` : null,
                player.federation || null,
              ]
                .filter(Boolean)
                .join(' · ') || 'Player profile'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onEditHandles}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md app-card app-hover text-[10.5px] font-medium"
            title="Edit Chess.com / Lichess usernames"
          >
            <Link2 className="w-3 h-3" />
            <span>IDs</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md app-muted app-hover"
            aria-label="Close player profile"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="p-3 space-y-3">
        {!hasCc && !hasLi ? (
          <div className="p-3 text-center space-y-2 rounded-lg border border-dashed app-border">
            <p className="text-[11px] app-muted">
              Link a Chess.com or Lichess username for {player.displayName} to view separate stats and recent games.
            </p>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={onEditHandles}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg app-primary-btn text-[11px] font-semibold"
              >
                <Link2 className="w-3 h-3" />
                Link Usernames
              </button>
              <button
                type="button"
                onClick={onOpenFindPlayer}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg app-card app-hover text-[11px] font-medium"
              >
                <UserSearch className="w-3 h-3" />
                Find Player
              </button>
            </div>
          </div>
        ) : !isOnline ? (
          <div className="text-[11px] app-muted text-center py-3">
            Connect to the internet to load live Chess.com &amp; Lichess stats and recent games.
          </div>
        ) : (
          <>
            {/* Separate Platform Tabs */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg app-card">
              <button
                type="button"
                onClick={() => setActiveTab('chess.com')}
                className={`py-1 rounded-md text-[11px] font-medium transition-colors inline-flex items-center justify-center gap-1 ${
                  activeTab === 'chess.com'
                    ? 'app-primary-btn shadow-sm'
                    : 'app-muted app-hover'
                }`}
              >
                <span>Chess.com</span>
                {hasCc && (
                  <span className="font-mono text-[10px] opacity-75">({ccGames.length})</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('lichess')}
                className={`py-1 rounded-md text-[11px] font-medium transition-colors inline-flex items-center justify-center gap-1 ${
                  activeTab === 'lichess'
                    ? 'app-primary-btn shadow-sm'
                    : 'app-muted app-hover'
                }`}
              >
                <span>Lichess</span>
                {hasLi && (
                  <span className="font-mono text-[10px] opacity-75">({liBundle?.recentGames.length ?? 0})</span>
                )}
              </button>
            </div>

            {/* Chess.com Separate Stats & Recent 10 Games */}
            {activeTab === 'chess.com' && (
              <div className="space-y-2.5">
                {!hasCc ? (
                  <div className="text-center py-3 space-y-1.5">
                    <p className="text-[11px] app-muted">No Chess.com username linked yet.</p>
                    <button
                      type="button"
                      onClick={onEditHandles}
                      className="text-[11px] font-semibold app-accent-text hover:underline"
                    >
                      Add Chess.com username
                    </button>
                  </div>
                ) : ccLoading ? (
                  <div className="py-5 flex items-center justify-center gap-2 text-xs app-muted">
                    <Loader2 className="w-4 h-4 animate-spin app-accent-text" />
                    Loading Chess.com stats &amp; games…
                  </div>
                ) : ccError ? (
                  <p className="text-[11px] text-rose-500 text-center py-3">{ccError}</p>
                ) : (
                  <>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-mono app-muted">
                        @{player.chessComUsername}
                      </span>
                      {ccBundle?.url && (
                        <a
                          href={ccBundle.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 app-accent-text hover:underline"
                        >
                          Profile <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      )}
                    </div>

                    {ccBundle && ccBundle.ratings.length > 0 && (
                      <div className="grid grid-cols-2 gap-1.5">
                        {ccBundle.ratings.map((r) => (
                          <div
                            key={r.label}
                            className="p-2 rounded-lg app-card"
                          >
                            <div className="flex items-center justify-between text-[10px]">
                              <span className="font-semibold app-muted">{r.label}</span>
                              {r.best && <span className="font-mono app-muted">Best {r.best}</span>}
                            </div>
                            <div className="font-mono text-sm font-bold tabular-nums">
                              {r.rating ?? '—'}
                            </div>
                            <div className="text-[9.5px] font-mono app-muted">
                              {r.wins}W · {r.draws}D · {r.losses}L
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Recent 10 Games Header + Form */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[10.5px]">
                        <span className="font-semibold">
                          Last {ccGames.length} Games (Chess.com)
                        </span>
                        {ccGames.length > 0 && (
                          <span className="font-mono text-[10px] app-muted">
                            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{ccRecord.wins}W</span>{' '}
                            <span className="text-amber-600 dark:text-amber-400 font-semibold">{ccRecord.draws}D</span>{' '}
                            <span className="text-rose-600 dark:text-rose-400 font-semibold">{ccRecord.losses}L</span>
                          </span>
                        )}
                      </div>

                      {ccGames.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {ccRecord.form.map((f, i) => (
                            <span
                              key={i}
                              className={`w-5 h-5 rounded inline-flex items-center justify-center font-mono text-[9.5px] font-bold ${FORM_BADGE[f]}`}
                            >
                              {f}
                            </span>
                          ))}
                        </div>
                      )}

                      {ccGames.length === 0 ? (
                        <p className="text-[11px] app-muted text-center py-2">No recent games found.</p>
                      ) : (
                        <div className="space-y-1 max-h-56 overflow-y-auto thin-scroll pr-0.5">
                          {ccGames.map((g, idx) => {
                            const f = ccRecord.form[idx] ?? '?';
                            return (
                              <button
                                key={g.id}
                                type="button"
                                onClick={() => onLoadGame(g)}
                                className="w-full text-left px-2.5 py-2 rounded-lg app-card app-hover transition-colors flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0 flex items-center gap-2">
                                  <span
                                    className={`w-4 h-4 rounded shrink-0 inline-flex items-center justify-center font-mono text-[9px] font-bold ${FORM_BADGE[f]}`}
                                  >
                                    {f}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="text-[11px] font-semibold truncate">{g.title}</div>
                                    <div className="text-[10px] app-muted">
                                      {g.date} · {g.moveCount}m
                                    </div>
                                  </div>
                                </div>
                                <span className="inline-flex items-center gap-1 font-mono text-[10.5px] font-bold app-accent-text shrink-0">
                                  <Play className="w-2.5 h-2.5" />
                                  {g.result}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Lichess Separate Stats & Recent 10 Games */}
            {activeTab === 'lichess' && (
              <div className="space-y-2.5">
                {!hasLi ? (
                  <div className="text-center py-3 space-y-1.5">
                    <p className="text-[11px] app-muted">No Lichess username linked yet.</p>
                    <button
                      type="button"
                      onClick={onEditHandles}
                      className="text-[11px] font-semibold app-accent-text hover:underline"
                    >
                      Add Lichess username
                    </button>
                  </div>
                ) : liLoading ? (
                  <div className="py-5 flex items-center justify-center gap-2 text-xs app-muted">
                    <Loader2 className="w-4 h-4 animate-spin app-accent-text" />
                    Loading Lichess stats &amp; games…
                  </div>
                ) : liError ? (
                  <p className="text-[11px] text-rose-500 text-center py-3">{liError}</p>
                ) : (
                  <>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-mono app-muted">
                        @{player.lichessUsername}
                      </span>
                      {liBundle?.url && (
                        <a
                          href={liBundle.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 app-accent-text hover:underline"
                        >
                          Profile <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      )}
                    </div>

                    {liBundle && liBundle.perfs.length > 0 && (
                      <div className="grid grid-cols-2 gap-1.5">
                        {liBundle.perfs.map((p) => (
                          <div
                            key={p.label}
                            className="p-2 rounded-lg app-card"
                          >
                            <div className="flex items-center justify-between text-[10px]">
                              <span className="font-semibold app-muted">{p.label}</span>
                              <span className="font-mono app-muted">{p.games}g</span>
                            </div>
                            <div className="font-mono text-sm font-bold tabular-nums">
                              {p.rating}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Recent 10 Games Header + Form */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[10.5px]">
                        <span className="font-semibold">
                          Last {liBundle?.recentGames.length ?? 0} Games (Lichess)
                        </span>
                        {(liBundle?.recentGames.length ?? 0) > 0 && (
                          <span className="font-mono text-[10px] app-muted">
                            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{liRecord.wins}W</span>{' '}
                            <span className="text-amber-600 dark:text-amber-400 font-semibold">{liRecord.draws}D</span>{' '}
                            <span className="text-rose-600 dark:text-rose-400 font-semibold">{liRecord.losses}L</span>
                          </span>
                        )}
                      </div>

                      {(liBundle?.recentGames.length ?? 0) > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {liRecord.form.map((f, i) => (
                            <span
                              key={i}
                              className={`w-5 h-5 rounded inline-flex items-center justify-center font-mono text-[9.5px] font-bold ${FORM_BADGE[f]}`}
                            >
                              {f}
                            </span>
                          ))}
                        </div>
                      )}

                      {!liBundle || liBundle.recentGames.length === 0 ? (
                        <p className="text-[11px] app-muted text-center py-2">No recent games found.</p>
                      ) : (
                        <div className="space-y-1 max-h-56 overflow-y-auto thin-scroll pr-0.5">
                          {liBundle.recentGames.map((g, idx) => {
                            const f = liRecord.form[idx] ?? '?';
                            return (
                              <button
                                key={g.id}
                                type="button"
                                onClick={() => onLoadGame(g)}
                                className="w-full text-left px-2.5 py-2 rounded-lg app-card app-hover transition-colors flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0 flex items-center gap-2">
                                  <span
                                    className={`w-4 h-4 rounded shrink-0 inline-flex items-center justify-center font-mono text-[9px] font-bold ${FORM_BADGE[f]}`}
                                  >
                                    {f}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="text-[11px] font-semibold truncate">{g.title}</div>
                                    <div className="text-[10px] app-muted">
                                      {g.date} · {g.moveCount}m
                                    </div>
                                  </div>
                                </div>
                                <span className="inline-flex items-center gap-1 font-mono text-[10.5px] font-bold app-accent-text shrink-0">
                                  <Play className="w-2.5 h-2.5" />
                                  {g.result}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
