import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, errorMessages } from '../lib/api';
import {
  fetchLeaveRequests,
  fetchLeaveTypes,
  fetchMyEmployee,
  type ApiLeaveType,
  type HrEmployee,
  type HrLeaveRequest,
} from '../lib/hr';

export interface MyProfile {
  /** "unlinked" = a valid login that has no staff record (e.g. the first administrator). */
  status: 'loading' | 'ready' | 'unlinked' | 'error';
  error: string | null;
  employee: HrEmployee | null;
  requests: HrLeaveRequest[];
  leaveTypes: ApiLeaveType[];
  reload: () => Promise<void>;
}

export function useMyProfile(): MyProfile {
  const [status, setStatus] = useState<MyProfile['status']>('loading');
  const [error, setError] = useState<string | null>(null);
  const [employee, setEmployee] = useState<HrEmployee | null>(null);
  const [requests, setRequests] = useState<HrLeaveRequest[]>([]);
  const [leaveTypes, setLeaveTypes] = useState<ApiLeaveType[]>([]);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const reload = useCallback(async () => {
    try {
      const me = await fetchMyEmployee();
      // HR and Admin can see everyone's leave, so ask for this person's only
      const [mine, types] = await Promise.all([fetchLeaveRequests({ employee: me.apiId }), fetchLeaveTypes()]);
      if (!alive.current) return;
      setEmployee(me);
      setRequests(mine);
      setLeaveTypes(types);
      setError(null);
      setStatus('ready');
    } catch (err) {
      if (!alive.current) return;
      if (err instanceof ApiError && err.status === 404) {
        setStatus('unlinked');
      } else {
        setError(errorMessages(err)[0]);
        setStatus('error');
      }
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { status, error, employee, requests, leaveTypes, reload };
}
