import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import {
  buildBalanceMatrix,
  type ApiLeaveType,
  type HrEmployee,
  type HrLeaveBalance,
} from '../lib/hr';

interface LeaveBalancesTableProps {
  employees: HrEmployee[];
  balances: HrLeaveBalance[];
  leaveTypes: ApiLeaveType[];
  year: number;
  currentYear: number;
  loading: boolean;
  error: string | null;
  onYearChange: (year: number) => void;
}

export const LeaveBalancesTable: React.FC<LeaveBalancesTableProps> = ({
  employees,
  balances,
  leaveTypes,
  year,
  currentYear,
  loading,
  error,
  onYearChange,
}) => {
  const [search, setSearch] = useState('');
  const { types, rows } = useMemo(
    () => buildBalanceMatrix(employees, balances, leaveTypes, year, currentYear),
    [employees, balances, leaveTypes, year, currentYear]
  );
  const years = [currentYear, currentYear - 1, currentYear - 2];
  const untracked = leaveTypes.filter((t) => t.is_active && !t.deducts_balance).map((t) => t.name);

  const q = search.trim().toLowerCase();
  const visible = rows.filter(
    ({ employee }) =>
      !q ||
      employee.name.toLowerCase().includes(q) ||
      employee.code.toLowerCase().includes(q) ||
      employee.department.toLowerCase().includes(q)
  );

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <label htmlFor="bal-search" className="sr-only">Search balances</label>
          <input
            id="bal-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search staff name, code, or department..."
            className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-1.5 text-sm focus:border-[#124273] focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="bal-year" className="text-xs font-medium text-slate-600">Year</label>
          <select
            id="bal-year"
            value={year}
            onChange={(e) => onYearChange(Number(e.target.value))}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#0F233A]"
          >
            {years.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div role="alert" className="m-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
          Could not load the {year} balances. {error}
        </div>
      )}

      <div className={`overflow-x-auto ${loading ? 'opacity-60' : ''}`} aria-busy={loading}>
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
              <th className="py-3 px-4">Staff ID</th>
              <th className="py-3 px-4">Employee</th>
              <th className="py-3 px-4">Department</th>
              {types.map((t) => (
                <th key={t.id} className="py-3 px-4 text-right">{t.name} leave</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {visible.length === 0 && (
              <tr>
                <td colSpan={3 + types.length} className="py-10 px-4 text-center text-sm text-slate-500">
                  {rows.length === 0 ? 'No staff to show.' : 'No staff match your search.'}
                </td>
              </tr>
            )}
            {visible.map(({ employee, cells }) => (
              <tr key={employee.apiId} className="hover:bg-slate-50/70">
                <td className="py-3 px-4 font-mono-num text-xs font-semibold text-[#124273]">{employee.code}</td>
                <td className="py-3 px-4 font-medium text-[#0F233A]">{employee.name}</td>
                <td className="py-3 px-4 text-xs text-slate-600">{employee.department}</td>
                {types.map((t) => {
                  const cell = cells[t.name];
                  return (
                    <td key={t.id} className="py-3 px-4 text-right">
                      {cell ? (
                        <>
                          <div className={`font-mono-num text-xs font-semibold ${cell.remaining <= 3 ? 'text-[#B45309]' : 'text-[#0F233A]'}`}>
                            {cell.remaining} left
                          </div>
                          <div className="font-mono-num text-[11px] text-slate-500">
                            {cell.used} used of {cell.entitled}
                          </div>
                        </>
                      ) : (
                        <span className="text-xs text-slate-400" title={`No ${year} record`}>—</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {untracked.length > 0 && (
        <p className="border-t border-slate-200 px-4 py-3 text-xs text-slate-500">
          {untracked.join(' and ')} leave {untracked.length === 1 ? 'is' : 'are'} recorded on requests but not deducted from a balance.
        </p>
      )}
    </div>
  );
};
