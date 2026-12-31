import React from 'react';
import type { DashboardState } from '../hooks/useDashboardData';
import type { TrendDays } from '../lib/dashboard';
import type { ModuleId, UserRole } from '../types/erp';
import { DashboardView } from './DashboardView';

interface Props {
  activeRole: UserRole;
  /** The numbers are loaded by App so the sidebar badges can share them. */
  dashboard: DashboardState;
  range: TrendDays;
  onRangeChange: (days: TrendDays) => void;
  onNavigate: (moduleId: ModuleId) => void;
}

export const DashboardWorkspace: React.FC<Props> = ({ activeRole, dashboard, range, onRangeChange, onNavigate }) => {
  const { status, error, data, refreshing, reload } = dashboard;

  if (status === 'loading' || (status === 'ready' && !data)) {
    return <div role="status" className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">Loading dashboard…</div>;
  }
  if (status === 'error' || !data) {
    return (
      <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-[#B91C1C] space-y-3">
        <p>{error ?? 'The dashboard could not be loaded.'}</p>
        <button type="button" onClick={reload} className="px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C]">Try again</button>
      </div>
    );
  }
  return (
    <DashboardView data={data} activeRole={activeRole} range={range} refreshing={refreshing} staleError={error}
      onRangeChange={onRangeChange} onNavigate={onNavigate} />
  );
};
