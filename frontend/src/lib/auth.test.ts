import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, setSessionExpiredHandler, tokenStore } from './api';
import { confirmPasswordReset, fetchCurrentUser, login, loginErrorMessage, logout, requestPasswordReset, toAuthUser, type ApiUser } from './auth';

const store = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
} as Storage;

interface Call { url: string; auth: string | null; body: any }
let calls: Call[] = [];
const json = (status: number, body: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
function mockFetch(handler: (c: Call) => Response | Promise<Response>) {
  calls = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const call = { url: String(input), auth: headers.Authorization ?? null, body: init?.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(call);
    return handler(call);
  }) as typeof fetch;
}
beforeEach(() => { tokenStore.clear(); store.clear(); setSessionExpiredHandler(null); });

const apiUser = (over: Partial<ApiUser> = {}): ApiUser => ({
  id: 7, email: 'm.chebet@goldlinknetworks.co.ke', first_name: 'Mercy', last_name: 'Chebet', full_name: 'Mercy Chebet',
  role: 'HR', role_display: 'HR Officer', is_active: true,
  employee: { id: 3, staff_id: 'GLN-003', department: 'Human Resources', job_role: 'HR Officer', status: 'ACTIVE' },
  ...over,
});

test('every backend role maps to the exact role name the UI uses', () => {
  const expected: Record<string, string> = {
    SUPER_ADMIN: 'Super Administrator', MANAGEMENT: 'Management', HR: 'HR Officer', FINANCE: 'Finance Officer',
    INVENTORY: 'Inventory Officer', SALES: 'Sales Representative', MARKETING: 'Marketing Officer',
  };
  for (const [code, name] of Object.entries(expected)) assert.equal(toAuthUser(apiUser({ role: code })).role, name);
});

test('an unknown role is refused rather than guessed', () => {
  assert.throws(() => toAuthUser(apiUser({ role: 'GOD_MODE' })), /unknown role/);
});

test('accounts without an HR profile get a sensible department and no staff id', () => {
  const u = toAuthUser(apiUser({ role: 'SUPER_ADMIN', employee: null, full_name: '', email: 'admin@goldlinknetworks.co.ke' }));
  assert.equal(u.name, 'admin@goldlinknetworks.co.ke');
  assert.equal(u.department, 'IT & Administration');
  assert.equal(u.employeeId, null);
  assert.equal(u.staffId, null);
});

test('login stores both tokens and returns the user; the request carries no auth header', async () => {
  mockFetch(() => json(200, { access: 'acc', refresh: 'ref', user: apiUser() }));
  const user = await login('  m.chebet@goldlinknetworks.co.ke ', 'secret');
  assert.equal(user.role, 'HR Officer');
  assert.equal(user.staffId, 'GLN-003');
  assert.equal(tokenStore.getAccess(), 'acc');
  assert.equal(tokenStore.getRefresh(), 'ref');
  assert.equal(calls[0].auth, null);
  assert.deepEqual(calls[0].body, { email: 'm.chebet@goldlinknetworks.co.ke', password: 'secret' });
});

test('a bad login stores nothing and reads as a friendly message; throttling too', async () => {
  mockFetch(() => json(401, { detail: 'No active account found with the given credentials' }));
  await assert.rejects(login('a@b.co', 'bad'), (e: unknown) => loginErrorMessage(e) === 'Incorrect email or password.');
  assert.equal(tokenStore.getRefresh(), null);
  assert.match(loginErrorMessage(new ApiError(429, 'Request was throttled.')), /Too many sign-in attempts/);
});

test('fetchCurrentUser maps auth/me/', async () => {
  tokenStore.set('acc', 'ref');
  mockFetch(() => json(200, apiUser({ role: 'FINANCE' })));
  assert.equal((await fetchCurrentUser()).role, 'Finance Officer');
  assert.ok(calls[0].url.endsWith('/auth/me/'));
});

test('logout revokes the refresh token and clears everything', async () => {
  tokenStore.set('acc', 'ref-1');
  mockFetch(() => new Response(null, { status: 204 }));
  await logout();
  assert.deepEqual(calls[0].body, { refresh: 'ref-1' });
  assert.equal(tokenStore.getAccess(), null);
  assert.equal(tokenStore.getRefresh(), null);
});

test('logout with an expired access token still revokes the LIVE (rotated) refresh token', async () => {
  tokenStore.set('expired', 'ref-1');
  mockFetch((c) => {
    if (c.url.endsWith('/auth/refresh/')) return json(200, { access: 'fresh', refresh: 'ref-2' });
    if (c.auth === 'Bearer expired') return json(401, { detail: 'expired' });
    return c.body.refresh === 'ref-2' ? new Response(null, { status: 204 }) : json(400, { refresh: ['Invalid or expired token.'] });
  });
  await logout();
  const revoked = calls.filter((c) => c.url.endsWith('/auth/logout/') && c.auth === 'Bearer fresh').map((c) => c.body.refresh);
  assert.ok(revoked.includes('ref-2'));
  assert.equal(tokenStore.getRefresh(), null);
});

test('logout clears the session even when the server cannot be reached', async () => {
  tokenStore.set('acc', 'ref-1');
  globalThis.fetch = (async () => { throw new TypeError('Failed to fetch'); }) as typeof fetch;
  await logout();
  assert.equal(tokenStore.getRefresh(), null);
});

test('password reset calls are public and send the right bodies', async () => {
  tokenStore.set('acc', 'ref');
  mockFetch(() => json(200, { detail: 'ok' }));
  await requestPasswordReset(' g@x.co ');
  await confirmPasswordReset('MQ', 'tok-123', 'Br4nd-New-Pass!');
  assert.deepEqual(calls[0].body, { email: 'g@x.co' });
  assert.deepEqual(calls[1].body, { uid: 'MQ', token: 'tok-123', new_password: 'Br4nd-New-Pass!' });
  assert.equal(calls[0].auth, null);
  assert.equal(calls[1].auth, null);
});
