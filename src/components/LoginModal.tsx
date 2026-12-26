import React, {useState} from 'react';
import {Cloud, LogOut, User, X, CheckCircle2, AlertCircle, Sparkles} from 'lucide-react';
import {signInWithGoogle, signOutFromGoogle} from '../chess/firebaseSync';
import {User as FirebaseUser} from 'firebase/auth';

interface LoginModalProps {
  open: boolean;
  currentUser: FirebaseUser | null;
  onLoginSuccess: (user: FirebaseUser) => void;
  onLogout: () => void;
  onClose: () => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({
  open,
  currentUser,
  onLoginSuccess,
  onLogout,
  onClose,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleGoogleSignIn = async () => {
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
      setError(err?.message || 'Google Sign-In failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSignOut = async () => {
    setLoading(true);
    try {
      await signOutFromGoogle();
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
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#111722] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 p-6 space-y-5 shadow-2xl relative"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-4 top-4 p-1.5 rounded-xl text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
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
                  className="w-16 h-16 rounded-full mx-auto object-cover border-2 border-emerald-500 shadow-md"
                />
              ) : (
                <div className="w-16 h-16 rounded-full mx-auto bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold text-xl flex items-center justify-center border border-emerald-500/30">
                  {currentUser.displayName ? currentUser.displayName[0].toUpperCase() : 'U'}
                </div>
              )}
              <span className="absolute bottom-0 right-0 w-4 h-4 rounded-full bg-emerald-500 border-2 border-white dark:border-[#111722]" />
            </div>

            <div>
              <h2 className="font-display text-base font-bold">
                {currentUser.displayName || 'Chess Player'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-xs mx-auto">
                {currentUser.email}
              </p>
            </div>

            <div className="p-3 rounded-2xl bg-emerald-500/8 border border-emerald-500/20 text-xs text-emerald-800 dark:text-emerald-300 text-left flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <span className="font-semibold block">Cloud Account Connected</span>
                <span className="text-[11px] opacity-85 block">
                  Your stats, ratings, and games sync automatically across devices. You appear as an active player in the online lobby.
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSignOut}
              disabled={loading}
              className="w-full min-h-[42px] rounded-xl border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        ) : (
          <div className="space-y-4 pt-1 text-center">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 mx-auto flex items-center justify-center">
              <Cloud className="w-6 h-6" />
            </div>

            <div className="space-y-1">
              <h2 className="font-display text-lg font-bold">Sign in with Google</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed px-2">
                Connect your account to sync games across devices, challenge other humans online, and keep your ratings safe.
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
              className="w-full min-h-[46px] rounded-2xl bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/80 font-medium text-xs flex items-center justify-center gap-3 transition-colors shadow-sm disabled:opacity-50"
            >
              {/* Google official 'G' SVG icon */}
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

            <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400 pt-1">
              <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
              <span>One-click Google authentication · No passwords to remember</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
