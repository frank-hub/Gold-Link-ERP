/**
 * HR module: API shapes, conversion to the shapes the screens already use, and the calls themselves.
 * The backend lives under /api/v1/hr/.
 */
import type { AttendanceStatus, Employee, LeaveDecisionStatus, LeaveRequest, UserRole } from '../types/erp';
import { api, listAll, type Params } from './api';

/** Staff are in Nairobi and the server records times there, so everyone sees the same clock time. */
export const DISPLAY_TIME_ZONE = 'Africa/Nairobi';

// ----------------------------------------------------------------------- who can do what
/** HR and Admin run HR. Management can look but not change anything (the server enforces this too). */
export const canManageHr = (role: UserRole): boolean => role === 'Super Administrator' || role === 'HR Officer';

// ----------------------------------------------------------------------- API shapes
export interface ApiDepartment {
  id: number;
  name: string;
  description: string;
  is_active: boolean;
  employee_count: number;
}

export interface ApiJobRole {
  id: number;
  title: string;
  department: number;
  department_name: string;
  is_active: boolean;
}

export interface ApiLeaveType {
  id: number;
  name: string;
  annual_allowance: string;
  deducts_balance: boolean;
  is_active: boolean;
}

export type ApiEmployeeStatus = 'ACTIVE' | 'SUSPENDED' | 'TERMINATED';

export interface ApiEmployee {
  id: number;
  staff_id: string | null;
  email: string;
  first_name: string;
  last_name: string;
  full_name: string;
  system_role: string;
  system_role_display: string;
  is_active: boolean;
  phone: string;
  date_of_birth: string | null;
  hire_date: string;
  status: ApiEmployeeStatus;
  department: number;
  department_name: string;
  job_role: number;
  job_role_title: string;
  today_attendance: null | {
    status: 'PRESENT' | 'LATE' | 'ABSENT' | 'ON_LEAVE';
    check_in: string | null;
    check_out: string | null;
  };
  on_leave_today: boolean;
  leave_balance: { leave_type: string; entitled: number; used: number; remaining: number }[];
}

export interface ApiLeaveBalance {
  id: number;
  employee: number;
  staff_id: string | null;
  employee_name: string;
  leave_type: number;
  leave_type_name: string;
  year: number;
  entitled: string;
  used: string;
  remaining: string;
}

export type ApiLeaveStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface ApiLeaveRequest {
  id: number;
  employee: number;
  staff_id: string | null;
  employee_name: string;
  department_name: string;
  leave_type: number;
  leave_type_name: string;
  start_date: string;
  end_date: string;
  days: string;
  reason: string;
  status: ApiLeaveStatus;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  review_note: string;
  can_review: boolean;
  created_at: string;
}

// ----------------------------------------------------------------------- screen shapes
export interface LeaveBalanceSummary {
  leaveType: string;
  entitled: number;
  used: number;
  remaining: number;
}

/** One stored balance: how much of a leave type a person had in a year and how much is used. */
export interface HrLeaveBalance {
  apiId: number;
  employeeId: number;
  leaveTypeId: number;
  leaveType: string;
  year: number;
  entitled: number;
  used: number;
  remaining: number;
}

/** The Employee the directory already understands, plus what the live data adds. */
export interface HrEmployee extends Employee {
  apiId: number;
  firstName: string;
  lastName: string;
  departmentId: number;
  jobRoleId: number;
  isLate: boolean;
  accountStatus: ApiEmployeeStatus;
  systemRole: string;
  systemRoleLabel: string;
  leaveBalances: LeaveBalanceSummary[];
}

export interface HrLeaveRequest extends LeaveRequest {
  apiId: number;
  canReview: boolean;
  reviewedByName: string | null;
  reviewNote: string;
}

export function formatClock(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: DISPLAY_TIME_ZONE,
  }).format(date);
}

export function mapEmployee(e: ApiEmployee): HrEmployee {
  const today = e.today_attendance;
  // What actually happened today beats the calendar: someone checked in is checked in, even on a leave day.
  let attendanceStatus: AttendanceStatus;
  if (today?.check_out) attendanceStatus = 'Checked Out';
  else if (today?.check_in) attendanceStatus = 'Checked In';
  else if (e.on_leave_today) attendanceStatus = 'On Leave';
  else attendanceStatus = 'Absent';

  const annual = e.leave_balance.find((b) => b.leave_type === 'Annual') ?? e.leave_balance[0];

  return {
    id: String(e.id),
    apiId: e.id,
    firstName: e.first_name,
    lastName: e.last_name,
    departmentId: e.department,
    jobRoleId: e.job_role,
    code: e.staff_id ?? '',
    name: e.full_name || e.email,
    email: e.email,
    phone: e.phone,
    department: e.department_name as Employee['department'],
    roleTitle: e.job_role_title,
    attendanceStatus,
    checkInTime: formatClock(today?.check_in),
    leaveBalanceDays: annual ? annual.remaining : 0,
    joinDate: e.hire_date,
    isLate: today?.status === 'LATE',
    accountStatus: e.status,
    systemRole: e.system_role,
    systemRoleLabel: e.system_role_display,
    leaveBalances: e.leave_balance.map((b) => ({
      leaveType: b.leave_type,
      entitled: b.entitled,
      used: b.used,
      remaining: b.remaining,
    })),
  };
}

export function mapLeaveBalance(b: ApiLeaveBalance): HrLeaveBalance {
  return {
    apiId: b.id,
    employeeId: b.employee,
    leaveTypeId: b.leave_type,
    leaveType: b.leave_type_name,
    year: b.year,
    entitled: Number(b.entitled),
    used: Number(b.used),
    remaining: Number(b.remaining),
  };
}

const LEAVE_STATUS: Record<ApiLeaveStatus, LeaveDecisionStatus> = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
};

export function mapLeaveRequest(r: ApiLeaveRequest): HrLeaveRequest {
  return {
    id: String(r.id),
    apiId: r.id,
    employeeId: String(r.employee),
    employeeName: r.employee_name,
    department: r.department_name,
    leaveType: r.leave_type_name as LeaveRequest['leaveType'],
    startDate: r.start_date,
    endDate: r.end_date,
    days: Number(r.days),
    reason: r.reason,
    status: LEAVE_STATUS[r.status],
    canReview: r.can_review,
    reviewedByName: r.reviewed_by_name,
    reviewNote: r.review_note,
  };
}

// ----------------------------------------------------------------------- helpers for the forms
export const SYSTEM_ROLE_OPTIONS: { code: string; label: string }[] = [
  { code: 'SUPER_ADMIN', label: 'Super Administrator' },
  { code: 'MANAGEMENT', label: 'Management' },
  { code: 'HR', label: 'HR Officer' },
  { code: 'FINANCE', label: 'Finance Officer' },
  { code: 'INVENTORY', label: 'Inventory Officer' },
  { code: 'SALES', label: 'Sales Representative' },
  { code: 'MARKETING', label: 'Marketing Officer' },
];

const ROLE_FOR_DEPARTMENT: Record<string, string> = {
  'Sales & Commercial': 'SALES',
  'Warehouse & Logistics': 'INVENTORY',
  'Finance & Admin': 'FINANCE',
  'Human Resources': 'HR',
  Marketing: 'MARKETING',
};

/** A sensible starting system role for a department (the person registering can change it). */
export const suggestSystemRole = (departmentName: string): string => ROLE_FOR_DEPARTMENT[departmentName] ?? 'SALES';

/** Mon-Fri days between two dates, inclusive. Mirrors the server, which has the final say. */
export function estimateWorkingDays(start: string, end: string): number {
  const from = new Date(`${start}T00:00:00Z`);
  const to = new Date(`${end}T00:00:00Z`);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to < from) return 0;
  let days = 0;
  for (const d = new Date(from); d <= to; d.setUTCDate(d.getUTCDate() + 1)) {
    const weekday = d.getUTCDay();
    if (weekday !== 0 && weekday !== 6) days++;
  }
  return days;
}

export function todayIso(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// ----------------------------------------------------------------------- calls
export const fetchEmployees = async (): Promise<HrEmployee[]> =>
  (await listAll<ApiEmployee>('hr/employees/')).map(mapEmployee);

/** Pending requests first, otherwise newest first (the server's order). */
export const fetchLeaveRequests = async (params?: Params): Promise<HrLeaveRequest[]> => {
  const rows = (await listAll<ApiLeaveRequest>('hr/leave-requests/', params)).map(mapLeaveRequest);
  return [...rows].sort((a, b) => Number(b.status === 'Pending') - Number(a.status === 'Pending'));
};

export const fetchLeaveBalances = async (year: number): Promise<HrLeaveBalance[]> =>
  (await listAll<ApiLeaveBalance>('hr/leave-balances/', { year })).map(mapLeaveBalance);

/** The signed-in person's own staff record. Rejects with a 404 ApiError if the account has no staff profile. */
export const fetchMyEmployee = async (): Promise<HrEmployee> => mapEmployee(await api.get<ApiEmployee>('hr/employees/me/'));

export const fetchDepartments = (): Promise<ApiDepartment[]> => listAll<ApiDepartment>('hr/departments/');
export const fetchJobRoles = (): Promise<ApiJobRole[]> => listAll<ApiJobRole>('hr/job-roles/');
export const fetchLeaveTypes = (): Promise<ApiLeaveType[]> => listAll<ApiLeaveType>('hr/leave-types/');

export async function fetchPendingLeaveCount(): Promise<number> {
  const data = await api.get<{ pending_leave_requests: number }>('hr/dashboard/');
  return Number(data.pending_leave_requests) || 0;
}

export const checkInEmployee = (employeeId: number) => api.post('hr/attendance/check-in/', { employee: employeeId });
export const checkOutEmployee = (employeeId: number) => api.post('hr/attendance/check-out/', { employee: employeeId });

export interface RegisterEmployeeInput {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  departmentId: number;
  jobRoleId: number;
  systemRole: string;
}

export const registerEmployee = (input: RegisterEmployeeInput) =>
  api.post<ApiEmployee>('hr/employees/', {
    first_name: input.firstName,
    last_name: input.lastName,
    email: input.email,
    phone: input.phone,
    department: input.departmentId,
    job_role: input.jobRoleId,
    system_role: input.systemRole,
  });

export interface SubmitLeaveInput {
  /** Leave it out for your own leave. HR and Admin set it to request leave for someone else. */
  employeeId?: number;
  leaveTypeId: number;
  startDate: string;
  endDate: string;
  reason: string;
}

export const submitLeaveRequest = (input: SubmitLeaveInput) =>
  api.post<ApiLeaveRequest>('hr/leave-requests/', {
    ...(input.employeeId !== undefined ? { employee: input.employeeId } : {}),
    leave_type: input.leaveTypeId,
    start_date: input.startDate,
    end_date: input.endDate,
    reason: input.reason,
  });

export const reviewLeaveRequest = (id: number, decision: 'approve' | 'reject', note = '') =>
  api.post<ApiLeaveRequest>(`hr/leave-requests/${id}/${decision}/`, { note });

export interface UpdateEmployeeInput {
  firstName: string;
  lastName: string;
  phone: string;
  departmentId: number;
  jobRoleId: number;
  /** SUSPENDED and TERMINATED also switch off the person's login; the records are kept. */
  status: ApiEmployeeStatus;
}

export const updateEmployee = (employeeId: number, input: UpdateEmployeeInput) =>
  api.patch<ApiEmployee>(`hr/employees/${employeeId}/`, {
    first_name: input.firstName,
    last_name: input.lastName,
    phone: input.phone,
    department: input.departmentId,
    job_role: input.jobRoleId,
    status: input.status,
  });

/** Administrators only (the server enforces it). */
export const changeSystemRole = (employeeId: number, systemRole: string) =>
  api.post<ApiEmployee>(`hr/employees/${employeeId}/change-role/`, { system_role: systemRole });

/** For mistakes only: the server refuses if the person has any attendance or leave history. */
export const deleteEmployee = (employeeId: number) => api.delete(`hr/employees/${employeeId}/`);

// ----------------------------------------------------------------------- leave balance table
export interface BalanceCell {
  entitled: number;
  used: number;
  remaining: number;
}

export interface BalanceRow {
  employee: HrEmployee;
  /** Keyed by leave type name. null = no record for that year. */
  cells: Record<string, BalanceCell | null>;
}

/**
 * One row per person, one column per leave type that comes off a balance.
 * A balance record is only created the first time someone uses a leave type, so in the CURRENT year
 * a missing record means "nothing used yet" (the full allowance). For past years it means "no record".
 */
export function buildBalanceMatrix(
  employees: HrEmployee[],
  balances: HrLeaveBalance[],
  leaveTypes: ApiLeaveType[],
  year: number,
  currentYear: number
): { types: ApiLeaveType[]; rows: BalanceRow[] } {
  const types = leaveTypes.filter((t) => t.is_active && t.deducts_balance);
  const stored = new Map(balances.map((b) => [`${b.employeeId}|${b.leaveTypeId}`, b]));
  const rows = employees
    .filter((e) => e.accountStatus !== 'TERMINATED')
    .map((employee) => {
      const cells: Record<string, BalanceCell | null> = {};
      for (const type of types) {
        const b = stored.get(`${employee.apiId}|${type.id}`);
        if (b) cells[type.name] = { entitled: b.entitled, used: b.used, remaining: b.remaining };
        else if (year === currentYear) {
          const allowance = Number(type.annual_allowance);
          cells[type.name] = { entitled: allowance, used: 0, remaining: allowance };
        } else cells[type.name] = null;
      }
      return { employee, cells };
    });
  return { types, rows };
}
