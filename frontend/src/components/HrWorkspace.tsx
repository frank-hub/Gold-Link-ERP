import React, { useEffect, useMemo, useState } from 'react';
import { errorMessages } from '../lib/api';
import {
  canManageHr,
  changeSystemRole,
  checkInEmployee,
  checkOutEmployee,
  deleteEmployee,
  registerEmployee,
  reviewLeaveRequest,
  submitLeaveRequest,
  updateEmployee,
  type HrEmployee,
  type HrLeaveRequest,
  type RegisterEmployeeInput,
  type SubmitLeaveInput,
  type UpdateEmployeeInput,
} from '../lib/hr';
import { useHrData } from '../hooks/useHrData';
import type { AuthUser } from '../types/erp';
import { HrView } from './HrView';
import { MyProfilePanel } from './MyProfilePanel';

interface HrWorkspaceProps {
  user: AuthUser;
  /** Keeps the red badge on the sidebar's HR item in step with the real number. */
  onPendingLeavesChange: (count: number) => void;
}

/** Loads the HR records from the API and turns button clicks into API calls. HrView only draws. */
export const HrWorkspace: React.FC<HrWorkspaceProps> = ({ user, onPendingLeavesChange }) => {
  const data = useHrData();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const canManage = canManageHr(user.role);
  const pendingCount = useMemo(
    () => data.leaveRequests.filter((r) => r.status === 'Pending').length,
    [data.leaveRequests]
  );

  useEffect(() => {
    if (data.status === 'ready') onPendingLeavesChange(pendingCount);
  }, [data.status, pendingCount, onPendingLeavesChange]);

  const dismiss = () => {
    setNotice(null);
    setActionError(null);
  };

  /** Runs a one-click action (check in, reinstate...), showing any failure as a banner. */
  const runAction = async (key: string, action: () => Promise<void>) => {
    if (busyKey) return;
    setBusyKey(key);
    dismiss();
    try {
      await action();
    } catch (err) {
      setActionError(errorMessages(err)[0]);
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleAttendance = (employee: HrEmployee) =>
    runAction(`att-${employee.apiId}`, async () => {
      if (employee.attendanceStatus === 'Checked In') await checkOutEmployee(employee.apiId);
      else await checkInEmployee(employee.apiId);
      await data.refreshEmployees();
    });

  const handleReinstate = (employee: HrEmployee) =>
    runAction(`status-${employee.apiId}`, async () => {
      await updateEmployee(employee.apiId, {
        firstName: employee.firstName,
        lastName: employee.lastName,
        phone: employee.phone,
        departmentId: employee.departmentId,
        jobRoleId: employee.jobRoleId,
        status: 'ACTIVE',
      });
      await data.refreshLeave();
      setNotice(`${employee.name} reinstated. They can sign in again.`);
    });

  // The dialogs and forms below show the server's reason themselves, so these let errors through.
  const handleReviewLeave = async (request: HrLeaveRequest, decision: 'approve' | 'reject', note: string) => {
    await reviewLeaveRequest(request.apiId, decision, note);
    await data.refreshLeave();
    setNotice(`Leave request for ${request.employeeName} ${decision === 'approve' ? 'approved' : 'rejected'}.`);
  };

  const handleRegisterEmployee = async (input: RegisterEmployeeInput) => {
    const created = await registerEmployee(input);
    await data.refreshEmployees();
    setNotice(
      `${created.full_name} registered as ${created.staff_id}. They will get an email with a link to set their password.`
    );
  };

  const handleUpdateEmployee = async (employee: HrEmployee, input: UpdateEmployeeInput, newSystemRole: string | null) => {
    await updateEmployee(employee.apiId, input);
    if (newSystemRole && newSystemRole !== employee.systemRole) {
      try {
        await changeSystemRole(employee.apiId, newSystemRole);
      } catch (err) {
        await data.refreshLeave(); // the first part was saved, so show it
        throw new Error(`Details were saved, but the system role could not be changed: ${errorMessages(err)[0]}`);
      }
    }
    await data.refreshLeave(); // names show on leave rows too
    const name = `${input.firstName} ${input.lastName}`;
    if (input.status === 'ACTIVE') {
      setNotice(
        employee.accountStatus !== 'ACTIVE' ? `${name} reinstated. They can sign in again.` : `${name} updated.`
      );
    } else {
      setNotice(
        `${name} updated and set to ${input.status === 'SUSPENDED' ? 'Suspended' : 'Terminated'}. They can no longer sign in.`
      );
    }
  };

  const handleDeleteEmployee = async (employee: HrEmployee) => {
    await deleteEmployee(employee.apiId);
    await data.refreshEmployees();
    setNotice(`${employee.name} was deleted.`);
  };

  const handleSubmitLeave = async (input: SubmitLeaveInput) => {
    const created = await submitLeaveRequest(input);
    await data.refreshLeave();
    setNotice(`Leave request submitted: ${Number(created.days)} working day(s), counted by the system.`);
  };

  if (data.status === 'loading') {
    return (
      <div role="status" className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        Loading HR records…
      </div>
    );
  }

  if (data.status === 'error') {
    return (
      <div role="alert" className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-6 text-sm text-[#B91C1C] space-y-3">
        <div>Could not load the HR records. {data.error}</div>
        <button
          type="button"
          onClick={() => void data.reload()}
          className="px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C]"
        >
          Try Again
        </button>
      </div>
    );
  }

  return (
    <HrView
      employees={data.employees}
      leaveRequests={data.leaveRequests}
      departments={data.departments}
      jobRoles={data.jobRoles}
      leaveTypes={data.leaveTypes}
      balances={data.balances}
      balanceYear={data.balanceYear}
      balancesLoading={data.balancesLoading}
      balancesError={data.balancesError}
      canManage={canManage}
      canCreateAdmin={user.role === 'Super Administrator'}
      currentEmployeeId={user.employeeId ?? null}
      notice={notice}
      actionError={actionError}
      busyKey={busyKey}
      profilePanel={<MyProfilePanel user={user} />}
      onDismissMessages={dismiss}
      onToggleAttendance={(employee) => void handleToggleAttendance(employee)}
      onReinstate={(employee) => void handleReinstate(employee)}
      onBalanceYearChange={(year) => void data.changeBalanceYear(year)}
      onReviewLeave={handleReviewLeave}
      onRegisterEmployee={handleRegisterEmployee}
      onSubmitLeave={handleSubmitLeave}
      onUpdateEmployee={handleUpdateEmployee}
      onDeleteEmployee={handleDeleteEmployee}
    />
  );
};
