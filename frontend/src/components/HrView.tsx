import React, { useState } from 'react';
import { Check, Plus, Search, UserCheck, UserMinus, X } from 'lucide-react';
import type { Employee, LeaveDecisionStatus, LeaveRequest } from '../types/erp';
import { StatusTag } from './StatusTag';

interface HrViewProps {
  employees: Employee[];
  leaveRequests: LeaveRequest[];
  onToggleAttendance: (employeeId: string) => void;
  onAddEmployee: (emp: Omit<Employee, 'id' | 'attendanceStatus' | 'checkInTime'>) => void;
  onLeaveDecision: (requestId: string, decision: Exclude<LeaveDecisionStatus, 'Pending'>) => void;
  onSubmitLeave: (req: {
    employeeId: string;
    leaveType: 'Annual' | 'Sick' | 'Compassionate';
    startDate: string;
    endDate: string;
    days: number;
    reason: string;
  }) => void;
}

const DEPARTMENTS: Employee['department'][] = [
  'Sales & Commercial',
  'Warehouse & Logistics',
  'Finance & Admin',
  'Human Resources',
  'Marketing',
];

export const HrView: React.FC<HrViewProps> = ({
  employees,
  leaveRequests,
  onToggleAttendance,
  onAddEmployee,
  onLeaveDecision,
  onSubmitLeave,
}) => {
  const [activeTab, setActiveTab] = useState<'employees' | 'leave'>('employees');
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('All');

  const [showEmpModal, setShowEmpModal] = useState(false);
  const [empCode, setEmpCode] = useState('');
  const [empName, setEmpName] = useState('');
  const [empEmail, setEmpEmail] = useState('');
  const [empPhone, setEmpPhone] = useState('');
  const [empDept, setEmpDept] = useState<Employee['department']>('Sales & Commercial');
  const [empRole, setEmpRole] = useState('');

  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [leaveEmpId, setLeaveEmpId] = useState(employees[0]?.id ?? '');
  const [leaveType, setLeaveType] = useState<'Annual' | 'Sick' | 'Compassionate'>('Annual');
  const [leaveStart, setLeaveStart] = useState('2026-12-01');
  const [leaveEnd, setLeaveEnd] = useState('2026-12-03');
  const [leaveDays, setLeaveDays] = useState('3');
  const [leaveReason, setLeaveReason] = useState('');

  const filteredEmployees = employees.filter((emp) => {
    const q = search.trim().toLowerCase();
    const matchesQ =
      !q ||
      emp.name.toLowerCase().includes(q) ||
      emp.code.toLowerCase().includes(q) ||
      emp.roleTitle.toLowerCase().includes(q);
    const matchesDept = deptFilter === 'All' || emp.department === deptFilter;
    return matchesQ && matchesDept;
  });

  const pendingCount = leaveRequests.filter((l) => l.status === 'Pending').length;

  const handleCreateEmployee = (e: React.FormEvent) => {
    e.preventDefault();
    if (!empName.trim() || !empEmail.trim()) return;
    onAddEmployee({
      code: empCode.trim().toUpperCase() || `GLN-00${employees.length + 1}`,
      name: empName.trim(),
      email: empEmail.trim(),
      phone: empPhone.trim() || '+254 700 000 000',
      department: empDept,
      roleTitle: empRole.trim() || 'Operations Associate',
      leaveBalanceDays: 21,
      joinDate: '2026-11-24',
    });
    setShowEmpModal(false);
    setEmpCode('');
    setEmpName('');
    setEmpEmail('');
    setEmpPhone('');
    setEmpRole('');
  };

  const handleCreateLeave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveEmpId || Number(leaveDays) <= 0) return;
    onSubmitLeave({
      employeeId: leaveEmpId,
      leaveType,
      startDate: leaveStart,
      endDate: leaveEnd,
      days: Number(leaveDays),
      reason: leaveReason.trim() || 'Scheduled personal leave',
    });
    setShowLeaveModal(false);
    setLeaveReason('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg" role="tablist" aria-label="HR sections">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'employees'}
            onClick={() => setActiveTab('employees')}
            className={`px-4 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'employees'
                ? 'bg-white text-[#0F233A] shadow-sm'
                : 'text-slate-600 hover:text-[#0F233A]'
            }`}
          >
            Directory & Attendance ({employees.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'leave'}
            onClick={() => setActiveTab('leave')}
            className={`px-4 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'leave'
                ? 'bg-white text-[#0F233A] shadow-sm'
                : 'text-slate-600 hover:text-[#0F233A]'
            }`}
          >
            Leave Management ({pendingCount} pending)
          </button>
        </div>

        <div className="flex items-center gap-2">
          {activeTab === 'employees' ? (
            <button
              type="button"
              onClick={() => setShowEmpModal(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C] whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>Register Employee</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowLeaveModal(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C] whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>Submit Leave Request</span>
            </button>
          )}
        </div>
      </div>

      {activeTab === 'employees' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <label htmlFor="hr-search" className="sr-only">Search employees</label>
              <input
                id="hr-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search staff name, code, or role..."
                className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-1.5 text-sm focus:border-[#124273] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="hr-dept-filter" className="sr-only">Filter by department</label>
              <select
                id="hr-dept-filter"
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#0F233A]"
              >
                <option value="All">All Departments</option>
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Staff ID</th>
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Department & Role</th>
                  <th className="py-3 px-4 text-right">Leave Bal</th>
                  <th className="py-3 px-4">Attendance</th>
                  <th className="py-3 px-4 text-right">Check-In / Out</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredEmployees.map((emp) => (
                  <tr key={emp.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono-num text-xs font-semibold text-[#124273]">
                      {emp.code}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#0F233A]">{emp.name}</div>
                      <div className="text-xs text-slate-500">{emp.email}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-[#0F233A] text-xs font-medium">{emp.roleTitle}</div>
                      <div className="text-xs text-slate-500">{emp.department}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-xs font-medium">
                      {emp.leaveBalanceDays} days
                    </td>
                    <td className="py-3 px-4">
                      <StatusTag
                        label={
                          emp.attendanceStatus === 'Checked In' && emp.checkInTime
                            ? `Checked In · ${emp.checkInTime}`
                            : emp.attendanceStatus
                        }
                        tone={
                          emp.attendanceStatus === 'Checked In'
                            ? 'success'
                            : emp.attendanceStatus === 'On Leave'
                            ? 'info'
                            : emp.attendanceStatus === 'Checked Out'
                            ? 'neutral'
                            : 'warning'
                        }
                      />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        disabled={emp.attendanceStatus === 'On Leave'}
                        onClick={() => onToggleAttendance(emp.id)}
                        aria-label={
                          emp.attendanceStatus === 'Checked In'
                            ? `Check out ${emp.name}`
                            : `Check in ${emp.name}`
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded border text-xs font-medium whitespace-nowrap ${
                          emp.attendanceStatus === 'On Leave'
                            ? 'border-slate-200 text-slate-400 cursor-not-allowed'
                            : emp.attendanceStatus === 'Checked In'
                            ? 'border-slate-300 text-slate-700 hover:bg-slate-50'
                            : 'border-[#124273] bg-[#124273] text-white hover:bg-[#0B2B4C]'
                        }`}
                      >
                        {emp.attendanceStatus === 'Checked In' ? (
                          <>
                            <UserMinus className="h-3.5 w-3.5" />
                            <span>Check Out</span>
                          </>
                        ) : (
                          <>
                            <UserCheck className="h-3.5 w-3.5" />
                            <span>Check In</span>
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Leave Type</th>
                  <th className="py-3 px-4">Dates & Duration</th>
                  <th className="py-3 px-4">Reason</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Approval</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {leaveRequests.map((req) => (
                  <tr key={req.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#0F233A]">{req.employeeName}</div>
                      <div className="text-xs text-slate-500">{req.department}</div>
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-slate-700">
                      {req.leaveType}
                    </td>
                    <td className="py-3 px-4 font-mono-num text-xs text-slate-600">
                      <div>{req.startDate} to {req.endDate}</div>
                      <div className="font-semibold text-[#0F233A]">{req.days} days</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 max-w-xs">
                      {req.reason}
                    </td>
                    <td className="py-3 px-4">
                      <StatusTag
                        label={req.status}
                        tone={
                          req.status === 'Approved'
                            ? 'success'
                            : req.status === 'Rejected'
                            ? 'danger'
                            : 'warning'
                        }
                      />
                    </td>
                    <td className="py-3 px-4 text-right">
                      {req.status === 'Pending' ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onLeaveDecision(req.id, 'Approved')}
                            aria-label={`Approve leave for ${req.employeeName}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#116B43] text-white text-xs font-medium hover:bg-[#0D5434]"
                          >
                            <Check className="h-3 w-3" />
                            <span>Approve</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onLeaveDecision(req.id, 'Rejected')}
                            aria-label={`Reject leave for ${req.employeeName}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#FECACA] text-[#B91C1C] text-xs font-medium hover:bg-[#FEF2F2]"
                          >
                            <X className="h-3 w-3" />
                            <span>Reject</span>
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">Reviewed</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Register Employee Modal */}
      {showEmpModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-emp-title"
        >
          <form
            onSubmit={handleCreateEmployee}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <h3 id="add-emp-title" className="text-lg font-display font-bold text-[#0F233A]">
              Register Employee
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="emp-code" className="block text-xs font-medium text-slate-700 mb-1">
                  Staff Code
                </label>
                <input
                  id="emp-code"
                  type="text"
                  value={empCode}
                  onChange={(e) => setEmpCode(e.target.value)}
                  placeholder={`GLN-00${employees.length + 1}`}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-num"
                />
              </div>
              <div>
                <label htmlFor="emp-dept" className="block text-xs font-medium text-slate-700 mb-1">
                  Department
                </label>
                <select
                  id="emp-dept"
                  value={empDept}
                  onChange={(e) => setEmpDept(e.target.value as Employee['department'])}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="emp-name" className="block text-xs font-medium text-slate-700 mb-1">
                Full Name
              </label>
              <input
                id="emp-name"
                type="text"
                required
                value={empName}
                onChange={(e) => setEmpName(e.target.value)}
                placeholder="Esther Wambui"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="emp-email" className="block text-xs font-medium text-slate-700 mb-1">
                  Work Email
                </label>
                <input
                  id="emp-email"
                  type="email"
                  required
                  value={empEmail}
                  onChange={(e) => setEmpEmail(e.target.value)}
                  placeholder="e.wambui@goldlinknetworks.co.ke"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="emp-phone" className="block text-xs font-medium text-slate-700 mb-1">
                  Phone
                </label>
                <input
                  id="emp-phone"
                  type="tel"
                  value={empPhone}
                  onChange={(e) => setEmpPhone(e.target.value)}
                  placeholder="+254 712 000 111"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-num"
                />
              </div>
            </div>
            <div>
              <label htmlFor="emp-role" className="block text-xs font-medium text-slate-700 mb-1">
                Job Title
              </label>
              <input
                id="emp-role"
                type="text"
                required
                value={empRole}
                onChange={(e) => setEmpRole(e.target.value)}
                placeholder="Sales Representative"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowEmpModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C]"
              >
                Save Employee
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Submit Leave Request Modal */}
      {showLeaveModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-leave-title"
        >
          <form
            onSubmit={handleCreateLeave}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <h3 id="add-leave-title" className="text-lg font-display font-bold text-[#0F233A]">
              Submit Leave Request
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="lv-emp" className="block text-xs font-medium text-slate-700 mb-1">
                  Employee
                </label>
                <select
                  id="lv-emp"
                  value={leaveEmpId}
                  onChange={(e) => setLeaveEmpId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>{emp.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="lv-type" className="block text-xs font-medium text-slate-700 mb-1">
                  Leave Type
                </label>
                <select
                  id="lv-type"
                  value={leaveType}
                  onChange={(e) => setLeaveType(e.target.value as 'Annual' | 'Sick' | 'Compassionate')}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="Annual">Annual</option>
                  <option value="Sick">Sick</option>
                  <option value="Compassionate">Compassionate</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="lv-start" className="block text-xs font-medium text-slate-700 mb-1">
                  Start Date
                </label>
                <input
                  id="lv-start"
                  type="date"
                  value={leaveStart}
                  onChange={(e) => setLeaveStart(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-mono-num"
                />
              </div>
              <div>
                <label htmlFor="lv-end" className="block text-xs font-medium text-slate-700 mb-1">
                  End Date
                </label>
                <input
                  id="lv-end"
                  type="date"
                  value={leaveEnd}
                  onChange={(e) => setLeaveEnd(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-mono-num"
                />
              </div>
              <div>
                <label htmlFor="lv-days" className="block text-xs font-medium text-slate-700 mb-1">
                  Days
                </label>
                <input
                  id="lv-days"
                  type="number"
                  min={1}
                  max={21}
                  value={leaveDays}
                  onChange={(e) => setLeaveDays(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-mono-num"
                />
              </div>
            </div>
            <div>
              <label htmlFor="lv-reason" className="block text-xs font-medium text-slate-700 mb-1">
                Reason
              </label>
              <input
                id="lv-reason"
                type="text"
                required
                value={leaveReason}
                onChange={(e) => setLeaveReason(e.target.value)}
                placeholder="Scheduled family travel"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowLeaveModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C]"
              >
                Submit Request
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
