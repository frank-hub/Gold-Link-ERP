import React, { useState } from 'react';
import { AlertTriangle, ArrowUpRight, CalendarCheck, MailWarning, PackageX, Receipt } from 'lucide-react';
import type { ModuleId, UserRole } from '../types/erp';
import { canAccessModule, formatKes } from '../utils/erpLogic';
import { TREND_RANGES, shortDate, shortStamp, type DashboardData, type QueueItem, type TrendDays } from '../lib/dashboard';
import { StatusTag } from './StatusTag';

interface DashboardViewProps {
  data: DashboardData;
  activeRole: UserRole;
  range: TrendDays;
  refreshing?: boolean;
  /** Set when a refresh failed but older numbers are still on screen. */
  staleError?: string | null;
  onRangeChange: (days: TrendDays) => void;
  onNavigate: (moduleId: ModuleId) => void;
}

const COLS: Record<number, string> = {
  1: 'xl:grid-cols-1', 2: 'xl:grid-cols-2', 3: 'xl:grid-cols-3', 4: 'xl:grid-cols-4',
};
const STAGE_COLORS = { New: '#1594B3', Qualified: '#124273', Proposal: '#D19A1B', Won: '#16A34A' } as const;

const kmLabel = (val: number) => (val >= 1_000_000 ? `${(val / 1_000_000).toFixed(1)}M` : val >= 1000 ? `${Math.round(val / 1000)}k` : '0');

export const DashboardView: React.FC<DashboardViewProps> = ({ data, activeRole, range, refreshing, staleError, onRangeChange, onNavigate }) => {
  const [hoveredBarIndex, setHoveredBarIndex] = useState<number | null>(null);
  const own = data.scope === 'own';
  const mine = (text: string) => (own ? `Your ${text}` : text);
  const { revenue, receivables, inventory, workforce, pipeline, campaigns, recentSales } = data;

  const link = (module: ModuleId, label: string) =>
    canAccessModule(activeRole, module) && (
      <button type="button" onClick={() => onNavigate(module)} className="font-medium text-[#124273] hover:text-[#1594B3] inline-flex items-center gap-0.5 whitespace-nowrap">
        <span>{label}</span>
        <ArrowUpRight className="h-3.5 w-3.5" />
      </button>
    );

  // KPI tiles: one per section this role received
  const tiles: React.ReactNode[] = [];
  if (revenue) {
    tiles.push(
      <div key="revenue" className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
        <div>
          <div className="text-xs font-medium text-slate-500">{own ? 'Your Collected Revenue' : 'Collected Revenue'} · {revenue.month}</div>
          <div className="mt-2 text-2xl font-display font-bold text-[#0F233A] font-mono-num">{formatKes(revenue.collected)}</div>
        </div>
        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
          <span className="font-mono-num">POS {formatKes(revenue.collectedPos)}</span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span className="font-mono-num">Inv {formatKes(revenue.collectedInvoices)}</span>
        </div>
      </div>,
    );
  }
  if (receivables) {
    tiles.push(
      <div key="receivables" className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
        <div>
          <div className="text-xs font-medium text-slate-500">{own ? 'Your Outstanding Receivables' : 'Outstanding Receivables'}</div>
          <div className="mt-2 text-2xl font-display font-bold text-[#9E6E08] font-mono-num">{formatKes(receivables.outstanding)}</div>
        </div>
        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
          <span>{receivables.openCount} open · {receivables.overdueCount} overdue</span>
          {link('invoicing', 'Invoices')}
        </div>
      </div>,
    );
  }
  if (inventory) {
    const restock = inventory.lowStock + inventory.outOfStock;
    tiles.push(
      <div key="inventory" className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
        <div>
          <div className="text-xs font-medium text-slate-500">Inventory & Low Stock</div>
          <div className="mt-2 text-2xl font-display font-bold text-[#0F233A] font-mono-num">{inventory.totalUnits.toLocaleString('en-KE')} units</div>
        </div>
        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
          <span className={restock > 0 ? 'text-[#B91C1C] font-medium' : 'text-slate-600'}>
            {restock} SKUs need restock{inventory.outOfStock > 0 ? ` (${inventory.outOfStock} out)` : ''}
          </span>
          {link('inventory', 'Stock')}
        </div>
      </div>,
    );
  }
  if (workforce) {
    tiles.push(
      <div key="workforce" className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
        <div>
          <div className="text-xs font-medium text-slate-500">Workforce Today</div>
          <div className="mt-2 text-2xl font-display font-bold text-[#124273] font-mono-num">{workforce.presentToday} / {workforce.headcount} present</div>
        </div>
        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
          <span>{workforce.onLeaveToday} on leave · {workforce.pendingLeave} leave req</span>
          {link('hr', 'HR')}
        </div>
      </div>,
    );
  }
  if (pipeline) {
    tiles.push(
      <div key="pipeline" className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
        <div>
          <div className="text-xs font-medium text-slate-500">{own ? 'Your Sales Pipeline' : 'Sales Pipeline'}</div>
          <div className="mt-2 text-2xl font-display font-bold text-[#124273] font-mono-num">{formatKes(pipeline.activeValue)}</div>
        </div>
        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
          <span>{pipeline.activeCount} active leads</span>
          {link('crm', 'CRM')}
        </div>
      </div>,
    );
  }
  if (campaigns) {
    tiles.push(
      <div key="campaigns" className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
        <div>
          <div className="text-xs font-medium text-slate-500">Marketing Campaigns</div>
          <div className="mt-2 text-2xl font-display font-bold text-[#124273] font-mono-num">{campaigns.activeCount} active</div>
        </div>
        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
          <span>{campaigns.messagesSent} messages sent</span>
          {link('marketing', 'Campaigns')}
        </div>
      </div>,
    );
  }

  const showQueue = data.sections.some((s) => s.startsWith('queue_'));
  const trend = revenue?.trend ?? [];
  const maxChartVal = Math.max(...trend.map((d) => Math.max(d.pos, d.invoiced)), 100000);
  const periodPos = trend.reduce((s, d) => s + d.pos, 0);
  const periodInv = trend.reduce((s, d) => s + d.invoiced, 0);
  const hovered = hoveredBarIndex !== null ? trend[hoveredBarIndex] : undefined;
  const showBottomLeft = Boolean(recentSales);
  const showBottomRight = Boolean(pipeline || campaigns);

  if (tiles.length === 0 && !showQueue && !showBottomLeft && !showBottomRight) {
    return <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">There is nothing on the dashboard for your role yet. Use the menu to open your modules.</div>;
  }

  const renderQueueItem = (q: QueueItem, i: number) => {
    const shell = (icon: React.ReactNode, tone: string, head: string, title: string, sub: string, action?: React.ReactNode) => (
      <div key={`${q.type}-${i}`} className="py-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className={`flex items-center gap-1.5 text-xs font-medium ${tone}`}>{icon}<span>{head}</span></div>
          <div className="text-sm font-medium text-[#0F233A] truncate mt-0.5">{title}</div>
          <div className="text-xs text-slate-500 font-mono-num">{sub}</div>
        </div>
        {action}
      </div>
    );
    const btn = (module: ModuleId, label: string) =>
      canAccessModule(activeRole, module) && (
        <button type="button" onClick={() => onNavigate(module)} className="shrink-0 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-[#124273] hover:bg-slate-50 whitespace-nowrap">{label}</button>
      );
    switch (q.type) {
      case 'low_stock':
        return shell(<PackageX className="h-3.5 w-3.5 shrink-0" />, 'text-[#B91C1C]', q.status, q.product, `${q.stock} ${q.unit} left · Min ${q.minStock}`, btn('inventory', 'Restock'));
      case 'leave':
        return shell(<CalendarCheck className="h-3.5 w-3.5 shrink-0" />, 'text-[#9E6E08]', 'Pending Leave', q.employee, `${q.leaveType} · ${q.days} days (${shortDate(q.startDate)})`, btn('hr', 'Review'));
      case 'invoice':
        return shell(
          q.status === 'Overdue' ? <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#B91C1C]" /> : <Receipt className="h-3.5 w-3.5 shrink-0" />,
          q.status === 'Overdue' ? 'text-[#B91C1C]' : 'text-[#1594B3]', `${q.status} Invoice · ${q.number}`, q.customer,
          `Balance ${formatKes(q.balance)} · due ${shortDate(q.dueDate)}`, btn('invoicing', 'Collect'));
      default:
        return shell(<MailWarning className="h-3.5 w-3.5 shrink-0" />, 'text-[#B91C1C]', `${q.channel} not delivered`, q.to, `${q.kind} · ${shortStamp(q.at)} · see ${q.channel === 'SMS' ? 'Sms' : 'Email'} logs in Django admin`);
    }
  };

  return (
    <div className="space-y-6" aria-busy={refreshing || undefined}>
      {staleError && <div role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#B91C1C]">Could not refresh: {staleError}. Showing the last numbers loaded.</div>}

      {tiles.length > 0 && (
        <section aria-label="Key Business Indicators" className={`grid grid-cols-1 sm:grid-cols-2 ${COLS[Math.min(tiles.length, 4)]} gap-4`}>
          {tiles}
        </section>
      )}

      {(revenue || showQueue) && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
          {revenue && (
            <section aria-label="Equipment Sales Revenue Trend" className={`${showQueue ? 'xl:col-span-8' : 'xl:col-span-12'} bg-white border border-slate-200 rounded-xl p-6 flex flex-col`}>
              <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                <div>
                  <h2 className="text-base font-display font-bold text-[#0F233A]">{mine('Equipment Sales & Invoiced Revenue')}</h2>
                  <p className="text-xs text-slate-500 mt-0.5">Till sales compared with B2B invoices issued (KES, excluding cancelled)</p>
                </div>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg" role="group" aria-label="Chart period filter">
                  {TREND_RANGES.map((r) => (
                    <button key={r.days} type="button" onClick={() => onRangeChange(r.days)} aria-pressed={range === r.days}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${range === r.days ? 'bg-[#124273] text-white' : 'text-slate-600 hover:text-[#0F233A]'}`}>
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4 py-3 px-4 mb-4 rounded-lg bg-[#F8FAFC] border border-slate-100 text-xs">
                <div><div className="text-slate-500">Period POS Total</div><div className="font-mono-num font-bold text-sm text-[#9E6E08] mt-0.5">{formatKes(periodPos)}</div></div>
                <div><div className="text-slate-500">Period Invoiced Total</div><div className="font-mono-num font-bold text-sm text-[#124273] mt-0.5">{formatKes(periodInv)}</div></div>
                <div><div className="text-slate-500">Combined Volume</div><div className="font-mono-num font-bold text-sm text-[#0F233A] mt-0.5">{formatKes(periodPos + periodInv)}</div></div>
              </div>

              <div className={`relative w-full flex-1 flex flex-col justify-between ${refreshing ? 'opacity-60' : ''}`}>
                <svg viewBox="0 0 720 260" className="w-full h-64 sm:h-72 overflow-visible" role="img" aria-label="Bar chart comparing POS sales and Invoiced sales">
                  {[0, 0.25, 0.5, 0.75, 1].map((step) => {
                    const y = 210 - step * 180;
                    return (
                      <g key={step}>
                        <line x1="60" y1={y} x2="700" y2={y} stroke="#E2E8F0" strokeDasharray={step === 0 ? undefined : '3 3'} />
                        <text x="52" y={y + 4} textAnchor="end" className="fill-slate-400 text-[10px] font-mono-num">{kmLabel(Math.round(maxChartVal * step))}</text>
                      </g>
                    );
                  })}
                  {trend.map((pt, idx) => {
                    const groupWidth = (700 - 75) / trend.length;
                    const centerX = 75 + idx * groupWidth + groupWidth / 2;
                    const barWidth = Math.min(28, groupWidth * 0.28);
                    const posHeight = (pt.pos / maxChartVal) * 180;
                    const invHeight = (pt.invoiced / maxChartVal) * 180;
                    return (
                      <g key={`${pt.from}-${pt.to}`} onMouseEnter={() => setHoveredBarIndex(idx)} onMouseLeave={() => setHoveredBarIndex(null)} className="cursor-pointer">
                        {hoveredBarIndex === idx && <rect x={centerX - barWidth - 10} y={22} width={barWidth * 2 + 24} height={190} rx={6} fill="#F1F5F9" />}
                        <rect x={centerX - barWidth - 3} y={210 - posHeight} width={barWidth} height={Math.max(2, posHeight)} rx={3} fill="#D19A1B" />
                        <rect x={centerX + 3} y={210 - invHeight} width={barWidth} height={Math.max(2, invHeight)} rx={3} fill="#124273" />
                        <text x={centerX} y={232} textAnchor="middle" className="fill-slate-600 text-[11px] font-medium">{pt.label}</text>
                      </g>
                    );
                  })}
                </svg>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs">
                  <div className="flex items-center gap-5">
                    <span className="inline-flex items-center gap-2 text-slate-700"><span className="h-2.5 w-2.5 rounded-sm bg-[#D19A1B]" aria-hidden="true" />POS Sales</span>
                    <span className="inline-flex items-center gap-2 text-slate-700"><span className="h-2.5 w-2.5 rounded-sm bg-[#124273]" aria-hidden="true" />B2B Invoiced Sales</span>
                  </div>
                  {hovered ? (
                    <div className="font-mono-num text-slate-700">
                      {hovered.from === hovered.to ? shortDate(hovered.from) : `${shortDate(hovered.from)} to ${shortDate(hovered.to)}`}: POS {formatKes(hovered.pos)} · Inv {formatKes(hovered.invoiced)}
                    </div>
                  ) : (
                    <div className="text-slate-500">Hover a bar to inspect KES breakdown</div>
                  )}
                </div>
              </div>
            </section>
          )}

          {showQueue && (
            <section aria-label="Operational Attention Queue" className={`${revenue ? 'xl:col-span-4' : 'xl:col-span-12'} bg-white border border-slate-200 rounded-xl p-6 flex flex-col`}>
              <h2 className="text-base font-display font-bold text-[#0F233A]">Attention Queue</h2>
              <p className="text-xs text-slate-500 mt-0.5 mb-4">Items that need your review</p>
              <div className="divide-y divide-slate-100 flex-1">
                {data.queue.map(renderQueueItem)}
                {data.queue.length === 0 && <div className="py-8 text-center text-sm text-slate-500">Everything in your queues is clear.</div>}
              </div>
            </section>
          )}
        </div>
      )}

      {(showBottomLeft || showBottomRight) && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {recentSales && (
            <section aria-label="Recent POS Equipment Sales" className={`${showBottomRight ? 'xl:col-span-7' : 'xl:col-span-12'} bg-white border border-slate-200 rounded-xl overflow-hidden`}>
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-display font-bold text-[#0F233A]">{own ? 'Your Recent POS Transactions' : 'Recent POS Transactions'}</h2>
                  <p className="text-xs text-slate-500 mt-0.5">Latest till sales and receipt emails</p>
                </div>
                {canAccessModule(activeRole, 'pos') && (
                  <button type="button" onClick={() => onNavigate('pos')} className="px-3 py-1.5 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C] transition-colors whitespace-nowrap shrink-0">Open POS</button>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-4">Receipt</th><th className="py-2.5 px-4">Customer</th><th className="py-2.5 px-4">Payment</th><th className="py-2.5 px-4 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {recentSales.length === 0 && <tr><td colSpan={4} className="py-8 text-center text-sm text-slate-500">No till sales yet.</td></tr>}
                    {recentSales.map((tx) => (
                      <tr key={tx.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono-num text-xs font-medium text-[#124273]"><div>{tx.number}</div><div className="text-slate-400 font-normal">{shortStamp(tx.at)}</div></td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#0F233A]">{tx.customer}</div>
                          <div className="text-xs text-slate-500">{tx.items} {tx.items === 1 ? 'item' : 'items'}{tx.emailed ? ' · Receipt emailed' : ''}</div>
                        </td>
                        <td className="py-3 px-4"><StatusTag label={tx.method} tone="neutral" showIcon={false} /></td>
                        <td className="py-3 px-4 text-right font-mono-num font-semibold text-[#0F233A]">{formatKes(tx.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {showBottomRight && (
            <section aria-label="CRM Pipeline and Marketing Activity" className={`${showBottomLeft ? 'xl:col-span-5' : 'xl:col-span-12'} bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between`}>
              {pipeline && (
                <div>
                  <div className="flex items-center justify-between gap-3 mb-4">
                    <div>
                      <h2 className="text-base font-display font-bold text-[#0F233A]">{own ? 'Your Pipeline' : 'CRM Pipeline'}</h2>
                      <p className="text-xs text-slate-500 mt-0.5">Active pipeline {formatKes(pipeline.activeValue)}</p>
                    </div>
                    {canAccessModule(activeRole, 'crm') && (
                      <button type="button" onClick={() => onNavigate('crm')} className="text-xs font-medium text-[#124273] hover:text-[#1594B3] whitespace-nowrap">View CRM</button>
                    )}
                  </div>
                  <div className="space-y-3 mt-4">
                    {pipeline.stages.map((st) => {
                      const maxVal = Math.max(...pipeline.stages.map((x) => x.value), 1);
                      const pct = Math.round((st.value / maxVal) * 100);
                      return (
                        <div key={st.stage}>
                          <div className="flex items-center justify-between text-xs mb-1">
                            <span className="font-medium text-slate-700">{st.stage} ({st.count})</span>
                            <span className="font-mono-num text-slate-600">{formatKes(st.value)}</span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                            <div className="h-full rounded-full transition-all duration-300" style={{ width: `${Math.max(4, pct)}%`, backgroundColor: STAGE_COLORS[st.stage] }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {campaigns && (
                <div className={pipeline ? 'mt-6 pt-4 border-t border-slate-200' : ''}>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-slate-700">Marketing Campaigns ({campaigns.activeCount} active)</span>
                    {canAccessModule(activeRole, 'marketing') && (
                      <button type="button" onClick={() => onNavigate('marketing')} className="text-xs font-medium text-[#124273] hover:text-[#1594B3] whitespace-nowrap">Manage</button>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mb-2">Reachable now: {campaigns.reachEmail} by email · {campaigns.reachSms} by SMS</p>
                  <div className="space-y-2">
                    {campaigns.recent.length === 0 && <div className="text-xs text-slate-500 py-2">No campaigns yet.</div>}
                    {campaigns.recent.map((cmp) => (
                      <div key={cmp.id} className="flex items-center justify-between gap-3 text-xs py-1.5">
                        <div className="min-w-0">
                          <div className="font-medium text-[#0F233A] truncate">{cmp.name}</div>
                          <div className="text-slate-500">{cmp.channel} · {cmp.segment} · {cmp.status}</div>
                        </div>
                        <div className="text-right font-mono-num shrink-0 text-slate-700">
                          <div>{cmp.sent} / {cmp.audience} sent</div>
                          <div className="text-[#116B43]">{cmp.conversions} purchases</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
};
