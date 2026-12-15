import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessages } from '../lib/api';
import {
  fetchDepartments,
  fetchEmployees,
  fetchJobRoles,
  fetchLeaveBalances,
  fetchLeaveRequests,
  fetchLeaveTypes,
  todayIso,
  type ApiDepartment,
  type ApiJobRole,
  type ApiLeaveType,
  type HrEmployee,
  type HrLeaveBalance,
  type HrLeaveRequest,
} from '../lib/hr';

export interface HrData {
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  employees: HrEmployee[];
  leaveRequests: HrLeaveRequest[];
  departments: ApiDepartment[];
  jobRoles: ApiJobRole[];
  leaveTypes: ApiLeaveType[];
  /** Stored leave balances for balanceYear (see buildBalanceMatrix for how gaps are read). */
  balances: HrLeaveBalance[];
  balanceYear: number;
  balancesLoading: boolean;
  balancesError: string | null;
  changeBalanceYear: (year: number) => Promise<void>;
  /** Load everything again (used by the Retry button). */
  reload: () => Promise<void>;
  /** After attendance changes or a new employee. */
  refreshEmployees: () => Promise<void>;
  /** After a leave decision or a new request: requests and balances both change. */
  refreshLeave: () => Promise<void>;
}

export function useHrData(): HrData {
  const [status, setStatus] = useState<HrData['status']>('loading');
  const [error, setError] = useState<string | null>(null);
  const [employees, setEmployees] = useState<HrEmployee[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<HrLeaveRequest[]>([]);
  const [departments, setDepartments] = useState<ApiDepartment[]>([]);
  const [jobRoles, setJobRoles] = useState<ApiJobRole[]>([]);
  const [leaveTypes, setLeaveTypes] = useState<ApiLeaveType[]>([]);
  const [balances, setBalances] = useState<HrLeaveBalance[]>([]);
  const [balanceYear, setBalanceYear] = useState(() => Number(todayIso().slice(0, 4)));
  const [balancesLoading, setBalancesLoading] = useState(false);
  const [balancesError, setBalancesError] = useState<string | null>(null);
  const balanceYearRef = useRef(balanceYear);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const reload = useCallback(async () => {
    setStatus('loading');
    setError(null);
    try {
      const [emps, leaves, depts, roles, types, stored] = await Promise.all([
        fetchEmployees(),
        fetchLeaveRequests(),
        fetchDepartments(),
        fetchJobRoles(),
        fetchLeaveTypes(),
        fetchLeaveBalances(balanceYearRef.current),
      ]);
      if (!alive.current) return;
      setBalances(stored);
      setEmployees(emps);
      setLeaveRequests(leaves);
      setDepartments(depts);
      setJobRoles(roles);
      setLeaveTypes(types);
      setStatus('ready');
    } catch (err) {
      if (!alive.current) return;
      setError(errorMessages(err)[0]);
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const refreshEmployees = useCallback(async () => {
    const rows = await fetchEmployees();
    if (alive.current) setEmployees(rows);
  }, []);

  const refreshLeave = useCallback(async () => {
    const [leaves, emps, stored] = await Promise.all([
      fetchLeaveRequests(),
      fetchEmployees(),
      fetchLeaveBalances(balanceYearRef.current),
    ]);
    if (!alive.current) return;
    setLeaveRequests(leaves);
    setEmployees(emps);
    setBalances(stored);
  }, []);

  const changeBalanceYear = useCallback(async (year: number) => {
    balanceYearRef.current = year;
    setBalanceYear(year);
    setBalancesLoading(true);
    setBalancesError(null);
    try {
      const stored = await fetchLeaveBalances(year);
      if (alive.current && balanceYearRef.current === year) setBalances(stored);
    } catch (err) {
      if (alive.current) setBalancesError(errorMessages(err)[0]);
    } finally {
      if (alive.current && balanceYearRef.current === year) setBalancesLoading(false);
    }
  }, []);

  return {
    status, error, employees, leaveRequests, departments, jobRoles, leaveTypes,
    balances, balanceYear, balancesLoading, balancesError, changeBalanceYear,
    reload, refreshEmployees, refreshLeave,
  };
}
