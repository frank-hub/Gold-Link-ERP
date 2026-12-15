import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { useMyProfile } from '../hooks/useMyProfile';
import { submitLeaveRequest, type SubmitLeaveInput } from '../lib/hr';
import type { AuthUser } from '../types/erp';
import { LeaveRequestModal } from './LeaveRequestModal';
import { StatusTag } from './StatusTag';

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

/**
 * "My Profile & Leave": the signed-in person's own staff record, leave balances and leave history,
 * with a button to request leave for themselves. Used inside the HR tab and as its own page for
 * roles that cannot open the HR tab.
 */
export const MyProfilePanel: React.FC<{ user: AuthUser }> = ({ user }) => {
  const profile = useMyProfile();
  const [showRequest, setShowRequest] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  if (profile.status === 'loading') {
    return (
      <div role="status" className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        Loading your profile…
      </div>
    );
  }

  if (profile.status === 'error') {
    return (
      <div role="alert" className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-6 text-sm text-[#B91C1C] space-y-3">
        <div>Could not load your profile. {profile.error}</div>
        <button type="button" onClick={() => void profile.reload()} className="px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C]">
          Try Again
        </button>
      </div>
    );
  }

  if (profile.status === 'unlinked' || !profile.employee) {
    return (
      <div data-testid="my-profile-unlinked" className="rounded-xl border border-slate-200 bg-white p-6 space-y-2">
        <h3 className="text-base font-display font-bold text-[#0F233A]">{user.name}</h3>
        <p className="text-sm text-slate-600">
          You are signed in as <strong>{user.email}</strong> ({user.role}), but this account is not linked to a staff record yet,
          so there is no staff profile, leave balance or leave history to show. Ask HR to register you as an employee.
        </p>
      </div>
    );
  }

  const me = profile.employee;
  const canRequest = me.accountStatus === 'ACTIVE';
  const untracked = profile.leaveTypes.filter((t) => t.is_active && !t.deducts_balance).map((t) => t.name);

  const handleSubmit = async (input: SubmitLeaveInput) => {
    const created = await submitLeaveRequest(input); // no employee: it is always your own leave
    await profile.reload();
    setNotice(`Leave request submitted: ${Number(created.days)} working day(s), counted by the system. HR will review it.`);
  };

  return (
    <div data-testid="my-profile" className="space-y-6">
      {notice && (
        <div role="status" className="flex items-start justify-between gap-3 rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-3 py-2 text-xs text-[#166534]">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss message" className="shrink-0 rounded px-1 hover:bg-black/5">
            ×
          </button>
        </div>
      )}

      {/* Profile */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-4">
          <div aria-hidden="true" className="h-14 w-14 shrink-0 rounded-full bg-[#124273] text-white flex items-center justify-center text-lg font-display font-bold">
            {initials(me.name)}
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-lg font-display font-bold text-[#0F233A] truncate">{me.name}</h3>
            <div className="text-xs text-slate-500">{me.email}</div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full bg-[#124273]/10 px-2.5 py-1 text-xs font-semibold text-[#124273]">
              {me.systemRoleLabel}
            </span>
            <StatusTag
              label={me.accountStatus === 'ACTIVE' ? 'Active' : me.accountStatus === 'SUSPENDED' ? 'Suspended' : 'Terminated'}
              tone={me.accountStatus === 'ACTIVE' ? 'success' : 'danger'}
            />
          </div>
        </div>
        <dl className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4 text-sm">
          <div>
            <dt className="text-xs text-slate-500">Staff ID</dt>
            <dd className="font-mono-num font-semibold text-[#124273]">{me.code}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Department</dt>
            <dd className="text-[#0F233A]">{me.department}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Job title</dt>
            <dd className="text-[#0F233A]">{me.roleTitle}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Joined</dt>
            <dd className="font-mono-num text-[#0F233A]">{me.joinDate}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Phone</dt>
            <dd className="font-mono-num text-[#0F233A]">{me.phone || '—'}</dd>
          </div>
        </dl>
      </div>

      {/* Balances */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-display font-bold text-[#0F233A]">My leave balance this year</h3>
          {canRequest && (
            <button
              type="button"
              onClick={() => setShowRequest(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C] whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>Request Leave</span>
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {me.leaveBalances.map((b) => {
            const share = b.entitled > 0 ? Math.max(0, Math.min(100, (b.remaining / b.entitled) * 100)) : 0;
            return (
              <div key={b.leaveType} data-testid={`balance-${b.leaveType}`} className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs font-medium text-slate-500">{b.leaveType} leave</div>
                <div className="mt-1 font-mono-num text-2xl font-bold text-[#0F233A]">
                  {b.remaining} <span className="text-sm font-medium text-slate-500">days left</span>
                </div>
                <div className="mt-2 h-1.5 rounded-full bg-slate-100 overflow-hidden" aria-hidden="true">
                  <div className="h-full rounded-full bg-[#1594B3]" style={{ width: `${share}%` }} />
                </div>
                <div className="mt-1.5 font-mono-num text-[11px] text-slate-500">{b.used} used of {b.entitled}</div>
              </div>
            );
          })}
        </div>
        {untracked.length > 0 && (
          <p className="text-xs text-slate-500">
            {untracked.join(' and ')} leave {untracked.length === 1 ? 'is' : 'are'} recorded on requests but not deducted from a balance.
          </p>
        )}
      </div>

      {/* History */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 text-sm font-display font-bold text-[#0F233A]">My leave requests</div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-3 px-4">Leave Type</th>
                <th className="py-3 px-4">Dates & Duration</th>
                <th className="py-3 px-4">Reason</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {profile.requests.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-10 px-4 text-center text-sm text-slate-500">
                    You have not requested any leave yet.
                  </td>
                </tr>
              )}
              {profile.requests.map((r) => (
                <tr key={r.apiId}>
                  <td className="py-3 px-4 text-xs font-medium text-slate-700">{r.leaveType}</td>
                  <td className="py-3 px-4 font-mono-num text-xs text-slate-600">
                    <div>{r.startDate} to {r.endDate}</div>
                    <div className="font-semibold text-[#0F233A]">{r.days} days</div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 max-w-xs">{r.reason}</td>
                  <td className="py-3 px-4">
                    <StatusTag label={r.status} tone={r.status === 'Approved' ? 'success' : r.status === 'Rejected' ? 'danger' : 'warning'} />
                    {r.status !== 'Pending' && (
                      <div className="mt-1 text-[11px] text-slate-500">
                        {r.reviewedByName ? `by ${r.reviewedByName}` : ''}
                        {r.reviewNote ? `${r.reviewedByName ? ' · ' : ''}“${r.reviewNote}”` : ''}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showRequest && (
        <LeaveRequestModal
          title="Request Leave"
          leaveTypes={profile.leaveTypes}
          ownBalances={me.leaveBalances}
          onSubmit={handleSubmit}
          onClose={() => setShowRequest(false)}
        />
      )}
    </div>
  );
};
