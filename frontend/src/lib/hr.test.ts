import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { tokenStore } from './api';
import {
  canManageHr, estimateWorkingDays, fetchLeaveRequests, fetchPendingLeaveCount, formatClock, mapEmployee, mapLeaveRequest,
  registerEmployee, reviewLeaveRequest, submitLeaveRequest, suggestSystemRole, updateEmployee, deleteEmployee, changeSystemRole,
  type ApiEmployee, type ApiLeaveRequest,
} from './hr';

const store = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k),
} as Storage;
interface Call { url: string; method: string; body: any }
let calls: Call[] = [];
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
function mockFetch(handler: (c: Call) => Response) {
  calls = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call = { url: String(input).replace('http://127.0.0.1:8000/api/v1/', ''), method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(call);
    return handler(call);
  }) as typeof fetch;
}
beforeEach(() => { tokenStore.set('acc', 'ref'); });

const emp = (over: Partial<ApiEmployee> = {}): ApiEmployee => ({
  id: 1, staff_id: 'GLN-001', email: 'g@x.co', first_name: 'Grace', last_name: 'Wanjiku', full_name: 'Grace Wanjiku',
  system_role: 'FINANCE', system_role_display: 'Finance Officer', is_active: true, phone: '0712', date_of_birth: null, hire_date: '2024-03-14',
  status: 'ACTIVE', department: 1, department_name: 'Finance & Admin', job_role: 1, job_role_title: 'Finance Officer',
  today_attendance: null, on_leave_today: false, leave_balance: [{ leave_type: 'Annual', entitled: 21, used: 5, remaining: 16 }], ...over,
});
const leave = (over: Partial<ApiLeaveRequest> = {}): ApiLeaveRequest => ({
  id: 9, employee: 1, staff_id: 'GLN-001', employee_name: 'Grace Wanjiku', department_name: 'Finance & Admin', leave_type: 1, leave_type_name: 'Annual',
  start_date: '2026-12-01', end_date: '2026-12-03', days: '3.0', reason: 'x', status: 'PENDING', reviewed_by_name: null, reviewed_at: null, review_note: '', can_review: true, created_at: '2026-11-30T10:00:00Z', ...over,
});

test('clock times are shown in Nairobi time whatever the viewer\'s computer timezone is', () => {
  assert.equal(formatClock('2026-12-14T05:11:00Z'), '08:11');
  assert.equal(formatClock('2026-12-14T08:11:00+03:00'), '08:11');
  assert.equal(formatClock(null), null);
  assert.equal(formatClock('nonsense'), null);
});

test('attendance status: what happened today wins, then leave, then absent', () => {
  const at = (check_in: string | null, check_out: string | null, status: 'PRESENT' | 'LATE' = 'PRESENT') => ({ status, check_in, check_out });
  assert.equal(mapEmployee(emp({ today_attendance: at('2026-12-14T05:11:00Z', null) })).attendanceStatus, 'Checked In');
  assert.equal(mapEmployee(emp({ today_attendance: at('2026-12-14T05:11:00Z', '2026-12-14T14:00:00Z') })).attendanceStatus, 'Checked Out');
  assert.equal(mapEmployee(emp({ on_leave_today: true })).attendanceStatus, 'On Leave');
  assert.equal(mapEmployee(emp({ on_leave_today: true, today_attendance: at('2026-12-14T05:11:00Z', null) })).attendanceStatus, 'Checked In');
  assert.equal(mapEmployee(emp()).attendanceStatus, 'Absent');
  assert.equal(mapEmployee(emp({ today_attendance: at('2026-12-14T05:41:00Z', null, 'LATE') })).isLate, true);
});

test('employee mapping: staff id, annual leave balance, name fallback, account status', () => {
  const e = mapEmployee(emp({ leave_balance: [{ leave_type: 'Sick', entitled: 14, used: 0, remaining: 14 }, { leave_type: 'Annual', entitled: 21, used: 7, remaining: 14 }] }));
  assert.equal(e.code, 'GLN-001');
  assert.equal(e.leaveBalanceDays, 14);
  assert.equal(e.roleTitle, 'Finance Officer');
  assert.equal(mapEmployee(emp({ full_name: '', email: 'a@b.co' })).name, 'a@b.co');
  assert.equal(mapEmployee(emp({ leave_balance: [] })).leaveBalanceDays, 0);
  assert.equal(mapEmployee(emp({ status: 'SUSPENDED' })).accountStatus, 'SUSPENDED');
});

test('leave request mapping: status words, numeric days, review permission', () => {
  const r = mapLeaveRequest(leave());
  assert.equal(r.status, 'Pending'); assert.equal(r.days, 3); assert.equal(r.canReview, true); assert.equal(r.apiId, 9);
  assert.equal(mapLeaveRequest(leave({ status: 'APPROVED' })).status, 'Approved');
  assert.equal(mapLeaveRequest(leave({ status: 'REJECTED', can_review: false })).status, 'Rejected');
});

test('working-day estimate matches the server: Mon-Fri, inclusive', () => {
  assert.equal(estimateWorkingDays('2026-12-14', '2026-12-16'), 3); // Mon-Wed
  assert.equal(estimateWorkingDays('2026-12-11', '2026-12-14'), 2); // Fri-Mon
  assert.equal(estimateWorkingDays('2026-12-12', '2026-12-13'), 0); // Sat-Sun
  assert.equal(estimateWorkingDays('2026-12-14', '2026-12-14'), 1);
  assert.equal(estimateWorkingDays('2026-12-16', '2026-12-14'), 0);
  assert.equal(estimateWorkingDays('', ''), 0);
});

test('system role suggestion by department, and who may manage HR', () => {
  assert.equal(suggestSystemRole('Warehouse & Logistics'), 'INVENTORY');
  assert.equal(suggestSystemRole('Human Resources'), 'HR');
  assert.equal(suggestSystemRole('Some New Department'), 'SALES');
  assert.equal(canManageHr('Super Administrator'), true);
  assert.equal(canManageHr('HR Officer'), true);
  assert.equal(canManageHr('Management'), false);
});

test('pending leave requests are listed first', async () => {
  mockFetch(() => json(200, [leave({ id: 1, status: 'APPROVED' }), leave({ id: 2, status: 'PENDING' }), leave({ id: 3, status: 'REJECTED' }), leave({ id: 4, status: 'PENDING' })]));
  assert.deepEqual((await fetchLeaveRequests()).map((r) => r.apiId), [2, 4, 1, 3]);
});

test('calls send what the backend expects', async () => {
  mockFetch(() => json(200, { pending_leave_requests: 4, id: 1 }));
  assert.equal(await fetchPendingLeaveCount(), 4);
  await registerEmployee({ firstName: 'E', lastName: 'W', email: 'e@x.co', phone: '07', departmentId: 2, jobRoleId: 5, systemRole: 'SALES' });
  assert.deepEqual(calls[1].body, { first_name: 'E', last_name: 'W', email: 'e@x.co', phone: '07', department: 2, job_role: 5, system_role: 'SALES' });
  await submitLeaveRequest({ employeeId: 3, leaveTypeId: 1, startDate: '2026-12-14', endDate: '2026-12-16', reason: 'r' });
  assert.equal(calls[2].url, 'hr/leave-requests/');
  assert.deepEqual(calls[2].body, { employee: 3, leave_type: 1, start_date: '2026-12-14', end_date: '2026-12-16', reason: 'r' });
  await reviewLeaveRequest(9, 'approve');
  await reviewLeaveRequest(9, 'reject', 'busy');
  assert.equal(calls[3].url, 'hr/leave-requests/9/approve/');
  assert.deepEqual(calls[4].body, { note: 'busy' });
});

test('employee mapping keeps the ids and names the edit form needs', () => {
  const e = mapEmployee(emp({ id: 8, first_name: 'Grace', last_name: 'Wanjiku', department: 4, job_role: 9, phone: '0712' }));
  assert.deepEqual([e.firstName, e.lastName, e.departmentId, e.jobRoleId, e.phone], ['Grace', 'Wanjiku', 4, 9, '0712']);
});

test('update, role change and delete go to the right endpoints with the right bodies', async () => {
  mockFetch(() => json(200, {}));
  await updateEmployee(8, { firstName: 'G', lastName: 'W', phone: '07', departmentId: 2, jobRoleId: 6, status: 'TERMINATED' });
  assert.equal(calls[0].method, 'PATCH');
  assert.equal(calls[0].url, 'hr/employees/8/');
  assert.deepEqual(calls[0].body, { first_name: 'G', last_name: 'W', phone: '07', department: 2, job_role: 6, status: 'TERMINATED' });
  await changeSystemRole(8, 'MANAGEMENT');
  assert.equal(calls[1].url, 'hr/employees/8/change-role/');
  assert.deepEqual(calls[1].body, { system_role: 'MANAGEMENT' });
  mockFetch(() => new Response(null, { status: 204 }));
  assert.equal(await deleteEmployee(8), undefined);
  assert.equal(calls[0].method, 'DELETE');
  assert.equal(calls[0].url, 'hr/employees/8/');
});
