import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost:3000/', pretendToBeVisual: true });
const g = globalThis as any;
g.window = dom.window; g.document = dom.window.document; g.localStorage = dom.window.localStorage; g.HTMLElement = dom.window.HTMLElement;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
g.IS_REACT_ACT_ENVIRONMENT = true;

const { act, createElement, useState } = await import('react');
const { createRoot } = await import('react-dom/client');
const { DashboardWorkspace } = await import('./components/DashboardWorkspace');
const { useDashboardData } = await import('./hooks/useDashboardData');
const { tokenStore } = await import('./lib/api');
import type { ModuleId, UserRole } from './types/erp';

const json = (s: number, b: unknown) => new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
let reply: any; let urls: string[]; let failNext: boolean; let navigated: ModuleId[];

const bars = (n: number) => Array.from({ length: n }, (_, i) => ({ label: `D${i}`, from: '2026-12-20', to: '2026-12-20', pos: i === n - 1 ? '2320.00' : '0.00', invoiced: i === n - 1 ? '5800.00' : '0.00' }));
const FULL = (days = 7) => ({
  scope: 'company', date: '2026-12-31',
  sections: ['revenue', 'receivables', 'inventory', 'workforce', 'pipeline', 'campaigns', 'recent_sales', 'queue_stock', 'queue_leave', 'queue_invoices', 'queue_failed'],
  revenue: { month: 'December 2026', collected: '9000.00', collected_pos: '2320.00', collected_invoices: '6680.00', days, trend: bars(days === 7 ? 7 : 6) },
  receivables: { open_count: 3, overdue_count: 1, outstanding: '15000.00' },
  inventory: { total_units: 240, low_stock: 2, out_of_stock: 1 },
  workforce: { headcount: 8, present_today: 5, late_today: 1, on_leave_today: 1, pending_leave: 2 },
  pipeline: { stages: [{ stage: 'New', count: 2, value: '1000.00' }, { stage: 'Qualified', count: 1, value: '2000.00' }, { stage: 'Proposal', count: 0, value: '0.00' }, { stage: 'Won', count: 1, value: '5000.00' }], active_count: 3, active_value: '3000.00' },
  campaigns: { active_count: 1, messages_sent: 12, reach: { email: 30, sms: 25 }, recent: [{ id: 1, name: 'Dec Promo', channel: 'SMS Gateway', segment: 'All Customers', status: 'Active', sent: 12, audience: 25, conversions: 3 }] },
  recent_sales: [{ id: 1, number: 'INV-2026-0050', customer: 'Walk-in Customer', at: '2026-12-30T10:30:00Z', items: 2, method: 'Cash', total: '2320.00', emailed: true }],
  queue: [
    { type: 'low_stock', product: 'ONT Device', sku: 'GLN-ONT-200', stock: 0, unit: 'units', min_stock: 5, status: 'Out of Stock' },
    { type: 'leave', employee: 'Jane Doe', leave_type: 'Annual', days: '2', start_date: '2027-01-04' },
    { type: 'invoice', number: 'INV-2026-0044', customer: 'Savanna Schools', balance: '5800.00', due_date: '2026-12-20', status: 'Overdue' },
    { type: 'failed_message', channel: 'SMS', kind: 'campaign', to: '254712345678', at: '2026-12-30T09:00:00Z' },
  ],
});

globalThis.fetch = (async (input: any) => {
  const url = String(input).replace('http://127.0.0.1:8000/api/v1/', '');
  urls.push(url);
  if (url.startsWith('dashboard/')) {
    if (failNext) { failNext = false; return json(500, { detail: 'Server exploded.' }); }
    const days = Number(new URL(`http://x/${url}`).searchParams.get('days'));
    return json(200, typeof reply === 'function' ? reply(days) : reply);
  }
  return json(404, { detail: 'Not found.' });
}) as typeof fetch;

let root: ReturnType<typeof createRoot> | null = null;
const text = () => document.body.textContent ?? '';
const flush = async () => { for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const Harness = ({ role }: { role: UserRole }) => {
  const [range, setRange] = useState<7 | 30 | 90>(7);
  const dashboard = useDashboardData(range);
  return createElement(DashboardWorkspace, { activeRole: role, dashboard, range, onRangeChange: setRange, onNavigate: (m: ModuleId) => navigated.push(m) });
};
async function mount(role: UserRole) {
  document.body.innerHTML = '<div id="root"></div>';
  root = createRoot(document.getElementById('root')!);
  await act(async () => { root!.render(createElement(Harness, { role })); });
  await flush();
}
const btn = (label: string | RegExp) =>
  [...document.querySelectorAll('button')].find((b) => (typeof label === 'string' ? b.textContent?.trim() === label : label.test(b.textContent ?? ''))) as HTMLButtonElement | undefined;
const click = async (el: HTMLElement | undefined) => { assert.ok(el, 'element to click not found'); await act(async () => { el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); }); await flush(); };

beforeEach(async () => {
  if (root) { await act(async () => root!.unmount()); root = null; }
  tokenStore.set('A1', 'R1'); urls = []; failNext = false; navigated = []; reply = (d: number) => FULL(d); document.body.innerHTML = '';
});

test('Admin sees every tile, the chart totals and all queue kinds from real numbers', async () => {
  await mount('Super Administrator');
  assert.match(text(), /Collected Revenue · December 2026/); assert.match(text(), /9,000/);
  assert.match(text(), /Outstanding Receivables/); assert.match(text(), /3 open · 1 overdue/);
  assert.match(text(), /240 units/); assert.match(text(), /3 SKUs need restock \(1 out\)/);
  assert.match(text(), /5 \/ 8 present/); assert.match(text(), /1 on leave · 2 leave req/);
  assert.match(text(), /Sales Pipeline/); assert.match(text(), /3 active leads/);
  assert.match(text(), /Marketing Campaigns/); assert.match(text(), /12 messages sent/);
  assert.match(text(), /Period POS Total/); assert.match(text(), /2,320/); assert.match(text(), /Period Invoiced Total/);
  assert.match(text(), /Out of Stock/); assert.match(text(), /Pending Leave/); assert.match(text(), /Overdue Invoice · INV-2026-0044/); assert.match(text(), /SMS not delivered/);
  assert.match(text(), /INV-2026-0050/); assert.match(text(), /Receipt emailed/);
  assert.match(text(), /Reachable now: 30 by email · 25 by SMS/); assert.match(text(), /3 purchases/);
  assert.deepEqual(urls, ['dashboard/?days=7']);
});

test('chart range buttons request that range; old numbers stay while loading; a failed refresh keeps them', async () => {
  await mount('Super Administrator');
  await click(btn('30 Days'));
  assert.equal(urls.at(-1), 'dashboard/?days=30');
  assert.equal(document.querySelectorAll('svg rect[fill="#D19A1B"]').length, 6);
  failNext = true;
  await click(btn('90 Days'));
  assert.match(text(), /Could not refresh: Server exploded/);
  assert.match(text(), /Period POS Total/, 'old numbers still on screen');
});

test('first-load failure shows the reason and Try again reloads', async () => {
  failNext = true;
  await mount('Super Administrator');
  assert.match(text(), /Server exploded/);
  await click(btn('Try again'));
  assert.match(text(), /Collected Revenue/);
});

test('Finance: only the sections the server sent are drawn (no stock, HR, pipeline, campaigns)', async () => {
  reply = () => ({ scope: 'company', sections: ['revenue', 'receivables', 'recent_sales', 'queue_invoices'], revenue: FULL().revenue, receivables: FULL().receivables, recent_sales: FULL().recent_sales, queue: [FULL().queue[2]] });
  await mount('Finance Officer');
  assert.match(text(), /Collected Revenue/); assert.match(text(), /Outstanding Receivables/); assert.match(text(), /Savanna Schools/);
  for (const nope of [/Inventory & Low Stock/, /Workforce Today/, /Sales Pipeline/, /Marketing Campaigns/, /Pending Leave/, /Out of Stock/, /not delivered/]) assert.doesNotMatch(text(), nope);
});

test('Sales rep: everything is labelled as their own', async () => {
  reply = () => ({ ...FULL(), scope: 'own', sections: ['revenue', 'receivables', 'pipeline', 'recent_sales', 'queue_invoices'], inventory: undefined, workforce: undefined, campaigns: undefined, queue: [FULL().queue[2]] });
  await mount('Sales Representative');
  assert.match(text(), /Your Collected Revenue/); assert.match(text(), /Your Outstanding Receivables/); assert.match(text(), /Your Sales Pipeline/);
  assert.match(text(), /Your Equipment Sales/); assert.match(text(), /Your Recent POS Transactions/); assert.match(text(), /Your Pipeline/);
});

test('Marketing officer: campaigns only; HR: workforce and leave queue only; Inventory: stock only', async () => {
  reply = () => ({ scope: 'company', sections: ['campaigns'], campaigns: FULL().campaigns, queue: [] });
  await mount('Marketing Officer');
  assert.match(text(), /Marketing Campaigns/); assert.doesNotMatch(text(), /Collected Revenue|Sales Pipeline|Attention Queue/);
  await act(async () => root!.unmount()); root = null;
  reply = () => ({ scope: 'company', sections: ['workforce', 'queue_leave'], workforce: FULL().workforce, queue: [FULL().queue[1]] });
  await mount('HR Officer');
  assert.match(text(), /Workforce Today/); assert.match(text(), /Jane Doe/); assert.doesNotMatch(text(), /Collected Revenue|Inventory & Low Stock/);
  await act(async () => root!.unmount()); root = null;
  reply = () => ({ scope: 'company', sections: ['inventory', 'queue_stock'], inventory: FULL().inventory, queue: [FULL().queue[0]] });
  await mount('Inventory Officer');
  assert.match(text(), /Inventory & Low Stock/); assert.match(text(), /ONT Device/); assert.doesNotMatch(text(), /Workforce Today|Collected Revenue/);
});

test('empty queue says so; a role with nothing gets a friendly message', async () => {
  reply = () => ({ ...FULL(), queue: [] });
  await mount('Management');
  assert.match(text(), /Everything in your queues is clear/);
  await act(async () => root!.unmount()); root = null;
  reply = () => ({ scope: 'company', sections: [], queue: [] });
  await mount('Management');
  assert.match(text(), /nothing on the dashboard for your role/);
});

test('action buttons follow the module access of the role and navigate', async () => {
  await mount('Super Administrator');
  await click(btn('Restock')); await click(btn('Review')); await click(btn('Collect')); await click(btn('Open POS'));
  assert.deepEqual(navigated, ['inventory', 'hr', 'invoicing', 'pos']);
  await act(async () => root!.unmount()); root = null;
  reply = () => ({ scope: 'company', sections: ['workforce', 'queue_leave'], workforce: FULL().workforce, queue: [FULL().queue[1]] });
  await mount('HR Officer');
  assert.ok(btn('Review')); assert.equal(btn('Restock'), undefined);
});
