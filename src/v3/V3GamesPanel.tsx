import React, {useCallback, useEffect, useState} from 'react';
import {ChevronRight, Loader2, Radio, RefreshCw} from 'lucide-react';
import {FollowedPlayer, LiveBoardGame, LiveBroadcastTournament, SavedGame} from '../chess/types';
import {fetchBroadcastRoundGames, fetchFideTournaments} from '../chess/liveTournaments';
import {FollowingFeedPanel} from '../components/FollowingFeedPanel';
import {V3TopPlayersPanel} from './V3TopPlayersPanel';

export type V3FeedTab = 'top25' | 'following' | 'live';

interface V3GamesPanelProps {
  isOnline: boolean;
  followedPlayers: FollowedPlayer[];
  onToggleFollow: (player: FollowedPlayer) => void;
  onUpdatePlayerHandles: (playerId: string, cc?: string, li?: string) => void;
  onLoadGame: (game: SavedGame) => void;
  onOpenFindPlayer: () => void;
  onOpenPlayerProfile: (player: FollowedPlayer) => void;
  onEnableOnlineMode?: () => void;
  showLiveTournaments?: boolean;
  onEnableLiveTournaments?: () => void;
  initialTab?: V3FeedTab;
}

function broadcastGameToSaved(b: LiveBoardGame, eventName: string): SavedGame {
  return {
    id: `fide-live-${b.id}`,
    title: `${b.white} vs ${b.black}`,
    white: `${b.whiteTitle ? `${b.whiteTitle} ` : ''}${b.white}${b.whiteRating ? ` (${b.whiteRating})` : ''}`,
    black: `${b.blackTitle ? `${b.blackTitle} ` : ''}${b.black}${b.blackRating ? ` (${b.blackRating})` : ''}`,
    result: b.result || '*',
    resultReason: eventName,
    date: new Date().toISOString().slice(0, 10),
    pgn: b.pgn,
    moveCount: b.moveCount,
    source: 'lichess',
    openingName: b.openingName,
  };
}

/**
 * Unified Feed & Games hub styled with Shatranj v3 Saga Sage & Glass tokens.
 * Shows Top 25 rankings, Following feed, and official FIDE-only tournaments
 * where selecting any game immediately loads it onto the board.
 */
export const V3GamesPanel: React.FC<V3GamesPanelProps> = ({
  isOnline,
  followedPlayers,
  onToggleFollow,
  onUpdatePlayerHandles,
  onLoadGame,
  onOpenFindPlayer,
  onOpenPlayerProfile,
  onEnableOnlineMode,
  showLiveTournaments = true,
  onEnableLiveTournaments,
  initialTab = 'top25',
}) => {
  const [subTab, setSubTab] = useState<V3FeedTab>(initialTab);
  const [broadcasts, setBroadcasts] = useState<LiveBroadcastTournament[]>([]);
  const [selectedTourId, setSelectedTourId] = useState<string | null>(null);
  const [roundGames, setRoundGames] = useState<LiveBoardGame[]>([]);
  const [loadingLive, setLoadingLive] = useState(false);
  const [loadingRound, setLoadingRound] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);

  useEffect(() => {
    setSubTab(initialTab);
  }, [initialTab]);

  const loadGamesForTour = useCallback(async (tour: LiveBroadcastTournament) => {
    const roundId = tour.rounds.find((r) => r.ongoing)?.id ?? tour.defaultRoundId ?? tour.rounds[0]?.id;
    if (!roundId) {
      setRoundGames([]);
      return;
    }
    setLoadingRound(true);
    setLiveError(null);
    try {
      const games = await fetchBroadcastRoundGames(roundId);
      setRoundGames(games.slice(0, 24));
    } catch {
      setRoundGames([]);
      setLiveError('Could not load FIDE games for this round.');
    } finally {
      setLoadingRound(false);
    }
  }, []);

  const loadFideList = useCallback(async () => {
    if (!isOnline) return;
    setLoadingLive(true);
    setLiveError(null);
    try {
      const fideTours = await fetchFideTournaments();
      setBroadcasts(fideTours);
      if (fideTours[0]) {
        setSelectedTourId(fideTours[0].id);
        await loadGamesForTour(fideTours[0]);
      } else {
        setSelectedTourId(null);
        setRoundGames([]);
      }
    } catch {
      setLiveError('Unable to reach FIDE broadcasts right now. Try refreshing in a moment.');
    } finally {
      setLoadingLive(false);
    }
  }, [isOnline, loadGamesForTour]);

  useEffect(() => {
    if (subTab !== 'live' || !isOnline || !showLiveTournaments || broadcasts.length > 0) return;
    void loadFideList();
  }, [subTab, isOnline, showLiveTournaments, broadcasts.length, loadFideList]);

  const handleSelectBroadcast = (t: LiveBroadcastTournament) => {
    setSelectedTourId(t.id);
    void loadGamesForTour(t);
  };

  const selectedTour = broadcasts.find((t) => t.id === selectedTourId);
  const selectedRound = selectedTour?.rounds[0];

  return (
    <div className="space-y-4">
      <div className="inline-flex items-center gap-1 p-1 rounded-2xl v3-surface-subtle w-full sm:w-auto">
        {(
          [
            {id: 'top25', label: 'Top 25'},
            {
              id: 'following',
              label: followedPlayers.length > 0 ? `Following (${followedPlayers.length})` : 'Following',
            },
            {id: 'live', label: 'Live FIDE'},
          ] as const
        ).map((t) => {
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className="flex-1 sm:flex-initial min-h-[36px] px-4 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors"
              style={
                active
                  ? {backgroundColor: 'var(--v3-primary)', color: 'var(--v3-primary-ink)'}
                  : {color: 'var(--v3-muted)'}
              }
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {subTab === 'top25' && (
        <V3TopPlayersPanel
          followedPlayers={followedPlayers}
          onToggleFollow={onToggleFollow}
          isOnline={isOnline}
          onOpenPlayerProfile={onOpenPlayerProfile}
        />
      )}

      {subTab === 'following' && (
        <FollowingFeedPanel
          isOnline={isOnline}
          followedPlayers={followedPlayers}
          onToggleFollow={onToggleFollow}
          onUpdatePlayerHandles={onUpdatePlayerHandles}
          onWatchLiveBoard={onLoadGame}
          onLoadGame={onLoadGame}
          onOpenFindPlayer={onOpenFindPlayer}
          onOpenPlayerProfile={onOpenPlayerProfile}
        />
      )}

      {subTab === 'live' && (
        <div className="space-y-3">
          {!showLiveTournaments ? (
            <div className="py-10 px-4 text-center space-y-3 rounded-2xl v3-surface-subtle">
              <p className="text-xs" style={{color: 'var(--v3-muted)'}}>
                FIDE live broadcasts are turned off in Settings.
              </p>
              {onEnableLiveTournaments && (
                <button
                  type="button"
                  onClick={onEnableLiveTournaments}
                  className="min-h-[36px] px-4 rounded-xl text-xs font-semibold v3-primary-btn"
                >
                  Enable FIDE broadcasts
                </button>
              )}
            </div>
          ) : !isOnline ? (
            <div className="py-10 px-4 text-center space-y-3 rounded-2xl v3-surface-subtle">
              <p className="text-xs" style={{color: 'var(--v3-muted)'}}>
                Offline mode is active. Switch to Online mode to load live FIDE tournament boards.
              </p>
              {onEnableOnlineMode && (
                <button
                  type="button"
                  onClick={onEnableOnlineMode}
                  className="min-h-[36px] px-4 rounded-xl text-xs font-semibold v3-primary-btn"
                >
                  Switch to Online mode
                </button>
              )}
            </div>
          ) : loadingLive ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs" style={{color: 'var(--v3-muted)'}}>
              <Loader2 className="w-4 h-4 animate-spin" style={{color: 'var(--v3-primary)'}} />
              <span>Loading FIDE tournaments…</span>
            </div>
          ) : liveError && broadcasts.length === 0 ? (
            <div className="py-8 px-4 text-center space-y-2.5 rounded-2xl v3-surface-subtle">
              <p className="text-xs text-rose-500">{liveError}</p>
              <button
                type="button"
                onClick={() => void loadFideList()}
                className="min-h-[34px] px-3 rounded-xl text-xs font-semibold v3-secondary-btn inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            </div>
          ) : broadcasts.length === 0 ? (
            <div className="py-10 text-center text-xs rounded-2xl v3-surface-subtle" style={{color: 'var(--v3-muted)'}}>
              No FIDE tournament broadcasts available right now.
            </div>
          ) : (
            <>
              <div className="flex items-center gap-1.5">
                <div className="flex gap-1.5 overflow-x-auto thin-scroll pb-1 flex-1 min-w-0">
                  {broadcasts.map((t) => {
                    const active = t.id === selectedTourId;
                    const isLiveTour = t.rounds.some((r) => r.ongoing);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => handleSelectBroadcast(t)}
                        className="min-h-[34px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors"
                        style={
                          active
                            ? {backgroundColor: 'var(--v3-primary)', color: 'var(--v3-primary-ink)'}
                            : {backgroundColor: 'var(--v3-surface-subtle)', color: 'var(--v3-muted)'}
                        }
                      >
                        {isLiveTour && <Radio className="w-3 h-3 text-rose-500 shrink-0" />}
                        <span>{t.name}</span>
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => void loadFideList()}
                  title="Refresh FIDE tournaments"
                  aria-label="Refresh FIDE tournaments"
                  className="min-h-[34px] min-w-[34px] rounded-xl v3-surface-subtle inline-flex items-center justify-center shrink-0 mb-1"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>

              {selectedTour && (
                <div className="flex items-center justify-between gap-2 text-[11px] px-1" style={{color: 'var(--v3-muted)'}}>
                  <span className="truncate">
                    {selectedTour.location ? `${selectedTour.location} · ` : ''}
                    {selectedRound?.name || 'Tournament boards'}
                  </span>
                  <span className="shrink-0 font-semibold" style={{color: selectedRound?.ongoing ? '#ef4444' : 'var(--v3-primary)'}}>
                    {selectedRound?.ongoing
                      ? 'Live now'
                      : selectedRound?.finished
                      ? 'Played round'
                      : selectedRound?.startsAt
                      ? `Starts ${new Date(selectedRound.startsAt).toLocaleDateString()}`
                      : 'Scheduled'}
                  </span>
                </div>
              )}

              {loadingRound ? (
                <div className="py-8 flex items-center justify-center gap-2 text-xs" style={{color: 'var(--v3-muted)'}}>
                  <Loader2 className="w-4 h-4 animate-spin" style={{color: 'var(--v3-primary)'}} />
                  <span>Loading games…</span>
                </div>
              ) : roundGames.length === 0 ? (
                <div className="py-8 px-4 text-center text-xs rounded-2xl v3-surface-subtle space-y-1.5" style={{color: 'var(--v3-muted)'}}>
                  <p>
                    {selectedRound?.startsAt && selectedRound.startsAt > Date.now()
                      ? `This FIDE round starts on ${new Date(selectedRound.startsAt).toLocaleString()}.`
                      : 'No games published for this round yet.'}
                  </p>
                  <p className="text-[11px] opacity-75">
                    Pick another FIDE tournament above to view active or recent boards.
                  </p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {roundGames.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() =>
                        onLoadGame(broadcastGameToSaved(b, selectedTour?.name || 'FIDE Tournament'))
                      }
                      className="w-full p-3 rounded-2xl v3-surface-subtle flex items-center justify-between gap-2 text-left hover:opacity-95 transition-opacity"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="text-[13px] font-semibold truncate flex items-center gap-1.5">
                          {b.isLive && <Radio className="w-3 h-3 text-rose-500 shrink-0" />}
                          <span className="truncate">
                            {b.whiteTitle ? `${b.whiteTitle} ` : ''}
                            {b.white}
                          </span>
                          <span className="opacity-40 font-normal">vs</span>
                          <span className="truncate">
                            {b.blackTitle ? `${b.blackTitle} ` : ''}
                            {b.black}
                          </span>
                        </div>
                        <div className="text-[11px] tabular-nums truncate" style={{color: 'var(--v3-muted)'}}>
                          {b.whiteRating ?? '—'} / {b.blackRating ?? '—'} · {b.moveCount} moves ·{' '}
                          {b.result === '*' ? 'In play' : b.result}
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 opacity-50 shrink-0" />
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
