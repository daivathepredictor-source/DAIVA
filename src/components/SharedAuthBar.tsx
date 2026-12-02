import React, { useMemo, useState } from 'react';
import { LogOut, ShieldCheck, X } from 'lucide-react';
import { useFirebase } from './FirebaseProvider';
import { getPendingLocalTransferCount } from '../utils/firestoreConnections';

interface SharedAuthBarProps {
  onNotify?: (msg: string, type: 'success' | 'error' | 'info') => void;
  sharedCount?: number;
}

function formatGoogleAuthError(err: any): string {
  const code = String(err?.code || '');
  if (code === 'auth/popup-blocked') {
    return 'Sign-in popup was blocked by your mobile browser. Allow popups for this site and try again.';
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Google sign-in popup was closed before completing.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'This domain is not authorized for Google Sign-In. Open the app from its hosted URL.';
  }
  return err?.message || 'Google sign-in was cancelled or blocked.';
}

export const SharedAuthBar: React.FC<SharedAuthBarProps> = ({
  onNotify,
  sharedCount = 0,
}) => {
  const { user, isVerified, transferredCount, cloudError, clearCloudError, signInWithGoogle, logout } = useFirebase();
  const [isGoogleLoading, setIsGoogleLoading] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const pendingLocalCount = useMemo(() => getPendingLocalTransferCount(), []);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setIsGoogleLoading(true);
    try {
      await signInWithGoogle();
      onNotify?.('Signed in with Google. Shared space synced.', 'success');
    } catch (err: any) {
      setAuthError(formatGoogleAuthError(err));
    } finally {
      setIsGoogleLoading(false);
    }
  };

  if (user && isVerified) {
    return (
      <div className="space-y-2">
        <div className="rounded-2xl bg-emerald-950/35 border border-emerald-500/30 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4.5 h-4.5 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-emerald-200 font-mono uppercase">
                  ROHINI Account Linked
                </span>
                <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/30 text-[10px] font-mono text-emerald-300 truncate max-w-[200px] sm:max-w-[240px]">
                  {user.email}
                </span>
                {transferredCount > 0 && (
                  <span className="px-2 py-0.5 rounded bg-sky-500/20 border border-sky-400/30 text-[10px] font-mono text-sky-200">
                    Profile synced
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-300 mt-0.5">
                {sharedCount} seeker profile(s) in ROHINI. One single linked profile per Google account; connection requests always originate from your linked profile.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void logout()}
            className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-rose-500/20 border border-white/15 hover:border-rose-400/40 text-[11px] font-mono text-slate-300 hover:text-rose-200 flex items-center gap-1.5 self-end sm:self-center shrink-0 cursor-pointer transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>

        {cloudError && (
          <div className="rounded-xl bg-rose-950/70 border border-rose-500/40 px-3 py-2 text-[11px] text-rose-200 flex items-center justify-between gap-2">
            <span className="break-words">{cloudError}</span>
            <button
              type="button"
              onClick={clearCloudError}
              className="p-1 text-rose-300 hover:text-white shrink-0 cursor-pointer"
              aria-label="Dismiss sync notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-slate-900/90 border border-blue-500/30 p-3.5 sm:p-4 space-y-3 shadow-lg">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-400/40 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4.5 h-4.5 text-blue-300" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-bold text-blue-100 font-mono uppercase">
              ROHINI Network (Google Sign-In Required)
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Each Google account holds one verified profile in ROHINI so connections remain authentic.
              {pendingLocalCount > 0
                ? ' Your saved local profile will link automatically on sign-in.'
                : ''}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={isGoogleLoading}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 h-9 px-4 rounded-xl bg-white text-slate-800 hover:bg-slate-100 text-xs font-medium shadow-sm transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
            <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
          </svg>
          <span>{isGoogleLoading ? 'Signing in...' : 'Sign in with Google'}</span>
        </button>
      </div>

      {(authError || cloudError) && (
        <div className="rounded-xl bg-rose-950/70 border border-rose-500/40 px-3 py-2 text-[11px] text-rose-200 leading-relaxed flex items-center justify-between gap-2">
          <span className="break-words">{authError || cloudError}</span>
          <button
            type="button"
            onClick={() => {
              setAuthError(null);
              clearCloudError();
            }}
            className="p-1 text-rose-300 hover:text-white shrink-0 cursor-pointer"
            aria-label="Dismiss error"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
