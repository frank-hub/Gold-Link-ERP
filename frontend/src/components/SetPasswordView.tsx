import React, { useState } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { confirmPasswordReset } from '../lib/auth';
import { errorMessages } from '../lib/api';
import { AuthLayout, inputClass, primaryButtonClass } from './AuthLayout';

interface SetPasswordViewProps {
  /** From the emailed link: ?uid=...&token=... */
  uid: string;
  token: string;
  /** Called when the person is done and should go to the sign-in page. */
  onDone: () => void;
}

/** Used for both "forgot password" links and the first-time invite link sent to new staff. */
export const SetPasswordView: React.FC<SetPasswordViewProps> = ({ uid, token, onDone }) => {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (password.length < 8) {
      setErrors(['Use at least 8 characters.']);
      return;
    }
    if (password !== confirm) {
      setErrors(['The two passwords do not match.']);
      return;
    }
    setSubmitting(true);
    setErrors([]);
    try {
      await confirmPasswordReset(uid, token, password);
      setDone(true);
    } catch (err) {
      setErrors(errorMessages(err)); // lists every rule the password broke
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout>
      <div>
        <h2 className="text-2xl font-display font-bold text-[#0F233A]">Choose your password</h2>
        <p className="text-sm text-slate-600 mt-1">
          Use at least 8 characters. Avoid common passwords and ones made only of numbers.
        </p>
      </div>

      {done ? (
        <>
          <div role="status" className="rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-3 py-3 text-sm text-[#166534]">
            Your password is set. You can now sign in.
          </div>
          <button type="button" onClick={onDone} className={primaryButtonClass}>
            Go to Sign In
          </button>
        </>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label htmlFor="new-password" className="block text-xs font-medium text-slate-700 mb-1.5">
              New Password
            </label>
            <div className="relative">
              <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                id="new-password"
                type={show ? 'text' : 'password'}
                autoComplete="new-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setErrors([]);
                }}
                className={`${inputClass} pl-9 pr-10`}
              />
              <button
                type="button"
                onClick={() => setShow((prev) => !prev)}
                aria-label={show ? 'Hide passwords' : 'Show passwords'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 hover:text-[#0F233A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#124273]"
              >
                {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="confirm-password" className="block text-xs font-medium text-slate-700 mb-1.5">
              Confirm Password
            </label>
            <div className="relative">
              <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                id="confirm-password"
                type={show ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => {
                  setConfirm(e.target.value);
                  setErrors([]);
                }}
                className={`${inputClass} pl-9 pr-3`}
              />
            </div>
          </div>

          {errors.length > 0 && (
            <div role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C] space-y-1">
              {errors.map((message) => (
                <div key={message}>{message}</div>
              ))}
            </div>
          )}

          <button type="submit" disabled={submitting} className={primaryButtonClass}>
            {submitting ? 'Saving…' : 'Save Password'}
          </button>
        </form>
      )}
    </AuthLayout>
  );
};
