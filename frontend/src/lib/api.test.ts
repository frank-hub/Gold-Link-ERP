import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, api, errorMessages, listAll, setSessionExpiredHandler, tokenStore } from './api';

// ---- test doubles
const store = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
} as Storage;

interface Call {
  url: string;
  method: string;
  auth: string | null;
  body: unknown;
}
let calls: Call[] = [];

const json = (status: number, body: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

function mockFetch(handler: (call: Call) => Response | Promise<Response>) {
  calls = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const call: Call = {
      url: String(input),
      method: init?.method ?? 'GET',
      auth: headers.Authorization ?? null,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    };
    calls.push(call);
    return handler(call);
  }) as typeof fetch;
}

beforeEach(() => {
  tokenStore.clear();
  store.clear();
  setSessionExpiredHandler(null);
});

// ---- tests
test('sends the bearer token, builds the URL with query params and adds the trailing slash', async () => {
  tokenStore.set('access-1', 'refresh-1');
  mockFetch(() => json(200, [{ id: 1 }]));
  const data = await api.get<{ id: number }[]>('hr/employees', { q: 'grace', status: '', department: 2 });
  assert.deepEqual(data, [{ id: 1 }]);
  assert.equal(calls[0].url, 'http://127.0.0.1:8000/api/v1/hr/employees/?q=grace&department=2');
  assert.equal(calls[0].auth, 'Bearer access-1');
});

test('an expired access token is refreshed once, the request retried, and the rotated refresh token saved', async () => {
  tokenStore.set('old-access', 'refresh-1');
  mockFetch((c) => {
    if (c.url.endsWith('/auth/refresh/')) return json(200, { access: 'new-access', refresh: 'refresh-2' });
    return c.auth === 'Bearer new-access' ? json(200, { ok: true }) : json(401, { detail: 'Token is expired' });
  });
  const data = await api.get<{ ok: boolean }>('hr/dashboard/');
  assert.deepEqual(data, { ok: true });
  assert.equal(calls.filter((c) => c.url.endsWith('/auth/refresh/')).length, 1);
  assert.deepEqual(calls.find((c) => c.url.endsWith('/auth/refresh/'))?.body, { refresh: 'refresh-1' });
  assert.equal(tokenStore.getAccess(), 'new-access');
  assert.equal(tokenStore.getRefresh(), 'refresh-2');
});

test('several requests failing together trigger only ONE refresh', async () => {
  tokenStore.set('old-access', 'refresh-1');
  mockFetch(async (c) => {
    if (c.url.endsWith('/auth/refresh/')) {
      await new Promise((r) => setTimeout(r, 20));
      return json(200, { access: 'new-access', refresh: 'refresh-2' });
    }
    return c.auth === 'Bearer new-access' ? json(200, { ok: true }) : json(401, { detail: 'expired' });
  });
  const results = await Promise.all([api.get('hr/employees/'), api.get('hr/attendance/'), api.get('hr/leave-requests/')]);
  assert.equal(results.length, 3);
  assert.equal(calls.filter((c) => c.url.endsWith('/auth/refresh/')).length, 1);
});

test('after a page reload (refresh token only) it gets an access token before the first call', async () => {
  tokenStore.setRefresh('refresh-1');
  mockFetch((c) =>
    c.url.endsWith('/auth/refresh/') ? json(200, { access: 'fresh', refresh: 'refresh-2' }) : json(200, { ok: true })
  );
  await api.get('auth/me/');
  assert.ok(calls[0].url.endsWith('/auth/refresh/'));
  assert.equal(calls[1].auth, 'Bearer fresh');
});

test('a rejected refresh token ends the session: tokens cleared, handler called, 401 thrown', async () => {
  tokenStore.set('old-access', 'refresh-1');
  let expired = 0;
  setSessionExpiredHandler(() => void expired++);
  mockFetch((c) =>
    c.url.endsWith('/auth/refresh/') ? json(401, { detail: 'Token is blacklisted' }) : json(401, { detail: 'expired' })
  );
  await assert.rejects(api.get('hr/employees/'), (e: unknown) => e instanceof ApiError && e.status === 401);
  assert.equal(expired, 1);
  assert.equal(tokenStore.getAccess(), null);
  assert.equal(tokenStore.getRefresh(), null);
});

test('being offline during a refresh keeps the session', async () => {
  tokenStore.set('old-access', 'refresh-1');
  let expired = 0;
  setSessionExpiredHandler(() => void expired++);
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    if (String(input).endsWith('/auth/refresh/')) throw new TypeError('Failed to fetch');
    return json(401, { detail: 'expired' });
  }) as typeof fetch;
  await assert.rejects(api.get('hr/employees/'), (e: unknown) => e instanceof ApiError && e.status === 0);
  assert.equal(expired, 0);
  assert.equal(tokenStore.getRefresh(), 'refresh-1');
});

test('public calls (login) never send a token and never try to refresh on 401', async () => {
  tokenStore.set('access-1', 'refresh-1');
  mockFetch(() => json(401, { detail: 'No active account found with the given credentials' }));
  await assert.rejects(
    api.post('auth/login/', { email: 'a@b.co', password: 'x' }, { auth: false }),
    (e: unknown) => e instanceof ApiError && e.status === 401 && /No active account/.test(e.message)
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].auth, null);
  assert.equal(tokenStore.getRefresh(), 'refresh-1');
});

test('DRF error shapes become readable messages and per-field errors', async () => {
  tokenStore.set('a', 'r');
  mockFetch(() => json(400, { email: ['A user with this email already exists.'], job_role: ['Invalid pk'] }));
  await assert.rejects(api.post('hr/employees/', {}), (e: unknown) => {
    assert.ok(e instanceof ApiError);
    assert.equal(e.message, 'Email: A user with this email already exists.');
    assert.deepEqual(e.fieldErrors.job_role, ['Invalid pk']);
    return true;
  });

  mockFetch(() => json(400, ['Insufficient balance: 1.0 day(s) remaining.']));
  await assert.rejects(api.post('hr/leave-requests/', {}), /Insufficient balance/);

  mockFetch(() => json(403, { detail: 'Only HR or an administrator can do this.' }));
  await assert.rejects(api.get('hr/employees/'), (e: unknown) => e instanceof ApiError && e.status === 403);

  mockFetch(() => new Response('<html>boom</html>', { status: 500 }));
  await assert.rejects(api.get('hr/employees/'), /server hit a problem/);
});

test('network failure becomes a friendly ApiError with status 0', async () => {
  tokenStore.set('a', 'r');
  globalThis.fetch = (async () => {
    throw new TypeError('Failed to fetch');
  }) as typeof fetch;
  await assert.rejects(api.get('hr/employees/'), (e: unknown) => e instanceof ApiError && e.status === 0);
});

test('204 responses return undefined', async () => {
  tokenStore.set('a', 'r');
  mockFetch(() => new Response(null, { status: 204 }));
  assert.equal(await api.post('auth/logout/', { refresh: 'r' }), undefined);
});

test('listAll handles both plain arrays and paginated responses', async () => {
  tokenStore.set('a', 'r');
  mockFetch(() => json(200, [1, 2]));
  assert.deepEqual(await listAll<number>('hr/departments/'), [1, 2]);

  mockFetch((c) =>
    c.url.includes('page=2')
      ? json(200, { results: [3], next: null })
      : json(200, { results: [1, 2], next: 'http://127.0.0.1:8000/api/v1/hr/departments/?page=2' })
  );
  assert.deepEqual(await listAll<number>('hr/departments/'), [1, 2, 3]);
});

test('DRF {detail: [..]} is shown without a field label, and errorMessages lists every rule that failed', async () => {
  tokenStore.set('a', 'r');
  mockFetch(() => json(400, { detail: ['This link is invalid or has expired.'] }));
  await assert.rejects(api.post('auth/password-reset/confirm/', {}), (e: unknown) => {
    assert.ok(e instanceof ApiError);
    assert.equal(e.message, 'This link is invalid or has expired.');
    return true;
  });

  mockFetch(() => json(400, { new_password: ['This password is too short.', 'This password is too common.'] }));
  await assert.rejects(api.post('auth/password-reset/confirm/', {}), (e: unknown) => {
    assert.deepEqual(errorMessages(e), ['This password is too short.', 'This password is too common.']);
    return true;
  });
  assert.deepEqual(errorMessages(new Error('boom')), ['boom']);
});

test('a 404 that comes back as a web page names the URL it tried, so a wrong VITE_API_URL is obvious', async () => {
  tokenStore.set('a', 'r');
  mockFetch(() => new Response('<html>Page not found</html>', { status: 404, headers: { 'Content-Type': 'text/html' } }));
  await assert.rejects(api.post('auth/login/', {}, { auth: false }), (e: unknown) => {
    assert.ok(e instanceof ApiError);
    assert.match(e.message, /No API endpoint found at http:\/\/127\.0\.0\.1:8000\/api\/v1\/auth\/login\//);
    assert.match(e.message, /VITE_API_URL/);
    return true;
  });
  // ...but a normal "record not found" answer from the API itself is left alone
  mockFetch(() => json(404, { detail: 'Not found.' }));
  await assert.rejects(api.get('hr/employees/999/'), (e: unknown) => e instanceof ApiError && e.message === 'Not found.');
});
