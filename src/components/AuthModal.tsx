'use client';

import { useEffect, useState } from 'react';
import { Eye, EyeOff, Loader2, Shield, X } from 'lucide-react';
import { apiClient, ApiError } from '@/lib/api-client';
import type { AuthUser } from '@/lib/types';

export function AuthModal({
  open,
  initialMode = 'login',
  onClose,
  onAuthenticated,
}: {
  open: boolean;
  initialMode?: 'login' | 'signup';
  onClose: () => void;
  onAuthenticated: (user: AuthUser) => void;
}) {
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMode(initialMode);
    setError(null);
  }, [initialMode, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res =
        mode === 'signup'
          ? await apiClient.signup({ email, password, displayName })
          : await apiClient.login({ email, password });
      onAuthenticated(res.user);
      setPassword('');
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-md rounded-2xl border border-white/10 bg-[#12161C] p-6 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign in dialog"
          className="absolute right-4 top-4 rounded-lg p-1.5 text-[#9AA4B2] hover:bg-white/5 hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-5">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#C8FF00]/10 px-2.5 py-1 text-[11px] font-semibold text-[#C8FF00]">
            <Shield className="h-3.5 w-3.5" />
            Secure Fan Account
          </div>
          <h2 id="auth-modal-title" className="mt-3 font-display text-2xl font-bold text-white">
            {mode === 'login' ? 'Welcome back' : 'Join the stadium'}
          </h2>
          <p className="mt-1 text-sm text-[#9AA4B2]">
            {mode === 'login'
              ? 'Sign in to predict overs, climb the leaderboard, and join live fan chat.'
              : 'Create a free fan account in seconds. Server-enforced roles keep matches fair.'}
          </p>
        </div>

        <div className="mb-5 grid grid-cols-2 rounded-xl bg-[#0B0D10] p-1 border border-white/5">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`rounded-lg py-2 text-sm font-semibold transition ${
              mode === 'login'
                ? 'bg-[#202733] text-white shadow'
                : 'text-[#9AA4B2] hover:text-white'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError(null);
            }}
            className={`rounded-lg py-2 text-sm font-semibold transition ${
              mode === 'signup'
                ? 'bg-[#202733] text-white shadow'
                : 'text-[#9AA4B2] hover:text-white'
            }`}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={submit} className="space-y-3.5">
          {mode === 'signup' && (
            <div>
              <label htmlFor="auth-name" className="mb-1.5 block text-xs font-medium text-[#CBD5E1]">
                Display Name
              </label>
              <input
                id="auth-name"
                type="text"
                required
                minLength={2}
                maxLength={40}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Vikram Fan"
                className="w-full rounded-xl border border-white/10 bg-[#0B0D10] px-3.5 py-2.5 text-sm text-white placeholder-[#687382] focus:border-[#C8FF00] focus:outline-none"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="mb-1.5 block text-xs font-medium text-[#CBD5E1]">
              Email Address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="fan@krikbuzz.live"
              className="w-full rounded-xl border border-white/10 bg-[#0B0D10] px-3.5 py-2.5 text-sm text-white placeholder-[#687382] focus:border-[#C8FF00] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="mb-1.5 block text-xs font-medium text-[#CBD5E1]">
              Password
            </label>
            <div className="relative">
              <input
                id="auth-password"
                type={showPwd ? 'text' : 'password'}
                required
                minLength={mode === 'signup' ? 8 : 1}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'signup' ? 'Minimum 8 characters' : 'Your password'}
                className="w-full rounded-xl border border-white/10 bg-[#0B0D10] py-2.5 pl-3.5 pr-10 text-sm text-white placeholder-[#687382] focus:border-[#C8FF00] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPwd((v) => !v)}
                aria-label={showPwd ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#9AA4B2] hover:text-white"
              >
                {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-[#FF3B5C]/40 bg-[#FF3B5C]/10 px-3 py-2 text-xs text-[#FFB5C2]"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#C8FF00] py-2.5 text-sm font-bold text-[#0B0D10] transition hover:bg-[#D8FF4D] disabled:opacity-60"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === 'login' ? 'Sign In' : 'Create Fan Account'}
          </button>
        </form>
      </div>
    </div>
  );
}
