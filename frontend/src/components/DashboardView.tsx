import React, { useState } from 'react';
import { ArrowUpRight, AlertTriangle, CalendarCheck, PackageX, Receipt } from 'lucide-react';
import type { ErpState, ModuleId, UserRole } from '../types/erp';
import {
  canAccessModule,
  computeDashboardMetrics,
  computeInventoryStatus,
  formatKes,
} from '../utils/erpLogic';
import {
  REVENUE_TREND_30D,
  REVENUE_TREND_7D,
  REVENUE_TREND_90D,
} from '../data/seedData';
import { StatusTag } from './StatusTag';

interface DashboardViewProps {
  state: ErpState;
  activeRole: UserRole;
  onNavigate: (moduleId: ModuleId) => void;
}

type TrendRange = '7D' | '30D' | '90D';

export const DashboardView: React.FC<DashboardViewProps> = ({
  state,
  activeRole,
  onNavigate,
}) => {
  const [trendRange, setTrendRange] = useState<TrendRange>('7D');
  const [hoveredBarIndex, setHoveredBarIndex] = useState<number | null>(null);

  const metrics = computeDashboardMetrics(state);

  const trendSeries =
    trendRange === '7D'
      ? REVENUE_TREND_7D
      : trendRange === '30D'
      ? REVENUE_TREND_30D
      : REVENUE_TREND_90D;

  const maxChartVal = Math.max(
    ...trendSeries.map((d) => Math.max(d.pos, d.invoiced)),
    100000
  );

  const lowStockItems = state.products.filter((p) => p.stock <= p.minStock);
  const pendingLeaves = state.leaveRequests.filter((l) => l.status === 'Pending');
  const unpaidInvoices = state.invoices.filter((i) => i.status !== 'Paid');

  const leadStages = ['New', 'Qualified', 'Proposal', 'Won'] as const;
  const stageColors: Record<(typeof leadStages)[number], string> = {
    New: '#1594B3',
    Qualified: '#124273',
    Proposal: '#D19A1B',
    Won: '#16A34A',
  };

  return (
    <div className="space-y-6">
      {/* KPI Band: 4-column top strip */}
      <section aria-label="Key Business Indicators" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="text-xs font-medium text-slate-500">Total Collected Revenue</div>
            <div className="mt-2 text-2xl font-display font-bold text-[#0F233A] font-mono-num">
              {formatKes(metrics.totalRevenue)}
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span className="font-mono-num">POS {formatKes(metrics.totalPosSales)}</span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="font-mono-num">Inv {formatKes(metrics.totalInvoicedPaid)}</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="text-xs font-medium text-slate-500">Outstanding Receivables</div>
            <div className="mt-2 text-2xl font-display font-bold text-[#9E6E08] font-mono-num">
              {formatKes(metrics.outstandingInvoicesAmount)}
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span>
              {metrics.outstandingInvoicesCount} open · {metrics.overdueInvoicesCount} overdue
            </span>
            {canAccessModule(activeRole, 'invoicing') && (
              <button
                type="button"
                onClick={() => onNavigate('invoicing')}
                className="font-medium text-[#124273] hover:text-[#1594B3] inline-flex items-center gap-0.5 whitespace-nowrap"
              >
                <span>Invoices</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="text-xs font-medium text-slate-500">Inventory & Low Stock</div>
            <div className="mt-2 text-2xl font-display font-bold text-[#0F233A] font-mono-num">
              {metrics.totalStockUnits.toLocaleString('en-KE')} units
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className={metrics.lowStockProductsCount > 0 ? 'text-[#B91C1C] font-medium' : 'text-slate-600'}>
              {metrics.lowStockProductsCount} SKUs need restock
            </span>
            {canAccessModule(activeRole, 'inventory') && (
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="font-medium text-[#124273] hover:text-[#1594B3] inline-flex items-center gap-0.5 whitespace-nowrap"
              >
                <span>Stock</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="text-xs font-medium text-slate-500">Workforce & Sales Pipeline</div>
            <div className="mt-2 text-2xl font-display font-bold text-[#124273] font-mono-num">
              {metrics.checkedInCount} / {metrics.totalEmployees} present
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span>
              {metrics.pendingLeavesCount} leave req · {metrics.activeLeadsCount} active leads
            </span>
            {canAccessModule(activeRole, 'hr') && (
              <button
                type="button"
                onClick={() => onNavigate('hr')}
                className="font-medium text-[#124273] hover:text-[#1594B3] inline-flex items-center gap-0.5 whitespace-nowrap"
              >
                <span>HR</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Middle Row: Sales Trend Chart + Operational Action Queue */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <section
          aria-label="Equipment Sales Revenue Trend"
          className="xl:col-span-8 bg-white border border-slate-200 rounded-xl p-6 flex flex-col"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-base font-display font-bold text-[#0F233A]">
                Equipment Sales & Invoiced Revenue
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                POS counter & M-Pesa sales compared with B2B invoice billing (KES)
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg" role="group" aria-label="Chart period filter">
              {(['7D', '30D', '90D'] as TrendRange[]).map((range) => (
                <button
                  key={range}
                  type="button"
                  onClick={() => setTrendRange(range)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    trendRange === range
                      ? 'bg-[#124273] text-white'
                      : 'text-slate-600 hover:text-[#0F233A]'
                  }`}
                >
                  {range === '7D' ? '7 Days' : range === '30D' ? '30 Days' : '90 Days'}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4 py-3 px-4 mb-4 rounded-lg bg-[#F8FAFC] border border-slate-100 text-xs">
            <div>
              <div className="text-slate-500">Period POS Total</div>
              <div className="font-mono-num font-bold text-sm text-[#9E6E08] mt-0.5">
                {formatKes(trendSeries.reduce((s, d) => s + d.pos, 0))}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Period Invoiced Total</div>
              <div className="font-mono-num font-bold text-sm text-[#124273] mt-0.5">
                {formatKes(trendSeries.reduce((s, d) => s + d.invoiced, 0))}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Combined Volume</div>
              <div className="font-mono-num font-bold text-sm text-[#0F233A] mt-0.5">
                {formatKes(trendSeries.reduce((s, d) => s + d.pos + d.invoiced, 0))}
              </div>
            </div>
          </div>

          <div className="relative w-full flex-1 flex flex-col justify-between">
            <svg
              viewBox="0 0 720 260"
              className="w-full h-64 sm:h-72 overflow-visible"
              role="img"
              aria-label="Bar chart comparing POS sales and Invoiced sales"
            >
              {[0, 0.25, 0.5, 0.75, 1].map((step) => {
                const y = 210 - step * 180;
                const val = Math.round(maxChartVal * step);
                return (
                  <g key={step}>
                    <line
                      x1="60"
                      y1={y}
                      x2="700"
                      y2={y}
                      stroke="#E2E8F0"
                      strokeDasharray={step === 0 ? undefined : '3 3'}
                    />
                    <text
                      x="52"
                      y={y + 4}
                      textAnchor="end"
                      className="fill-slate-400 text-[10px] font-mono-num"
                    >
                      {val >= 1000000
                        ? `${(val / 1000000).toFixed(1)}M`
                        : val >= 1000
                        ? `${Math.round(val / 1000)}k`
                        : '0'}
                    </text>
                  </g>
                );
              })}

              {trendSeries.map((pt, idx) => {
                const groupWidth = (700 - 75) / trendSeries.length;
                const centerX = 75 + idx * groupWidth + groupWidth / 2;
                const barWidth = Math.min(28, groupWidth * 0.28);
                const posHeight = (pt.pos / maxChartVal) * 180;
                const invHeight = (pt.invoiced / maxChartVal) * 180;
                const isHovered = hoveredBarIndex === idx;

                return (
                  <g
                    key={pt.label}
                    onMouseEnter={() => setHoveredBarIndex(idx)}
                    onMouseLeave={() => setHoveredBarIndex(null)}
                    className="cursor-pointer"
                  >
                    {isHovered && (
                      <rect
                        x={centerX - barWidth - 10}
                        y={22}
                        width={barWidth * 2 + 24}
                        height={190}
                        rx={6}
                        fill="#F1F5F9"
                      />
                    )}
                    <rect
                      x={centerX - barWidth - 3}
                      y={210 - posHeight}
                      width={barWidth}
                      height={Math.max(2, posHeight)}
                      rx={3}
                      fill="#D19A1B"
                    />
                    <rect
                      x={centerX + 3}
                      y={210 - invHeight}
                      width={barWidth}
                      height={Math.max(2, invHeight)}
                      rx={3}
                      fill="#124273"
                    />
                    <text
                      x={centerX}
                      y={232}
                      textAnchor="middle"
                      className="fill-slate-600 text-[11px] font-medium"
                    >
                      {pt.label}
                    </text>
                  </g>
                );
              })}
            </svg>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs">
              <div className="flex items-center gap-5">
                <span className="inline-flex items-center gap-2 text-slate-700">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#D19A1B]" aria-hidden="true" />
                  POS & M-Pesa Sales
                </span>
                <span className="inline-flex items-center gap-2 text-slate-700">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#124273]" aria-hidden="true" />
                  B2B Invoiced Sales
                </span>
              </div>
              {hoveredBarIndex !== null && trendSeries[hoveredBarIndex] ? (
                <div className="font-mono-num text-slate-700">
                  {trendSeries[hoveredBarIndex].label}: POS{' '}
                  {formatKes(trendSeries[hoveredBarIndex].pos)} · Inv{' '}
                  {formatKes(trendSeries[hoveredBarIndex].invoiced)}
                </div>
              ) : (
                <div className="text-slate-500">Hover a period bar to inspect KES breakdown</div>
              )}
            </div>
          </div>
        </section>

        <section
          aria-label="Operational Attention Queue"
          className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-6 flex flex-col"
        >
          <h2 className="text-base font-display font-bold text-[#0F233A]">
            Attention Queue
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            Items requiring stock, HR, or finance review
          </p>

          <div className="divide-y divide-slate-100 flex-1">
            {lowStockItems.slice(0, 2).map((item) => {
              const status = computeInventoryStatus(item.stock, item.minStock);
              return (
                <div key={item.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-[#B91C1C]">
                      <PackageX className="h-3.5 w-3.5 shrink-0" />
                      <span>{status}</span>
                    </div>
                    <div className="text-sm font-medium text-[#0F233A] truncate mt-0.5">
                      {item.name}
                    </div>
                    <div className="text-xs text-slate-500 font-mono-num">
                      {item.stock} {item.unit} left · Min {item.minStock}
                    </div>
                  </div>
                  {canAccessModule(activeRole, 'inventory') && (
                    <button
                      type="button"
                      onClick={() => onNavigate('inventory')}
                      className="shrink-0 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-[#124273] hover:bg-slate-50 whitespace-nowrap"
                    >
                      Restock
                    </button>
                  )}
                </div>
              );
            })}

            {pendingLeaves.slice(0, 2).map((lv) => (
              <div key={lv.id} className="py-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-[#9E6E08]">
                    <CalendarCheck className="h-3.5 w-3.5 shrink-0" />
                    <span>Pending Leave</span>
                  </div>
                  <div className="text-sm font-medium text-[#0F233A] truncate mt-0.5">
                    {lv.employeeName}
                  </div>
                  <div className="text-xs text-slate-500">
                    {lv.leaveType} · {lv.days} days ({lv.startDate})
                  </div>
                </div>
                {canAccessModule(activeRole, 'hr') && (
                  <button
                    type="button"
                    onClick={() => onNavigate('hr')}
                    className="shrink-0 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-[#124273] hover:bg-slate-50 whitespace-nowrap"
                  >
                    Review
                  </button>
                )}
              </div>
            ))}

            {unpaidInvoices.slice(0, 2).map((inv) => (
              <div key={inv.id} className="py-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-[#1594B3]">
                    {inv.status === 'Overdue' ? (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#B91C1C]" />
                    ) : (
                      <Receipt className="h-3.5 w-3.5 shrink-0" />
                    )}
                    <span className={inv.status === 'Overdue' ? 'text-[#B91C1C]' : ''}>
                      {inv.status} Invoice · {inv.invoiceNumber}
                    </span>
                  </div>
                  <div className="text-sm font-medium text-[#0F233A] truncate mt-0.5">
                    {inv.customerName}
                  </div>
                  <div className="text-xs text-slate-500 font-mono-num">
                    Balance {formatKes(inv.total - inv.paidAmount)}
                  </div>
                </div>
                {canAccessModule(activeRole, 'invoicing') && (
                  <button
                    type="button"
                    onClick={() => onNavigate('invoicing')}
                    className="shrink-0 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-[#124273] hover:bg-slate-50 whitespace-nowrap"
                  >
                    Collect
                  </button>
                )}
              </div>
            ))}

            {lowStockItems.length === 0 &&
              pendingLeaves.length === 0 &&
              unpaidInvoices.length === 0 && (
                <div className="py-8 text-center text-sm text-slate-500">
                  All inventory, HR leave, and invoice queues are clear.
                </div>
              )}
          </div>
        </section>
      </div>

      {/* Bottom Row: Recent POS Transactions + CRM & Marketing Summary */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section
          aria-label="Recent POS Equipment Sales"
          className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden"
        >
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-display font-bold text-[#0F233A]">
                Recent POS Transactions
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Live equipment sales with M-Pesa & SMS receipt tracking
              </p>
            </div>
            {canAccessModule(activeRole, 'pos') && (
              <button
                type="button"
                onClick={() => onNavigate('pos')}
                className="px-3 py-1.5 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C] transition-colors whitespace-nowrap shrink-0"
              >
                Open POS
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Receipt</th>
                  <th className="py-2.5 px-4">Customer</th>
                  <th className="py-2.5 px-4">Payment</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {state.posTransactions.slice(0, 5).map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono-num text-xs font-medium text-[#124273]">
                      <div>{tx.receiptNo}</div>
                      <div className="text-slate-400 font-normal">{tx.timestamp}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#0F233A]">{tx.customerName}</div>
                      <div className="text-xs text-slate-500">
                        {(() => {
                          const totalQty = tx.items.reduce((s, i) => s + i.quantity, 0);
                          return `${totalQty} ${totalQty === 1 ? 'item' : 'items'}`;
                        })()}
                        {tx.smsSent ? ' · SMS receipt sent' : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <StatusTag
                        label={
                          tx.paymentMethod === 'M-Pesa' && tx.mpesaRef
                            ? `M-Pesa · ${tx.mpesaRef}`
                            : tx.paymentMethod
                        }
                        tone={tx.paymentMethod === 'M-Pesa' ? 'info' : 'neutral'}
                        showIcon={false}
                      />
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-[#0F233A]">
                      {formatKes(tx.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section
          aria-label="CRM Pipeline and Marketing Activity"
          className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-base font-display font-bold text-[#0F233A]">
                  CRM Pipeline & Campaigns
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Active pipeline {formatKes(metrics.pipelineValue)} · {metrics.totalCampaignReach} messages sent
                </p>
              </div>
              {canAccessModule(activeRole, 'crm') && (
                <button
                  type="button"
                  onClick={() => onNavigate('crm')}
                  className="text-xs font-medium text-[#124273] hover:text-[#1594B3] whitespace-nowrap"
                >
                  View CRM
                </button>
              )}
            </div>

            <div className="space-y-3 mt-4">
              {leadStages.map((stage) => {
                const stageLeads = state.leads.filter((l) => l.stage === stage);
                const stageValue = stageLeads.reduce((s, l) => s + l.estimatedValue, 0);
                const maxStageVal = Math.max(
                  ...leadStages.map((st) =>
                    state.leads
                      .filter((l) => l.stage === st)
                      .reduce((s, l) => s + l.estimatedValue, 0)
                  ),
                  1
                );
                const pct = Math.round((stageValue / maxStageVal) * 100);

                return (
                  <div key={stage}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-medium text-slate-700">
                        {stage} ({stageLeads.length})
                      </span>
                      <span className="font-mono-num text-slate-600">
                        {formatKes(stageValue)}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.max(4, pct)}%`,
                          backgroundColor: stageColors[stage],
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-200">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-700">
                Active Marketing Campaigns ({metrics.activeCampaignsCount})
              </span>
              {canAccessModule(activeRole, 'marketing') && (
                <button
                  type="button"
                  onClick={() => onNavigate('marketing')}
                  className="text-xs font-medium text-[#124273] hover:text-[#1594B3] whitespace-nowrap"
                >
                  Manage
                </button>
              )}
            </div>
            <div className="space-y-2">
              {state.campaigns.slice(0, 2).map((cmp) => (
                <div
                  key={cmp.id}
                  className="flex items-center justify-between gap-3 text-xs py-1.5"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-[#0F233A] truncate">{cmp.name}</div>
                    <div className="text-slate-500">
                      {cmp.channel} · {cmp.segment}
                    </div>
                  </div>
                  <div className="text-right font-mono-num shrink-0 text-slate-700">
                    {cmp.conversionCount} conv
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
