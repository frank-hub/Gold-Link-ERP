import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessages } from '../lib/api';
import { fetchDashboard, type DashboardData, type TrendDays } from '../lib/dashboard';

export interface DashboardState {
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  data: DashboardData | null;
  /** True while a new chart range is loading; the old numbers stay on screen meanwhile. */
  refreshing: boolean;
  reload: () => void;
}

/** enabled=false (nobody signed in) makes no request. */
export function useDashboardData(days: TrendDays, enabled = true): DashboardState {
  const [status, setStatus] = useState<DashboardState['status']>('loading');
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<DashboardData | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [tick, setTick] = useState(0);
  const latest = useRef(0);

  useEffect(() => {
    if (!enabled) return;
    const mine = ++latest.current;
    setRefreshing(true);
    fetchDashboard(days)
      .then((d) => {
        if (mine !== latest.current) return; // a newer request has taken over
        setData(d);
        setError(null);
        setStatus('ready');
      })
      .catch((err) => {
        if (mine !== latest.current) return;
        setError(errorMessages(err)[0]);
        setStatus((s) => (s === 'ready' ? s : 'error'));
      })
      .finally(() => {
        if (mine === latest.current) setRefreshing(false);
      });
    return () => {
      latest.current += 1; // the effect is replaced or unmounted: ignore this request's answer
    };
  }, [days, tick, enabled]);

  const reload = useCallback(() => {
    setStatus((s) => (s === 'ready' ? s : 'loading'));
    setTick((t) => t + 1);
  }, []);

  return { status, error, data, refreshing, reload };
}
