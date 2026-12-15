import React, { useState } from 'react';
import { ArrowRight, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { loginErrorMessage } from '../lib/auth';
import { AuthLayout, inputClass, primaryButtonClass } from './AuthLayout';

interface LoginViewProps {
  /** Extra message from the parent (e.g. "Password updated"). A session-expired notice comes from the auth context. */
  notice?: string | null;
  onForgotPassword: () => void;
}

export const LoginView: React.FC<LoginViewProps> = ({ notice, onForgotPassword }) => {
  const { signIn, notice: sessionNotice, clearNotice } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const banner = notice ?? sessionNotice;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid Goldlink work email address.');
      return;
    }
    if (!password) {
      setError('Enter your password.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await signIn(email, password);
      // On success the app swaps to the workspace, so there is nothing more to do here.
    } catch (err) {
      setError(loginErrorMessage(err));
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout>
      <div>
        <h2 className="text-2xl font-display font-bold text-[#0F233A]">Sign in to Goldlink ERP</h2>
        <p className="text-sm text-slate-600 mt-1">Enter your staff credentials to open your department workspace.</p>
      </div>

      {banner && (
        <div role="status" className="rounded-lg border border-[#BAE6FD] bg-[#F0F9FF] px-3 py-2 text-xs text-[#075985]">
          {banner}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label htmlFor="login-email" className="block text-xs font-medium text-slate-700 mb-1.5">
            Work Email
          </label>
          <div className="relative">
            <Mail className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setError(null);
                clearNotice();
              }}
              placeholder="g.wanjiku@goldlinknetworks.co.ke"
              className={`${inputClass} pl-9 pr-3`}
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="login-password" className="block text-xs font-medium text-slate-700">
              Password
            </label>
            <button
              type="button"
              onClick={onForgotPassword}
              className="text-xs font-medium text-[#124273] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#124273] rounded"
            >
              Forgot password?
            </button>
          </div>
          <div className="relative">
            <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setError(null);
              }}
              placeholder="Enter your password"
              className={`${inputClass} pl-9 pr-10`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 hover:text-[#0F233A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#124273]"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {error && (
          <div role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
            {error}
          </div>
        )}

        <button type="submit" disabled={submitting} className={primaryButtonClass}>
          <span>{submitting ? 'Signing in…' : 'Sign In to Workspace'}</span>
          {!submitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
        </button>
      </form>
    </AuthLayout>
  );
};
