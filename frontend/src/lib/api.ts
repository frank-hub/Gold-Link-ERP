/**
 * Small fetch wrapper for the Gold Link ERP Django API.
 *
 *  - Base URL comes from VITE_API_URL (see .env.example).
 *  - Sends the access token, and when it has expired quietly gets a new one with the refresh
 *    token and retries the request once. Several requests failing at the same moment share ONE
 *    refresh (the backend rotates refresh tokens, so a second refresh with the old one would fail).
 *  - Turns DRF error bodies into a readable ApiError (message + per-field errors for forms).
 *
 * Token storage: access token lives in memory only; the refresh token is kept in localStorage so
 * a page reload does not sign people out.
 */

const DEFAULT_API_URL = 'http://127.0.0.1:8000/api/v1';

export const API_URL: string = (import.meta.env?.VITE_API_URL || DEFAULT_API_URL).replace(/\/+$/, '');

// ---------------------------------------------------------------------------- tokens
const REFRESH_KEY = 'goldlink_refresh_token';

let accessToken: string | null = null;
let memoryRefresh: string | null = null; // fallback when localStorage is blocked (e.g. some iframes)

export const tokenStore = {
  getAccess(): string | null {
    return accessToken;
  },
  getRefresh(): string | null {
    try {
      return localStorage.getItem(REFRESH_KEY) ?? memoryRefresh;
    } catch {
      return memoryRefresh;
    }
  },
  setAccess(token: string | null): void {
    accessToken = token;
  },
  setRefresh(token: string | null): void {
    memoryRefresh = token;
    try {
      if (token) localStorage.setItem(REFRESH_KEY, token);
      else localStorage.removeItem(REFRESH_KEY);
    } catch {
      // storage unavailable: the in-memory copy still works for this tab
    }
  },
  set(access: string, refresh: string): void {
    this.setAccess(access);
    this.setRefresh(refresh);
  },
  clear(): void {
    this.setAccess(null);
    this.setRefresh(null);
  },
};

let onSessionExpired: (() => void) | null = null;

/** The auth layer registers a function here to send the user back to the login page. */
export function setSessionExpiredHandler(handler: (() => void) | null): void {
  onSessionExpired = handler;
}

// ---------------------------------------------------------------------------- errors
export type FieldErrors = Record<string, string[]>;

export class ApiError extends Error {
  /** HTTP status, or 0 when the server could not be reached at all. */
  status: number;
  /** Raw parsed response body, if any. */
  data: unknown;
  /** Per-field messages, e.g. { email: ["A user with this email already exists."] }. */
  fieldErrors: FieldErrors;

  constructor(status: number, message: string, data: unknown = null, fieldErrors: FieldErrors = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
    this.fieldErrors = fieldErrors;
  }
}

function humanize(field: string): string {
  const text = field.replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function toStrings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === 'string');
  return [];
}

function buildError(status: number, data: unknown): ApiError {
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const body = data as Record<string, unknown>;
    if (typeof body.detail === 'string') {
      return new ApiError(status, body.detail, data);
    }
    const fieldErrors: FieldErrors = {};
    for (const [key, value] of Object.entries(body)) {
      const messages = toStrings(value);
      if (messages.length) fieldErrors[key] = messages;
    }
    const first = Object.entries(fieldErrors)[0];
    if (first) {
      const [field, messages] = first;
      const unlabelled = field === 'non_field_errors' || field === 'detail';
      const message = unlabelled ? messages[0] : `${humanize(field)}: ${messages[0]}`;
      return new ApiError(status, message, data, fieldErrors);
    }
  }
  if (Array.isArray(data)) {
    const messages = toStrings(data);
    if (messages.length) return new ApiError(status, messages.join(' '), data, { non_field_errors: messages });
  }
  if (status >= 500) return new ApiError(status, 'The server hit a problem. Please try again.', data);
  if (status === 404) return new ApiError(status, 'That record was not found.', data);
  return new ApiError(status, `Request failed (${status}).`, data);
}

// ---------------------------------------------------------------------------- core
type Primitive = string | number | boolean | null | undefined;
export type Params = Record<string, Primitive>;

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  params?: Params;
  /** Set false for public endpoints (login, password reset). They never send or refresh a token. */
  auth?: boolean;
  signal?: AbortSignal;
}

function buildUrl(path: string, params?: Params): string {
  let url: string;
  if (/^https?:\/\//i.test(path)) {
    url = path; // absolute (e.g. a pagination "next" link)
  } else {
    // Django needs the trailing slash, and it cannot redirect a POST, so make sure it is there.
    const [pathname, query] = path.replace(/^\/+/, '').split('?');
    url = `${API_URL}/${pathname.endsWith('/') ? pathname : `${pathname}/`}${query ? `?${query}` : ''}`;
  }
  if (params) {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
    }
    const qs = search.toString();
    if (qs) url += (url.includes('?') ? '&' : '?') + qs;
  }
  return url;
}

async function send(path: string, options: RequestOptions, token: string | null): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    return await fetch(buildUrl(path, options.params), {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err;
    throw new ApiError(0, 'Cannot reach the server. Check your connection and try again.');
  }
}

async function readBody(res: Response): Promise<unknown> {
  if (res.status === 204) return undefined;
  const text = await res.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function handle<T>(res: Response, url: string): Promise<T> {
  const data = await readBody(res);
  if (!res.ok) {
    const error = buildError(res.status, data);
    // A 404 that is NOT a JSON message from the API means the URL itself is wrong (a web page came back).
    if (res.status === 404 && typeof data === 'string') {
      error.message = `No API endpoint found at ${url}. Check VITE_API_URL in your .env file and restart npm run dev.`;
    }
    throw error;
  }
  return data as T;
}

// ---------------------------------------------------------------------------- refresh
let refreshing: Promise<boolean> | null = null;

async function doRefresh(): Promise<boolean> {
  const refresh = tokenStore.getRefresh();
  if (!refresh) return false;

  // A network failure throws (we are probably offline: keep the session). A rejected token ends it.
  const res = await send('auth/refresh/', { method: 'POST', body: { refresh } }, null);
  if (res.ok) {
    const data = (await readBody(res)) as { access: string; refresh?: string };
    tokenStore.setAccess(data.access);
    if (data.refresh) tokenStore.setRefresh(data.refresh); // the backend rotates refresh tokens
    return true;
  }
  if (res.status === 400 || res.status === 401 || res.status === 403) {
    tokenStore.clear();
    onSessionExpired?.();
    return false;
  }
  throw buildError(res.status, await readBody(res));
}

/** Gets a new access token. Concurrent callers share one network request. */
export function refreshAccessToken(): Promise<boolean> {
  if (!refreshing) {
    refreshing = doRefresh().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

// ---------------------------------------------------------------------------- public API
export async function request<T = unknown>(path: string, options: RequestOptions = {}): Promise<T> {
  const useAuth = options.auth !== false;

  // After a page reload we only have the refresh token: get an access token before the first call.
  if (useAuth && !tokenStore.getAccess() && tokenStore.getRefresh()) {
    await refreshAccessToken();
  }

  let res = await send(path, options, useAuth ? tokenStore.getAccess() : null);

  if (res.status === 401 && useAuth && tokenStore.getRefresh()) {
    if (await refreshAccessToken()) {
      res = await send(path, options, tokenStore.getAccess());
    }
  }
  return handle<T>(res, buildUrl(path, options.params));
}

export const api = {
  get: <T = unknown>(path: string, params?: Params, options: RequestOptions = {}) =>
    request<T>(path, { ...options, method: 'GET', params }),
  post: <T = unknown>(path: string, body?: unknown, options: RequestOptions = {}) =>
    request<T>(path, { ...options, method: 'POST', body: body ?? {} }),
  patch: <T = unknown>(path: string, body?: unknown, options: RequestOptions = {}) =>
    request<T>(path, { ...options, method: 'PATCH', body: body ?? {} }),
  delete: <T = unknown>(path: string, options: RequestOptions = {}) =>
    request<T>(path, { ...options, method: 'DELETE' }),
};

interface Paginated<T> {
  results: T[];
  next: string | null;
}

/** List endpoints return a plain array, or a paginated object if DRF pagination is switched on. */
export async function listAll<T>(path: string, params?: Params): Promise<T[]> {
  const first = await request<T[] | Paginated<T>>(path, { params });
  if (Array.isArray(first)) return first;
  const items = [...first.results];
  let next = first.next;
  for (let page = 0; next && page < 100; page++) {
    const data: Paginated<T> = await request<Paginated<T>>(next);
    items.push(...data.results);
    next = data.next;
  }
  return items;
}

/** Every message inside an error, for showing a list (e.g. all the password rules that failed). */
export function errorMessages(err: unknown): string[] {
  if (err instanceof ApiError) {
    const all = Object.values(err.fieldErrors).flat();
    return all.length ? all : [err.message];
  }
  return [err instanceof Error ? err.message : 'Something went wrong. Please try again.'];
}
