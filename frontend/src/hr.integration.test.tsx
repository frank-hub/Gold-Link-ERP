import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost:3000/', pretendToBeVisual: true });
const g = globalThis as any;
g.window = dom.window; g.document = dom.window.document; g.localStorage = dom.window.localStorage;
g.HTMLElement = dom.window.HTMLElement;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
g.IS_REACT_ACT_ENVIRONMENT = true;

const { act, createElement } = await import('react');
const { createRoot } = await import('react-dom/client');
const { HrWorkspace } = await import('./components/HrWorkspace');
const { tokenStore } = await import('./lib/api');
import type { AuthUser, UserRole } from './types/erp';

// ---- fake Django: HR endpoints with real state
const json = (s: number, b: unknown) => new Response(b === undefined ? null : JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
const att = (inH: string | null, outH: string | null, status = 'PRESENT') => ({ status, check_in: inH && `2026-12-14T${inH}:00Z`, check_out: outH && `2026-12-14T${outH}:00Z` });
const bal = (remaining: number) => [{ leave_type: 'Annual', entitled: 21, used: 21 - remaining, remaining }];
const base = { phone: '', date_of_birth: null, hire_date: '2024-01-01', status: 'ACTIVE', is_active: true, on_leave_today: false, today_attendance: null as any };
let employees: any[]; let leaves: any[]; let calls: { url: string; method: string; body: any }[]; let failNext: Response | null; let loadFails: number; let viewerIsManagement = false; let denyRoleChange = false;

function reset() {
  calls = []; failNext = null; loadFails = 0; viewerIsManagement = false; denyRoleChange = false;
  employees = [
    { ...base, id: 1, staff_id: 'GLN-001', email: 'g@x.co', first_name: 'Grace', last_name: 'Wanjiku', full_name: 'Grace Wanjiku', system_role: 'FINANCE', department: 1, department_name: 'Finance & Admin', job_role: 1, job_role_title: 'Finance Officer', today_attendance: att('05:11', null), leave_balance: bal(16) },
    { ...base, id: 2, staff_id: 'GLN-002', email: 'b@x.co', first_name: 'Brian', last_name: 'Otieno', full_name: 'Brian Otieno', system_role: 'SALES', department: 2, department_name: 'Sales & Commercial', job_role: 3, job_role_title: 'Sales Representative', leave_balance: bal(14) },
    { ...base, id: 3, staff_id: 'GLN-003', email: 'm@x.co', first_name: 'Mercy', last_name: 'Chebet', full_name: 'Mercy Chebet', system_role: 'HR', department: 4, department_name: 'Human Resources', job_role: 5, job_role_title: 'HR Officer', today_attendance: att('04:55', '13:00'), leave_balance: bal(18) },
    { ...base, id: 4, staff_id: 'GLN-004', email: 'd@x.co', first_name: 'David', last_name: 'Kiprop', full_name: 'David Kiprop', system_role: 'SALES', department: 2, department_name: 'Sales & Commercial', job_role: 3, job_role_title: 'Sales Representative', on_leave_today: true, leave_balance: bal(10) },
    { ...base, id: 5, staff_id: 'GLN-005', email: 'a@x.co', first_name: 'Amina', last_name: 'Hassan', full_name: 'Amina Hassan', system_role: 'MARKETING', department: 3, department_name: 'Marketing', job_role: 4, job_role_title: 'Marketing Officer', today_attendance: att('05:41', null, 'LATE'), leave_balance: bal(15) },
    { ...base, id: 6, staff_id: 'GLN-006', email: 's@x.co', first_name: 'Sam', last_name: 'Mwangi', full_name: 'Sam Mwangi', system_role: 'SALES', status: 'SUSPENDED', is_active: false, department: 2, department_name: 'Sales & Commercial', job_role: 3, job_role_title: 'Sales Representative', leave_balance: bal(12) },
  ];
  const L = (id: number, emp: number, name: string, status: string, can: boolean) => ({ id, employee: emp, staff_id: null, employee_name: name, department_name: 'Finance & Admin', leave_type: 1, leave_type_name: 'Annual', start_date: '2026-12-01', end_date: '2026-12-03', days: '3.0', reason: 'trip', status, reviewed_by_name: status === 'APPROVED' ? 'Admin A' : null, reviewed_at: null, review_note: '', can_review: can, created_at: '2026-11-30T10:00:00Z' });
  leaves = [L(103, 4, 'David Kiprop', 'APPROVED', false), L(101, 1, 'Grace Wanjiku', 'PENDING', true), L(102, 3, 'Mercy Chebet', 'PENDING', false)];
}
const departments = [{ id: 1, name: 'Finance & Admin', description: '', is_active: true, employee_count: 1 }, { id: 2, name: 'Sales & Commercial', description: '', is_active: true, employee_count: 3 }, { id: 3, name: 'Marketing', description: '', is_active: true, employee_count: 1 }, { id: 4, name: 'Human Resources', description: '', is_active: true, employee_count: 1 }];
const jobRoles = [{ id: 1, title: 'Finance Officer', department: 1, department_name: 'Finance & Admin', is_active: true }, { id: 3, title: 'Sales Representative', department: 2, department_name: 'Sales & Commercial', is_active: true }, { id: 6, title: 'Account Executive', department: 2, department_name: 'Sales & Commercial', is_active: true }, { id: 4, title: 'Marketing Officer', department: 3, department_name: 'Marketing', is_active: true }, { id: 5, title: 'HR Officer', department: 4, department_name: 'Human Resources', is_active: true }];
const leaveTypes = [{ id: 1, name: 'Annual', annual_allowance: '21.0', deducts_balance: true, is_active: true }, { id: 2, name: 'Sick', annual_allowance: '14.0', deducts_balance: false, is_active: true }];

globalThis.fetch = (async (input: any, init?: any) => {
  const url = String(input).replace('http://127.0.0.1:8000/api/v1/', '');
  const method = init?.method ?? 'GET'; const body = init?.body ? JSON.parse(init.body) : undefined;
  calls.push({ url, method, body });
  if (failNext && method === 'POST') { const r = failNext; failNext = null; return r; }
  if (loadFails > 0 && url === 'hr/employees/' && method === 'GET') { loadFails--; return json(500, 'boom'); }
  if (url === 'hr/employees/' && method === 'GET') return json(200, employees);
  const one = url.match(/^hr\/employees\/(\d+)\/$/);
  if (one && method === 'PATCH') {
    const e = employees.find((x) => x.id === Number(one[1]));
    const dept = departments.find((d) => d.id === body.department)!; const role = jobRoles.find((r) => r.id === body.job_role)!;
    if (body.phone === 'invalid') return json(400, { phone: ['Enter a valid phone number.'] });
    if (role.department !== dept.id) return json(400, { job_role: ['Job role does not belong to the selected department.'] });
    Object.assign(e, { first_name: body.first_name, last_name: body.last_name, full_name: `${body.first_name} ${body.last_name}`, phone: body.phone, department: dept.id, department_name: dept.name, job_role: role.id, job_role_title: role.title, status: body.status, is_active: body.status === 'ACTIVE' });
    return json(200, e);
  }
  if (one && method === 'DELETE') {
    const e = employees.find((x) => x.id === Number(one[1]));
    if (e.today_attendance) return json(400, [`${e.full_name} has attendance records, so they cannot be deleted. Set their status to Terminated instead: that blocks their login and keeps the records.`]);
    employees = employees.filter((x) => x !== e); return new Response(null, { status: 204 });
  }
  const roleChange = url.match(/^hr\/employees\/(\d+)\/change-role\/$/);
  if (roleChange) { if (denyRoleChange) return json(403, { detail: 'Only an administrator can change system roles.' }); const e = employees.find((x) => x.id === Number(roleChange[1])); e.system_role = body.system_role; return json(200, e); }
  if (url.startsWith('hr/leave-requests/') && !url.includes('/', 'hr/leave-requests/'.length) && method === 'GET') {
    const q = url.match(/[?&]employee=(\d+)/);
    return json(200, leaves.filter((l) => !q || l.employee === Number(q[1])).map((l) => ({ ...l, can_review: viewerIsManagement ? false : l.can_review })));
  }
  if (url.startsWith('hr/leave-balances/')) return json(200, [{ id: 1, employee: 1, employee_name: 'Grace Wanjiku', staff_id: 'GLN-001', leave_type: 1, leave_type_name: 'Annual', year: 2026, entitled: '21.0', used: '5.0', remaining: '16.0' }]);
  if (url === 'hr/employees/me/') return json(200, employees.find((x) => x.id === 1));
  if (url === 'hr/departments/') return json(200, departments);
  if (url === 'hr/job-roles/') return json(200, jobRoles);
  if (url === 'hr/leave-types/') return json(200, leaveTypes);
  if (url === 'hr/attendance/check-in/') { const e = employees.find((x) => x.id === body.employee); e.today_attendance = att('06:00', null); return json(201, {}); }
  if (url === 'hr/attendance/check-out/') { const e = employees.find((x) => x.id === body.employee); e.today_attendance = att(e.today_attendance.check_in.slice(11, 16), '14:00'); return json(200, {}); }
  const review = url.match(/^hr\/leave-requests\/(\d+)\/(approve|reject)\/$/);
  if (review) { const l = leaves.find((x) => x.id === Number(review[1])); l.status = review[2] === 'approve' ? 'APPROVED' : 'REJECTED'; l.can_review = false; return json(200, l); }
  if (url === 'hr/employees/' && method === 'POST') {
    if (body.email === 'taken@x.co') return json(400, { email: ['A user with this email already exists.'] });
    const e = { ...base, id: 7, staff_id: 'GLN-007', email: body.email, first_name: body.first_name, last_name: body.last_name, full_name: `${body.first_name} ${body.last_name}`, system_role: body.system_role, department: body.department, department_name: departments.find((d) => d.id === body.department)!.name, job_role: body.job_role, job_role_title: jobRoles.find((r) => r.id === body.job_role)!.title, leave_balance: bal(21) };
    employees.push(e); return json(201, e);
  }
  if (url === 'hr/leave-requests/' && method === 'POST') {
    if (body.end_date > '2027-01-31') return json(400, ['Insufficient balance: 2.0 day(s) remaining.']);
    const emp = employees.find((x) => x.id === body.employee);
    leaves.unshift({ id: 200, employee: emp.id, staff_id: emp.staff_id, employee_name: emp.full_name, department_name: emp.department_name, leave_type: body.leave_type, leave_type_name: 'Annual', start_date: body.start_date, end_date: body.end_date, days: '3.0', reason: body.reason, status: 'PENDING', reviewed_by_name: null, reviewed_at: null, review_note: '', can_review: true, created_at: '2026-12-14T10:00:00Z' });
    return json(201, leaves[0]);
  }
  return json(404, { detail: 'Not found.' });
}) as typeof fetch;

// ---- helpers
let root: ReturnType<typeof createRoot> | null = null;
let pendingReports: number[] = [];
const text = () => document.body.textContent ?? '';
const flush = async () => { for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const user = (role: UserRole, employeeId: number | null = 3): AuthUser => ({ name: 'Tester', email: 't@x.co', role, department: 'x', employeeId });
async function mount(role: UserRole = 'Super Administrator', employeeId: number | null = 3) {
  document.body.innerHTML = '<div id="root"></div>';
  root = createRoot(document.getElementById('root')!);
  await act(async () => { root!.render(createElement(HrWorkspace, { user: user(role, employeeId), onPendingLeavesChange: (n: number) => pendingReports.push(n) })); });
  await flush();
}
const rowOf = (name: string) => [...document.querySelectorAll('tbody tr')].find((tr) => tr.textContent?.includes(name)) as HTMLElement;
const btn = (label: string | RegExp, within: ParentNode = document) =>
  [...within.querySelectorAll('button')].find((b) => (typeof label === 'string' ? b.textContent?.trim() === label || b.getAttribute('aria-label') === label : label.test(b.textContent ?? '') || label.test(b.getAttribute('aria-label') ?? ''))) as HTMLButtonElement | undefined;
const click = async (el: HTMLElement | undefined) => { assert.ok(el, 'element to click not found'); await act(async () => { el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); }); await flush(); };
const field = (id: string) => document.getElementById(id) as HTMLInputElement & HTMLSelectElement;
const setField = async (id: string, value: string) => {
  const el = field(id); assert.ok(el, `#${id} not found`);
  const proto = el.tagName === 'SELECT' ? dom.window.HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? dom.window.HTMLTextAreaElement.prototype : dom.window.HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value); el.dispatchEvent(new dom.window.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); });
};
const submit = async () => { await act(async () => { document.querySelector('[role="dialog"] form')!.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })); }); await flush(); };
const posts = () => calls.filter((c) => c.method === 'POST');

beforeEach(async () => {
  if (root) { await act(async () => root!.unmount()); root = null; }
  tokenStore.set('A1', 'R1'); reset(); pendingReports = []; document.body.innerHTML = '';
});

test('shows a loading state, then the live directory with real statuses and balances', async () => {
  await mount();
  const rows = (n: string) => rowOf(n).textContent ?? '';
  assert.match(rows('Grace Wanjiku'), /GLN-001.*Finance Officer.*Finance & Admin.*16 days.*Checked In · 08:11/s);
  assert.match(rows('Brian Otieno'), /Absent/);
  assert.match(rows('Mercy Chebet'), /Checked Out/);
  assert.match(rows('David Kiprop'), /On Leave/);
  assert.match(rows('Amina Hassan'), /Checked In · 08:41 · Late/);
  assert.match(rows('Sam Mwangi'), /Suspended/);
  assert.match(text(), /Directory & Attendance \(6\)/);
  assert.match(text(), /Leave Management \(2 pending\)/);
});

test('check-in button states: only Absent can check in, Checked In can check out, the rest are locked', async () => {
  await mount();
  assert.equal(btn('Check in Brian Otieno')!.disabled, false);
  assert.equal(btn('Check out Grace Wanjiku')!.disabled, false);
  assert.equal(btn('Mercy Chebet is done for today')!.disabled, true, 'one check-in per day');
  assert.equal(btn('Check in David Kiprop')!.disabled, true, 'on approved leave');
  assert.equal(btn('Check in Sam Mwangi')!.disabled, true, 'suspended account');
});

test('Check In calls the API with the employee id, then the row updates from the server', async () => {
  await mount();
  await click(btn('Check in Brian Otieno'));
  assert.deepEqual(posts().find((c) => c.url === 'hr/attendance/check-in/')?.body, { employee: 2 });
  assert.match(rowOf('Brian Otieno').textContent!, /Checked In · 09:00/);
});

test('Check Out calls the API and the row becomes "Done for today"', async () => {
  await mount();
  await click(btn('Check out Grace Wanjiku'));
  assert.deepEqual(posts().find((c) => c.url === 'hr/attendance/check-out/')?.body, { employee: 1 });
  assert.match(rowOf('Grace Wanjiku').textContent!, /Checked Out/);
  assert.match(rowOf('Grace Wanjiku').textContent!, /Done for today/);
});

test('a server refusal on check-in shows as a dismissible banner and nothing else changes', async () => {
  await mount();
  failNext = json(400, ['Brian Otieno is already checked in today.']);
  await click(btn('Check in Brian Otieno'));
  assert.match(document.querySelector('[role="alert"]')?.textContent ?? '', /already checked in today/);
  assert.match(rowOf('Brian Otieno').textContent!, /Absent/);
  await click(btn('Dismiss message'));
  assert.equal(document.querySelector('[role="alert"]'), null);
});

test('leave tab: Approve/Reject only where the server says the user may review; badge count follows', async () => {
  await mount();
  assert.equal(pendingReports.at(-1), 2);
  await click(btn(/Leave Management/));
  assert.ok(btn('Approve leave for Grace Wanjiku'));
  assert.ok(!btn('Approve leave for Mercy Chebet'), 'HR leave needs an administrator');
  assert.match(rowOf('Mercy Chebet').textContent!, /Needs an administrator/);
  assert.match(rowOf('David Kiprop').textContent!, /Reviewed/);
  await click(btn('Approve leave for Grace Wanjiku'));
  assert.ok(document.querySelector('[role="dialog"]'), 'approving opens the review dialog');
  assert.equal(posts().length, 0, 'nothing is sent until the dialog is confirmed');
  await click(btn('Approve Request'));
  assert.ok(posts().find((c) => c.url === 'hr/leave-requests/101/approve/'));
  assert.match(rowOf('Grace Wanjiku').textContent!, /Approved/);
  assert.match(text(), /Leave Management \(1 pending\)/);
  assert.equal(pendingReports.at(-1), 1);
});

test('approving sends the optional note in the request body', async () => {
  await mount();
  await click(btn(/Leave Management/));
  await click(btn('Approve leave for Grace Wanjiku'));
  await setField('review-note', 'Enjoy the break');
  await click(btn('Approve Request'));
  assert.deepEqual(posts().find((c) => c.url === 'hr/leave-requests/101/approve/')!.body, { note: 'Enjoy the break' });
});

test('rejecting calls the reject endpoint with the note', async () => {
  await mount();
  await click(btn(/Leave Management/));
  await click(btn('Reject leave for Grace Wanjiku'));
  await setField('review-note', 'Team is short that week');
  await click(btn('Reject Request'));
  const call = posts().find((c) => c.url === 'hr/leave-requests/101/reject/');
  assert.ok(call);
  assert.deepEqual(call!.body, { note: 'Team is short that week' });
  assert.match(rowOf('Grace Wanjiku').textContent!, /Rejected/);
});

test('cancelling the review dialog sends nothing', async () => {
  await mount();
  await click(btn(/Leave Management/));
  await click(btn('Approve leave for Grace Wanjiku'));
  await click(btn(/^Cancel$/));
  assert.equal(posts().length, 0);
  assert.ok(!document.querySelector('[role="dialog"]'));
});

test('Leave Balances tab loads the stored balances for the year', async () => {
  await mount();
  await click(btn(/Leave Balances/));
  assert.ok(calls.some((c) => c.url.startsWith('hr/leave-balances/?') && /year=\d{4}/.test(c.url)), 'balances fetched for a year');
  assert.match(text(), /Grace Wanjiku/);
  assert.match(text(), /16/);
});

test('My Profile & Leave tab shows the signed-in person\'s own record', async () => {
  await mount('Super Administrator', 1);
  await click(btn(/My Profile/));
  assert.ok(calls.some((c) => c.url === 'hr/employees/me/'));
  assert.ok(document.querySelector('[data-testid="my-profile"]'));
  assert.match(text(), /GLN-001/);
});

test('Management is read-only: no register, no leave button, no attendance column, no approvals', async () => {
  viewerIsManagement = true;
  await mount('Management', null);
  assert.match(text(), /read-only access to HR records/);
  assert.ok(!btn('Register Employee'));
  assert.equal(document.querySelectorAll('th').length, 5, 'no Check-In / Out column');
  assert.ok(!btn(/Check (in|out)/i));
  await click(btn(/Leave Management/));
  assert.ok(!btn('Submit Leave Request'));
  assert.ok(!btn(/Approve|Reject/));
  assert.match(rowOf('Grace Wanjiku').textContent!, /Awaiting HR/);
});

test('Register Employee: job titles follow the department, system role is suggested, then it saves', async () => {
  await mount();
  await click(btn('Register Employee'));
  const titles = () => [...field('emp-role').options].map((o) => o.textContent);
  assert.deepEqual(titles(), ['Finance Officer']);
  assert.equal(field('emp-sysrole').value, 'FINANCE');
  await setField('emp-dept', '2');
  assert.deepEqual(titles(), ['Sales Representative', 'Account Executive']);
  assert.equal(field('emp-sysrole').value, 'SALES');
  await setField('emp-sysrole', 'MANAGEMENT'); // a deliberate choice must survive a later department change
  await setField('emp-dept', '3');
  assert.equal(field('emp-sysrole').value, 'MANAGEMENT');

  await setField('emp-first', 'Esther'); await setField('emp-last', 'Wambui'); await setField('emp-email', 'e.wambui@goldlinknetworks.co.ke'); await setField('emp-phone', '0712000111');
  await submit();
  assert.deepEqual(posts().find((c) => c.url === 'hr/employees/')?.body, { first_name: 'Esther', last_name: 'Wambui', email: 'e.wambui@goldlinknetworks.co.ke', phone: '0712000111', department: 3, job_role: 4, system_role: 'MANAGEMENT' });
  assert.equal(document.querySelector('[role="dialog"]'), null, 'form closes on success');
  assert.match(text(), /Esther Wambui registered as GLN-007/);
  assert.match(rowOf('Esther Wambui').textContent!, /GLN-007.*Marketing Officer/s);
});

test('Register Employee: server errors appear inside the form and it stays open', async () => {
  await mount();
  await click(btn('Register Employee'));
  await setField('emp-first', 'Tom'); await setField('emp-last', 'Dup'); await setField('emp-email', 'taken@x.co');
  await submit();
  assert.match(document.querySelector('[role="dialog"] [role="alert"]')?.textContent ?? '', /email already exists/i);
  assert.ok(document.querySelector('[role="dialog"]'));
});

test('Register Employee: only an administrator can pick Super Administrator', async () => {
  await mount('HR Officer');
  await click(btn('Register Employee'));
  assert.ok(![...field('emp-sysrole').options].some((o) => o.value === 'SUPER_ADMIN'));
  await act(async () => root!.unmount());
  await mount('Super Administrator');
  await click(btn('Register Employee'));
  assert.ok([...field('emp-sysrole').options].some((o) => o.value === 'SUPER_ADMIN'));
});

test('Register Employee: empty fields are caught before any request', async () => {
  await mount();
  await click(btn('Register Employee'));
  await submit();
  assert.match(document.querySelector('[role="dialog"] [role="alert"]')?.textContent ?? '', /first name, last name and work email/);
  assert.equal(posts().length, 0);
});

test('Submit Leave: starts on the signed-in person, shows the working-day estimate, then saves', async () => {
  await mount('HR Officer', 3);
  await click(btn(/Leave Management/));
  await click(btn('Submit Leave Request'));
  assert.equal(field('lv-emp').value, '3', 'preselects the signed-in employee');
  assert.ok(![...field('lv-emp').options].some((o) => o.textContent === 'Sam Mwangi'), 'suspended staff are not offered');
  await setField('lv-start', '2026-12-14'); await setField('lv-end', '2026-12-16');
  assert.match(document.querySelector('[data-testid="leave-days"]')!.textContent!, /About 3 working days/);
  await setField('lv-start', '2026-12-12'); await setField('lv-end', '2026-12-13');
  assert.match(document.querySelector('[data-testid="leave-days"]')!.textContent!, /About 0 working days/);
  await submit();
  assert.match(document.querySelector('[role="dialog"] [role="alert"]')?.textContent ?? '', /weekend/);
  assert.equal(posts().length, 0);

  await setField('lv-emp', '2'); await setField('lv-type', '1'); await setField('lv-start', '2026-12-14'); await setField('lv-end', '2026-12-16'); await setField('lv-reason', 'Family travel');
  await submit();
  assert.deepEqual(posts().find((c) => c.url === 'hr/leave-requests/')?.body, { employee: 2, leave_type: 1, start_date: '2026-12-14', end_date: '2026-12-16', reason: 'Family travel' });
  assert.equal(document.querySelector('[role="dialog"]'), null);
  assert.match(text(), /Leave request submitted/);
  assert.match(text(), /Leave Management \(3 pending\)/);
  assert.equal(pendingReports.at(-1), 3);
});

test('Submit Leave: the server\'s reason (e.g. not enough balance) is shown in the form', async () => {
  await mount();
  await click(btn(/Leave Management/));
  await click(btn('Submit Leave Request'));
  await setField('lv-start', '2026-12-14'); await setField('lv-end', '2027-03-31'); await setField('lv-reason', 'Long break');
  await submit();
  assert.match(document.querySelector('[role="dialog"] [role="alert"]')?.textContent ?? '', /Insufficient balance: 2.0 day\(s\) remaining/);
  assert.ok(document.querySelector('[role="dialog"]'), 'form stays open so nothing is lost');
});

test('search and department filter narrow the directory', async () => {
  await mount();
  await setField('hr-search', 'amina');
  assert.deepEqual([...document.querySelectorAll('tbody tr')].map((r) => r.textContent!.match(/GLN-\d+/)?.[0]), ['GLN-005']);
  await setField('hr-search', '');
  await setField('hr-dept-filter', 'Sales & Commercial');
  assert.equal(document.querySelectorAll('tbody tr').length, 3);
  await setField('hr-search', 'nobody-here');
  assert.match(text(), /No staff match your search/);
});

test('if loading fails the screen says so and Try Again recovers', async () => {
  loadFails = 1;
  await mount();
  assert.match(document.querySelector('[role="alert"]')?.textContent ?? '', /Could not load the HR records/);
  await click(btn('Try Again'));
  assert.match(text(), /Grace Wanjiku/);
});

// ------------------------------------------------------------------ edit / delete
const adminRow = () => ({ ...base, id: 8, staff_id: 'GLN-008', email: 'adm@x.co', first_name: 'Adam', last_name: 'Min', full_name: 'Adam Min', system_role: 'SUPER_ADMIN', department: 1, department_name: 'Finance & Admin', job_role: 1, job_role_title: 'Finance Officer', leave_balance: bal(21) });

test('Edit opens pre-filled and saves name, phone, department and job title together', async () => {
  await mount('HR Officer', 3);
  await click(btn('Edit Brian Otieno'));
  assert.equal(field('edit-first').value, 'Brian'); assert.equal(field('edit-last').value, 'Otieno');
  assert.equal(field('edit-dept').value, '2'); assert.equal(field('edit-role').value, '3'); assert.equal(field('edit-status').value, 'ACTIVE');
  await setField('edit-last', 'Otieno-Mwangi'); await setField('edit-phone', '0799111222');
  await setField('edit-dept', '3');
  assert.equal(field('edit-role').value, '4', 'job title follows the new department');
  await submit();
  assert.deepEqual(calls.find((c) => c.method === 'PATCH')?.body, { first_name: 'Brian', last_name: 'Otieno-Mwangi', phone: '0799111222', department: 3, job_role: 4, status: 'ACTIVE' });
  assert.equal(document.querySelector('[role="dialog"]'), null);
  assert.match(rowOf('Brian Otieno-Mwangi').textContent!, /Marketing Officer/);
  assert.match(text(), /Brian Otieno-Mwangi updated\./);
});

test('setting Terminated warns first, then saves and the row shows Terminated', async () => {
  await mount('HR Officer', 3);
  await click(btn('Edit Brian Otieno'));
  assert.equal(document.querySelector('[data-testid="status-warning"]'), null);
  await setField('edit-status', 'TERMINATED');
  assert.match(document.querySelector('[data-testid="status-warning"]')!.textContent!, /no longer be able to sign in/);
  await submit();
  assert.equal(calls.find((c) => c.method === 'PATCH')?.body.status, 'TERMINATED');
  assert.match(rowOf('Brian Otieno').textContent!, /Terminated/);
  assert.match(text(), /set to Terminated\. They can no longer sign in/);
});

test('you cannot suspend yourself or delete yourself from the screen', async () => {
  await mount('HR Officer', 3); // Mercy Chebet is employee 3
  assert.ok(!btn('Delete Mercy Chebet'), 'no delete button on your own row');
  assert.ok(btn('Delete Brian Otieno'));
  await click(btn('Edit Mercy Chebet'));
  assert.equal(field('edit-status').disabled, true);
  assert.match(text(), /cannot suspend or terminate your own account/);
});

test('HR cannot touch an administrator\'s record; an administrator can, including their system role', async () => {
  employees.push(adminRow());
  await mount('HR Officer', 3);
  assert.ok(!btn('Edit Adam Min') && !btn('Delete Adam Min'));
  assert.match(rowOf('Adam Min').textContent!, /Admin only/);
  await act(async () => root!.unmount());

  await mount('Super Administrator', null);
  await click(btn('Edit Brian Otieno'));
  assert.ok(field('edit-sysrole'), 'administrators see the system role');
  await setField('edit-sysrole', 'MANAGEMENT');
  await submit();
  assert.ok(posts().some((c) => c.url === 'hr/employees/2/change-role/' && c.body.system_role === 'MANAGEMENT'));
});

test('HR does not get a system role field', async () => {
  await mount('HR Officer', 3);
  await click(btn('Edit Brian Otieno'));
  assert.equal(document.getElementById('edit-sysrole'), null);
});

test('if the role change is refused after the details saved, the form says exactly that', async () => {
  denyRoleChange = true;
  await mount('Super Administrator', null);
  await click(btn('Edit Brian Otieno'));
  await setField('edit-phone', '0700000000');
  await setField('edit-sysrole', 'HR');
  await submit();
  assert.match(document.querySelector('[role="dialog"] [role="alert"]')?.textContent ?? '', /Details were saved, but the system role could not be changed/);
  assert.equal(employees.find((e) => e.id === 2).phone, '0700000000', 'the details really were saved');
});

test('a server validation error shows inside the edit form; a mismatched job title cannot even be chosen', async () => {
  await mount('HR Officer', 3);
  await click(btn('Edit Brian Otieno'));
  await setField('edit-dept', '3');
  assert.deepEqual([...field('edit-role').options].map((o) => o.textContent), ['Marketing Officer'], 'only titles from the chosen department are offered');
  await setField('edit-phone', 'invalid');
  await submit();
  assert.match(document.querySelector('[role="dialog"] [role="alert"]')?.textContent ?? '', /Enter a valid phone number/);
  assert.ok(document.querySelector('[role="dialog"]'), 'the form stays open so nothing is lost');
});

test('Delete asks for confirmation, then removes someone with no history', async () => {
  await mount('HR Officer', 3);
  await click(btn('Delete Brian Otieno'));
  assert.match(document.querySelector('[role="dialog"]')!.textContent!, /Delete Brian Otieno\?.*cannot be undone/s);
  assert.equal(calls.filter((c) => c.method === 'DELETE').length, 0, 'nothing happens until confirmed');
  await click(btn('Delete Permanently'));
  assert.ok(calls.some((c) => c.method === 'DELETE' && c.url === 'hr/employees/2/'));
  assert.equal(document.querySelector('[role="dialog"]'), null);
  assert.ok(!rowOf('Brian Otieno'));
  assert.match(text(), /Brian Otieno was deleted/);
  assert.match(text(), /Directory & Attendance \(5\)/);
});

test('Cancel leaves everything untouched', async () => {
  await mount('HR Officer', 3);
  await click(btn('Delete Brian Otieno'));
  await click(btn('Cancel'));
  assert.equal(document.querySelector('[role="dialog"]'), null);
  assert.equal(calls.filter((c) => c.method === 'DELETE').length, 0);
  assert.ok(rowOf('Brian Otieno'));
});

test('deleting someone with history is refused with the reason, and "Terminate Instead" does the safe thing', async () => {
  await mount('HR Officer', 3);
  await click(btn('Delete Grace Wanjiku')); // has attendance today
  await click(btn('Delete Permanently'));
  assert.match(document.querySelector('[role="dialog"] [role="alert"]')?.textContent ?? '', /has attendance records, so they cannot be deleted/);
  assert.ok(rowOf('Grace Wanjiku'), 'still there');
  await click(btn('Terminate Instead'));
  const patch = calls.find((c) => c.method === 'PATCH');
  assert.deepEqual(patch?.body, { first_name: 'Grace', last_name: 'Wanjiku', phone: '', department: 1, job_role: 1, status: 'TERMINATED' });
  assert.equal(document.querySelector('[role="dialog"]'), null);
  assert.match(rowOf('Grace Wanjiku').textContent!, /Terminated/);
});

test('Management sees no Edit or Delete controls', async () => {
  viewerIsManagement = true;
  await mount('Management', null);
  assert.ok(!btn(/^(Edit|Delete) /));
  assert.ok(![...document.querySelectorAll('th')].some((th) => th.textContent === 'Manage'));
});
