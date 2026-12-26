import React, {useEffect, useState} from 'react';
import {
  Users,
  Swords,
  Clock,
  Play,
  Plus,
  Copy,
  Check,
  X,
  Loader2,
  Sparkles,
  Shield,
  Wifi,
  Sliders,
} from 'lucide-react';
import {User as FirebaseUser} from 'firebase/auth';
import {
  ActiveHumanPlayer,
  subscribeToActiveHumans,
  createMultiplayerRoom,
  joinMultiplayerRoom,
  sendDirectChallenge,
} from '../chess/firebaseSync';

interface OnlinePlayersLobbyModalProps {
  open: boolean;
  currentUser: FirebaseUser | null;
  onOpenLogin: () => void;
  onEnterRoom: (roomId: string, side: 'w' | 'b', timeControl: any) => void;
  onClose: () => void;
  myRating?: number;
}

export const OnlinePlayersLobbyModal: React.FC<OnlinePlayersLobbyModalProps> = ({
  open,
  currentUser,
  onOpenLogin,
  onEnterRoom,
  onClose,
  myRating = 1200,
}) => {
  const [activeTab, setActiveTab] = useState<'players' | 'create' | 'join'>('players');
  const [players, setPlayers] = useState<ActiveHumanPlayer[]>([]);
  const [loadingPlayers, setLoadingPlayers] = useState(true);

  // Create room state
  const [baseMinutes, setBaseMinutes] = useState(5);
  const [incrementSeconds, setIncrementSeconds] = useState(3);
  const [creatorSide, setCreatorSide] = useState<'w' | 'b' | 'random'>('random');
  const [createdRoomId, setCreatedRoomId] = useState<string | null>(null);
  const [creatingRoom, setCreatingRoom] = useState(false);
  const [copied, setCopied] = useState(false);

  // Join room state
  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  // Challenging player state
  const [challengingPlayer, setChallengingPlayer] = useState<ActiveHumanPlayer | null>(null);
  const [sendingChallenge, setSendingChallenge] = useState(false);
  const [challengeSentSuccess, setChallengeSentSuccess] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (!currentUser) {
      setPlayers([]);
      setLoadingPlayers(false);
      return;
    }
    setLoadingPlayers(true);
    const unsub = subscribeToActiveHumans(currentUser.uid, (list) => {
      setPlayers(list);
      setLoadingPlayers(false);
    });
    return () => unsub();
  }, [open, currentUser]);

  if (!open) return null;

  const handleCreateRoom = async () => {
    if (!currentUser) {
      onOpenLogin();
      return;
    }
    setCreatingRoom(true);
    try {
      const tc = {
        baseMinutes,
        incrementSeconds,
        label: `${baseMinutes} | ${incrementSeconds}`,
      };
      const roomId = await createMultiplayerRoom({
        creator: currentUser,
        timeControl: tc,
        creatorSide,
      });
      setCreatedRoomId(roomId);
    } catch (err) {
      console.error(err);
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
    if (clean.length < 4) {
      setJoinError('Please enter a valid 6-character room code.');
      return;
    }
    setJoining(true);
    setJoinError(null);
    try {
      const ok = await joinMultiplayerRoom(clean, currentUser);
      if (ok) {
        onEnterRoom(clean, 'b', {baseMinutes: 5, incrementSeconds: 3, label: '5 | 3'});
        onClose();
      } else {
        setJoinError('Room not found or game already finished.');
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
    try {
      const tc = {
        baseMinutes,
        incrementSeconds,
        label: `${baseMinutes} | ${incrementSeconds}`,
      };
      await sendDirectChallenge(currentUser, p, tc, myRating);
      setChallengeSentSuccess(true);
      setTimeout(() => {
        setChallengeSentSuccess(false);
        setChallengingPlayer(null);
      }, 2500);
    } catch (err) {
      console.error(err);
    } finally {
      setSendingChallenge(false);
    }
  };

  const handleCopyCode = () => {
    if (!createdRoomId) return;
    navigator.clipboard.writeText(createdRoomId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#111722] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[90dvh] overflow-hidden"
      >
        {/* Header */}
        <header className="px-5 py-4 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold">Online Human Multiplayer</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Play live chess against other humans</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* 3 Sub-tabs */}
        <div className="px-5 pt-3 border-b border-slate-100 dark:border-slate-800/80 flex gap-2 shrink-0">
          {[
            {id: 'players', label: `Active Humans (${players.length})`, icon: <Users className="w-3.5 h-3.5" />},
            {id: 'create', label: 'Create Room', icon: <Plus className="w-3.5 h-3.5" />},
            {id: 'join', label: 'Join Room', icon: <Swords className="w-3.5 h-3.5" />},
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id as any);
                setCreatedRoomId(null);
                setJoinError(null);
              }}
              className={`pb-2.5 px-1 text-xs font-semibold inline-flex items-center gap-1.5 border-b-2 transition-colors ${
                activeTab === tab.id
                  ? 'border-emerald-500 text-slate-900 dark:text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {/* Body content */}
        <div className="flex-1 overflow-y-auto thin-scroll p-5 space-y-4">
          {!currentUser ? (
            <div className="py-10 text-center space-y-3.5">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 mx-auto flex items-center justify-center">
                <Wifi className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="font-display text-sm font-bold">Google Sign-In Required</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                  Sign in with Google to view active human players, challenge friends, and sync real-time multiplayer moves.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenLogin}
                className="min-h-[40px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-2 shadow-md"
              >
                <span>Sign in with Google</span>
              </button>
            </div>
          ) : activeTab === 'players' ? (
            <div className="space-y-3">
              {challengingPlayer && (
                <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                      Challenge {challengingPlayer.displayName}
                    </span>
                    <button
                      type="button"
                      onClick={() => setChallengingPlayer(null)}
                      className="text-xs text-slate-400 hover:text-slate-700 dark:hover:text-white"
                    >
                      Cancel
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-[11px] text-slate-500 block">Base Time: {baseMinutes}m</span>
                      <input
                        type="range"
                        min={1}
                        max={30}
                        value={baseMinutes}
                        onChange={(e) => setBaseMinutes(Number(e.target.value))}
                        className="w-full accent-emerald-500"
                      />
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-500 block">Increment: +{incrementSeconds}s</span>
                      <input
                        type="range"
                        min={0}
                        max={20}
                        value={incrementSeconds}
                        onChange={(e) => setIncrementSeconds(Number(e.target.value))}
                        className="w-full accent-emerald-500"
                      />
                    </div>
                  </div>

                  {challengeSentSuccess ? (
                    <div className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
                      <Check className="w-4 h-4" />
                      <span>Challenge sent! Waiting for response…</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleSendChallenge(challengingPlayer)}
                      disabled={sendingChallenge}
                      className="w-full min-h-[36px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      {sendingChallenge ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Swords className="w-3.5 h-3.5" />
                      )}
                      <span>Send Challenge ({baseMinutes} | {incrementSeconds})</span>
                    </button>
                  )}
                </div>
              )}

              {loadingPlayers ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
                  <Loader2 className="w-5 h-5 animate-spin text-emerald-500" />
                  <span>Looking for active human players…</span>
                </div>
              ) : players.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    No other human players are currently active online right now.
                  </div>
                  <p className="text-[11px] text-slate-400 max-w-xs mx-auto">
                    You can click <b>Create Room</b> above and share the room code with a friend on any phone or PC to play immediately!
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {players.map((p) => (
                    <div key={p.uid} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="relative">
                          {p.photoURL ? (
                            <img
                              src={p.photoURL}
                              alt={p.displayName}
                              className="w-9 h-9 rounded-xl object-cover border border-slate-200 dark:border-slate-700"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 font-bold text-xs flex items-center justify-center">
                              {p.displayName[0]?.toUpperCase() || 'P'}
                            </div>
                          )}
                          <span
                            className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-white dark:border-[#111722] ${
                              p.status === 'in-game' ? 'bg-amber-500' : 'bg-emerald-500'
                            }`}
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate flex items-center gap-1.5">
                            <span className="truncate">{p.displayName}</span>
                            <span className="text-[10px] font-mono opacity-60 tabular-nums">
                              {p.rating || 1200}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 flex items-center gap-1">
                            <span>{p.status === 'in-game' ? 'In a game' : 'Active now'}</span>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setChallengingPlayer(p)}
                        className="min-h-[32px] px-3 rounded-xl border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors"
                      >
                        <Swords className="w-3.5 h-3.5" />
                        <span>Challenge</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : activeTab === 'create' ? (
            <div className="space-y-4">
              {createdRoomId ? (
                <div className="p-5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-center space-y-3.5">
                  <div className="space-y-1">
                    <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                      Room Created! Share this code with your opponent:
                    </span>
                    <div className="font-mono text-3xl font-extrabold tracking-widest text-emerald-600 dark:text-emerald-400 py-1">
                      {createdRoomId}
                    </div>
                  </div>

                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      className="min-h-[36px] px-4 rounded-xl bg-white dark:bg-slate-900 border border-emerald-500/40 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      {copied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                      <span>{copied ? 'Copied code!' : 'Copy Code'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onEnterRoom(createdRoomId, creatorSide === 'b' ? 'b' : 'w', {
                          baseMinutes,
                          incrementSeconds,
                          label: `${baseMinutes} | ${incrementSeconds}`,
                        });
                        onClose();
                      }}
                      className="min-h-[36px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Play className="w-4 h-4" />
                      <span>Enter Board</span>
                    </button>
                  </div>

                  <p className="text-[11px] text-slate-500">
                    Waiting for opponent to join. You can enter the board now—the match begins as soon as they connect.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Custom Time Control Controls */}
                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                        <Sliders className="w-3.5 h-3.5 text-emerald-500" />
                        <span>Custom Time Control</span>
                      </span>
                      <span className="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400">
                        {baseMinutes}m + {incrementSeconds}s
                      </span>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span>Base time: {baseMinutes} min</span>
                        <span className="text-[10px]">1 – 60 min</span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={60}
                        value={baseMinutes}
                        onChange={(e) => setBaseMinutes(Number(e.target.value))}
                        className="w-full accent-emerald-500"
                      />
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span>Increment: +{incrementSeconds} sec</span>
                        <span className="text-[10px]">0 – 60 sec</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={60}
                        value={incrementSeconds}
                        onChange={(e) => setIncrementSeconds(Number(e.target.value))}
                        className="w-full accent-emerald-500"
                      />
                    </div>
                  </div>

                  {/* Play as Color */}
                  <div className="space-y-1.5">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Play as</span>
                    <div className="grid grid-cols-3 gap-2">
                      {(['w', 'random', 'b'] as const).map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setCreatorSide(s)}
                          className={`min-h-[38px] rounded-xl text-xs font-semibold transition-colors border ${
                            creatorSide === s
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          {s === 'w' ? 'White' : s === 'b' ? 'Black' : 'Random'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleCreateRoom}
                    disabled={creatingRoom}
                    className="w-full min-h-[44px] rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 shadow-md transition-colors disabled:opacity-50"
                  >
                    {creatingRoom ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Plus className="w-4 h-4" />
                    )}
                    <span>Create Room &amp; Get Code</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Enter 6-Letter Room Code
                </span>
                <input
                  type="text"
                  maxLength={6}
                  value={joinCode}
                  onChange={(e) => {
                    setJoinCode(e.target.value.toUpperCase());
                    if (joinError) setJoinError(null);
                  }}
                  placeholder="e.g. E7K9P2"
                  className="w-full min-h-[44px] px-3.5 text-center font-mono font-bold tracking-widest text-lg rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 uppercase focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {joinError && (
                <p className="text-xs text-rose-500 text-center font-medium">{joinError}</p>
              )}

              <button
                type="button"
                onClick={handleJoinRoom}
                disabled={joining || joinCode.trim().length < 4}
                className="w-full min-h-[44px] rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 shadow-md"
              >
                {joining ? <Loader2 className="w-4 h-4 animate-spin" /> : <Swords className="w-4 h-4" />}
                <span>Join &amp; Play Match</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
