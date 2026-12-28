import React, { useState } from 'react';
import { ArrowLeft, Mail } from 'lucide-react';
import { requestPasswordReset } from '../lib/auth';
import { errorMessages } from '../lib/api';
import { AuthLayout, inputClass, primaryButtonClass } from './AuthLayout';

export const ForgotPasswordView: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid Goldlink work email address.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await requestPasswordReset(email);
      setSent(true);
    } catch (err) {
      setError(errorMessages(err)[0]);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout>
      <div>
        <h2 className="text-2xl font-display font-bold text-[#0F233A]">Reset your password</h2>
        <p className="text-sm text-slate-600 mt-1">
          Enter your work email and we will send you a link to choose a new password.
        </p>
      </div>

      {sent ? (
        <div role="status" className="rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-3 py-3 text-sm text-[#166534]">
          If that email belongs to an account, a reset link is on its way. It can take a few minutes to arrive, so check
          your spam folder too.
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label htmlFor="reset-email" className="block text-xs font-medium text-slate-700 mb-1.5">
              Work Email
            </label>
            <div className="relative">
              <Mail className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                id="reset-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError(null);
                }}
                placeholder="g.wanjiku@goldlinknetworks.co.ke"
                className={`${inputClass} pl-9 pr-3`}
              />
            </div>
          </div>

          {error && (
            <div role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
              {error}
            </div>
          )}

          <button type="submit" disabled={submitting} className={primaryButtonClass}>
            {submitting ? 'Sending…' : 'Send Reset Link'}
          </button>
        </form>
      )}

      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#124273] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#124273] rounded"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Back to sign in</span>
      </button>
    </AuthLayout>
  );
};
