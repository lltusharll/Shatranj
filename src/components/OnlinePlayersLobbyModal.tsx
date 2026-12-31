import React, {useCallback, useEffect, useState} from 'react';
import {
  Users,
  Swords,
  Play,
  Plus,
  Copy,
  Check,
  X,
  Loader2,
  Wifi,
  Sliders,
  RefreshCw,
  Link2,
} from 'lucide-react';
import {User as FirebaseUser} from 'firebase/auth';
import {
  ActiveHumanPlayer,
  RoomTimeControl,
  fetchActiveHumans,
  recordUserPresence,
  createMultiplayerRoom,
  joinMultiplayerRoom,
  sendDirectChallenge,
  cancelDirectChallenge,
} from '../chess/firebaseSync';
import {buildAppUrl} from '../config/deployment';
import {checkBackendHealth, type BackendHealthResult} from '../chess/backendClient';

interface OnlinePlayersLobbyModalProps {
  open: boolean;
  currentUser: FirebaseUser | null;
  onOpenLogin: () => void;
  onEnterRoom: (roomId: string, side: 'w' | 'b', timeControl: RoomTimeControl) => void;
  onChallengeSent: (challengeId: string, toName: string) => void;
  pendingChallengeId: string | null;
  pendingChallengeLabel: string | null;
  onClearPendingChallenge: () => void;
  onClose: () => void;
  myDisplayName?: string;
  myRating?: number;
  myRd?: number;
  initialJoinCode?: string;
}

export const OnlinePlayersLobbyModal: React.FC<OnlinePlayersLobbyModalProps> = ({
  open,
  currentUser,
  onOpenLogin,
  onEnterRoom,
  onChallengeSent,
  pendingChallengeId,
  pendingChallengeLabel,
  onClearPendingChallenge,
  onClose,
  myDisplayName,
  myRating = 700,
  myRd = 350,
  initialJoinCode,
}) => {
  const [activeTab, setActiveTab] = useState<'create' | 'join' | 'players'>('create');
  const [players, setPlayers] = useState<ActiveHumanPlayer[]>([]);
  const [loadingPlayers, setLoadingPlayers] = useState(false);

  // Create room state (unified 0-180 min / 0-120s bounds)
  const [baseMinutes, setBaseMinutes] = useState(5);
  const [incrementSeconds, setIncrementSeconds] = useState(3);
  const [creatorSide, setCreatorSide] = useState<'w' | 'b' | 'random'>('random');
  const [createdRoomId, setCreatedRoomId] = useState<string | null>(null);
  const [createdRoomSide, setCreatedRoomSide] = useState<'w' | 'b'>('w');
  const [creatingRoom, setCreatingRoom] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Join room state
  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  // Challenging player state
  const [challengingPlayer, setChallengingPlayer] = useState<ActiveHumanPlayer | null>(null);
  const [sendingChallenge, setSendingChallenge] = useState(false);
  const [challengeError, setChallengeError] = useState<string | null>(null);
  const [backendHealth, setBackendHealth] = useState<BackendHealthResult | null>(null);

  useEffect(() => {
    if (open && initialJoinCode) {
      setActiveTab('join');
      setJoinCode(initialJoinCode.toUpperCase());
      setJoinError(null);
    }
  }, [open, initialJoinCode]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    void checkBackendHealth().then((health) => {
      if (active) setBackendHealth(health);
    });
    return () => {
      active = false;
    };
  }, [open]);

  const loadPlayersOnce = useCallback(async () => {
    if (!currentUser) {
      setPlayers([]);
      return;
    }
    setLoadingPlayers(true);
    try {
      await recordUserPresence(currentUser, 'online', {
        displayName: myDisplayName || currentUser.displayName || 'Player',
        rating: myRating,
        rd: myRd,
      });
      const list = await fetchActiveHumans(currentUser.uid);
      setPlayers(list);
    } finally {
      setLoadingPlayers(false);
    }
  }, [currentUser, myDisplayName, myRating, myRd]);

  // Quota-saving: fetch active humans once ONLY when the user selects the Active tab
  useEffect(() => {
    if (!open || !currentUser || activeTab !== 'players') return;
    void loadPlayersOnce();
  }, [open, currentUser, activeTab, loadPlayersOnce]);

  if (!open) return null;

  const currentTc: RoomTimeControl = {
    baseMinutes: Math.max(0, Math.min(180, Math.round(baseMinutes))),
    incrementSeconds: Math.max(0, Math.min(120, Math.round(incrementSeconds))),
    label: `${Math.max(0, Math.round(baseMinutes))} | ${Math.max(0, Math.round(incrementSeconds))}`,
  };

  const handleCreateRoom = async () => {
    if (!currentUser) {
      onOpenLogin();
      return;
    }
    setCreatingRoom(true);
    setCreateError(null);
    try {
      const {roomId, side} = await createMultiplayerRoom({
        creator: currentUser,
        creatorDisplayName: myDisplayName || currentUser.displayName || 'Player',
        creatorRating: myRating,
        creatorRd: myRd,
        timeControl: currentTc,
        creatorSide,
      });
      setCreatedRoomId(roomId);
      setCreatedRoomSide(side);
    } catch (err: any) {
      console.error(err);
      setCreateError(err?.message || 'Could not create room. Check your connection.');
    } finally {
      setCreatingRoom(false);
    }
  };

  const handleJoinRoom = async () => {
    if (!currentUser) {
      onOpenLogin();
      return;
    }
    const clean = joinCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{4,16}$/.test(clean)) {
      setJoinError('Please enter a valid room code (letters & numbers).');
      return;
    }
    setJoining(true);
    setJoinError(null);
    try {
      const res = await joinMultiplayerRoom(clean, currentUser, {
        displayName: myDisplayName || currentUser.displayName || 'Player',
        rating: myRating,
        rd: myRd,
      });
      if (res) {
        onEnterRoom(clean, res.side, res.timeControl);
        onClose();
      } else {
        setJoinError('Room not found, full, or game already finished.');
      }
    } catch (err: any) {
      setJoinError(err?.message || 'Could not join room.');
    } finally {
      setJoining(false);
    }
  };

  const handleSendChallenge = async (p: ActiveHumanPlayer) => {
    if (!currentUser) {
      onOpenLogin();
      return;
    }
    setSendingChallenge(true);
    setChallengeError(null);
    try {
      const challengeId = await sendDirectChallenge(currentUser, p, currentTc, {
        displayName: myDisplayName || currentUser.displayName || 'Player',
        rating: myRating,
        rd: myRd,
      });
      onChallengeSent(challengeId, p.displayName);
      setChallengingPlayer(null);
    } catch (err: any) {
      console.error(err);
      setChallengeError(err?.message || 'Failed to send challenge.');
    } finally {
      setSendingChallenge(false);
    }
  };

  const handleCancelPendingChallenge = async () => {
    if (!pendingChallengeId) return;
    try {
      await cancelDirectChallenge(pendingChallengeId);
    } catch {
      // ignore
    }
    onClearPendingChallenge();
  };

  const buildInviteLink = (roomId: string) => {
    return buildAppUrl({room: roomId});
  };

  const handleCopyCode = () => {
    if (!createdRoomId) return;
    navigator.clipboard?.writeText(createdRoomId).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleCopyInviteLink = () => {
    if (!createdRoomId) return;
    navigator.clipboard?.writeText(buildInviteLink(createdRoomId)).catch(() => {});
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const renderTcControls = () => (
    <div className="p-3.5 rounded-2xl app-card space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold flex items-center gap-1.5">
          <Sliders className="w-3.5 h-3.5" style={{color: 'var(--app-primary)'}} />
          <span>Custom Time Control</span>
        </span>
        <span className="font-mono text-xs font-bold app-accent-text">
          {baseMinutes === 0 && incrementSeconds === 0
            ? 'Unlimited'
            : `${baseMinutes}m + ${incrementSeconds}s`}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="space-y-1.5">
          <span className="text-[11px] app-muted block">Minutes (0–180)</span>
          <input
            type="number"
            min={0}
            max={180}
            value={baseMinutes}
            onChange={(e) => setBaseMinutes(Math.max(0, Math.min(180, Number(e.target.value) || 0)))}
            className="w-full min-h-[34px] px-2.5 rounded-xl app-input font-mono text-xs"
          />
          <input
            type="range"
            min={0}
            max={60}
            value={Math.min(60, baseMinutes)}
            onChange={(e) => setBaseMinutes(Number(e.target.value))}
            className="w-full app-range"
          />
        </label>
        <label className="space-y-1.5">
          <span className="text-[11px] app-muted block">Increment sec (0–120)</span>
          <input
            type="number"
            min={0}
            max={120}
            value={incrementSeconds}
            onChange={(e) => setIncrementSeconds(Math.max(0, Math.min(120, Number(e.target.value) || 0)))}
            className="w-full min-h-[34px] px-2.5 rounded-xl app-input font-mono text-xs"
          />
          <input
            type="range"
            min={0}
            max={60}
            value={Math.min(60, incrementSeconds)}
            onChange={(e) => setIncrementSeconds(Number(e.target.value))}
            className="w-full app-range"
          />
        </label>
      </div>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center p-3 sm:p-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-black/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-3xl app-modal flex flex-col max-h-[90dvh] overflow-hidden"
      >
        {/* Header */}
        <header className="px-5 py-4 border-b app-border-subtle flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl app-accent-soft flex items-center justify-center" style={{color: 'var(--app-primary)'}}>
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold">Play a Friend Online</h2>
              <p className="text-xs app-muted">
                Rated Glicko-2 · Fair play (hints disabled)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg app-muted app-hover"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* Sub-tabs */}
        <div className="px-5 pt-3 border-b app-border-subtle flex gap-4 shrink-0">
          {[
            {id: 'create', label: 'Create Room', icon: <Plus className="w-3.5 h-3.5" />},
            {id: 'join', label: 'Join Code', icon: <Swords className="w-3.5 h-3.5" />},
            {id: 'players', label: 'Find Player', icon: <Users className="w-3.5 h-3.5" />},
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id as 'create' | 'join' | 'players');
                setCreatedRoomId(null);
                setJoinError(null);
                setCreateError(null);
              }}
              className="pb-2.5 px-1 text-xs font-semibold inline-flex items-center gap-1.5 border-b-2 transition-colors"
              style={
                activeTab === tab.id
                  ? {borderColor: 'var(--app-primary)', color: 'var(--app-text)'}
                  : {borderColor: 'transparent', color: 'var(--app-muted)'}
              }
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {/* Pending outgoing challenge strip */}
        {pendingChallengeId && (
          <div className="mx-5 mt-3 px-3.5 py-2.5 rounded-2xl app-accent-soft flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-2 font-medium truncate">
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" style={{color: 'var(--app-primary)'}} />
              <span className="truncate">
                Waiting for {pendingChallengeLabel || 'opponent'}… (you can close this modal)
              </span>
            </span>
            <button
              type="button"
              onClick={handleCancelPendingChallenge}
              className="text-[11px] font-semibold text-rose-500 hover:underline shrink-0"
            >
              Cancel
            </button>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto thin-scroll p-5 space-y-4">
          {backendHealth && backendHealth.state !== 'normal' && (
            <div className="px-3.5 py-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-200">
              {backendHealth.message}
            </div>
          )}
          {!currentUser ? (
            <div className="py-10 text-center space-y-3.5">
              <div className="w-12 h-12 rounded-2xl app-accent-soft mx-auto flex items-center justify-center" style={{color: 'var(--app-primary)'}}>
                <Wifi className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="font-display text-sm font-bold">Google Sign-In Required</h3>
                <p className="text-xs app-muted max-w-xs mx-auto">
                  Sign in with Google to create rooms, invite friends with a link, and update your Glicko-2 rating.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenLogin}
                className="min-h-[40px] px-5 rounded-xl app-primary-btn text-xs font-semibold inline-flex items-center gap-2 shadow-md"
              >
                <span>Sign in with Google</span>
              </button>
            </div>
          ) : activeTab === 'create' ? (
            <div className="space-y-4">
              {createdRoomId ? (
                <div className="p-5 rounded-2xl app-accent-soft text-center space-y-3.5">
                  <div className="space-y-1">
                    <span className="text-xs font-semibold">
                      Room ready — share the code or invite link:
                    </span>
                    <div className="font-mono text-3xl font-extrabold tracking-widest app-accent-text py-1">
                      {createdRoomId}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      className="min-h-[36px] px-3.5 rounded-xl app-card text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      {copiedCode ? <Check className="w-3.5 h-3.5" style={{color: 'var(--app-primary)'}} /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyInviteLink}
                      className="min-h-[36px] px-3.5 rounded-xl app-card text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      {copiedLink ? <Check className="w-3.5 h-3.5" style={{color: 'var(--app-primary)'}} /> : <Link2 className="w-3.5 h-3.5" />}
                      <span>{copiedLink ? 'Link copied' : 'Copy Invite Link'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onEnterRoom(createdRoomId, createdRoomSide, currentTc);
                        onClose();
                      }}
                      className="min-h-[36px] px-4 rounded-xl app-primary-btn text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Enter Board</span>
                    </button>
                  </div>

                  <p className="text-[11px] app-muted">
                    The board stays locked until your opponent joins, so nobody can move early.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {renderTcControls()}

                  <div className="space-y-1.5">
                    <span className="text-xs font-semibold app-muted">Play as</span>
                    <div className="grid grid-cols-3 gap-2">
                      {(['w', 'random', 'b'] as const).map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setCreatorSide(s)}
                          className={`min-h-[38px] rounded-xl text-xs font-semibold transition-colors ${
                            creatorSide === s ? 'app-primary-btn' : 'app-card hover:opacity-85'
                          }`}
                        >
                          {s === 'w' ? 'White' : s === 'b' ? 'Black' : 'Random'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {createError && (
                    <p className="text-xs text-rose-500 text-center font-medium">{createError}</p>
                  )}

                  <button
                    type="button"
                    onClick={handleCreateRoom}
                    disabled={creatingRoom}
                    className="w-full min-h-[44px] rounded-2xl app-primary-btn text-xs font-semibold inline-flex items-center justify-center gap-2 shadow-md transition-colors disabled:opacity-50"
                  >
                    {creatingRoom ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Plus className="w-4 h-4" />
                    )}
                    <span>Create Room &amp; Invite Link</span>
                  </button>
                </div>
              )}
            </div>
          ) : activeTab === 'join' ? (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <span className="text-xs font-semibold app-muted">
                  Enter Room Code
                </span>
                <input
                  type="text"
                  maxLength={16}
                  value={joinCode}
                  onChange={(e) => {
                    setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
                    if (joinError) setJoinError(null);
                  }}
                  placeholder="e.g. E7K9P2"
                  className="w-full min-h-[44px] px-3.5 text-center font-mono font-bold tracking-widest text-lg rounded-2xl app-input uppercase"
                />
              </div>

              {joinError && (
                <p className="text-xs text-rose-500 text-center font-medium">{joinError}</p>
              )}

              <button
                type="button"
                onClick={handleJoinRoom}
                disabled={joining || joinCode.trim().length < 4}
                className="w-full min-h-[44px] rounded-2xl app-primary-btn text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 shadow-md"
              >
                {joining ? <Loader2 className="w-4 h-4 animate-spin" /> : <Swords className="w-4 h-4" />}
                <span>Join &amp; Play Match</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] app-muted">
                  Checked on demand to save database quota.
                </span>
                <button
                  type="button"
                  onClick={() => void loadPlayersOnce()}
                  disabled={loadingPlayers}
                  className="min-h-[30px] px-2.5 rounded-lg app-card text-[11px] font-semibold inline-flex items-center gap-1 hover:opacity-85 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${loadingPlayers ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>

              {challengingPlayer && (
                <div className="p-3.5 rounded-2xl app-accent-soft space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold">
                      Challenge {challengingPlayer.displayName}
                    </span>
                    <button
                      type="button"
                      onClick={() => setChallengingPlayer(null)}
                      className="text-xs app-muted hover:opacity-100"
                    >
                      Cancel
                    </button>
                  </div>

                  {renderTcControls()}

                  {challengeError && (
                    <p className="text-xs text-rose-500 font-medium">{challengeError}</p>
                  )}

                  <button
                    type="button"
                    onClick={() => handleSendChallenge(challengingPlayer)}
                    disabled={sendingChallenge}
                    className="w-full min-h-[36px] rounded-xl app-primary-btn text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    {sendingChallenge ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Swords className="w-3.5 h-3.5" />
                    )}
                    <span>Send Challenge ({currentTc.label})</span>
                  </button>
                </div>
              )}

              {loadingPlayers ? (
                <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs app-muted">
                  <Loader2 className="w-5 h-5 animate-spin" style={{color: 'var(--app-primary)'}} />
                  <span>Checking recent players…</span>
                </div>
              ) : players.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <div className="text-xs app-muted">
                    No other players checked in recently.
                  </div>
                  <p className="text-[11px] app-muted max-w-xs mx-auto">
                    Use <b>Create Room</b> to generate a shareable link you can send directly to a friend.
                  </p>
                </div>
              ) : (
                <div className="divide-y app-border-subtle">
                  {players.map((p) => (
                    <div key={p.uid} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="relative">
                          {p.photoURL ? (
                            <img
                              src={p.photoURL}
                              alt={p.displayName}
                              className="w-9 h-9 rounded-xl object-cover border app-border"
                            />
                          ) : (
                            <div
                              className="w-9 h-9 rounded-xl app-accent-soft font-bold text-xs flex items-center justify-center"
                              style={{color: 'var(--app-primary)'}}
                            >
                              {p.displayName[0]?.toUpperCase() || 'P'}
                            </div>
                          )}
                          <span
                            className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2"
                            style={{
                              backgroundColor: p.status === 'in-game' ? '#f59e0b' : 'var(--app-primary)',
                              borderColor: 'var(--app-drawer-bg)',
                            }}
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate flex items-center gap-1.5">
                            <span className="truncate">{p.displayName}</span>
                            <span className="text-[10px] font-mono opacity-60 tabular-nums">
                              {p.rating}
                              {p.rd > 110 ? '?' : ''}
                            </span>
                          </div>
                          <div className="text-[11px] app-muted">
                            {p.status === 'in-game' ? 'In a game' : 'Recently active'}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setChallengingPlayer(p);
                          setChallengeError(null);
                        }}
                        className="min-h-[32px] px-3 rounded-xl app-accent-soft hover:opacity-90 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-opacity"
                        style={{color: 'var(--app-primary)'}}
                      >
                        <Swords className="w-3.5 h-3.5" />
                        <span>Challenge</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
