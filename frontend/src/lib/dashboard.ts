/**
 * Dashboard numbers. The backend (/api/v1/dashboard/) decides which sections each role may see and leaves the rest
 * out of the reply entirely, so a missing section here means "this role does not get it", never "zero".
 */
import { api } from './api';

export type TrendDays = 7 | 30 | 90;
export const TREND_RANGES: { days: TrendDays; label: string }[] = [
  { days: 7, label: '7 Days' },
  { days: 30, label: '30 Days' },
  { days: 90, label: '90 Days' },
];

export interface TrendPoint { label: string; from: string; to: string; pos: number; invoiced: number }
export interface RevenueSection { month: string; collected: number; collectedPos: number; collectedInvoices: number; days: TrendDays; trend: TrendPoint[] }
export interface ReceivablesSection { openCount: number; overdueCount: number; outstanding: number }
export interface InventorySection { totalUnits: number; lowStock: number; outOfStock: number }
export interface WorkforceSection { headcount: number; presentToday: number; lateToday: number; onLeaveToday: number; pendingLeave: number }
export interface PipelineStage { stage: 'New' | 'Qualified' | 'Proposal' | 'Won'; count: number; value: number }
export interface PipelineSection { stages: PipelineStage[]; activeCount: number; activeValue: number }
export interface CampaignSummary { id: number; name: string; channel: string; segment: string; status: string; sent: number; audience: number; conversions: number }
export interface CampaignsSection { activeCount: number; messagesSent: number; recent: CampaignSummary[]; reachEmail: number; reachSms: number }
export interface RecentSale { id: number; number: string; customer: string; at: string; items: number; method: string; total: number; emailed: boolean }

export type QueueItem =
  | { type: 'low_stock'; product: string; sku: string; stock: number; unit: string; minStock: number; status: 'Low Stock' | 'Out of Stock' }
  | { type: 'leave'; employee: string; leaveType: string; days: string; startDate: string }
  | { type: 'invoice'; number: string; customer: string; balance: number; dueDate: string; status: 'Overdue' | 'Unpaid' | 'Partially Paid' }
  | { type: 'failed_message'; channel: 'Email' | 'SMS'; kind: string; to: string; at: string };

export interface DashboardData {
  /** "own" for a Sales Rep: every figure is about their own work only. */
  scope: 'company' | 'own';
  /** Names of the sections this role gets, including the queue kinds (queue_stock, queue_leave, ...). */
  sections: string[];
  revenue?: RevenueSection;
  receivables?: ReceivablesSection;
  inventory?: InventorySection;
  workforce?: WorkforceSection;
  pipeline?: PipelineSection;
  campaigns?: CampaignsSection;
  recentSales?: RecentSale[];
  queue: QueueItem[];
}

const n = (v: unknown): number => Number(v ?? 0);

export const mapDashboard = (r: any): DashboardData => ({
  scope: r.scope,
  sections: r.sections ?? [],
  revenue: r.revenue && {
    month: r.revenue.month, collected: n(r.revenue.collected), collectedPos: n(r.revenue.collected_pos),
    collectedInvoices: n(r.revenue.collected_invoices), days: r.revenue.days,
    trend: r.revenue.trend.map((t: any) => ({ label: t.label, from: t.from, to: t.to, pos: n(t.pos), invoiced: n(t.invoiced) })),
  },
  receivables: r.receivables && { openCount: r.receivables.open_count, overdueCount: r.receivables.overdue_count, outstanding: n(r.receivables.outstanding) },
  inventory: r.inventory && { totalUnits: r.inventory.total_units, lowStock: r.inventory.low_stock, outOfStock: r.inventory.out_of_stock },
  workforce: r.workforce && {
    headcount: r.workforce.headcount, presentToday: r.workforce.present_today, lateToday: r.workforce.late_today,
    onLeaveToday: r.workforce.on_leave_today, pendingLeave: r.workforce.pending_leave,
  },
  pipeline: r.pipeline && {
    stages: r.pipeline.stages.map((s: any) => ({ stage: s.stage, count: s.count, value: n(s.value) })),
    activeCount: r.pipeline.active_count, activeValue: n(r.pipeline.active_value),
  },
  campaigns: r.campaigns && {
    activeCount: r.campaigns.active_count, messagesSent: r.campaigns.messages_sent, reachEmail: r.campaigns.reach.email, reachSms: r.campaigns.reach.sms,
    recent: r.campaigns.recent.map((c: any) => ({ id: c.id, name: c.name, channel: c.channel, segment: c.segment, status: c.status, sent: c.sent, audience: c.audience, conversions: c.conversions })),
  },
  recentSales: r.recent_sales?.map((s: any) => ({ id: s.id, number: s.number, customer: s.customer, at: s.at, items: s.items, method: s.method, total: n(s.total), emailed: s.emailed })),
  queue: (r.queue ?? []).map((q: any): QueueItem => {
    switch (q.type) {
      case 'low_stock': return { type: 'low_stock', product: q.product, sku: q.sku, stock: q.stock, unit: q.unit, minStock: q.min_stock, status: q.status };
      case 'leave': return { type: 'leave', employee: q.employee, leaveType: q.leave_type, days: q.days, startDate: q.start_date };
      case 'invoice': return { type: 'invoice', number: q.number, customer: q.customer, balance: n(q.balance), dueDate: q.due_date, status: q.status };
      default: return { type: 'failed_message', channel: q.channel, kind: q.kind, to: q.to, at: q.at };
    }
  }),
});

export const fetchDashboard = async (days: TrendDays): Promise<DashboardData> =>
  mapDashboard(await api.get<unknown>(`dashboard/?days=${days}`));

/** "28 Dec, 10:30" in the viewer's time zone. */
export const shortStamp = (iso: string): string =>
  new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const shortDate = (iso: string): string =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
