import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowLeft,
  Camera,
  ChevronRight,
  Download,
  Edit3,
  ExternalLink,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  UserMinus,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {COUNTRY_OPTIONS, getFederationInfo} from '../chess/countries';
import {computeComprehensiveAnalytics} from '../chess/playerAnalytics';
import {
  buildBaseProfileFromSeed,
  fetchAndCacheFullProfile,
  FullPlayerProfile,
  getCachedPlayerProfile,
  normalizePlayerKey,
  PlayerProfileSeed,
} from '../chess/playerProfileCache';
import {PlayerRating} from '../chess/rating';
import {PuzzleStats, UserProfile} from '../chess/storage';
import {FollowedPlayer, SavedGame} from '../chess/types';
import {PlayerAvatar} from './PlayerAvatar';
import {ProfileStatsSection} from './ProfileStatsSection';

function compressImageToAvatar(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 128;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas unavailable'));
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.onerror = () => reject(new Error('Invalid image'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Read failed'));
    reader.readAsDataURL(file);
  });
}

function getInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return 'U';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function computeLocalAppStats(games: SavedGame[]) {
  const local = games.filter((g) => g.source === 'local');
  let wins = 0;
  let draws = 0;
  let losses = 0;
  const form: Array<'W' | 'D' | 'L'> = [];
  let accSum = 0;
  let accCount = 0;

  for (const g of local) {
    if (g.result === '1/2-1/2') {
      draws++;
      if (form.length < 10) form.push('D');
    } else if (g.playerColor === 'w') {
      if (g.result === '1-0') {
        wins++;
        if (form.length < 10) form.push('W');
      } else if (g.result === '0-1') {
        losses++;
        if (form.length < 10) form.push('L');
      }
    } else if (g.playerColor === 'b') {
      if (g.result === '0-1') {
        wins++;
        if (form.length < 10) form.push('W');
      } else if (g.result === '1-0') {
        losses++;
        if (form.length < 10) form.push('L');
      }
    }
    if (g.summary) {
      const myAcc = g.playerColor === 'b' ? g.summary.blackAccuracy : g.summary.whiteAccuracy;
      if (Number.isFinite(myAcc) && myAcc > 0) {
        accSum += myAcc;
        accCount++;
      }
    }
  }

  const total = wins + draws + losses;
  const winRate = total > 0 ? Math.round((wins / total) * 100) : 0;
  const avgAccuracy = accCount > 0 ? Math.round((accSum / accCount) * 10) / 10 : null;
  return {localGames: local, total: local.length, wins, draws, losses, winRate, avgAccuracy, form};
}

interface ProfileEditorModalProps {
  open: boolean;
  profile: UserProfile;
  isOnboarding?: boolean;
  onSave: (next: UserProfile) => void;
  onClose: () => void;
}

export const ProfileEditorModal: React.FC<ProfileEditorModalProps> = ({
  open,
  profile,
  isOnboarding = false,
  onSave,
  onClose,
}) => {
  const [username, setUsername] = useState(profile.username);
  const [chessCom, setChessCom] = useState(profile.chessComUsername ?? '');
  const [lichess, setLichess] = useState(profile.lichessUsername ?? '');
  const [country, setCountry] = useState(profile.country ?? '');
  const [bio, setBio] = useState(profile.bio ?? '');
  const [preferredMode, setPreferredMode] = useState<'online' | 'offline'>(
    profile.preferredMode ?? 'online'
  );
  const [avatarDataUrl, setAvatarDataUrl] = useState<string | undefined>(profile.avatarDataUrl);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setUsername(profile.username);
    setChessCom(profile.chessComUsername ?? '');
    setLichess(profile.lichessUsername ?? '');
    setCountry(profile.country ?? '');
    setBio(profile.bio ?? '');
    setPreferredMode(profile.preferredMode ?? 'online');
    setAvatarDataUrl(profile.avatarDataUrl);
    setError('');
  }, [open, profile]);

  if (!open) return null;

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const compressed = await compressImageToAvatar(file);
      setAvatarDataUrl(compressed);
    } catch {
      setError('Could not process that image. Try a smaller PNG or JPG.');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = username.trim() || (isOnboarding ? 'Player' : '');
    if (!cleanName) {
      setError('Please enter a display name or username.');
      return;
    }
    onSave({
      username: cleanName,
      chessComUsername: chessCom.trim().replace(/^@/, '') || undefined,
      lichessUsername: lichess.trim().replace(/^@/, '') || undefined,
      country: country || undefined,
      bio: bio.trim() || undefined,
      avatarDataUrl,
      preferredMode,
      setupCompleted: true,
      updatedAt: new Date().toISOString(),
    });
    onClose();
  };

  const handleSkipOnboarding = () => {
    if (isOnboarding) {
      onSave({
        ...profile,
        username: username.trim() || profile.username || 'Player',
        preferredMode,
        setupCompleted: true,
        updatedAt: new Date().toISOString(),
      });
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] bg-black/50 backdrop-blur-[2px]"
      onClick={handleSkipOnboarding}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl v3-modal p-5 space-y-4 max-h-[92dvh] overflow-y-auto thin-scroll"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold">
              {isOnboarding ? 'Welcome to Shatranj' : 'Edit profile'}
            </h2>
            <p className="text-xs v3-muted mt-0.5">
              {isOnboarding
                ? 'Choose Online or Offline mode and set up your player profile.'
                : 'Track your app games and optionally link Chess.com or Lichess.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleSkipOnboarding}
            aria-label="Close"
            className="p-1.5 rounded-lg v3-muted v3-hover"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-3.5">
          {avatarDataUrl ? (
            <img
              src={avatarDataUrl}
              alt="Profile"
              className="w-16 h-16 rounded-2xl object-cover shrink-0 border v3-border"
            />
          ) : (
            <div
              className="w-16 h-16 rounded-2xl shrink-0 v3-accent-soft font-display text-xl font-bold flex items-center justify-center"
              style={{color: 'var(--v3-primary)'}}
            >
              {getInitials(username || 'You')}
            </div>
          )}
          <div className="space-y-1.5">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handlePhotoChange(e)}
              className="hidden"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
                className="min-h-[34px] px-3 rounded-lg v3-card text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-85 transition-opacity"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>{uploading ? 'Processing…' : avatarDataUrl ? 'Change photo' : 'Add photo'}</span>
              </button>
              {avatarDataUrl && (
                <button
                  type="button"
                  onClick={() => setAvatarDataUrl(undefined)}
                  aria-label="Remove photo"
                  className="min-h-[34px] min-w-[34px] rounded-lg inline-flex items-center justify-center v3-muted hover:text-rose-500 hover:bg-rose-500/10"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <p className="text-[11px] v3-muted">Stored locally on your device (auto-resized).</p>
          </div>
        </div>

        <div className="space-y-3">
          <label className="block space-y-1">
            <span className="text-xs font-semibold v3-muted">Username *</span>
            <input
              type="text"
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                if (error) setError('');
              }}
              placeholder="e.g. Tushar"
              className="w-full min-h-[40px] px-3 rounded-xl v3-input text-sm"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="block space-y-1">
              <span className="text-xs font-semibold v3-muted">Chess.com username</span>
              <input
                type="text"
                value={chessCom}
                onChange={(e) => setChessCom(e.target.value)}
                placeholder="Optional"
                autoCapitalize="none"
                className="w-full min-h-[40px] px-3 rounded-xl v3-input text-sm font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold v3-muted">Lichess username</span>
              <input
                type="text"
                value={lichess}
                onChange={(e) => setLichess(e.target.value)}
                placeholder="Optional"
                autoCapitalize="none"
                className="w-full min-h-[40px] px-3 rounded-xl v3-input text-sm font-mono"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-semibold v3-muted">Country</span>
            <select
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="w-full min-h-[40px] px-3 rounded-xl v3-input text-sm"
            >
              <option value="">Select country (optional)</option>
              {COUNTRY_OPTIONS.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold v3-muted">Short note / goal</span>
            <input
              type="text"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="e.g. Working on blindfold calculation"
              maxLength={90}
              className="w-full min-h-[40px] px-3 rounded-xl v3-input text-sm"
            />
          </label>
          {/* Mode Selection: Online vs Offline */}
          <div className="space-y-1.5 pt-1">
            <span className="text-xs font-semibold v3-muted block">
              App connection mode
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPreferredMode('online')}
                className={`p-2.5 rounded-xl border text-left transition-colors ${
                  preferredMode === 'online' ? 'v3-accent-soft' : 'v3-card hover:opacity-85'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <Wifi className="w-3.5 h-3.5" style={{color: 'var(--v3-primary)'}} />
                  <span>Online mode</span>
                </div>
                <div className="text-[10.5px] v3-muted mt-0.5 leading-snug">
                  Live FIDE boards, Top 25 sync &amp; online feeds
                </div>
              </button>
              <button
                type="button"
                onClick={() => setPreferredMode('offline')}
                className={`p-2.5 rounded-xl border text-left transition-colors ${
                  preferredMode === 'offline'
                    ? 'border-amber-500 bg-amber-500/10'
                    : 'v3-card hover:opacity-85'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <WifiOff className="w-3.5 h-3.5 text-amber-500" />
                  <span>Offline mode</span>
                </div>
                <div className="text-[10.5px] v3-muted mt-0.5 leading-snug">
                  100% local Stockfish, practice &amp; puzzles
                </div>
              </button>
            </div>
          </div>
        </div>

        {error && <p className="text-xs text-rose-500">{error}</p>}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={handleSkipOnboarding}
            className="min-h-[40px] px-3.5 rounded-xl text-xs font-semibold v3-muted v3-hover"
          >
            {isOnboarding ? 'Skip for now' : 'Cancel'}
          </button>
          <button
            type="submit"
            className="min-h-[40px] px-4 rounded-xl v3-primary-btn text-xs font-semibold transition-colors"
          >
            {isOnboarding ? 'Save & Start' : 'Save profile'}
          </button>
        </div>
      </form>
    </div>
  );
};

interface MyProfileViewProps {
  profile: UserProfile;
  savedGames: SavedGame[];
  playerRating: PlayerRating;
  puzzleStats: PuzzleStats;
  followedPlayers?: FollowedPlayer[];
  hasPartialGame?: boolean;
  partialLabel?: string;
  isOnline: boolean;
  onClose: () => void;
  onEditProfile: () => void;
  onLoadGame: (game: SavedGame) => void;
  onDeleteGame?: (id: string) => void;
  onClearAllGames?: () => void;
  onResumePartial?: () => void;
  onOpenImport?: () => void;
  onExportCurrentPgn?: () => void;
  onOpenPlayerProfile?: (player: FollowedPlayer) => void;
  onToggleFollow?: (player: FollowedPlayer) => void;
  onOpenFindPlayer?: () => void;
}

export const MyProfileView: React.FC<MyProfileViewProps> = ({
  profile,
  savedGames,
  playerRating,
  puzzleStats,
  followedPlayers = [],
  hasPartialGame = false,
  partialLabel = '',
  isOnline,
  onClose,
  onEditProfile,
  onLoadGame,
  onDeleteGame,
  onClearAllGames,
  onResumePartial,
  onOpenImport,
  onExportCurrentPgn,
  onOpenPlayerProfile,
  onToggleFollow,
  onOpenFindPlayer,
}) => {
  const [tab, setTab] = useState<'stats' | 'games' | 'online' | 'following'>('stats');
  const [statsScope, setStatsScope] = useState<'app' | 'online' | 'all'>('app');
  const [gamesScope, setGamesScope] = useState<'app' | 'online'>('app');
  const [gameQuery, setGameQuery] = useState('');
  const [loadingOnline, setLoadingOnline] = useState(false);
  const [confirmClearGames, setConfirmClearGames] = useState(false);

  const onlineSeed = useMemo<PlayerProfileSeed | null>(() => {
    if (!profile.chessComUsername && !profile.lichessUsername) return null;
    const key = normalizePlayerKey(`me-${profile.chessComUsername ?? ''}-${profile.lichessUsername ?? ''}`);
    return {
      key,
      id: 'me-online-profile',
      displayName: profile.username || 'Me',
      federation: profile.country,
      chessComUsername: profile.chessComUsername,
      lichessUsername: profile.lichessUsername,
      fide: {},
    };
  }, [profile.username, profile.country, profile.chessComUsername, profile.lichessUsername]);

  const [onlineData, setOnlineData] = useState<FullPlayerProfile | null>(() =>
    onlineSeed ? getCachedPlayerProfile(onlineSeed.key) : null
  );

  const refreshOnline = useCallback(
    async (force = false) => {
      if (!onlineSeed || !isOnline) return;
      setLoadingOnline(true);
      try {
        const res = await fetchAndCacheFullProfile(onlineSeed, true, {
          force,
          personal: true,
          maxGames: 25,
        });
        setOnlineData(res);
      } finally {
        setLoadingOnline(false);
      }
    },
    [onlineSeed, isOnline]
  );

  useEffect(() => {
    if (!onlineSeed) {
      setOnlineData(null);
      return;
    }
    const cached = getCachedPlayerProfile(onlineSeed.key);
    setOnlineData(cached ? buildBaseProfileFromSeed(onlineSeed, cached) : null);
    if (isOnline && (tab === 'online' || (tab === 'games' && gamesScope === 'online') || statsScope !== 'app')) {
      void refreshOnline(false);
    }
  }, [onlineSeed, isOnline, tab, gamesScope, statsScope, refreshOnline]);

  const appGames = useMemo(
    () => savedGames.filter((g) => !g.source || g.source === 'local' || g.source === 'pgn'),
    [savedGames]
  );

  const onlineGames = useMemo(() => {
    const raw = [
      ...(onlineData?.chessCom?.recentGames ?? []),
      ...(onlineData?.lichess?.recentGames ?? []),
    ];
    // Tag playerColor for linked user games so color/win stats are accurate
    const ccLow = profile.chessComUsername?.trim().replace(/^@+/, '').toLowerCase();
    const liLow = profile.lichessUsername?.trim().replace(/^@+/, '').toLowerCase();
    const tagged = raw.map((g) => {
      if (g.playerColor) return g;
      const wLow = g.white.toLowerCase();
      const bLow = g.black.toLowerCase();
      const isBlack =
        (ccLow && bLow.includes(ccLow) && !wLow.includes(ccLow)) ||
        (liLow && bLow.includes(liLow) && !wLow.includes(liLow));
      return {...g, playerColor: isBlack ? 'b' : 'w'} as SavedGame;
    });
    return tagged.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [onlineData, profile.chessComUsername, profile.lichessUsername]);

  const analyticsGames = useMemo(() => {
    if (statsScope === 'online') return onlineGames;
    if (statsScope === 'all') {
      return [...appGames, ...onlineGames].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    }
    return appGames;
  }, [statsScope, appGames, onlineGames]);

  const onlineRatingFallback = useMemo(() => {
    const cc = onlineData?.chessCom?.ratings ?? [];
    const li = onlineData?.lichess?.perfs ?? [];
    const pickCc =
      cc.find((r) => r.label === 'Rapid' && r.rating) ??
      cc.find((r) => r.label === 'Blitz' && r.rating) ??
      cc.find((r) => r.rating);
    if (pickCc?.rating) return pickCc.rating;
    const pickLi =
      li.find((p) => p.label === 'Rapid' && p.rating) ??
      li.find((p) => p.label === 'Blitz' && p.rating) ??
      li.find((p) => p.rating);
    return pickLi?.rating ?? null;
  }, [onlineData]);

  const analytics = useMemo(
    () =>
      computeComprehensiveAnalytics(analyticsGames, playerRating, {
        scope: statsScope,
        onlineRatingFallback,
      }),
    [analyticsGames, playerRating, statsScope, onlineRatingFallback]
  );

  const filteredAppGames = useMemo(() => {
    const q = gameQuery.trim().toLowerCase();
    if (!q) return appGames;
    return appGames.filter(
      (g) =>
        g.white.toLowerCase().includes(q) ||
        g.black.toLowerCase().includes(q) ||
        (g.openingName ?? '').toLowerCase().includes(q) ||
        g.date.includes(q)
    );
  }, [appGames, gameQuery]);

  const filteredOnlineGames = useMemo(() => {
    const q = gameQuery.trim().toLowerCase();
    if (!q) return onlineGames;
    return onlineGames.filter(
      (g) =>
        g.white.toLowerCase().includes(q) ||
        g.black.toLowerCase().includes(q) ||
        (g.openingName ?? '').toLowerCase().includes(q)
    );
  }, [onlineGames, gameQuery]);

  const fed = getFederationInfo(profile.country);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg h-full v3-drawer border-l flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <header
          className="px-4 flex items-center justify-between gap-2 border-b v3-border-subtle shrink-0 pt-[env(safe-area-inset-top)]"
          style={{minHeight: 'calc(52px + env(safe-area-inset-top))'}}
        >
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-2 -ml-2 rounded-lg inline-flex items-center gap-1.5 text-sm font-semibold v3-hover"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
          <div className="flex items-center gap-1.5">
            {onlineSeed &&
              (tab === 'online' ||
                (tab === 'games' && gamesScope === 'online') ||
                (tab === 'stats' && statsScope !== 'app')) && (
                <button
                  type="button"
                  onClick={() => void refreshOnline(true)}
                  disabled={!isOnline || loadingOnline}
                  className="min-h-[36px] min-w-[36px] rounded-lg inline-flex items-center justify-center v3-muted v3-hover disabled:opacity-40"
                  title="Refresh online data"
                >
                  {loadingOnline ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                </button>
              )}
            <button
              type="button"
              onClick={onEditProfile}
              className="min-h-[34px] px-3 rounded-lg v3-card text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-85"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit</span>
            </button>
          </div>
        </header>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto thin-scroll px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-4">
          {/* Identity Hero */}
          <div className="flex items-start gap-3.5">
            {profile.avatarDataUrl ? (
              <img
                src={profile.avatarDataUrl}
                alt={profile.username || 'Profile'}
                className="w-16 h-16 rounded-2xl object-cover shrink-0 border v3-border"
              />
            ) : (
              <div
                className="w-16 h-16 rounded-2xl shrink-0 v3-accent-soft font-display text-xl font-bold flex items-center justify-center"
                style={{color: 'var(--v3-primary)'}}
              >
                {getInitials(profile.username || 'You')}
              </div>
            )}
            <div className="flex-1 min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display text-lg font-bold truncate">
                  {profile.username || 'Your Profile'}
                </h2>
                {fed && <span className="text-base leading-none" title={fed.name}>{fed.flag}</span>}
              </div>
              <div className="text-xs v3-muted flex items-center gap-1.5 flex-wrap">
                {fed && <span>{fed.name}</span>}
                {profile.chessComUsername && (
                  <>
                    {fed && <span>·</span>}
                    <span className="font-mono">CC: @{profile.chessComUsername}</span>
                  </>
                )}
                {profile.lichessUsername && (
                  <>
                    <span>·</span>
                    <span className="font-mono">Li: @{profile.lichessUsername}</span>
                  </>
                )}
              </div>
              {profile.bio && (
                <p className="text-xs opacity-80 pt-0.5">{profile.bio}</p>
              )}
            </div>
          </div>

          {/* 4-tab bar: Stats · Games · Online · Following */}
          <div className="flex items-center gap-5 border-b v3-border-subtle overflow-x-auto thin-scroll">
            {(
              [
                {id: 'stats', label: 'Stats'},
                {id: 'games', label: `My Games (${appGames.length})`},
                {id: 'online', label: 'Online'},
                {id: 'following', label: `Following (${followedPlayers.length})`},
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className="pb-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0"
                style={
                  tab === t.id
                    ? {borderColor: 'var(--v3-primary)', color: 'var(--v3-text)'}
                    : {borderColor: 'transparent', color: 'var(--v3-muted)'}
                }
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* TAB 1: DEEP PERSONAL STATS */}
          {tab === 'stats' && (
            <div className="space-y-4">
              <ProfileStatsSection
                analytics={analytics}
                puzzleStats={puzzleStats}
                scope={statsScope}
                onScopeChange={setStatsScope}
                hasOnlineAccounts={Boolean(onlineSeed)}
                isOnline={isOnline}
                loadingOnline={loadingOnline}
                onlineProfile={onlineData}
                onRefreshOnline={() => void refreshOnline(true)}
                onEditProfile={onEditProfile}
              />
              <OpeningPerformanceSection games={appGames} />
            </div>
          )}

          {/* TAB 2: MY GAMES (This App vs Online Apps) */}
          {tab === 'games' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl v3-card">
                <button
                  type="button"
                  onClick={() => setGamesScope('app')}
                  className="min-h-[34px] rounded-lg text-xs font-semibold transition-colors"
                  style={
                    gamesScope === 'app'
                      ? {backgroundColor: 'var(--v3-primary)', color: 'var(--v3-primary-ink)'}
                      : {color: 'var(--v3-muted)'}
                  }
                >
                  This App ({appGames.length})
                </button>
                <button
                  type="button"
                  onClick={() => setGamesScope('online')}
                  className="min-h-[34px] rounded-lg text-xs font-semibold transition-colors"
                  style={
                    gamesScope === 'online'
                      ? {backgroundColor: 'var(--v3-primary)', color: 'var(--v3-primary-ink)'}
                      : {color: 'var(--v3-muted)'}
                  }
                >
                  Online Apps
                </button>
              </div>

              {gamesScope === 'app' ? (
                <>
                  {hasPartialGame && onResumePartial && (
                    <button
                      type="button"
                      onClick={onResumePartial}
                      className="w-full min-h-[48px] px-3 rounded-xl v3-accent-soft flex items-center justify-between gap-2 text-left hover:opacity-90 transition-opacity"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold">Resume in-progress game</div>
                        <div className="text-[11px] opacity-80 truncate">{partialLabel}</div>
                      </div>
                      <Play className="w-4 h-4 shrink-0" style={{color: 'var(--v3-primary)'}} />
                    </button>
                  )}

                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 v3-muted pointer-events-none" />
                      <input
                        type="text"
                        value={gameQuery}
                        onChange={(e) => setGameQuery(e.target.value)}
                        placeholder="Search your games…"
                        className="w-full min-h-[36px] pl-8 pr-3 rounded-lg text-xs v3-input"
                      />
                    </div>
                    {onOpenImport && (
                      <button
                        type="button"
                        onClick={onOpenImport}
                        title="Import PGN / FEN"
                        className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg v3-card v3-muted hover:opacity-85"
                      >
                        <Upload className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {onExportCurrentPgn && (
                      <button
                        type="button"
                        onClick={onExportCurrentPgn}
                        title="Export current PGN"
                        className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg v3-card v3-muted hover:opacity-85"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {appGames.length > 0 && (onClearAllGames || onDeleteGame) && (
                      <button
                        type="button"
                        onClick={() => setConfirmClearGames(true)}
                        title="Clear all saved games"
                        className="min-h-[36px] px-2.5 inline-flex items-center gap-1 rounded-lg v3-card text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Clear</span>
                      </button>
                    )}
                  </div>

                  {confirmClearGames && (
                    <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 space-y-2.5">
                      <div>
                        <div className="text-xs font-bold text-rose-700 dark:text-rose-300">
                          Clear all {appGames.length} saved game{appGames.length === 1 ? '' : 's'}?
                        </div>
                        <p className="text-[11px] v3-muted mt-0.5 leading-snug">
                          This permanently deletes your saved Shatranj game history on this device so you can start fresh.
                        </p>
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmClearGames(false)}
                          className="min-h-[32px] px-3 rounded-lg text-xs font-semibold v3-card hover:opacity-90"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (onClearAllGames) {
                              onClearAllGames();
                            } else if (onDeleteGame) {
                              appGames.forEach((g) => onDeleteGame(g.id));
                            }
                            setConfirmClearGames(false);
                          }}
                          className="min-h-[32px] px-3 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white"
                        >
                          Clear all games
                        </button>
                      </div>
                    </div>
                  )}

                  {filteredAppGames.length === 0 ? (
                    <div className="py-10 text-center text-xs v3-muted">
                      {appGames.length === 0
                        ? 'No games played on Shatranj yet. Finish a game or import a PGN to build your history.'
                        : 'No games match your search.'}
                    </div>
                  ) : (
                    <div className="divide-y v3-border-subtle">
                      {filteredAppGames.map((g) => (
                        <div key={g.id} className="py-2 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onLoadGame(g)}
                            className="flex-1 min-w-0 text-left space-y-0.5 rounded-lg px-1 -mx-1 py-1 v3-hover"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[13px] font-semibold truncate">
                                {g.white} <span className="opacity-40 font-normal">vs</span> {g.black}
                              </span>
                              <span className="font-mono text-xs font-bold tabular-nums shrink-0">{g.result}</span>
                            </div>
                            <div className="text-[11px] v3-muted flex items-center gap-1.5 truncate tabular-nums">
                              <span>{g.date}</span>
                              <span>·</span>
                              <span>{g.moveCount}m</span>
                              {g.openingName && (
                                <>
                                  <span>·</span>
                                  <span className="truncate">{g.openingName}</span>
                                </>
                              )}
                              {g.summary && (
                                <>
                                  <span>·</span>
                                  <span className="font-mono">
                                    {(g.playerColor === 'b'
                                      ? g.summary.blackAccuracy
                                      : g.summary.whiteAccuracy
                                    ).toFixed(0)}%
                                  </span>
                                </>
                              )}
                            </div>
                          </button>
                          {onDeleteGame && (
                            <button
                              type="button"
                              onClick={() => onDeleteGame(g.id)}
                              aria-label="Delete game"
                              className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg v3-muted hover:text-rose-500 hover:bg-rose-500/10 shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : !onlineSeed ? (
                <div className="py-10 text-center space-y-3">
                  <p className="text-xs v3-muted">
                    Link your Chess.com or Lichess username in your profile to browse your online games here.
                  </p>
                  <button
                    type="button"
                    onClick={onEditProfile}
                    className="min-h-[36px] px-4 rounded-xl v3-primary-btn text-xs font-semibold"
                  >
                    Link accounts
                  </button>
                </div>
              ) : loadingOnline && filteredOnlineGames.length === 0 ? (
                <div className="py-8 flex items-center justify-center gap-2 text-xs v3-muted">
                  <Loader2 className="w-4 h-4 animate-spin" style={{color: 'var(--v3-primary)'}} />
                  <span>Loading Chess.com &amp; Lichess games…</span>
                </div>
              ) : filteredOnlineGames.length === 0 ? (
                <div className="py-8 text-center text-xs v3-muted">
                  {isOnline ? 'No recent online games found.' : 'Offline — connect to fetch online games.'}
                </div>
              ) : (
                <div className="divide-y v3-border-subtle">
                  {filteredOnlineGames.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => onLoadGame(g)}
                      className="w-full py-2.5 flex items-center justify-between gap-2 text-left v3-hover rounded-lg px-1 -mx-1"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="text-[13px] font-semibold truncate">
                          {g.white} <span className="opacity-40 font-normal">vs</span> {g.black}
                        </div>
                        <div className="text-[11px] v3-muted truncate tabular-nums">
                          {g.source === 'chess.com' ? 'Chess.com' : 'Lichess'} · {g.date} · {g.moveCount}m
                          {g.openingName ? ` · ${g.openingName}` : ''}
                        </div>
                      </div>
                      <span className="font-mono text-xs font-bold shrink-0">{g.result}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: ONLINE PLATFORM RATINGS */}
          {tab === 'online' && (
            <div className="space-y-5">
              {!onlineSeed ? (
                <div className="py-10 text-center space-y-3">
                  <p className="text-xs v3-muted">
                    Link your Chess.com or Lichess username to see live ratings, peaks, and win/loss stats.
                  </p>
                  <button
                    type="button"
                    onClick={onEditProfile}
                    className="min-h-[38px] px-4 rounded-xl v3-primary-btn text-xs font-semibold"
                  >
                    Link accounts
                  </button>
                </div>
              ) : (
                <>
                  {!isOnline && (
                    <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-700 dark:text-amber-300">
                      <WifiOff className="w-3.5 h-3.5 shrink-0" />
                      <span>Offline — showing cached Chess.com / Lichess stats.</span>
                    </div>
                  )}

                  {loadingOnline && !onlineData && (
                    <div className="py-8 flex items-center justify-center gap-2 text-xs v3-muted">
                      <Loader2 className="w-4 h-4 animate-spin" style={{color: 'var(--v3-primary)'}} />
                      <span>Loading your online stats…</span>
                    </div>
                  )}

                  {onlineData?.chessCom && (
                    <section className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-bold">Chess.com (@{onlineData.chessCom.username})</h3>
                        <a
                          href={onlineData.chessCom.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] v3-accent-text inline-flex items-center gap-1 hover:underline"
                        >
                          Profile <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {onlineData.chessCom.ratings.map((r) => (
                          <div
                            key={r.label}
                            className="p-3 rounded-xl v3-card"
                          >
                            <div className="flex justify-between text-[11px] v3-muted">
                              <span>{r.label}</span>
                              {r.best ? <span className="font-mono">Peak {r.best}</span> : null}
                            </div>
                            <div className="font-mono text-lg font-bold tabular-nums">{r.rating ?? '—'}</div>
                            <div className="text-[10.5px] font-mono v3-muted tabular-nums">
                              {r.wins}W / {r.draws}D / {r.losses}L
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {onlineData?.lichess && (
                    <section className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-bold">Lichess (@{onlineData.lichess.username})</h3>
                        <a
                          href={onlineData.lichess.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] v3-accent-text inline-flex items-center gap-1 hover:underline"
                        >
                          Profile <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {onlineData.lichess.perfs.map((p) => (
                          <div
                            key={p.label}
                            className="p-3 rounded-xl v3-card"
                          >
                            <div className="flex justify-between text-[11px] v3-muted">
                              <span>{p.label}</span>
                              {p.rd !== undefined ? <span className="font-mono">±{p.rd}</span> : null}
                            </div>
                            <div className="font-mono text-lg font-bold tabular-nums">{p.rating}</div>
                            <div className="text-[10.5px] font-mono v3-muted tabular-nums">
                              {p.games.toLocaleString()} games
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </>
              )}
            </div>
          )}

          {/* TAB 4: FOLLOWING (with FIDE-first portraits + Find Players) */}
          {tab === 'following' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs v3-muted">
                  {followedPlayers.length === 0
                    ? 'No players followed yet'
                    : `${followedPlayers.length} ${followedPlayers.length === 1 ? 'player' : 'players'} followed`}
                </span>
                {onOpenFindPlayer && (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenFindPlayer();
                      onClose();
                    }}
                    className="min-h-[32px] px-2.5 rounded-lg v3-card text-[11px] font-semibold inline-flex items-center gap-1.5 hover:opacity-85 transition-opacity"
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>Find players</span>
                  </button>
                )}
              </div>

              {followedPlayers.length === 0 ? (
                <div className="py-10 text-center space-y-3">
                  <p className="text-xs v3-muted max-w-xs mx-auto">
                    Follow grandmasters, friends, or Top 25 players to check their portraits, ratings, and recent games right here.
                  </p>
                  {onOpenFindPlayer && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenFindPlayer();
                        onClose();
                      }}
                      className="min-h-[38px] px-4 rounded-xl v3-primary-btn text-xs font-semibold transition-colors"
                    >
                      Find players
                    </button>
                  )}
                </div>
              ) : (
                <div className="divide-y v3-border-subtle">
                  {followedPlayers.map((p) => {
                    const pFed = getFederationInfo(p.federation);
                    const ratingCandidates = [
                      p.ratingsSnapshot?.fideStandard
                        ? {label: 'FIDE', val: p.ratingsSnapshot.fideStandard}
                        : null,
                      p.ratingsSnapshot?.chessComBlitz
                        ? {label: 'CC', val: p.ratingsSnapshot.chessComBlitz}
                        : null,
                      p.ratingsSnapshot?.lichessBlitz
                        ? {label: 'Li', val: p.ratingsSnapshot.lichessBlitz}
                        : null,
                      p.ratingsSnapshot?.chessComRapid
                        ? {label: 'CC Rapid', val: p.ratingsSnapshot.chessComRapid}
                        : null,
                      p.ratingsSnapshot?.lichessRapid
                        ? {label: 'Li Rapid', val: p.ratingsSnapshot.lichessRapid}
                        : null,
                    ].filter(Boolean) as Array<{label: string; val: number}>;
                    const primaryRating = ratingCandidates[0];
                    return (
                      <div key={p.id} className="py-2.5 flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => onOpenPlayerProfile?.(p)}
                          className="flex-1 min-w-0 flex items-center gap-3 text-left rounded-lg px-1 -mx-1 py-1 v3-hover transition-colors"
                        >
                          <PlayerAvatar
                            name={p.displayName}
                            federation={p.federation}
                            fideId={p.fideId}
                            avatarUrl={p.avatarUrl}
                            sizeClass="w-10 h-10"
                            roundedClass="rounded-xl"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              {p.title && (
                                <span className="font-mono text-[10px] font-bold text-amber-600 dark:text-amber-400 shrink-0">
                                  {p.title}
                                </span>
                              )}
                              <span className="text-[13px] font-semibold truncate">
                                {p.displayName}
                              </span>
                            </div>
                            <div className="text-[11px] v3-muted truncate">
                              {pFed ? pFed.name : ''}
                              {pFed && (p.chessComUsername || p.lichessUsername) ? ' · ' : ''}
                              {p.chessComUsername ? `CC: @${p.chessComUsername}` : ''}
                              {p.chessComUsername && p.lichessUsername ? ' · ' : ''}
                              {p.lichessUsername ? `Li: @${p.lichessUsername}` : ''}
                              {!pFed && !p.chessComUsername && !p.lichessUsername ? 'Followed player' : ''}
                            </div>
                          </div>
                          {primaryRating && (
                            <div className="text-right shrink-0">
                              <div className="font-mono text-xs font-bold tabular-nums">
                                {primaryRating.val}
                              </div>
                              <div className="text-[10px] v3-muted">{primaryRating.label}</div>
                            </div>
                          )}
                          {onOpenPlayerProfile && (
                            <ChevronRight className="w-4 h-4 v3-muted shrink-0" />
                          )}
                        </button>
                        {onToggleFollow && (
                          <button
                            type="button"
                            onClick={() => onToggleFollow(p)}
                            aria-label={`Unfollow ${p.displayName}`}
                            title={`Unfollow ${p.displayName}`}
                            className="min-h-[36px] min-w-[36px] rounded-lg inline-flex items-center justify-center v3-muted hover:text-rose-500 hover:bg-rose-500/10 transition-colors shrink-0"
                          >
                            <UserMinus className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface OpeningPerfRow {
  openingName: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
}

const OpeningPerformanceSection: React.FC<{games: SavedGame[]}> = ({games}) => {
  const [filter, setFilter] = useState<'all' | 'stockfish' | 'human'>('all');
  const [sortBy, setSortBy] = useState<'games' | 'weakest' | 'strongest'>('games');

  const rows = useMemo<OpeningPerfRow[]>(() => {
    const filtered = games.filter((g) => {
      if (g.result === '*' || !g.openingName) return false;
      const isHuman = g.id.startsWith('mp-');
      if (filter === 'human') return isHuman;
      if (filter === 'stockfish') return !isHuman && g.engineElo != null;
      return true;
    });

    const map = new Map<string, {games: number; wins: number; draws: number; losses: number}>();
    for (const g of filtered) {
      const name = (g.openingName || 'Unknown').trim();
      const entry = map.get(name) ?? {games: 0, wins: 0, draws: 0, losses: 0};
      entry.games += 1;
      const side = g.playerColor ?? 'w';
      if (g.result === '1/2-1/2') {
        entry.draws += 1;
      } else if ((g.result === '1-0' && side === 'w') || (g.result === '0-1' && side === 'b')) {
        entry.wins += 1;
      } else {
        entry.losses += 1;
      }
      map.set(name, entry);
    }

    const out: OpeningPerfRow[] = Array.from(map.entries()).map(([openingName, s]) => ({
      openingName,
      ...s,
      winRate: s.games > 0 ? Math.round(((s.wins + s.draws * 0.5) / s.games) * 100) : 0,
    }));

    if (sortBy === 'weakest') {
      out.sort((a, b) => a.winRate - b.winRate || b.games - a.games);
    } else if (sortBy === 'strongest') {
      out.sort((a, b) => b.winRate - a.winRate || b.games - a.games);
    } else {
      out.sort((a, b) => b.games - a.games || b.winRate - a.winRate);
    }
    return out.slice(0, 12);
  }, [games, filter, sortBy]);

  const totalNamed = useMemo(
    () => games.filter((g) => g.result !== '*' && Boolean(g.openingName)).length,
    [games]
  );

  if (totalNamed === 0) return null;

  return (
    <div className="rounded-2xl v3-card p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider">
            Opening Performance
          </h3>
          <p className="text-[11px] v3-muted">
            Score % = (Wins + ½ Draws) / Games
          </p>
        </div>
        <div className="flex items-center gap-1 p-0.5 rounded-lg" style={{backgroundColor: 'var(--v3-surface)'}}>
          {(
            [
              {id: 'all', label: 'All'},
              {id: 'stockfish', label: 'Stockfish'},
              {id: 'human', label: 'Humans'},
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              className="px-2 py-1 rounded-md text-[10px] font-semibold transition-colors"
              style={
                filter === opt.id
                  ? {backgroundColor: 'var(--v3-primary)', color: 'var(--v3-primary-ink)'}
                  : {color: 'var(--v3-muted)'}
              }
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-1.5 text-[10px]">
        {(
          [
            {id: 'games', label: 'Most played'},
            {id: 'strongest', label: 'Top scoring'},
            {id: 'weakest', label: 'Weakest'},
          ] as const
        ).map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setSortBy(opt.id)}
            className="px-2 py-0.5 rounded-md font-semibold border transition-colors"
            style={
              sortBy === opt.id
                ? {
                    borderColor: 'var(--v3-primary-border)',
                    backgroundColor: 'var(--v3-primary-soft)',
                    color: 'var(--v3-primary)',
                  }
                : {borderColor: 'var(--v3-border)', color: 'var(--v3-muted)'}
            }
          >
            {opt.label}
          </button>
        ))}
      </div>

      {rows.length === 0 ? (
        <div className="py-4 text-center text-xs v3-muted">
          No rated opening games for this filter yet.
        </div>
      ) : (
        <div className="space-y-2.5">
          {rows.map((r) => {
            const wPct = (r.wins / r.games) * 100;
            const dPct = (r.draws / r.games) * 100;
            const lPct = (r.losses / r.games) * 100;
            return (
              <div key={r.openingName} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold truncate">
                    {r.openingName}
                  </span>
                  <div className="flex items-center gap-2 shrink-0 font-mono text-[11px] tabular-nums">
                    <span className="v3-muted">
                      {r.games}g · {r.wins}W/{r.draws}D/{r.losses}L
                    </span>
                    <span
                      className={`font-bold ${
                        r.winRate <= 40 ? 'text-rose-500' : ''
                      }`}
                      style={r.winRate >= 55 ? {color: 'var(--v3-primary)'} : undefined}
                    >
                      {r.winRate}%
                    </span>
                  </div>
                </div>
                <div className="h-2 w-full rounded-full overflow-hidden flex" style={{backgroundColor: 'var(--v3-border)'}}>
                  {wPct > 0 && (
                    <div
                      className="h-full"
                      style={{width: `${wPct}%`, backgroundColor: 'var(--v3-primary)'}}
                      title={`Wins: ${Math.round(wPct)}%`}
                    />
                  )}
                  {dPct > 0 && (
                    <div
                      className="h-full bg-slate-400"
                      style={{width: `${dPct}%`}}
                      title={`Draws: ${Math.round(dPct)}%`}
                    />
                  )}
                  {lPct > 0 && (
                    <div
                      className="h-full bg-rose-500"
                      style={{width: `${lPct}%`}}
                      title={`Losses: ${Math.round(lPct)}%`}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

