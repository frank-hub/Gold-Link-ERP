import React, { useState } from 'react';
import { errorMessages } from '../lib/api';
import type { HrLeaveRequest, LeaveBalanceSummary } from '../lib/hr';

interface LeaveReviewModalProps {
  request: HrLeaveRequest;
  decision: 'approve' | 'reject';
  /** The employee's balance for this leave type, when it comes off a balance. */
  balance?: LeaveBalanceSummary;
  /** Throws an ApiError when the server refuses; the reason is shown here. */
  onConfirm: (note: string) => Promise<void>;
  onClose: () => void;
}

export const LeaveReviewModal: React.FC<LeaveReviewModalProps> = ({ request, decision, balance, onConfirm, onClose }) => {
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const approving = decision === 'approve';
  const overBalance = approving && balance !== undefined && request.days > balance.remaining;

  const handleConfirm = async () => {
    if (saving) return;
    setSaving(true);
    setErrors([]);
    try {
      await onConfirm(note.trim());
      onClose();
    } catch (err) {
      setErrors(errorMessages(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="review-leave-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
        <h3 id="review-leave-title" className="text-lg font-display font-bold text-[#0F233A]">
          {approving ? 'Approve' : 'Reject'} leave request
        </h3>

        <dl className="rounded-lg bg-slate-50 px-4 py-3 text-xs grid grid-cols-[auto,1fr] gap-x-4 gap-y-1.5">
          <dt className="text-slate-500">Employee</dt>
          <dd className="font-medium text-[#0F233A]">{request.employeeName}</dd>
          <dt className="text-slate-500">Leave type</dt>
          <dd className="text-[#0F233A]">{request.leaveType}</dd>
          <dt className="text-slate-500">Dates</dt>
          <dd className="font-mono-num text-[#0F233A]">{request.startDate} to {request.endDate}</dd>
          <dt className="text-slate-500">Working days</dt>
          <dd className="font-mono-num font-semibold text-[#0F233A]">{request.days}</dd>
          {request.reason && (
            <>
              <dt className="text-slate-500">Reason</dt>
              <dd className="text-[#0F233A]">{request.reason}</dd>
            </>
          )}
        </dl>

        {approving && balance && (
          <p data-testid="review-balance" className={`text-xs ${overBalance ? 'text-[#B91C1C] font-medium' : 'text-slate-600'}`}>
            {overBalance
              ? `Only ${balance.remaining} day(s) of ${request.leaveType} remain, so approving will be refused.`
              : `Approving takes ${request.days} day(s) off their ${request.leaveType} balance: ${balance.remaining} remaining now, ${balance.remaining - request.days} after.`}
          </p>
        )}

        <div>
          <label htmlFor="review-note" className="block text-xs font-medium text-slate-700 mb-1">
            Note <span className="font-normal text-slate-500">(optional, the employee can see it)</span>
          </label>
          <textarea
            id="review-note"
            rows={3}
            maxLength={255}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={approving ? 'Enjoy the break' : 'Please pick different dates: the team is short that week'}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        {errors.length > 0 && (
          <div role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C] space-y-1">
            {errors.map((m) => (
              <div key={m}>{m}</div>
            ))}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50">
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleConfirm}
            className={`px-4 py-2 rounded-lg text-white text-xs font-medium disabled:opacity-60 ${
              approving ? 'bg-[#116B43] hover:bg-[#0D5434]' : 'bg-[#B91C1C] hover:bg-[#991B1B]'
            }`}
          >
            {saving ? 'Saving…' : approving ? 'Approve Request' : 'Reject Request'}
          </button>
        </div>
      </div>
    </div>
  );
};
