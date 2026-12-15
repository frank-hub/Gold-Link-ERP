/** Sign-in, sign-out and password calls. Everything here talks to /api/v1/auth/. */
import type { AuthUser, UserRole } from '../types/erp';
import { api, ApiError, tokenStore } from './api';

/** What the backend returns for a user (auth/me/ and the "user" part of auth/login/). */
export interface ApiUser {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  full_name: string;
  role: string; // SUPER_ADMIN, MANAGEMENT, HR, ...
  role_display: string;
  is_active: boolean;
  employee: null | {
    id: number;
    staff_id: string | null;
    department: string;
    job_role: string;
    status: string;
  };
}

interface LoginResponse {
  access: string;
  refresh: string;
  user: ApiUser;
}

const ROLE_BY_CODE: Record<string, UserRole> = {
  SUPER_ADMIN: 'Super Administrator',
  MANAGEMENT: 'Management',
  HR: 'HR Officer',
  FINANCE: 'Finance Officer',
  INVENTORY: 'Inventory Officer',
  SALES: 'Sales Representative',
  MARKETING: 'Marketing Officer',
};

// Shown for accounts that have no HR profile (e.g. the first administrator)
const DEFAULT_DEPARTMENT: Record<UserRole, string> = {
  'Super Administrator': 'IT & Administration',
  Management: 'Executive Management',
  'HR Officer': 'Human Resources',
  'Finance Officer': 'Finance & Admin',
  'Inventory Officer': 'Warehouse & Logistics',
  'Sales Representative': 'Sales & Commercial',
  'Marketing Officer': 'Marketing',
};

export function toAuthUser(user: ApiUser): AuthUser {
  const role = ROLE_BY_CODE[user.role];
  if (!role) throw new Error(`The server returned an unknown role "${user.role}".`); // never guess a permission level
  return {
    id: user.id,
    name: user.full_name?.trim() || user.email,
    email: user.email,
    role,
    department: user.employee?.department ?? DEFAULT_DEPARTMENT[role],
    employeeId: user.employee?.id ?? null,
    staffId: user.employee?.staff_id ?? null,
  };
}

export async function login(email: string, password: string): Promise<AuthUser> {
  const data = await api.post<LoginResponse>('auth/login/', { email: email.trim(), password }, { auth: false });
  const user = toAuthUser(data.user); // if this throws, no tokens have been stored
  tokenStore.set(data.access, data.refresh);
  return user;
}

export async function fetchCurrentUser(): Promise<AuthUser> {
  return toAuthUser(await api.get<ApiUser>('auth/me/'));
}

/** Ends the session on the server (so the refresh token cannot be reused), then forgets it locally. */
export async function logout(): Promise<void> {
  try {
    const refresh = tokenStore.getRefresh();
    if (refresh) {
      try {
        await api.post('auth/logout/', { refresh });
      } catch (err) {
        // If the access token had expired, the client refreshed (and rotated) the refresh token
        // mid-request. Retry once with the new one so the live token is the one that gets revoked.
        const latest = tokenStore.getRefresh();
        if (latest && latest !== refresh) await api.post('auth/logout/', { refresh: latest });
        else throw err;
      }
    }
  } catch {
    // Signing out must always work locally, even if the server could not be reached.
  } finally {
    tokenStore.clear();
  }
}

export function requestPasswordReset(email: string): Promise<{ detail: string }> {
  return api.post('auth/password-reset/', { email: email.trim() }, { auth: false });
}

export function confirmPasswordReset(uid: string, token: string, newPassword: string): Promise<{ detail: string }> {
  return api.post('auth/password-reset/confirm/', { uid, token, new_password: newPassword }, { auth: false });
}

export function loginErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 401) return 'Incorrect email or password.';
    if (err.status === 429) return 'Too many sign-in attempts. Please wait a minute and try again.';
    return err.message;
  }
  return err instanceof Error ? err.message : 'Unable to sign in. Please try again.';
}
