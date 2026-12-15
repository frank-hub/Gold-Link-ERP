import React, { useState } from 'react';
import { errorMessages } from '../lib/api';
import {
  estimateWorkingDays,
  todayIso,
  type ApiLeaveType,
  type HrEmployee,
  type LeaveBalanceSummary,
  type SubmitLeaveInput,
} from '../lib/hr';

interface LeaveRequestModalProps {
  title: string;
  /** HR and Admin pick who the leave is for. Leave this out for "my own leave". */
  employees?: HrEmployee[];
  defaultEmployeeId?: number | null;
  /** The person's own balances, for the hint under the form (only used without a picker). */
  ownBalances?: LeaveBalanceSummary[];
  leaveTypes: ApiLeaveType[];
  /** Throws an ApiError when the server refuses; the reason is shown inside the form. */
  onSubmit: (input: SubmitLeaveInput) => Promise<void>;
  onClose: () => void;
}

const inputClass = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm';
const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

export const LeaveRequestModal: React.FC<LeaveRequestModalProps> = ({
  title,
  employees,
  defaultEmployeeId,
  ownBalances = [],
  leaveTypes,
  onSubmit,
  onClose,
}) => {
  const activeTypes = leaveTypes.filter((t) => t.is_active);
  const picker = employees !== undefined;
  const initialEmployee = picker ? (employees.find((e) => e.apiId === defaultEmployeeId) ?? employees[0]) : undefined;

  const [employeeId, setEmployeeId] = useState(initialEmployee ? String(initialEmployee.apiId) : '');
  const [typeId, setTypeId] = useState(String(activeTypes[0]?.id ?? ''));
  const [start, setStart] = useState(todayIso());
  const [end, setEnd] = useState(todayIso());
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const estimate = estimateWorkingDays(start, end);
  const selectedType = activeTypes.find((t) => String(t.id) === typeId);
  const balances = picker
    ? (employees.find((e) => String(e.apiId) === employeeId)?.leaveBalances ?? [])
    : ownBalances;
  const balance = selectedType ? balances.find((b) => b.leaveType === selectedType.name) : undefined;

  let hint: { text: string; warn: boolean } | null = null;
  if (selectedType && !selectedType.deducts_balance) {
    hint = { text: `${selectedType.name} leave is not deducted from a balance.`, warn: false };
  } else if (selectedType && balance) {
    const over = estimate > balance.remaining;
    hint = {
      text: over
        ? `${selectedType.name}: only ${days(balance.remaining)} remaining, so ${days(estimate)} will be refused.`
        : `${selectedType.name}: ${days(balance.remaining)} remaining of ${balance.entitled} (${balance.used} used).`,
      warn: over,
    };
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if ((picker && !employeeId) || !typeId) {
      setErrors([picker ? 'Choose the employee and the leave type.' : 'Choose the leave type.']);
      return;
    }
    if (end < start) {
      setErrors(['The end date cannot be before the start date.']);
      return;
    }
    if (estimate === 0) {
      setErrors(['The selected dates fall on a weekend, so there are no working days to take off.']);
      return;
    }
    setSaving(true);
    setErrors([]);
    try {
      await onSubmit({
        ...(picker ? { employeeId: Number(employeeId) } : {}),
        leaveTypeId: Number(typeId),
        startDate: start,
        endDate: end,
        reason: reason.trim(),
      });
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
      aria-labelledby="add-leave-title"
    >
      <form onSubmit={handleSubmit} noValidate className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
        <h3 id="add-leave-title" className="text-lg font-display font-bold text-[#0F233A]">
          {title}
        </h3>
        <div className={picker ? 'grid grid-cols-2 gap-3' : ''}>
          {picker && (
            <div>
              <label htmlFor="lv-emp" className="block text-xs font-medium text-slate-700 mb-1">Employee</label>
              <select id="lv-emp" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} className={`${inputClass} bg-white`}>
                {employees.map((emp) => (
                  <option key={emp.apiId} value={emp.apiId}>{emp.name}</option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label htmlFor="lv-type" className="block text-xs font-medium text-slate-700 mb-1">Leave Type</label>
            <select id="lv-type" value={typeId} onChange={(e) => setTypeId(e.target.value)} className={`${inputClass} bg-white`}>
              {activeTypes.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="lv-start" className="block text-xs font-medium text-slate-700 mb-1">Start Date</label>
            <input id="lv-start" type="date" value={start} onChange={(e) => setStart(e.target.value)} className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-mono-num" />
          </div>
          <div>
            <label htmlFor="lv-end" className="block text-xs font-medium text-slate-700 mb-1">End Date</label>
            <input id="lv-end" type="date" value={end} onChange={(e) => setEnd(e.target.value)} className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-mono-num" />
          </div>
        </div>
        <div className="space-y-1">
          <p data-testid="leave-days" className="text-xs text-slate-600">
            About <strong className="font-mono-num text-[#0F233A]">{estimate}</strong> working day{estimate === 1 ? '' : 's'} (Mon–Fri). The system confirms the exact count.
          </p>
          {hint && (
            <p data-testid="leave-balance-hint" className={`text-xs ${hint.warn ? 'text-[#B91C1C] font-medium' : 'text-slate-600'}`}>
              {hint.text}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="lv-reason" className="block text-xs font-medium text-slate-700 mb-1">Reason</label>
          <input id="lv-reason" type="text" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Scheduled family travel" className={inputClass} />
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
          <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C] disabled:opacity-60">
            {saving ? 'Submitting…' : 'Submit Request'}
          </button>
        </div>
      </form>
    </div>
  );
};
