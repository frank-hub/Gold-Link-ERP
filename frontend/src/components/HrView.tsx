import React, { useMemo, useState } from 'react';
import { Check, Pencil, Plus, Search, Trash2, UserCheck, UserMinus, X } from 'lucide-react';
import { errorMessages } from '../lib/api';
import {
  SYSTEM_ROLE_OPTIONS,
  suggestSystemRole,
  todayIso,
  type ApiDepartment,
  type ApiEmployeeStatus,
  type ApiJobRole,
  type ApiLeaveType,
  type HrEmployee,
  type HrLeaveBalance,
  type HrLeaveRequest,
  type RegisterEmployeeInput,
  type SubmitLeaveInput,
  type UpdateEmployeeInput,
} from '../lib/hr';
import { LeaveBalancesTable } from './LeaveBalancesTable';
import { LeaveRequestModal } from './LeaveRequestModal';
import { LeaveReviewModal } from './LeaveReviewModal';
import { StatusTag } from './StatusTag';

interface HrViewProps {
  employees: HrEmployee[];
  leaveRequests: HrLeaveRequest[];
  departments: ApiDepartment[];
  jobRoles: ApiJobRole[];
  leaveTypes: ApiLeaveType[];
  balances: HrLeaveBalance[];
  balanceYear: number;
  balancesLoading: boolean;
  balancesError: string | null;
  /** HR and Admin. Everyone else who can open this screen (Management) is read-only. */
  canManage: boolean;
  /** Only an administrator may create another administrator or change system roles. */
  canCreateAdmin: boolean;
  /** The signed-in person's own staff record, to preselect them in the leave form. */
  currentEmployeeId: number | null;
  notice: string | null;
  actionError: string | null;
  busyKey: string | null;
  /** The "My Profile & Leave" tab. */
  profilePanel: React.ReactNode;
  onDismissMessages: () => void;
  onToggleAttendance: (employee: HrEmployee) => void;
  onReinstate: (employee: HrEmployee) => void;
  onBalanceYearChange: (year: number) => void;
  /** These throw an ApiError when the server says no; the dialog shows the reason. */
  onReviewLeave: (request: HrLeaveRequest, decision: 'approve' | 'reject', note: string) => Promise<void>;
  onRegisterEmployee: (input: RegisterEmployeeInput) => Promise<void>;
  onSubmitLeave: (input: SubmitLeaveInput) => Promise<void>;
  /** newSystemRole is null unless an administrator changed it. */
  onUpdateEmployee: (employee: HrEmployee, input: UpdateEmployeeInput, newSystemRole: string | null) => Promise<void>;
  onDeleteEmployee: (employee: HrEmployee) => Promise<void>;
}

type Tab = 'employees' | 'leave' | 'balances' | 'profile';

const inputClass = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm';
const selectClass = 'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#0F233A]';

export const HrView: React.FC<HrViewProps> = ({
  employees,
  leaveRequests,
  departments,
  jobRoles,
  leaveTypes,
  balances,
  balanceYear,
  balancesLoading,
  balancesError,
  canManage,
  canCreateAdmin,
  currentEmployeeId,
  notice,
  actionError,
  busyKey,
  profilePanel,
  onDismissMessages,
  onToggleAttendance,
  onReinstate,
  onBalanceYearChange,
  onReviewLeave,
  onRegisterEmployee,
  onSubmitLeave,
  onUpdateEmployee,
  onDeleteEmployee,
}) => {
  const [activeTab, setActiveTab] = useState<Tab>('employees');

  // ---- directory filters
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState<'All' | ApiEmployeeStatus>('All');

  // ---- leave tab filters
  const [leaveStatusFilter, setLeaveStatusFilter] = useState('All');
  const [leaveTypeFilter, setLeaveTypeFilter] = useState('All');
  const [leaveSearch, setLeaveSearch] = useState('');

  // ---- register employee form
  const activeDepartments = useMemo(() => departments.filter((d) => d.is_active), [departments]);
  const [showEmpModal, setShowEmpModal] = useState(false);
  const [empFirst, setEmpFirst] = useState('');
  const [empLast, setEmpLast] = useState('');
  const [empEmail, setEmpEmail] = useState('');
  const [empPhone, setEmpPhone] = useState('');
  const [empDeptId, setEmpDeptId] = useState('');
  const [empRoleId, setEmpRoleId] = useState('');
  const [empSystemRole, setEmpSystemRole] = useState('SALES');
  const [systemRoleTouched, setSystemRoleTouched] = useState(false);
  const [empErrors, setEmpErrors] = useState<string[]>([]);
  const [empSaving, setEmpSaving] = useState(false);

  // ---- edit employee form
  const [editing, setEditing] = useState<HrEmployee | null>(null);
  const [editFirst, setEditFirst] = useState('');
  const [editLast, setEditLast] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editDeptId, setEditDeptId] = useState('');
  const [editRoleId, setEditRoleId] = useState('');
  const [editStatus, setEditStatus] = useState<ApiEmployeeStatus>('ACTIVE');
  const [editSystemRole, setEditSystemRole] = useState('SALES');
  const [editErrors, setEditErrors] = useState<string[]>([]);
  const [editSaving, setEditSaving] = useState(false);

  // ---- delete employee confirmation
  const [deleting, setDeleting] = useState<HrEmployee | null>(null);
  const [deleteErrors, setDeleteErrors] = useState<string[]>([]);
  const [deleteBusy, setDeleteBusy] = useState(false);

  // ---- leave dialogs
  const activeEmployees = useMemo(() => employees.filter((e) => e.accountStatus === 'ACTIVE'), [employees]);
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [reviewing, setReviewing] = useState<{ request: HrLeaveRequest; decision: 'approve' | 'reject' } | null>(null);

  const filteredEmployees = employees.filter((emp) => {
    const q = search.trim().toLowerCase();
    const matchesQ =
      !q ||
      emp.name.toLowerCase().includes(q) ||
      emp.code.toLowerCase().includes(q) ||
      emp.roleTitle.toLowerCase().includes(q) ||
      emp.email.toLowerCase().includes(q);
    const matchesDept = deptFilter === 'All' || emp.department === deptFilter;
    const matchesStatus = statusFilter === 'All' || emp.accountStatus === statusFilter;
    return matchesQ && matchesDept && matchesStatus;
  });

  const pendingCount = leaveRequests.filter((l) => l.status === 'Pending').length;
  const filteredLeave = leaveRequests.filter((req) => {
    const q = leaveSearch.trim().toLowerCase();
    return (
      (leaveStatusFilter === 'All' || req.status === leaveStatusFilter) &&
      (leaveTypeFilter === 'All' || req.leaveType === leaveTypeFilter) &&
      (!q || req.employeeName.toLowerCase().includes(q) || req.department.toLowerCase().includes(q))
    );
  });
  const rolesForDepartment = jobRoles.filter((r) => r.is_active && String(r.department) === empDeptId);
  const rolesForEditDepartment = jobRoles.filter((r) => r.is_active && String(r.department) === editDeptId);
  const editingSelf = editing !== null && editing.apiId === currentEmployeeId;
  const currentYear = Number(todayIso().slice(0, 4));

  const sameDetails = (emp: HrEmployee, status: ApiEmployeeStatus): UpdateEmployeeInput => ({
    firstName: emp.firstName,
    lastName: emp.lastName,
    phone: emp.phone,
    departmentId: emp.departmentId,
    jobRoleId: emp.jobRoleId,
    status,
  });

  // ---- register employee
  const openEmployeeModal = () => {
    const firstDept = activeDepartments[0];
    const firstRole = firstDept ? jobRoles.find((r) => r.is_active && r.department === firstDept.id) : undefined;
    setEmpFirst('');
    setEmpLast('');
    setEmpEmail('');
    setEmpPhone('');
    setEmpDeptId(firstDept ? String(firstDept.id) : '');
    setEmpRoleId(firstRole ? String(firstRole.id) : '');
    setEmpSystemRole(firstDept ? suggestSystemRole(firstDept.name) : 'SALES');
    setSystemRoleTouched(false);
    setEmpErrors([]);
    setShowEmpModal(true);
  };

  const handleDepartmentChange = (value: string) => {
    setEmpDeptId(value);
    const firstRole = jobRoles.find((r) => r.is_active && String(r.department) === value);
    setEmpRoleId(firstRole ? String(firstRole.id) : '');
    const dept = departments.find((d) => String(d.id) === value);
    if (dept && !systemRoleTouched) setEmpSystemRole(suggestSystemRole(dept.name));
  };

  const handleCreateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (empSaving) return;
    if (!empFirst.trim() || !empLast.trim() || !empEmail.trim()) {
      setEmpErrors(['Enter the first name, last name and work email.']);
      return;
    }
    if (!empDeptId || !empRoleId) {
      setEmpErrors(['Choose a department and a job title.']);
      return;
    }
    setEmpSaving(true);
    setEmpErrors([]);
    try {
      await onRegisterEmployee({
        firstName: empFirst.trim(),
        lastName: empLast.trim(),
        email: empEmail.trim(),
        phone: empPhone.trim(),
        departmentId: Number(empDeptId),
        jobRoleId: Number(empRoleId),
        systemRole: empSystemRole,
      });
      setShowEmpModal(false);
    } catch (err) {
      setEmpErrors(errorMessages(err));
    } finally {
      setEmpSaving(false);
    }
  };

  // ---- edit employee
  const openEditModal = (emp: HrEmployee) => {
    setEditing(emp);
    setEditFirst(emp.firstName);
    setEditLast(emp.lastName);
    setEditPhone(emp.phone);
    setEditDeptId(String(emp.departmentId));
    setEditRoleId(String(emp.jobRoleId));
    setEditStatus(emp.accountStatus);
    setEditSystemRole(emp.systemRole);
    setEditErrors([]);
  };

  const handleEditDepartmentChange = (value: string) => {
    setEditDeptId(value);
    const firstRole = jobRoles.find((r) => r.is_active && String(r.department) === value);
    setEditRoleId(firstRole ? String(firstRole.id) : '');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || editSaving) return;
    if (!editFirst.trim() || !editLast.trim()) {
      setEditErrors(['Enter the first and last name.']);
      return;
    }
    if (!editDeptId || !editRoleId) {
      setEditErrors(['Choose a department and a job title.']);
      return;
    }
    setEditSaving(true);
    setEditErrors([]);
    try {
      await onUpdateEmployee(
        editing,
        {
          firstName: editFirst.trim(),
          lastName: editLast.trim(),
          phone: editPhone.trim(),
          departmentId: Number(editDeptId),
          jobRoleId: Number(editRoleId),
          status: editStatus,
        },
        canCreateAdmin && !editingSelf && editSystemRole !== editing.systemRole ? editSystemRole : null
      );
      setEditing(null);
    } catch (err) {
      setEditErrors(errorMessages(err));
    } finally {
      setEditSaving(false);
    }
  };

  // ---- delete employee
  const handleConfirmDelete = async () => {
    if (!deleting || deleteBusy) return;
    setDeleteBusy(true);
    setDeleteErrors([]);
    try {
      await onDeleteEmployee(deleting);
      setDeleting(null);
    } catch (err) {
      setDeleteErrors(errorMessages(err));
    } finally {
      setDeleteBusy(false);
    }
  };

  /** Offered when a delete is refused because the person has history. */
  const handleTerminateInstead = async () => {
    if (!deleting || deleteBusy) return;
    setDeleteBusy(true);
    setDeleteErrors([]);
    try {
      await onUpdateEmployee(deleting, sameDetails(deleting, 'TERMINATED'), null);
      setDeleting(null);
    } catch (err) {
      setDeleteErrors(errorMessages(err));
    } finally {
      setDeleteBusy(false);
    }
  };

  const reviewBalance = (request: HrLeaveRequest) => {
    const type = leaveTypes.find((t) => t.name === request.leaveType);
    if (!type?.deducts_balance) return undefined;
    const person = employees.find((e) => String(e.apiId) === request.employeeId);
    return person?.leaveBalances.find((b) => b.leaveType === request.leaveType);
  };

  const tabs: { id: Tab; label: string }[] = [
    { id: 'employees', label: `Directory & Attendance (${employees.length})` },
    { id: 'leave', label: `Leave Management (${pendingCount} pending)` },
    { id: 'balances', label: 'Leave Balances' },
    { id: 'profile', label: 'My Profile & Leave' },
  ];

  return (
    <div className="space-y-6">
      {(notice || actionError) && (
        <div
          role={actionError ? 'alert' : 'status'}
          className={`flex items-start justify-between gap-3 rounded-lg border px-3 py-2 text-xs ${
            actionError
              ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
              : 'border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]'
          }`}
        >
          <span>{actionError ?? notice}</span>
          <button type="button" onClick={onDismissMessages} aria-label="Dismiss message" className="shrink-0 rounded p-0.5 hover:bg-black/5">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg" role="tablist" aria-label="HR sections">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                activeTab === tab.id ? 'bg-white text-[#0F233A] shadow-sm' : 'text-slate-600 hover:text-[#0F233A]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === 'profile' ? null : canManage ? (
          <div className="flex items-center gap-2">
            {activeTab === 'employees' && (
              <button type="button" onClick={openEmployeeModal} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C] whitespace-nowrap">
                <Plus className="h-4 w-4" />
                <span>Register Employee</span>
              </button>
            )}
            {activeTab === 'leave' && (
              <button type="button" onClick={() => setShowLeaveModal(true)} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C] whitespace-nowrap">
                <Plus className="h-4 w-4" />
                <span>Submit Leave Request</span>
              </button>
            )}
          </div>
        ) : (
          <span className="text-xs text-slate-500">You have read-only access to HR records.</span>
        )}
      </div>

      {activeTab === 'profile' && profilePanel}

      {activeTab === 'balances' && (
        <LeaveBalancesTable
          employees={employees}
          balances={balances}
          leaveTypes={leaveTypes}
          year={balanceYear}
          currentYear={currentYear}
          loading={balancesLoading}
          error={balancesError}
          onYearChange={onBalanceYearChange}
        />
      )}

      {activeTab === 'employees' && (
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

            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="hr-status-filter" className="sr-only">Filter by employment status</label>
              <select id="hr-status-filter" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'All' | ApiEmployeeStatus)} className={selectClass}>
                <option value="All">All Statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="SUSPENDED">Suspended</option>
                <option value="TERMINATED">Terminated</option>
              </select>
              <label htmlFor="hr-dept-filter" className="sr-only">Filter by department</label>
              <select id="hr-dept-filter" value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} className={selectClass}>
                <option value="All">All Departments</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.name}>{d.name}</option>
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
                  {canManage && <th className="py-3 px-4 text-right">Check-In / Out</th>}
                  {canManage && <th className="py-3 px-4 text-right">Manage</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredEmployees.length === 0 && (
                  <tr>
                    <td colSpan={canManage ? 7 : 5} className="py-10 px-4 text-center text-sm text-slate-500">
                      {employees.length === 0
                        ? 'No employees yet. Use Register Employee to add the first one.'
                        : 'No staff match your search.'}
                    </td>
                  </tr>
                )}
                {filteredEmployees.map((emp) => {
                  const notActive = emp.accountStatus !== 'ACTIVE';
                  const busy = busyKey === `att-${emp.apiId}`;
                  const checkedIn = emp.attendanceStatus === 'Checked In';
                  const disabled = busy || notActive || emp.attendanceStatus === 'On Leave' || emp.attendanceStatus === 'Checked Out';
                  return (
                    <tr key={emp.apiId} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono-num text-xs font-semibold text-[#124273]">{emp.code}</td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#0F233A]">{emp.name}</div>
                        <div className="text-xs text-slate-500">{emp.email}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-[#0F233A] text-xs font-medium">{emp.roleTitle}</div>
                        <div className="text-xs text-slate-500">{emp.department}</div>
                        <div className="mt-0.5 text-[11px] text-slate-400">Access: {emp.systemRoleLabel}</div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-xs font-medium">{emp.leaveBalanceDays} days</td>
                      <td className="py-3 px-4">
                        {notActive ? (
                          <StatusTag label={emp.accountStatus === 'SUSPENDED' ? 'Suspended' : 'Terminated'} tone="danger" />
                        ) : (
                          <StatusTag
                            label={
                              checkedIn && emp.checkInTime
                                ? `Checked In · ${emp.checkInTime}${emp.isLate ? ' · Late' : ''}`
                                : emp.attendanceStatus
                            }
                            tone={
                              checkedIn
                                ? emp.isLate
                                  ? 'warning'
                                  : 'success'
                                : emp.attendanceStatus === 'On Leave'
                                ? 'info'
                                : emp.attendanceStatus === 'Checked Out'
                                ? 'neutral'
                                : 'warning'
                            }
                          />
                        )}
                      </td>
                      {canManage && (
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => onToggleAttendance(emp)}
                            aria-label={
                              checkedIn
                                ? `Check out ${emp.name}`
                                : emp.attendanceStatus === 'Checked Out'
                                ? `${emp.name} is done for today`
                                : `Check in ${emp.name}`
                            }
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded border text-xs font-medium whitespace-nowrap ${
                              disabled
                                ? 'border-slate-200 text-slate-400 cursor-not-allowed'
                                : checkedIn
                                ? 'border-slate-300 text-slate-700 hover:bg-slate-50'
                                : 'border-[#124273] bg-[#124273] text-white hover:bg-[#0B2B4C]'
                            }`}
                          >
                            {checkedIn ? (
                              <>
                                <UserMinus className="h-3.5 w-3.5" />
                                <span>{busy ? 'Saving…' : 'Check Out'}</span>
                              </>
                            ) : emp.attendanceStatus === 'Checked Out' ? (
                              <span>Done for today</span>
                            ) : (
                              <>
                                <UserCheck className="h-3.5 w-3.5" />
                                <span>{busy ? 'Saving…' : 'Check In'}</span>
                              </>
                            )}
                          </button>
                        </td>
                      )}
                      {canManage && (
                        <td className="py-3 px-4 text-right">
                          {emp.systemRole === 'SUPER_ADMIN' && !canCreateAdmin ? (
                            <span className="text-xs text-slate-400" title="Only an administrator can change an administrator's record">
                              Admin only
                            </span>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              {notActive && (
                                <button
                                  type="button"
                                  disabled={busyKey === `status-${emp.apiId}`}
                                  onClick={() => onReinstate(emp)}
                                  aria-label={`Reinstate ${emp.name}`}
                                  className="rounded border border-[#116B43] px-2.5 py-1 text-xs font-medium text-[#116B43] hover:bg-[#F0FDF4] disabled:opacity-60"
                                >
                                  Reinstate
                                </button>
                              )}
                              <button type="button" onClick={() => openEditModal(emp)} aria-label={`Edit ${emp.name}`} title="Edit" className="inline-flex items-center rounded border border-slate-300 p-1.5 text-slate-600 hover:bg-slate-50">
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              {emp.apiId !== currentEmployeeId && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeleting(emp);
                                    setDeleteErrors([]);
                                  }}
                                  aria-label={`Delete ${emp.name}`}
                                  title="Delete"
                                  className="inline-flex items-center rounded border border-[#FECACA] p-1.5 text-[#B91C1C] hover:bg-[#FEF2F2]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'leave' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <label htmlFor="leave-search" className="sr-only">Search leave requests</label>
              <input
                id="leave-search"
                type="search"
                value={leaveSearch}
                onChange={(e) => setLeaveSearch(e.target.value)}
                placeholder="Search employee or department..."
                className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-1.5 text-sm focus:border-[#124273] focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="leave-status-filter" className="sr-only">Filter by status</label>
              <select id="leave-status-filter" value={leaveStatusFilter} onChange={(e) => setLeaveStatusFilter(e.target.value)} className={selectClass}>
                <option value="All">All Statuses</option>
                <option value="Pending">Pending</option>
                <option value="Approved">Approved</option>
                <option value="Rejected">Rejected</option>
              </select>
              <label htmlFor="leave-type-filter" className="sr-only">Filter by leave type</label>
              <select id="leave-type-filter" value={leaveTypeFilter} onChange={(e) => setLeaveTypeFilter(e.target.value)} className={selectClass}>
                <option value="All">All Leave Types</option>
                {leaveTypes.map((t) => (
                  <option key={t.id} value={t.name}>{t.name}</option>
                ))}
              </select>
            </div>
          </div>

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
                {filteredLeave.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 px-4 text-center text-sm text-slate-500">
                      {leaveRequests.length === 0 ? 'No leave requests yet.' : 'No leave requests match your filters.'}
                    </td>
                  </tr>
                )}
                {filteredLeave.map((req) => {
                  const busy = busyKey === `leave-${req.apiId}`;
                  return (
                    <tr key={req.apiId} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#0F233A]">{req.employeeName}</div>
                        <div className="text-xs text-slate-500">{req.department}</div>
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-700">{req.leaveType}</td>
                      <td className="py-3 px-4 font-mono-num text-xs text-slate-600">
                        <div>{req.startDate} to {req.endDate}</div>
                        <div className="font-semibold text-[#0F233A]">{req.days} days</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 max-w-xs">{req.reason}</td>
                      <td className="py-3 px-4">
                        <StatusTag label={req.status} tone={req.status === 'Approved' ? 'success' : req.status === 'Rejected' ? 'danger' : 'warning'} />
                        {req.status !== 'Pending' && (req.reviewedByName || req.reviewNote) && (
                          <div className="mt-1 text-[11px] text-slate-500 max-w-[14rem]">
                            {req.reviewedByName ? `by ${req.reviewedByName}` : ''}
                            {req.reviewNote ? `${req.reviewedByName ? ' · ' : ''}“${req.reviewNote}”` : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {req.status === 'Pending' && req.canReview ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setReviewing({ request: req, decision: 'approve' })}
                              aria-label={`Approve leave for ${req.employeeName}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#116B43] text-white text-xs font-medium hover:bg-[#0D5434] disabled:opacity-60"
                            >
                              <Check className="h-3 w-3" />
                              <span>Approve</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setReviewing({ request: req, decision: 'reject' })}
                              aria-label={`Reject leave for ${req.employeeName}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#FECACA] text-[#B91C1C] text-xs font-medium hover:bg-[#FEF2F2] disabled:opacity-60"
                            >
                              <X className="h-3 w-3" />
                              <span>Reject</span>
                            </button>
                          </div>
                        ) : req.status === 'Pending' ? (
                          <span className="text-xs text-slate-400">{canManage ? 'Needs an administrator' : 'Awaiting HR'}</span>
                        ) : (
                          <span className="text-xs text-slate-400" title={req.reviewedByName ? `Reviewed by ${req.reviewedByName}` : undefined}>
                            Reviewed
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Review leave (approve / reject with an optional note) */}
      {reviewing && (
        <LeaveReviewModal
          request={reviewing.request}
          decision={reviewing.decision}
          balance={reviewBalance(reviewing.request)}
          onConfirm={(note) => onReviewLeave(reviewing.request, reviewing.decision, note)}
          onClose={() => setReviewing(null)}
        />
      )}

      {/* Submit leave for someone */}
      {showLeaveModal && (
        <LeaveRequestModal
          title="Submit Leave Request"
          employees={activeEmployees}
          defaultEmployeeId={currentEmployeeId}
          leaveTypes={leaveTypes}
          onSubmit={onSubmitLeave}
          onClose={() => setShowLeaveModal(false)}
        />
      )}

      {/* Edit Employee Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="edit-emp-title">
          <form onSubmit={handleSaveEdit} noValidate className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div>
              <h3 id="edit-emp-title" className="text-lg font-display font-bold text-[#0F233A]">Edit Employee</h3>
              <p className="text-xs text-slate-500 font-mono-num">{editing.code} · {editing.email}</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="edit-first" className="block text-xs font-medium text-slate-700 mb-1">First Name</label>
                <input id="edit-first" type="text" value={editFirst} onChange={(e) => setEditFirst(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label htmlFor="edit-last" className="block text-xs font-medium text-slate-700 mb-1">Last Name</label>
                <input id="edit-last" type="text" value={editLast} onChange={(e) => setEditLast(e.target.value)} className={inputClass} />
              </div>
            </div>
            <div>
              <label htmlFor="edit-phone" className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
              <input id="edit-phone" type="tel" value={editPhone} onChange={(e) => setEditPhone(e.target.value)} className={`${inputClass} font-mono-num`} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="edit-dept" className="block text-xs font-medium text-slate-700 mb-1">Department</label>
                <select id="edit-dept" value={editDeptId} onChange={(e) => handleEditDepartmentChange(e.target.value)} className={`${inputClass} bg-white`}>
                  {activeDepartments.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="edit-role" className="block text-xs font-medium text-slate-700 mb-1">Job Title</label>
                <select id="edit-role" value={editRoleId} onChange={(e) => setEditRoleId(e.target.value)} className={`${inputClass} bg-white`}>
                  {rolesForEditDepartment.length === 0 && <option value="">No titles in this department</option>}
                  {rolesForEditDepartment.map((r) => (
                    <option key={r.id} value={r.id}>{r.title}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="edit-status" className="block text-xs font-medium text-slate-700 mb-1">Employment Status</label>
              <select
                id="edit-status"
                value={editStatus}
                disabled={editingSelf}
                onChange={(e) => setEditStatus(e.target.value as ApiEmployeeStatus)}
                className={`${inputClass} bg-white disabled:bg-slate-50 disabled:text-slate-400`}
              >
                <option value="ACTIVE">Active</option>
                <option value="SUSPENDED">Suspended</option>
                <option value="TERMINATED">Terminated</option>
              </select>
              {editingSelf ? (
                <p className="mt-1 text-[11px] text-slate-500">You cannot suspend or terminate your own account.</p>
              ) : editStatus !== 'ACTIVE' ? (
                <p data-testid="status-warning" className="mt-1 text-[11px] text-[#9E6E08]">
                  They will no longer be able to sign in. Their attendance and leave records are kept. Set them back to Active to restore access.
                </p>
              ) : null}
            </div>
            {canCreateAdmin && !editingSelf && (
              <div>
                <label htmlFor="edit-sysrole" className="block text-xs font-medium text-slate-700 mb-1">System Access Role</label>
                <select id="edit-sysrole" value={editSystemRole} onChange={(e) => setEditSystemRole(e.target.value)} className={`${inputClass} bg-white`}>
                  {SYSTEM_ROLE_OPTIONS.map((r) => (
                    <option key={r.code} value={r.code}>{r.label}</option>
                  ))}
                </select>
              </div>
            )}

            {editErrors.length > 0 && (
              <div role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C] space-y-1">
                {editErrors.map((m) => (
                  <div key={m}>{m}</div>
                ))}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
              <button type="submit" disabled={editSaving} className="px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C] disabled:opacity-60">
                {editSaving ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Employee Confirmation */}
      {deleting && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="delete-emp-title">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 id="delete-emp-title" className="text-lg font-display font-bold text-[#0F233A]">Delete {deleting.name}?</h3>
            <p className="text-sm text-slate-600">
              This permanently removes their staff record and login, and cannot be undone. Use it only for mistakes, such as
              someone registered twice. People who have left should be set to Terminated instead, which keeps their records.
            </p>

            {deleteErrors.length > 0 && (
              <div role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C] space-y-1">
                {deleteErrors.map((m) => (
                  <div key={m}>{m}</div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button type="button" onClick={() => setDeleting(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
              {deleteErrors.length > 0 && deleting.accountStatus !== 'TERMINATED' && (
                <button type="button" disabled={deleteBusy} onClick={handleTerminateInstead} className="px-4 py-2 rounded-lg border border-[#124273] text-[#124273] text-xs font-medium hover:bg-slate-50 disabled:opacity-60">
                  Terminate Instead
                </button>
              )}
              <button type="button" disabled={deleteBusy} onClick={handleConfirmDelete} className="px-4 py-2 rounded-lg bg-[#B91C1C] text-white text-xs font-medium hover:bg-[#991B1B] disabled:opacity-60">
                {deleteBusy ? 'Working…' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Register Employee Modal */}
      {showEmpModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="add-emp-title">
          <form onSubmit={handleCreateEmployee} noValidate className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <h3 id="add-emp-title" className="text-lg font-display font-bold text-[#0F233A]">Register Employee</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="emp-first" className="block text-xs font-medium text-slate-700 mb-1">First Name</label>
                <input id="emp-first" type="text" value={empFirst} onChange={(e) => setEmpFirst(e.target.value)} placeholder="Esther" className={inputClass} />
              </div>
              <div>
                <label htmlFor="emp-last" className="block text-xs font-medium text-slate-700 mb-1">Last Name</label>
                <input id="emp-last" type="text" value={empLast} onChange={(e) => setEmpLast(e.target.value)} placeholder="Wambui" className={inputClass} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="emp-email" className="block text-xs font-medium text-slate-700 mb-1">Work Email</label>
                <input id="emp-email" type="email" value={empEmail} onChange={(e) => setEmpEmail(e.target.value)} placeholder="e.wambui@goldlinknetworks.co.ke" className={inputClass} />
              </div>
              <div>
                <label htmlFor="emp-phone" className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                <input id="emp-phone" type="tel" value={empPhone} onChange={(e) => setEmpPhone(e.target.value)} placeholder="+254 712 000 111" className={`${inputClass} font-mono-num`} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="emp-dept" className="block text-xs font-medium text-slate-700 mb-1">Department</label>
                <select id="emp-dept" value={empDeptId} onChange={(e) => handleDepartmentChange(e.target.value)} className={`${inputClass} bg-white`}>
                  {activeDepartments.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="emp-role" className="block text-xs font-medium text-slate-700 mb-1">Job Title</label>
                <select id="emp-role" value={empRoleId} onChange={(e) => setEmpRoleId(e.target.value)} className={`${inputClass} bg-white`}>
                  {rolesForDepartment.length === 0 && <option value="">No titles in this department</option>}
                  {rolesForDepartment.map((r) => (
                    <option key={r.id} value={r.id}>{r.title}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="emp-sysrole" className="block text-xs font-medium text-slate-700 mb-1">System Access Role</label>
              <select
                id="emp-sysrole"
                value={empSystemRole}
                onChange={(e) => {
                  setEmpSystemRole(e.target.value);
                  setSystemRoleTouched(true);
                }}
                className={`${inputClass} bg-white`}
              >
                {SYSTEM_ROLE_OPTIONS.filter((r) => canCreateAdmin || r.code !== 'SUPER_ADMIN').map((r) => (
                  <option key={r.code} value={r.code}>{r.label}</option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-slate-500">Decides which modules they can open. They will get an email to set their own password.</p>
            </div>

            {empErrors.length > 0 && (
              <div role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C] space-y-1">
                {empErrors.map((m) => (
                  <div key={m}>{m}</div>
                ))}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowEmpModal(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
              <button type="submit" disabled={empSaving} className="px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C] disabled:opacity-60">
                {empSaving ? 'Saving…' : 'Save Employee'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
