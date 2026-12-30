import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost:3000/', pretendToBeVisual: true });
const g = globalThis as any;
g.window = dom.window; g.document = dom.window.document; g.localStorage = dom.window.localStorage; g.HTMLElement = dom.window.HTMLElement;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
g.IS_REACT_ACT_ENVIRONMENT = true;

const { act, createElement } = await import('react');
const { createRoot } = await import('react-dom/client');
const { PosWorkspace } = await import('./components/PosWorkspace');
const { tokenStore } = await import('./lib/api');
import type { AuthUser, UserRole } from './types/erp';

const json = (s: number, b: unknown) => new Response(b === undefined ? null : JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
let products: any[]; let sales: any[]; let calls: { url: string; method: string; body: any }[]; let failNext: Response | null;

const P = (id: number, sku: string, name: string, price: string, stock: number, exempt = false) => ({ id, sku, name, category: 1, category_name: 'Routers & Gateways', description: '', unit: 'units', unit_price: price, vat_exempt: exempt, min_stock: 5, stock, stock_status: stock <= 0 ? 'Out of Stock' : stock <= 5 ? 'Low Stock' : 'In Stock', is_active: true });
const sale = (o: any) => ({
  id: 50, number: 'INV-2026-0050', source: 'POS', customer: 9, customer_name: 'Walk-in Customer', customer_email: '', created_by_name: 'Sam Seller',
  status: 'Paid', stored_status: 'SENT', issue_date: '2026-12-28', due_date: '2026-12-28', subtotal: '2000.00', discount: '0.00', tax: '320.00', total: '2320.00',
  paid_amount: '2320.00', balance: '0.00', emailed: false, cancelled_reason: '',
  items: [{ id: 1, product: 1, sku: 'GLN-RTR-100', name: 'Router', quantity: 2, unit_price: '1000.00', vat_exempt: false, line_total: '2000.00' }],
  payments: [{ id: 1, amount: '2320.00', tendered: '2500.00', method: 'CASH', method_label: 'Cash', received_by_name: 'Sam Seller', signed_off_by: 'GLN-003', note: '', received_at: '2026-12-28T10:30:00Z' }],
  can_edit: false, can_issue: false, can_pay: false, can_cancel: false, ...o,
});

function reset() {
  calls = []; failNext = null;
  products = [P(1, 'GLN-RTR-100', 'Router', '1000.00', 20), P(2, 'GLN-ONT-200', 'ONT Device', '500.00', 0), P(3, 'GLN-BOX-1', 'Wall Box', '250.00', 3, true)];
  sales = [sale({ id: 50 }), sale({ id: 51, number: 'INV-2026-0051', status: 'Cancelled', stored_status: 'CANCELLED', cancelled_reason: 'Returned', customer_name: 'Savanna Schools', customer_email: 's@b.co', total: '580.00' })];
}

globalThis.fetch = (async (input: any, init?: any) => {
  const url = String(input).replace('http://127.0.0.1:8000/api/v1/', '');
  const method = init?.method ?? 'GET'; const body = init?.body ? JSON.parse(init.body) : undefined;
  calls.push({ url, method, body });
  if (failNext && method !== 'GET') { const r = failNext; failNext = null; return r; }
  if (method === 'GET') {
    if (url === 'inventory/products/') return json(200, products);
    if (url === 'invoicing/customers/') return json(200, [{ id: 1, name: 'Nairobi Fiber Hub Ltd', email: 'a@b.co', phone: '', address: '' }, { id: 2, name: 'No Mail Co', email: '', phone: '', address: '' }]);
    if (url.startsWith('invoicing/pos/sales/')) return json(200, sales);
  }
  if (url === 'invoicing/pos/sales/' && method === 'POST') {
    const made = sale({ id: 60, number: 'INV-2026-0060', customer_name: body.customer ? 'Nairobi Fiber Hub Ltd' : 'Walk-in Customer', customer_email: body.customer ? 'a@b.co' : '', emailed: body.send_email, can_cancel: false,
      payments: [{ id: 9, amount: '2320.00', tendered: String(body.amount_tendered ?? '2320.00'), method: 'CASH', method_label: 'Cash', received_by_name: 'Sam Seller', signed_off_by: String(body.signoff_staff_id).toUpperCase(), note: '', received_at: '2026-12-28T11:00:00Z' }] });
    sales.unshift(made); products[0].stock -= 2; return json(201, made);
  }
  if (/^invoicing\/invoices\/\d+\/cancel\/$/.test(url)) { sales[0] = { ...sales[0], status: 'Cancelled', cancelled_reason: body.reason, can_cancel: false }; return json(200, sales[0]); }
  if (/^invoicing\/invoices\/\d+\/send-email\/$/.test(url)) return json(200, sale({ emailed: true }));
  return json(404, { detail: 'Not found.' });
}) as typeof fetch;

let root: ReturnType<typeof createRoot> | null = null;
const text = () => document.body.textContent ?? '';
const flush = async () => { for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const user = (role: UserRole): AuthUser => ({ name: 'Tester', email: 't@x.co', role, department: 'x', employeeId: 3, staffId: 'GLN-003' });
async function mount(role: UserRole) {
  document.body.innerHTML = '<div id="root"></div>';
  root = createRoot(document.getElementById('root')!);
  await act(async () => { root!.render(createElement(PosWorkspace, { user: user(role) })); });
  await flush();
}
const btn = (label: string | RegExp, within: ParentNode = document) =>
  [...within.querySelectorAll('button')].find((b) => (typeof label === 'string' ? b.textContent?.trim() === label || b.getAttribute('aria-label') === label : label.test(b.textContent ?? '') || label.test(b.getAttribute('aria-label') ?? ''))) as HTMLButtonElement | undefined;
const click = async (el: HTMLElement | undefined) => { assert.ok(el, 'element to click not found'); await act(async () => { el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); }); await flush(); };
const setField = async (id: string, value: string) => {
  const el = document.getElementById(id) as any; assert.ok(el, `#${id} not found`);
  const proto = el.tagName === 'SELECT' ? dom.window.HTMLSelectElement.prototype : dom.window.HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value); el.dispatchEvent(new dom.window.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); });
};
const submitTill = async () => { await act(async () => { document.querySelector('form')!.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })); }); await flush(); };
const posts = () => calls.filter((c) => c.method === 'POST');

beforeEach(async () => {
  if (root) { await act(async () => root!.unmount()); root = null; }
  tokenStore.set('A1', 'R1'); reset(); document.body.innerHTML = '';
});

test('till: live catalogue, out-of-stock is blocked, stock cap on the cart', async () => {
  await mount('Finance Officer');
  assert.match(text(), /GLN-RTR-100/);
  assert.ok(btn('Add ONT Device to cart')!.disabled, 'out of stock cannot be added');
  assert.match(btn('Add ONT Device to cart')!.textContent!, /Out of Stock/);
  for (let i = 0; i < 5; i++) await click(btn('Add Wall Box to cart')); // only 3 in stock
  assert.match(text(), /3 items/);
  assert.match(btn('Add Wall Box to cart')!.textContent!, /In Cart \(3\)/);
  await click(btn('Increase quantity for Wall Box'));
  assert.match(text(), /3 items/, 'cannot exceed stock');
});

test('till: totals preview follows the server rules (VAT only on taxable lines, discount spread)', async () => {
  await mount('Finance Officer');
  await click(btn('Add Router to cart')); await click(btn('Add Router to cart'));
  await click(btn('Add Wall Box to cart')); // exempt, 250
  // subtotal 2250, taxable 2000; discount 225 -> taxable after 1800 -> VAT 288 -> total 2313
  await setField('pos-discount', '225');
  assert.match(text(), /Total Payable\s*KES 2,313\.00/);
  assert.match(text(), /VAT \(16%\)\s*KES 288\.00/);
});

test('till: cash change is shown, short cash blocks the sale', async () => {
  await mount('Finance Officer');
  await click(btn('Add Router to cart')); await click(btn('Add Router to cart')); // 2320
  await setField('pos-tendered', '2000');
  assert.match(text(), /Short by KES 320\.00/);
  assert.ok(btn(/Complete Sale/)!.disabled);
  await setField('pos-tendered', '2500');
  assert.match(document.querySelector('[data-testid="pos-change"]')!.textContent!, /KES 180\.00/);
  assert.ok(!btn(/Complete Sale/)!.disabled);
});

test('sales rep: must sign off; walk-in sale posts the right body, shows receipt, refreshes stock', async () => {
  await mount('Sales Representative');
  assert.ok(document.getElementById('pos-signoff'), 'sales rep sees the sign-off field');
  await click(btn('Add Router to cart')); await click(btn('Add Router to cart'));
  await setField('pos-tendered', '2500'); await setField('pos-signoff', 'gln-003');
  await submitTill();
  const call = posts().find((c) => c.url === 'invoicing/pos/sales/')!;
  assert.deepEqual(call.body, { items: [{ product: 1, quantity: 2 }], discount: 0, customer: null, amount_tendered: 2500, signoff_staff_id: 'gln-003', send_email: false });
  assert.ok(document.querySelector('[role="dialog"]'), 'receipt opens');
  const r = document.querySelector('[role="dialog"]')!.textContent!;
  assert.match(r, /Receipt INV-2026-0060/); assert.match(r, /Cash received\s*KES 2,500\.00/); assert.match(r, /Change\s*KES 180\.00/); assert.match(r, /GLN-003/);
  assert.match(r, /Sale Recorded/);
  assert.match(text(), /Checkout Cart/);
  await click(btn('Done'));
  assert.match(text(), /0 items/, 'cart cleared');
  assert.match(btn('Add Router to cart')!.textContent!, /Add to Cart/);
  assert.equal((document.getElementById('pos-signoff') as HTMLInputElement).value, '', 'sign-off must be typed again');
  assert.ok(calls.filter((c) => c.url === 'inventory/products/').length >= 2, 'catalogue reloaded after the sale');
  assert.match(text(), /Transaction History \(3\)/);
});

test('finance does not see the sign-off field', async () => {
  await mount('Finance Officer');
  assert.ok(!document.getElementById('pos-signoff'));
});

test('customer with an email offers a receipt email; walk-in and no-email customers do not', async () => {
  await mount('Finance Officer');
  assert.ok(!document.getElementById('pos-send-email'));
  await setField('pos-customer', '2');
  assert.ok(!document.getElementById('pos-send-email'), 'customer without email');
  await setField('pos-customer', '1');
  assert.ok(document.getElementById('pos-send-email'));
  assert.match(text(), /Email the receipt to a@b\.co/);
  await click(btn('Add Router to cart')); await click(btn('Add Router to cart'));
  await submitTill();
  assert.deepEqual(posts()[0].body.customer, 1);
  assert.equal(posts()[0].body.send_email, true);
  assert.match(document.querySelector('[role="dialog"]')!.textContent!, /Receipt emailed to a@b\.co/);
});

test('a server refusal keeps the cart and shows the reason', async () => {
  await mount('Sales Representative');
  await click(btn('Add Router to cart'));
  failNext = json(400, { signoff_staff_id: ['Enter your staff number to sign off this payment.'] });
  await submitTill();
  assert.match(document.querySelector('[role="alert"]')!.textContent!, /Enter your staff number/);
  assert.ok(!document.querySelector('[role="dialog"]'));
  assert.match(text(), /1 items/);
});

test('management: history only, no till, no void', async () => {
  await mount('Management');
  assert.ok(!btn(/POS Checkout Terminal/));
  assert.match(text(), /Only Sales, Finance and Admin staff can ring up sales/);
  assert.match(text(), /INV-2026-0050/);
  assert.ok(!btn(/Void sale/));
  assert.ok(!document.getElementById('pos-product-search'));
  assert.equal(calls.filter((c) => c.url === 'inventory/products/').length, 0, 'no catalogue fetched');
});

test('history: voided sale is marked, volume excludes it, receipt reopens', async () => {
  await mount('Finance Officer');
  await click(btn(/Transaction History/));
  assert.match(text(), /Recorded POS Volume \(today\):\s*KES 2,320\.00/);
  const rows = [...document.querySelectorAll('tbody tr')];
  assert.match(rows[1].textContent!, /Voided/);
  assert.match(rows[0].textContent!, /Cash · GLN-003/);
  assert.match(rows[0].textContent!, /28 Dec 2026, 13:30/, '10:30 UTC shows as 13:30 Nairobi');
  await click(btn('View receipt INV-2026-0050'));
  assert.match(document.querySelector('[role="dialog"]')!.textContent!, /Change\s*KES 180\.00/);
  await click(btn('Done'));
  await click(btn('View receipt INV-2026-0051'));
  assert.match(document.querySelector('[role="dialog"]')!.textContent!, /VOIDED: Returned/);
});

test('history: all-dates toggle asks the server for everything', async () => {
  await mount('Finance Officer');
  await click(btn(/Transaction History/));
  await click(btn('All dates'));
  assert.ok(calls.some((c) => c.url.includes('invoicing/pos/sales/') && c.url.includes('date=all')));
  assert.match(text(), /all dates/);
});

test('admin can void a sale with a reason; others have no void button', async () => {
  sales[0].can_cancel = true;
  await mount('Super Administrator');
  await click(btn(/Transaction History/));
  await click(btn('Void sale INV-2026-0050'));
  await setField('pos-void-reason', 'Customer returned goods');
  await act(async () => { document.querySelector('[role="dialog"] form')!.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })); }); await flush();
  const call = posts().find((c) => /cancel\/$/.test(c.url))!;
  assert.deepEqual(call.body, { reason: 'Customer returned goods' });
  assert.ok(!document.querySelector('[role="dialog"]'));
  assert.match(text(), /Sale INV-2026-0050 voided and its stock returned/);
});

test('emailing a receipt from the history uses the send-email endpoint', async () => {
  sales[0] = { ...sales[0], customer_name: 'Nairobi Fiber Hub Ltd', customer_email: 'a@b.co' };
  await mount('Finance Officer');
  await click(btn(/Transaction History/));
  await click(btn('View receipt INV-2026-0050'));
  await click(btn(/Email receipt/));
  assert.ok(posts().some((c) => /invoices\/50\/send-email\/$/.test(c.url)));
  assert.match(document.querySelector('[role="dialog"]')!.textContent!, /Receipt emailed to a@b\.co/);
});
