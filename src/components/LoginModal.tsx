import React, {useCallback, useEffect, useState} from 'react';
import {Cloud, LogOut, X, CheckCircle2, AlertCircle, Sparkles, RefreshCw} from 'lucide-react';
import {signInWithGoogle, signOutFromGoogle} from '../chess/firebaseSync';
import {User as FirebaseUser} from 'firebase/auth';

interface LoginModalProps {
  open: boolean;
  currentUser: FirebaseUser | null;
  syncing?: boolean;
  isActiveOnlineGame?: boolean;
  lastSyncAt?: string | null;
  onSyncNow?: () => void;
  onLoginSuccess: (user: FirebaseUser) => void;
  onLogout: () => void;
  onClose: () => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({
  open,
  currentUser,
  syncing = false,
  isActiveOnlineGame = false,
  lastSyncAt,
  onSyncNow,
  onLoginSuccess,
  onLogout,
  onClose,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmSignOut, setConfirmSignOut] = useState(false);

  const handleSafeClose = useCallback(() => {
    if (loading) return;
    setError(null);
    setConfirmSignOut(false);
    onClose();
  }, [loading, onClose]);

  useEffect(() => {
    if (!open) return;
    setConfirmSignOut(false);
    setError(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleSafeClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, handleSafeClose]);

  if (!open) return null;

  const formatLastSync = (iso?: string | null) => {
    if (!iso) return 'Not synced yet';
    try {
      return new Date(iso).toLocaleString([], {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return 'Recently';
    }
  };

  const formatAuthError = (err: any): string => {
    const code = String(err?.code || '');
    const msg = String(err?.message || '');
    if (code === 'auth/unauthorized-domain') {
      return `This domain (${window.location.hostname}) is not authorized in Firebase Auth. Add it under Firebase Console → Authentication → Settings → Authorized domains.`;
    }
    if (
      code === 'CREDENTIAL_NOT_AVAILABLE' ||
      msg.includes('Account reauth failed') ||
      msg.includes('[16]') ||
      msg.includes('No credentials available')
    ) {
      return 'Android Google Sign-In needs app com.shatranj.chess and its APK SHA-1 fingerprint registered in Firebase Console → Project Settings, plus a Google account signed in on this device.';
    }
    if (code === 'auth/network-request-failed') {
      return 'Network error while contacting Google Sign-In. Check your internet connection and try again.';
    }
    if (code === 'auth/popup-blocked') {
      return 'Sign-in popup was blocked by your browser. Please allow popups for this site and try again.';
    }
    return msg || 'Google Sign-In failed. Please try again.';
  };

  const handleGoogleSignIn = async () => {
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const user = await signInWithGoogle();
      if (user) {
        onLoginSuccess(user);
        onClose();
      }
    } catch (err: any) {
      console.error(err);
      setError(formatAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleSignOut = async () => {
    if (loading) return;
    if (isActiveOnlineGame && !confirmSignOut) {
      setConfirmSignOut(true);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await signOutFromGoogle();
      setConfirmSignOut(false);
      onLogout();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to sign out.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] bg-black/60 backdrop-blur-sm"
      onClick={handleSafeClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-3xl app-modal p-6 space-y-5 relative"
      >
        <button
          type="button"
          onClick={handleSafeClose}
          aria-label="Close"
          className="absolute right-4 top-4 p-1.5 rounded-xl app-muted app-hover transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        {currentUser ? (
          <div className="space-y-4 pt-1 text-center">
            <div className="relative inline-block">
              {currentUser.photoURL ? (
                <img
                  src={currentUser.photoURL}
                  alt={currentUser.displayName || 'User'}
                  className="w-16 h-16 rounded-full mx-auto object-cover border-2 shadow-md"
                  style={{borderColor: 'var(--app-primary)'}}
                />
              ) : (
                <div
                  className="w-16 h-16 rounded-full mx-auto font-bold text-xl flex items-center justify-center app-accent-soft"
                  style={{color: 'var(--app-primary)'}}
                >
                  {currentUser.displayName ? currentUser.displayName[0].toUpperCase() : 'U'}
                </div>
              )}
              <span
                className="absolute bottom-0 right-0 w-4 h-4 rounded-full border-2"
                style={{backgroundColor: 'var(--app-primary)', borderColor: 'var(--app-drawer-bg)'}}
              />
            </div>

            <div>
              <h2 className="font-display text-base font-bold">
                {currentUser.displayName || 'Chess Player'}
              </h2>
              <p className="text-xs app-muted truncate max-w-xs mx-auto">
                {currentUser.email}
              </p>
            </div>

            <div className="p-3 rounded-2xl app-accent-soft text-xs text-left flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" style={{color: 'var(--app-primary)'}} />
              <div className="space-y-0.5">
                <span className="font-semibold block">Cloud Account Connected</span>
                <span className="text-[11px] opacity-85 block">
                  Last synced: {formatLastSync(lastSyncAt)}
                </span>
                <span className="text-[11px] opacity-75 block">
                  Ratings, games, puzzles, blindfold stats &amp; settings merge safely across devices.
                </span>
              </div>
            </div>

            <p className="text-[11px] app-muted leading-snug px-1">
              Signing out keeps your saved games and ratings on this device. You can sign back in anytime.
            </p>

            {confirmSignOut && (
              <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-left text-xs text-amber-700 dark:text-amber-300 space-y-1">
                <div className="font-semibold">Leave active online game?</div>
                <p className="text-[11px] opacity-90 leading-snug">
                  You’re currently in an online match. Tap <strong>Confirm sign out</strong> again to disconnect.
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              {onSyncNow && (
                <button
                  type="button"
                  onClick={onSyncNow}
                  disabled={syncing || loading}
                  className="min-h-[42px] rounded-xl app-primary-btn text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  <span>{syncing ? 'Syncing…' : 'Sync Now'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleSignOut()}
                disabled={loading}
                className={`min-h-[42px] rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 ${
                  confirmSignOut
                    ? 'bg-rose-600 border-rose-600 text-white hover:bg-rose-500'
                    : 'border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10'
                } ${onSyncNow ? '' : 'col-span-2'}`}
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{confirmSignOut ? 'Confirm sign out' : 'Sign out'}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4 pt-1 text-center">
            <div
              className="w-12 h-12 rounded-2xl app-accent-soft mx-auto flex items-center justify-center"
              style={{color: 'var(--app-primary)'}}
            >
              <Cloud className="w-6 h-6" />
            </div>

            <div className="space-y-1">
              <h2 className="font-display text-lg font-bold">Sign in with Google</h2>
              <p className="text-xs app-muted leading-relaxed px-2">
                Connect your account to sync games across devices, challenge friends online, and keep your Glicko-2 rating safe.
              </p>
            </div>

            {error && (
              <div className="flex items-center gap-2 text-xs text-rose-500 bg-rose-500/10 p-3 rounded-xl text-left">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={loading}
              className="w-full min-h-[46px] rounded-2xl app-card hover:opacity-90 font-medium text-xs flex items-center justify-center gap-3 transition-opacity shadow-sm disabled:opacity-50"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24">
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
              <span>{loading ? 'Signing in with Google…' : 'Continue with Google'}</span>
            </button>

            <div className="flex items-center justify-center gap-1.5 text-[11px] app-muted pt-1">
              <Sparkles className="w-3.5 h-3.5" style={{color: 'var(--app-primary)'}} />
              <span>One-click Google authentication · No passwords to remember</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
