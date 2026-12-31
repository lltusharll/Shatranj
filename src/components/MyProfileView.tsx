import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cloud,
  CloudOff,
  Download,
  Edit3,
  ExternalLink,
  HardDrive,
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
import type {User as FirebaseUser} from 'firebase/auth';
import {fetchUserDataFromCloud, signInWithGoogle} from '../chess/firebaseSync';
import {COUNTRY_OPTIONS, getFederationInfo} from '../chess/countries';
import {
  reviewSavedGameWithEngine,
  syncRecentOnlineGames,
} from '../chess/batchGameReview';
import {computeComprehensiveAnalytics} from '../chess/playerAnalytics';
import {
  buildBaseProfileFromSeed,
  fetchAndCacheFullProfile,
  FullPlayerProfile,
  getCachedPlayerProfile,
  isGenericPlayerLabel,
  normalizePlayerKey,
  PlayerProfileSeed,
  resolveFollowedPlayerByName,
} from '../chess/playerProfileCache';
import {PlayerRating} from '../chess/rating';
import {FULL_STOCKFISH_LABEL} from '../chess/stockfishCache';
import {PuzzleStats, UserProfile} from '../chess/storage';
import {AnalyzedMove, EngineSettings, FollowedPlayer, GameSummaryStats, SavedGame} from '../chess/types';
import {useBackTrap} from '../hooks/backManager';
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
  currentUser?: FirebaseUser | null;
  onGoogleAuthComplete?: (user: FirebaseUser, hasExistingCloudProfile: boolean) => void;
  onSave: (next: UserProfile) => void;
  onClose: () => void;
}

function formatOnboardingAuthError(err: unknown): string {
  const obj = err as {code?: string; message?: string} | null;
  const code = String(obj?.code || '');
  const msg = String(obj?.message || '');
  if (code === 'auth/unauthorized-domain') {
    return `This domain (${window.location.hostname}) isn't authorized in Firebase Auth yet.`;
  }
  if (
    code === 'CREDENTIAL_NOT_AVAILABLE' ||
    msg.includes('Account reauth failed') ||
    msg.includes('[16]') ||
    msg.includes('No credentials available')
  ) {
    return 'Google Sign-In could not find an authorized credential on this Android device.';
  }
  if (code === 'auth/network-request-failed') {
    return 'No internet connection right now. You can continue locally and sign in anytime later.';
  }
  if (code === 'auth/popup-blocked') {
    return 'The sign-in popup was blocked by your browser. Allow popups or continue locally.';
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Sign-in was cancelled. Try again or continue locally.';
  }
  return msg || 'Could not sign in with Google right now. You can continue locally instead.';
}

export const ProfileEditorModal: React.FC<ProfileEditorModalProps> = ({
  open,
  profile,
  isOnboarding = false,
  currentUser = null,
  onGoogleAuthComplete,
  onSave,
  onClose,
}) => {
  const [step, setStep] = useState<'choice' | 'profile'>(() =>
    isOnboarding && !currentUser ? 'choice' : 'profile'
  );
  const [showOptional, setShowOptional] = useState<boolean>(!isOnboarding);
  const [googleBusy, setGoogleBusy] = useState<boolean>(false);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [signedInUser, setSignedInUser] = useState<FirebaseUser | null>(currentUser);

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
    setSignedInUser(currentUser);
    setStep(isOnboarding && !currentUser ? 'choice' : 'profile');
    setShowOptional(!isOnboarding);
    setGoogleBusy(false);
    setGoogleError(null);
    setUsername(
      profile.username && profile.username !== 'Player'
        ? profile.username
        : currentUser?.displayName || profile.username || ''
    );
    setChessCom(profile.chessComUsername ?? '');
    setLichess(profile.lichessUsername ?? '');
    setCountry(profile.country ?? '');
    setBio(profile.bio ?? '');
    setPreferredMode(profile.preferredMode ?? 'online');
    setAvatarDataUrl(profile.avatarDataUrl || currentUser?.photoURL || undefined);
    setError('');
  }, [open, profile, isOnboarding, currentUser]);

  const handleSkipOnboarding = useCallback(() => {
    if (googleBusy) return;
    if (isOnboarding) {
      onSave({
        ...profile,
        username: username.trim() || signedInUser?.displayName || profile.username || 'Player',
        avatarDataUrl: avatarDataUrl || signedInUser?.photoURL || undefined,
        preferredMode,
        setupCompleted: true,
        updatedAt: new Date().toISOString(),
      });
    }
    onClose();
  }, [avatarDataUrl, googleBusy, isOnboarding, onClose, onSave, preferredMode, profile, signedInUser, username]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        handleSkipOnboarding();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, handleSkipOnboarding]);

  if (!open) return null;

  const handleGoogleContinue = async () => {
    if (googleBusy) return;
    setGoogleBusy(true);
    setGoogleError(null);
    try {
      const user = await signInWithGoogle();
      if (!user) {
        setGoogleError('Sign-in was cancelled. Try again or continue locally.');
        return;
      }
      setSignedInUser(user);
      // Check if an existing cloud profile can be restored directly
      let hasExistingCloudProfile = false;
      try {
        const cloud = await fetchUserDataFromCloud(user.uid);
        const cloudName = String(cloud?.profile?.username || '').trim();
        if (cloud && cloudName && cloudName !== 'Player') {
          hasExistingCloudProfile = true;
        }
      } catch {
        // Proceed to Step 2 with Google details pre-filled if cloud check fails
      }
      if (hasExistingCloudProfile) {
        onGoogleAuthComplete?.(user, true);
        onClose();
        return;
      }
      onGoogleAuthComplete?.(user, false);
      setUsername((prev) => (prev.trim() && prev !== 'Player' ? prev : user.displayName || ''));
      setAvatarDataUrl((prev) => prev || user.photoURL || undefined);
      setPreferredMode('online');
      setStep('profile');
    } catch (err) {
      setGoogleError(formatOnboardingAuthError(err));
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleLocalContinue = () => {
    setGoogleError(null);
    setStep('profile');
  };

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

  const isLocalFallbackNote = !signedInUser && isOnboarding;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] bg-black/50 backdrop-blur-[2px]"
      onClick={handleSkipOnboarding}
      role="dialog"
      aria-modal="true"
      aria-label={isOnboarding ? 'Welcome to Shatranj' : 'Edit profile'}
    >
      {step === 'choice' ? (
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-sm rounded-3xl app-modal p-6 space-y-5 max-h-[92dvh] overflow-y-auto thin-scroll"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold tracking-tight">
                Welcome to Shatranj
              </h2>
              <p className="text-xs app-muted mt-1 leading-relaxed">
                Choose how you’d like to get started. You can always switch or connect later in Profile.
              </p>
            </div>
            <button
              type="button"
              onClick={handleSkipOnboarding}
              aria-label="Skip setup"
              className="p-1.5 rounded-lg app-muted app-hover shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => void handleGoogleContinue()}
              disabled={googleBusy}
              className="w-full p-3.5 rounded-2xl app-card border text-left transition-all hover:opacity-90 disabled:opacity-60 flex items-center gap-3.5"
              style={{borderColor: 'var(--app-primary-border)'}}
            >
              <span className="w-10 h-10 rounded-xl bg-white shadow-sm flex items-center justify-center shrink-0">
                {googleBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin text-slate-700" />
                ) : (
                  <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                    />
                  </svg>
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold">
                  {googleBusy ? 'Signing in with Google…' : 'Continue with Google'}
                </div>
                <div className="text-[11px] app-muted leading-snug mt-0.5">
                  Sync games, rating &amp; puzzles across devices and play friends online.
                </div>
              </div>
              <ChevronRight className="w-4 h-4 app-muted shrink-0" />
            </button>

            <button
              type="button"
              onClick={handleLocalContinue}
              disabled={googleBusy}
              className="w-full p-3.5 rounded-2xl app-card border app-border-subtle text-left transition-all hover:opacity-90 disabled:opacity-60 flex items-center gap-3.5"
            >
              <span
                className="w-10 h-10 rounded-xl app-accent-soft flex items-center justify-center shrink-0"
                style={{color: 'var(--app-primary)'}}
              >
                <HardDrive className="w-5 h-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold">Set up locally</div>
                <div className="text-[11px] app-muted leading-snug mt-0.5">
                  No account needed. Everything stays safely on this device.
                </div>
              </div>
              <ChevronRight className="w-4 h-4 app-muted shrink-0" />
            </button>
          </div>

          {googleError && (
            <div className="rounded-2xl bg-rose-500/10 border border-rose-500/25 p-3 space-y-2">
              <div className="flex items-start gap-2 text-xs text-rose-600 dark:text-rose-400">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-snug">{googleError}</span>
              </div>
              <button
                type="button"
                onClick={handleLocalContinue}
                className="text-xs font-semibold underline app-accent-text"
              >
                Continue locally instead →
              </button>
            </div>
          )}

          <div className="pt-1 flex justify-center">
            <button
              type="button"
              onClick={handleSkipOnboarding}
              disabled={googleBusy}
              className="min-h-[36px] px-4 rounded-xl text-xs font-semibold app-muted app-hover transition-colors disabled:opacity-50"
            >
              Skip &amp; play now
            </button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-md rounded-3xl app-modal flex flex-col max-h-[92dvh] overflow-hidden"
        >
          {/* Sticky Header */}
          <div className="shrink-0 flex items-start justify-between gap-2 px-5 pt-5 pb-3 border-b app-border-subtle">
            <div className="flex items-start gap-2 min-w-0">
              {isOnboarding && !signedInUser && (
                <button
                  type="button"
                  onClick={() => setStep('choice')}
                  aria-label="Back to sign-in options"
                  className="mt-0.5 p-1.5 -ml-1.5 rounded-lg app-muted app-hover shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              )}
              <div className="min-w-0">
                <h2 className="font-display text-base font-bold">
                  {isOnboarding ? 'Set up your profile' : 'Edit profile'}
                </h2>
                <p className="text-xs app-muted mt-0.5">
                  {isOnboarding
                    ? 'Pick a display name and your preferred mode.'
                    : 'Track your app games and optionally link Chess.com or Lichess.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSkipOnboarding}
              aria-label="Close"
              className="p-1.5 rounded-lg app-muted app-hover shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Scrollable Form Body */}
          <div className="flex-1 overflow-y-auto thin-scroll px-5 py-4 space-y-4">
            {isOnboarding && signedInUser && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl app-accent-soft text-xs">
                <CheckCircle2 className="w-4 h-4 shrink-0" style={{color: 'var(--app-primary)'}} />
                <span className="truncate">
                  Signed in as <strong>{signedInUser.email || signedInUser.displayName}</strong>
                </span>
              </div>
            )}

            <div className="flex items-center gap-3.5">
              {avatarDataUrl ? (
                <img
                  src={avatarDataUrl}
                  alt="Profile"
                  className="w-16 h-16 rounded-2xl object-cover shrink-0 border app-border"
                />
              ) : (
                <div
                  className="w-16 h-16 rounded-2xl shrink-0 app-accent-soft font-display text-xl font-bold flex items-center justify-center"
                  style={{color: 'var(--app-primary)'}}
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
                    className="min-h-[34px] px-3 rounded-lg app-card text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-85 transition-opacity"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>{uploading ? 'Processing…' : avatarDataUrl ? 'Change photo' : 'Add photo'}</span>
                  </button>
                  {avatarDataUrl && (
                    <button
                      type="button"
                      onClick={() => setAvatarDataUrl(undefined)}
                      aria-label="Remove photo"
                      className="min-h-[34px] min-w-[34px] rounded-lg inline-flex items-center justify-center app-muted hover:text-rose-500 hover:bg-rose-500/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <p className="text-[11px] app-muted">
                  Custom uploaded photos stay on this device (auto-resized).
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-xs font-semibold app-muted">Display name *</span>
                <input
                  type="text"
                  value={username}
                  maxLength={32}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="e.g. Tushar"
                  autoFocus={step === 'profile' && !isOnboarding}
                  className="w-full min-h-[42px] px-3 rounded-xl app-input text-sm"
                />
              </label>

              {/* Mode Selection: Online vs Offline */}
              <div className="space-y-1.5">
                <span className="text-xs font-semibold app-muted block">
                  App connection mode
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPreferredMode('online')}
                    className={`p-2.5 rounded-xl border text-left transition-colors ${
                      preferredMode === 'online' ? 'app-accent-soft' : 'app-card hover:opacity-85'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      <Wifi className="w-3.5 h-3.5" style={{color: 'var(--app-primary)'}} />
                      <span>Online mode</span>
                    </div>
                    <div className="text-[10.5px] app-muted mt-0.5 leading-snug">
                      Live FIDE boards, Top 25 &amp; online puzzles
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreferredMode('offline')}
                    className={`p-2.5 rounded-xl border text-left transition-colors ${
                      preferredMode === 'offline'
                        ? 'border-amber-500 bg-amber-500/10'
                        : 'app-card hover:opacity-85'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      <WifiOff className="w-3.5 h-3.5 text-amber-500" />
                      <span>Offline mode</span>
                    </div>
                    <div className="text-[10.5px] app-muted mt-0.5 leading-snug">
                      100% local Stockfish, practice &amp; puzzles
                    </div>
                  </button>
                </div>
              </div>

              {/* Collapsible Optional Details */}
              <div className="pt-1 border-t app-border-subtle">
                <button
                  type="button"
                  onClick={() => setShowOptional((v) => !v)}
                  className="w-full py-2 flex items-center justify-between text-xs font-semibold app-muted hover:opacity-85 transition-opacity"
                >
                  <span>Optional details (Chess.com, Lichess, country, goal)</span>
                  <ChevronDown
                    className={`w-4 h-4 transition-transform ${showOptional ? 'rotate-180' : ''}`}
                  />
                </button>

                {showOptional && (
                  <div className="space-y-3 pt-1.5 pb-1">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold app-muted">Chess.com username</span>
                        <input
                          type="text"
                          value={chessCom}
                          onChange={(e) => setChessCom(e.target.value)}
                          placeholder="Optional"
                          autoCapitalize="none"
                          className="w-full min-h-[40px] px-3 rounded-xl app-input text-sm font-mono"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold app-muted">Lichess username</span>
                        <input
                          type="text"
                          value={lichess}
                          onChange={(e) => setLichess(e.target.value)}
                          placeholder="Optional"
                          autoCapitalize="none"
                          className="w-full min-h-[40px] px-3 rounded-xl app-input text-sm font-mono"
                        />
                      </label>
                    </div>

                    <label className="block space-y-1">
                      <span className="text-xs font-semibold app-muted">Country</span>
                      <select
                        value={country}
                        onChange={(e) => setCountry(e.target.value)}
                        className="w-full min-h-[40px] px-3 rounded-xl app-input text-sm"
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
                      <span className="text-xs font-semibold app-muted">Short note / goal</span>
                      <input
                        type="text"
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        placeholder="e.g. Working on blindfold calculation"
                        maxLength={90}
                        className="w-full min-h-[40px] px-3 rounded-xl app-input text-sm"
                      />
                    </label>
                  </div>
                )}
              </div>

              {isLocalFallbackNote && (
                <p className="text-[11px] app-muted leading-snug">
                  Setting up locally. You can sign in with Google anytime later from your Profile to back up games.
                </p>
              )}
            </div>

            {error && <p className="text-xs text-rose-500">{error}</p>}
          </div>

          {/* Sticky Footer (always visible above mobile keyboard) */}
          <div className="shrink-0 flex items-center justify-end gap-2 px-5 py-3.5 border-t app-border-subtle">
            <button
              type="button"
              onClick={handleSkipOnboarding}
              className="min-h-[40px] px-3.5 rounded-xl text-xs font-semibold app-muted app-hover"
            >
              {isOnboarding ? 'Skip for now' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="min-h-[40px] px-4 rounded-xl app-primary-btn text-xs font-semibold transition-colors"
            >
              {isOnboarding ? 'Save & Start' : 'Save profile'}
            </button>
          </div>
        </form>
      )}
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
  cloudSynced?: boolean;
  initialTab?: 'games' | 'online' | 'following';
  onClose: () => void;
  onEditProfile: () => void;
  onOpenFullStats?: () => void;
  onLoadGame: (
    game: SavedGame,
    initialPly?: number,
    fromProfileTab?: 'games' | 'online' | 'following'
  ) => void;
  onDeleteGame?: (id: string) => void;
  onClearAllGames?: () => void;
  onResumePartial?: () => void;
  onOpenImport?: () => void;
  onExportCurrentPgn?: () => void;
  engineSettings?: EngineSettings;
  onMergeSavedGames?: (games: SavedGame[]) => void;
  onUpdateGameSummary?: (
    gameId: string,
    summary: GameSummaryStats,
    analyzedMoves?: AnalyzedMove[],
    gameSnapshot?: SavedGame
  ) => void;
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
  cloudSynced = false,
  initialTab = 'games',
  onClose,
  onEditProfile,
  onOpenFullStats,
  onLoadGame,
  onDeleteGame,
  onClearAllGames,
  onResumePartial,
  onOpenImport,
  onExportCurrentPgn,
  engineSettings,
  onMergeSavedGames,
  onUpdateGameSummary,
  onOpenPlayerProfile,
  onToggleFollow,
  onOpenFindPlayer,
}) => {
  type ProfileTabId = 'games' | 'online' | 'following';
  const [tab, setTab] = useState<ProfileTabId>(initialTab);
  const tabHistoryRef = useRef<ProfileTabId[]>([]);
  const switchTab = useCallback((next: ProfileTabId) => {
    setTab((cur) => {
      if (cur === next) return cur;
      tabHistoryRef.current = [...tabHistoryRef.current.slice(-6), cur];
      return next;
    });
  }, []);

  useEffect(() => {
    setTab(initialTab);
    tabHistoryRef.current = [];
  }, [initialTab]);

  // Step back through inner Profile tabs before closing Profile drawer
  useBackTrap(true, 78, () => {
    const prev = tabHistoryRef.current.pop();
    if (prev) {
      setTab(prev);
      return true;
    }
    onClose();
    return true;
  });
  const [gamesScope, setGamesScope] = useState<'app' | 'online'>('app');
  const [gameQuery, setGameQuery] = useState('');
  const [loadingOnline, setLoadingOnline] = useState(false);
  const [confirmClearGames, setConfirmClearGames] = useState(false);

  // Batch sync & Stockfish review state for Chess.com & Lichess (up to 100 each)
  const [batchDepth, setBatchDepth] = useState<8 | 10 | 12>(8);
  const [batchSyncing, setBatchSyncing] = useState(false);
  const [batchReviewing, setBatchReviewing] = useState(false);
  const [batchStatusText, setBatchStatusText] = useState<string | null>(null);
  const [batchProgress, setBatchProgress] = useState<{
    gameIdx: number;
    gameTotal: number;
    moveDone: number;
    moveTotal: number;
  } | null>(null);
  const cancelBatchRef = useRef(false);

  useEffect(() => {
    return () => {
      cancelBatchRef.current = true;
    };
  }, []);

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
    if (isOnline && (tab === 'online' || (tab === 'games' && gamesScope === 'online'))) {
      void refreshOnline(false);
    }
  }, [onlineSeed, isOnline, tab, gamesScope, refreshOnline]);

  const appGames = useMemo(
    () => savedGames.filter((g) => !g.source || g.source === 'local' || g.source === 'pgn'),
    [savedGames]
  );

  const savedOnlineGames = useMemo(
    () => savedGames.filter((g) => g.source === 'chess.com' || g.source === 'lichess'),
    [savedGames]
  );

  const onlineGames = useMemo(() => {
    const byId = new Map<string, SavedGame>();
    for (const g of savedOnlineGames) {
      byId.set(g.id, g);
    }
    const raw = [
      ...(onlineData?.chessCom?.recentGames ?? []),
      ...(onlineData?.lichess?.recentGames ?? []),
    ];
    // Tag playerColor for linked user games so color/win stats are accurate
    const ccLow = profile.chessComUsername?.trim().replace(/^@+/, '').toLowerCase();
    const liLow = profile.lichessUsername?.trim().replace(/^@+/, '').toLowerCase();
    for (const g of raw) {
      if (byId.has(g.id)) continue;
      if (g.playerColor) {
        byId.set(g.id, g);
        continue;
      }
      const wLow = g.white.toLowerCase();
      const bLow = g.black.toLowerCase();
      const isBlack =
        (ccLow && bLow.includes(ccLow) && !wLow.includes(ccLow)) ||
        (liLow && bLow.includes(liLow) && !wLow.includes(liLow));
      byId.set(g.id, {...g, playerColor: isBlack ? 'b' : 'w'});
    }
    return Array.from(byId.values()).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [savedOnlineGames, onlineData, profile.chessComUsername, profile.lichessUsername]);

  const unreviewedOnlineGames = useMemo(
    () => savedOnlineGames.filter((g) => !g.summary),
    [savedOnlineGames]
  );

  const runBatchReview = useCallback(
    async (targets: SavedGame[]) => {
      if (!engineSettings || targets.length === 0 || batchReviewing) return;
      cancelBatchRef.current = false;
      setBatchReviewing(true);
      let reviewedCount = 0;
      try {
        for (let i = 0; i < targets.length; i += 1) {
          if (cancelBatchRef.current) break;
          const game = targets[i];
          setBatchProgress({
            gameIdx: i + 1,
            gameTotal: targets.length,
            moveDone: 0,
            moveTotal: Math.max(1, game.moveCount * 2),
          });
          setBatchStatusText(`Reviewing ${i + 1}/${targets.length}: ${game.white} vs ${game.black}`);
          const res = await reviewSavedGameWithEngine({
            game,
            settings: engineSettings,
            depth: batchDepth,
            shouldCancel: () => cancelBatchRef.current,
            onMoveProgress: (moveDone, moveTotal) => {
              setBatchProgress({
                gameIdx: i + 1,
                gameTotal: targets.length,
                moveDone,
                moveTotal,
              });
            },
          });
          if (cancelBatchRef.current) break;
          if (res?.summary) {
            reviewedCount += 1;
            onUpdateGameSummary?.(game.id, res.summary, res.analyzedMoves, game);
          }
        }
        setBatchStatusText(
          cancelBatchRef.current
            ? `Stopped. Saved ${reviewedCount} reviewed game${reviewedCount === 1 ? '' : 's'}.`
            : `Done! Reviewed ${reviewedCount}/${targets.length} game${targets.length === 1 ? '' : 's'}.`
        );
      } finally {
        setBatchReviewing(false);
        setBatchProgress(null);
      }
    },
    [batchDepth, batchReviewing, engineSettings, onUpdateGameSummary]
  );

  const handleSyncAndReviewOnline = useCallback(async () => {
    if (batchSyncing || batchReviewing || !isOnline) return;
    setBatchSyncing(true);
    setBatchStatusText('Fetching up to 100 recent games from Chess.com & Lichess…');
    try {
      const res = await syncRecentOnlineGames({
        chessComUsername: profile.chessComUsername,
        lichessUsername: profile.lichessUsername,
        maxPerPlatform: 100,
        existingGames: savedGames,
      });
      if (res.importedGames.length > 0 && onMergeSavedGames) {
        onMergeSavedGames(res.mergedGames);
      }
      const errNote = res.errors.length > 0 ? ` (${res.errors.join(' · ')})` : '';
      const newToReview = res.newlyAddedGames;
      setBatchStatusText(
        `Synced ${res.chessComCount} Chess.com · ${res.lichessCount} Lichess (${res.addedCount} new · archive preserved)${
          newToReview.length === 0 ? ' — no new games to review' : ''
        }${errNote}`
      );
      setBatchSyncing(false);
      if (newToReview.length > 0 && engineSettings) {
        await runBatchReview(newToReview);
      }
    } catch (err) {
      setBatchStatusText(err instanceof Error ? err.message : 'Failed to sync online games.');
      setBatchSyncing(false);
    }
  }, [
    batchReviewing,
    batchSyncing,
    engineSettings,
    isOnline,
    onMergeSavedGames,
    profile.chessComUsername,
    profile.lichessUsername,
    runBatchReview,
    savedGames,
  ]);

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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const fed = getFederationInfo(profile.country);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg h-full app-drawer border-l flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <header
          className="px-4 flex items-center justify-between gap-2 border-b app-border-subtle shrink-0 pt-[env(safe-area-inset-top)]"
          style={{minHeight: 'calc(52px + env(safe-area-inset-top))'}}
        >
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-2 -ml-2 rounded-lg inline-flex items-center gap-1.5 text-sm font-semibold app-hover"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
          <div className="flex items-center gap-1.5">
            {onlineSeed &&
              (tab === 'online' || (tab === 'games' && gamesScope === 'online')) && (
                <button
                  type="button"
                  onClick={() => void refreshOnline(true)}
                  disabled={!isOnline || loadingOnline}
                  className="min-h-[36px] min-w-[36px] rounded-lg inline-flex items-center justify-center app-muted app-hover disabled:opacity-40"
                  title="Refresh online data"
                >
                  {loadingOnline ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                </button>
              )}
            {onOpenFullStats && (
              <button
                type="button"
                onClick={onOpenFullStats}
                className="min-h-[34px] px-2.5 rounded-lg app-card text-xs font-semibold inline-flex items-center gap-1 hover:opacity-85"
                style={{color: 'var(--app-primary)'}}
                title="Open full stats in Insights"
              >
                <span>Full stats →</span>
              </button>
            )}
            <button
              type="button"
              onClick={onEditProfile}
              className="min-h-[34px] px-3 rounded-lg app-card text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-85"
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
                className="w-16 h-16 rounded-2xl object-cover shrink-0 border app-border"
              />
            ) : (
              <div
                className="w-16 h-16 rounded-2xl shrink-0 app-accent-soft font-display text-xl font-bold flex items-center justify-center"
                style={{color: 'var(--app-primary)'}}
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
              <div className="text-xs app-muted flex items-center gap-1.5 flex-wrap">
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

          {/* 3-tab bar: Games · Online · Following */}
          <div className="flex items-center gap-4 border-b app-border-subtle overflow-x-auto thin-scroll">
            {(
              [
                {id: 'games', label: `Games (${savedGames.length})`},
                {id: 'online', label: 'Online'},
                {id: 'following', label: `Following (${followedPlayers.length})`},
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => switchTab(t.id)}
                className="pb-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0"
                style={
                  tab === t.id
                    ? {borderColor: 'var(--app-primary)', color: 'var(--app-text)'}
                    : {borderColor: 'transparent', color: 'var(--app-muted)'}
                }
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* TAB 2: MY GAMES (This App vs Online Apps) */}
          {tab === 'games' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl app-card">
                <button
                  type="button"
                  onClick={() => setGamesScope('app')}
                  className="min-h-[34px] rounded-lg text-xs font-semibold transition-colors"
                  style={
                    gamesScope === 'app'
                      ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                      : {color: 'var(--app-muted)'}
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
                      ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                      : {color: 'var(--app-muted)'}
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
                      className="w-full min-h-[48px] px-3 rounded-xl app-accent-soft flex items-center justify-between gap-2 text-left hover:opacity-90 transition-opacity"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold">Resume in-progress game</div>
                        <div className="text-[11px] opacity-80 truncate">{partialLabel}</div>
                      </div>
                      <Play className="w-4 h-4 shrink-0" style={{color: 'var(--app-primary)'}} />
                    </button>
                  )}

                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 app-muted pointer-events-none" />
                      <input
                        type="text"
                        value={gameQuery}
                        onChange={(e) => setGameQuery(e.target.value)}
                        placeholder="Search your games…"
                        className="w-full min-h-[36px] pl-8 pr-3 rounded-lg text-xs app-input"
                      />
                    </div>
                    {onOpenImport && (
                      <button
                        type="button"
                        onClick={onOpenImport}
                        title="Import PGN / FEN"
                        className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg app-card app-muted hover:opacity-85"
                      >
                        <Upload className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {onExportCurrentPgn && (
                      <button
                        type="button"
                        onClick={onExportCurrentPgn}
                        title="Export current PGN"
                        className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg app-card app-muted hover:opacity-85"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {appGames.length > 0 && (onClearAllGames || onDeleteGame) && (
                      <button
                        type="button"
                        onClick={() => setConfirmClearGames(true)}
                        title="Clear all saved games"
                        className="min-h-[36px] px-2.5 inline-flex items-center gap-1 rounded-lg app-card text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0"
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
                        <p className="text-[11px] app-muted mt-0.5 leading-snug">
                          This permanently deletes your saved Shatranj game history on this device so you can start fresh.
                        </p>
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmClearGames(false)}
                          className="min-h-[32px] px-3 rounded-lg text-xs font-semibold app-card hover:opacity-90"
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
                    <div className="py-10 text-center text-xs app-muted">
                      {appGames.length === 0
                        ? 'No games played on Shatranj yet. Finish a game or import a PGN to build your history.'
                        : 'No games match your search.'}
                    </div>
                  ) : (
                    <div className="divide-y app-border-subtle">
                      {filteredAppGames.map((g) => (
                        <div key={g.id} className="py-2 flex items-center gap-2">
                          <div
                            role="button"
                            tabIndex={0}
                            onClick={() => onLoadGame(g, undefined, 'games')}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                onLoadGame(g, undefined, 'games');
                              }
                            }}
                            className="flex-1 min-w-0 cursor-pointer text-left space-y-0.5 rounded-lg px-1 -mx-1 py-1 app-hover"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[13px] font-semibold truncate flex items-center gap-1 min-w-0">
                                {onOpenPlayerProfile && !isGenericPlayerLabel(g.white) ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      const resolved = resolveFollowedPlayerByName(g.white, followedPlayers);
                                      if (resolved) onOpenPlayerProfile(resolved);
                                    }}
                                    className="truncate hover:underline text-left"
                                  >
                                    {g.white}
                                  </button>
                                ) : (
                                  <span className="truncate">{g.white}</span>
                                )}
                                <span className="opacity-40 font-normal shrink-0">vs</span>
                                {onOpenPlayerProfile && !isGenericPlayerLabel(g.black) ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      const resolved = resolveFollowedPlayerByName(g.black, followedPlayers);
                                      if (resolved) onOpenPlayerProfile(resolved);
                                    }}
                                    className="truncate hover:underline text-left"
                                  >
                                    {g.black}
                                  </button>
                                ) : (
                                  <span className="truncate">{g.black}</span>
                                )}
                              </span>
                              <span className="font-mono text-xs font-bold tabular-nums shrink-0">{g.result}</span>
                            </div>
                            <div className="text-[11px] app-muted flex items-center gap-1.5 truncate tabular-nums">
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
                          </div>
                          {onDeleteGame && (
                            <button
                              type="button"
                              onClick={() => onDeleteGame(g.id)}
                              aria-label="Delete game"
                              className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg app-muted hover:text-rose-500 hover:bg-rose-500/10 shrink-0"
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
                  <p className="text-xs app-muted">
                    Link your Chess.com or Lichess username in your profile to browse your online games here.
                  </p>
                  <button
                    type="button"
                    onClick={onEditProfile}
                    className="min-h-[36px] px-4 rounded-xl app-primary-btn text-xs font-semibold"
                  >
                    Link accounts
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Sync & Batch Review Card (cap 100 Chess.com + 100 Lichess) */}
                  {onMergeSavedGames && engineSettings && (
                    <div className="p-3 rounded-xl app-card space-y-2.5 border app-border-subtle">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold">
                            Import &amp; Review (up to 100 each)
                          </div>
                          <div className="text-[10.5px] app-muted truncate">
                            {(() => {
                              const localLabel =
                                engineSettings.backend === 'full-stockfish'
                                  ? FULL_STOCKFISH_LABEL
                                  : engineSettings.backend === 'builtin'
                                  ? 'Built-in JS Engine'
                                  : engineSettings.backend === 'custom-uci'
                                  ? 'Custom UCI Engine'
                                  : 'Lite Stockfish WASM';
                              return engineSettings.evalSource === 'cloud-first'
                                ? `Lichess Cloud + ${localLabel}`
                                : localLabel;
                            })()}
                            {savedOnlineGames.length > 0
                              ? ` · ${savedOnlineGames.length - unreviewedOnlineGames.length}/${savedOnlineGames.length} reviewed`
                              : ''}
                          </div>
                          <div className="text-[10.5px] app-muted flex items-center gap-1 mt-0.5">
                            {cloudSynced && isOnline ? (
                              <>
                                <Cloud className="w-3 h-3 shrink-0" style={{color: 'var(--app-primary)'}} />
                                <span>Games &amp; reviews sync to cloud</span>
                              </>
                            ) : (
                              <>
                                <CloudOff className="w-3 h-3 shrink-0" />
                                <span>Local only — sign in to sync across devices</span>
                              </>
                            )}
                          </div>
                        </div>
                        <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg app-surface-subtle shrink-0">
                          {([8, 10, 12] as const).map((d) => (
                            <button
                              key={d}
                              type="button"
                              disabled={batchReviewing || batchSyncing}
                              onClick={() => setBatchDepth(d)}
                              className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold disabled:opacity-50"
                              style={
                                batchDepth === d
                                  ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                                  : {color: 'var(--app-muted)'}
                              }
                            >
                              d{d}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {!batchReviewing ? (
                          <>
                            <button
                              type="button"
                              disabled={batchSyncing || !isOnline}
                              onClick={() => void handleSyncAndReviewOnline()}
                              className="flex-1 min-h-[34px] px-3 rounded-lg app-primary-btn text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                            >
                              {batchSyncing ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <RefreshCw className="w-3.5 h-3.5" />
                              )}
                              <span>{batchSyncing ? 'Syncing…' : 'Sync & Review'}</span>
                            </button>
                            {unreviewedOnlineGames.length > 0 && (
                              <button
                                type="button"
                                disabled={batchSyncing}
                                onClick={() => void runBatchReview(unreviewedOnlineGames)}
                                className="min-h-[34px] px-2.5 rounded-lg app-secondary-btn text-[11px] font-semibold shrink-0 disabled:opacity-50"
                              >
                                Review ({unreviewedOnlineGames.length})
                              </button>
                            )}
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              cancelBatchRef.current = true;
                            }}
                            className="w-full min-h-[34px] px-3 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-600 dark:text-rose-400 text-[11px] font-semibold inline-flex items-center justify-center gap-1.5"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Stop review (keep progress)</span>
                          </button>
                        )}
                      </div>

                      {batchProgress && (
                        <div className="space-y-1">
                          <div className="h-1.5 w-full rounded-full app-surface-subtle overflow-hidden">
                            <div
                              className="h-full transition-all duration-150"
                              style={{
                                backgroundColor: 'var(--app-primary)',
                                width: `${Math.min(
                                  100,
                                  Math.round(
                                    (((batchProgress.gameIdx - 1) +
                                      batchProgress.moveDone / Math.max(1, batchProgress.moveTotal)) /
                                      Math.max(1, batchProgress.gameTotal)) *
                                      100
                                  )
                                )}%`,
                              }}
                            />
                          </div>
                          <div className="text-[10px] font-mono app-muted tabular-nums flex items-center justify-between">
                            <span>
                              Game {batchProgress.gameIdx}/{batchProgress.gameTotal}
                            </span>
                            <span>
                              Move {batchProgress.moveDone}/{batchProgress.moveTotal}
                            </span>
                          </div>
                        </div>
                      )}

                      {batchStatusText && (
                        <p className="text-[10.5px] app-muted leading-snug">{batchStatusText}</p>
                      )}
                    </div>
                  )}

                  {loadingOnline && filteredOnlineGames.length === 0 ? (
                    <div className="py-8 flex items-center justify-center gap-2 text-xs app-muted">
                      <Loader2 className="w-4 h-4 animate-spin" style={{color: 'var(--app-primary)'}} />
                      <span>Loading Chess.com &amp; Lichess games…</span>
                    </div>
                  ) : filteredOnlineGames.length === 0 ? (
                    <div className="py-8 text-center text-xs app-muted">
                      {isOnline ? 'No recent online games found.' : 'Offline — connect to fetch online games.'}
                    </div>
                  ) : (
                    <div className="divide-y app-border-subtle">
                      {filteredOnlineGames.map((g) => (
                        <div
                          key={g.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => onLoadGame(g, undefined, 'games')}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onLoadGame(g, undefined, 'games');
                            }
                          }}
                          className="w-full cursor-pointer py-2.5 flex items-center justify-between gap-2 text-left app-hover rounded-lg px-1 -mx-1"
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="text-[13px] font-semibold truncate flex items-center gap-1">
                              {onOpenPlayerProfile && !isGenericPlayerLabel(g.white) ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const resolved = resolveFollowedPlayerByName(g.white, followedPlayers);
                                    if (resolved) onOpenPlayerProfile(resolved);
                                  }}
                                  className="truncate hover:underline text-left"
                                >
                                  {g.white}
                                </button>
                              ) : (
                                <span className="truncate">{g.white}</span>
                              )}
                              <span className="opacity-40 font-normal shrink-0">vs</span>
                              {onOpenPlayerProfile && !isGenericPlayerLabel(g.black) ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const resolved = resolveFollowedPlayerByName(g.black, followedPlayers);
                                    if (resolved) onOpenPlayerProfile(resolved);
                                  }}
                                  className="truncate hover:underline text-left"
                                >
                                  {g.black}
                                </button>
                              ) : (
                                <span className="truncate">{g.black}</span>
                              )}
                            </div>
                            <div className="text-[11px] app-muted truncate tabular-nums flex items-center gap-1.5">
                              <span>
                                {g.source === 'chess.com' ? 'Chess.com' : 'Lichess'} · {g.date} · {g.moveCount}m
                                {g.openingName ? ` · ${g.openingName}` : ''}
                              </span>
                              {g.summary && (
                                <span
                                  className="font-mono font-semibold shrink-0"
                                  style={{color: 'var(--app-primary)'}}
                                >
                                  ·{' '}
                                  {(g.playerColor === 'b'
                                    ? g.summary.blackAccuracy
                                    : g.summary.whiteAccuracy
                                  ).toFixed(0)}
                                  %
                                </span>
                              )}
                            </div>
                          </div>
                          <span className="font-mono text-xs font-bold shrink-0">{g.result}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: ONLINE PLATFORM RATINGS */}
          {tab === 'online' && (
            <div className="space-y-5">
              {!onlineSeed ? (
                <div className="py-10 text-center space-y-3">
                  <p className="text-xs app-muted">
                    Link your Chess.com or Lichess username to see live ratings, peaks, and win/loss stats.
                  </p>
                  <button
                    type="button"
                    onClick={onEditProfile}
                    className="min-h-[38px] px-4 rounded-xl app-primary-btn text-xs font-semibold"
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
                    <div className="py-8 flex items-center justify-center gap-2 text-xs app-muted">
                      <Loader2 className="w-4 h-4 animate-spin" style={{color: 'var(--app-primary)'}} />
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
                          className="text-[11px] app-accent-text inline-flex items-center gap-1 hover:underline"
                        >
                          Profile <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {onlineData.chessCom.ratings.map((r) => (
                          <div
                            key={r.label}
                            className="p-3 rounded-xl app-card"
                          >
                            <div className="flex justify-between text-[11px] app-muted">
                              <span>{r.label}</span>
                              {r.best ? <span className="font-mono">Peak {r.best}</span> : null}
                            </div>
                            <div className="font-mono text-lg font-bold tabular-nums">{r.rating ?? '—'}</div>
                            <div className="text-[10.5px] font-mono app-muted tabular-nums">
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
                          className="text-[11px] app-accent-text inline-flex items-center gap-1 hover:underline"
                        >
                          Profile <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {onlineData.lichess.perfs.map((p) => (
                          <div
                            key={p.label}
                            className="p-3 rounded-xl app-card"
                          >
                            <div className="flex justify-between text-[11px] app-muted">
                              <span>{p.label}</span>
                              {p.rd !== undefined ? <span className="font-mono">±{p.rd}</span> : null}
                            </div>
                            <div className="font-mono text-lg font-bold tabular-nums">{p.rating}</div>
                            <div className="text-[10.5px] font-mono app-muted tabular-nums">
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
                <span className="text-xs app-muted">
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
                    className="min-h-[32px] px-2.5 rounded-lg app-card text-[11px] font-semibold inline-flex items-center gap-1.5 hover:opacity-85 transition-opacity"
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>Find players</span>
                  </button>
                )}
              </div>

              {followedPlayers.length === 0 ? (
                <div className="py-10 text-center space-y-3">
                  <p className="text-xs app-muted max-w-xs mx-auto">
                    Follow grandmasters, friends, or Top 25 players to check their portraits, ratings, and recent games right here.
                  </p>
                  {onOpenFindPlayer && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenFindPlayer();
                        onClose();
                      }}
                      className="min-h-[38px] px-4 rounded-xl app-primary-btn text-xs font-semibold transition-colors"
                    >
                      Find players
                    </button>
                  )}
                </div>
              ) : (
                <div className="divide-y app-border-subtle">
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
                          className="flex-1 min-w-0 flex items-center gap-3 text-left rounded-lg px-1 -mx-1 py-1 app-hover transition-colors"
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
                            <div className="text-[11px] app-muted truncate">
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
                              <div className="text-[10px] app-muted">{primaryRating.label}</div>
                            </div>
                          )}
                          {onOpenPlayerProfile && (
                            <ChevronRight className="w-4 h-4 app-muted shrink-0" />
                          )}
                        </button>
                        {onToggleFollow && (
                          <button
                            type="button"
                            onClick={() => onToggleFollow(p)}
                            aria-label={`Unfollow ${p.displayName}`}
                            title={`Unfollow ${p.displayName}`}
                            className="min-h-[36px] min-w-[36px] rounded-lg inline-flex items-center justify-center app-muted hover:text-rose-500 hover:bg-rose-500/10 transition-colors shrink-0"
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

export const OpeningPerformanceSection: React.FC<{games: SavedGame[]}> = ({games}) => {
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
    <div className="rounded-2xl app-card p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider">
            Opening Performance
          </h3>
          <p className="text-[11px] app-muted">
            Score % = (Wins + ½ Draws) / Games
          </p>
        </div>
        <div className="flex items-center gap-1 p-0.5 rounded-lg" style={{backgroundColor: 'var(--app-surface)'}}>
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
                  ? {backgroundColor: 'var(--app-primary)', color: 'var(--app-primary-ink)'}
                  : {color: 'var(--app-muted)'}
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
                    borderColor: 'var(--app-primary-border)',
                    backgroundColor: 'var(--app-primary-soft)',
                    color: 'var(--app-primary)',
                  }
                : {borderColor: 'var(--app-border)', color: 'var(--app-muted)'}
            }
          >
            {opt.label}
          </button>
        ))}
      </div>

      {rows.length === 0 ? (
        <div className="py-4 text-center text-xs app-muted">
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
                    <span className="app-muted">
                      {r.games}g · {r.wins}W/{r.draws}D/{r.losses}L
                    </span>
                    <span
                      className={`font-bold ${
                        r.winRate <= 40 ? 'text-rose-500' : ''
                      }`}
                      style={r.winRate >= 55 ? {color: 'var(--app-primary)'} : undefined}
                    >
                      {r.winRate}%
                    </span>
                  </div>
                </div>
                <div className="h-2 w-full rounded-full overflow-hidden flex" style={{backgroundColor: 'var(--app-border)'}}>
                  {wPct > 0 && (
                    <div
                      className="h-full"
                      style={{width: `${wPct}%`, backgroundColor: 'var(--app-primary)'}}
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

