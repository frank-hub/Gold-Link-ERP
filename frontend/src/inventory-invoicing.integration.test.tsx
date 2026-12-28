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
const { InventoryWorkspace } = await import('./components/InventoryWorkspace');
const { InvoicingWorkspace } = await import('./components/InvoicingWorkspace');
const { tokenStore } = await import('./lib/api');
import type { AuthUser, UserRole } from './types/erp';

const json = (s: number, b: unknown) => new Response(b === undefined ? null : JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
let products: any[]; let invoices: any[]; let calls: { url: string; method: string; body: any }[]; let failNext: Response | null;

const P = (id: number, sku: string, name: string, price: string, stock: number, min = 5, exempt = false) => ({ id, sku, name, category: 1, category_name: 'Routers & Gateways', description: '', unit: 'units', unit_price: price, vat_exempt: exempt, min_stock: min, stock, stock_status: stock <= 0 ? 'Out of Stock' : stock <= min ? 'Low Stock' : 'In Stock', is_active: true });
const inv = (o: any) => ({ number: 'INV-2026-0001', customer: 1, customer_name: 'Nairobi Fiber Hub Ltd', customer_email: 'a@b.co', created_by_name: 'Sam', status: 'Unpaid', stored_status: 'SENT', issue_date: '2026-12-10', due_date: '2026-12-31', subtotal: '1000.00', discount: '0.00', tax: '160.00', total: '1160.00', paid_amount: '0.00', balance: '1160.00', emailed: true, cancelled_reason: '', items: [{ id: 1, product: 1, sku: 'GLN-RTR-100', name: 'Router', quantity: 1, unit_price: '1000.00', vat_exempt: false, line_total: '1000.00' }], payments: [], can_edit: false, can_issue: false, can_pay: true, can_cancel: false, ...o });

function reset() {
  calls = []; failNext = null;
  products = [P(1, 'GLN-RTR-100', 'Router', '1000.00', 20), P(2, 'GLN-ONT-200', 'ONT Device', '500.00', 3, 5)];
  invoices = [
    inv({ id: 11, number: 'INV-2026-0001' }),
    inv({ id: 12, number: 'DRAFT-12', status: 'Draft', stored_status: 'DRAFT', issue_date: null, emailed: false, can_edit: true, can_pay: false, customer_name: 'Murang\'a Tech Centre' }),
    inv({ id: 13, number: 'INV-2026-0002', status: 'Overdue', due_date: '2026-12-01', can_cancel: true, customer_name: 'Thika Road Cyber' }),
    inv({ id: 14, number: 'INV-2026-0003', status: 'Paid', paid_amount: '1160.00', balance: '0.00', can_pay: false, customer_name: 'Savanna Schools' }),
  ];
}

globalThis.fetch = (async (input: any, init?: any) => {
  const url = String(input).replace('http://127.0.0.1:8000/api/v1/', '');
  const method = init?.method ?? 'GET'; const body = init?.body ? JSON.parse(init.body) : undefined;
  calls.push({ url, method, body });
  if (failNext && method !== 'GET') { const r = failNext; failNext = null; return r; }
  if (method === 'GET') {
    if (url === 'inventory/products/') return json(200, products);
    if (url === 'inventory/categories/') return json(200, [{ id: 1, name: 'Routers & Gateways', product_count: 2 }, { id: 2, name: 'Switches & OLT', product_count: 0 }]);
    if (url === 'inventory/movements/') return json(200, [{ id: 1, product: 1, product_name: 'Router', sku: 'GLN-RTR-100', type: 'STOCK_IN', type_label: 'Stock-In', quantity_change: 20, balance_after: 20, reference: 'Opening stock', performed_by_name: 'System', created_at: '2026-12-14T05:11:00Z' }]);
    if (url === 'invoicing/invoices/') return json(200, invoices);
    if (url === 'invoicing/customers/') return json(200, [{ id: 1, name: 'Nairobi Fiber Hub Ltd', email: 'a@b.co', phone: '', address: '' }, { id: 2, name: 'Savanna Schools', email: 's@b.co', phone: '', address: '' }]);
  }
  if (url === 'inventory/products/' && method === 'POST') { products.push(P(9, body.sku.toUpperCase(), body.name, String(body.unit_price), body.opening_stock)); return json(201, products.at(-1)); }
  if (/^inventory\/products\/\d+\/(stock-in|adjust)\/$/.test(url)) { const p = products.find((x) => x.id === Number(url.split('/')[2])); p.stock += body.quantity ?? body.delta; return json(201, {}); }
  if (url === 'inventory/categories/' && method === 'POST') return json(201, { id: 3, name: body.name, product_count: 0 });
  if (url === 'invoicing/invoices/' && method === 'POST') { const made = inv({ id: 20, number: body.issue ? 'INV-2026-0009' : 'DRAFT-20', status: body.issue ? 'Unpaid' : 'Draft', total: '2320.00' }); invoices.unshift(made); return json(201, made); }
  if (/^invoicing\/invoices\/\d+\/payments\/$/.test(url)) return json(201, {});
  if (/^invoicing\/invoices\/\d+\/cancel\/$/.test(url)) return json(200, inv({ status: 'Cancelled' }));
  if (/^invoicing\/invoices\/\d+\/issue\/$/.test(url)) return json(200, inv({ number: 'INV-2026-0010' }));
  if (/^invoicing\/invoices\/\d+\/$/.test(url) && method === 'DELETE') return new Response(null, { status: 204 });
  return json(404, { detail: 'Not found.' });
}) as typeof fetch;

let root: ReturnType<typeof createRoot> | null = null;
const text = () => document.body.textContent ?? '';
const flush = async () => { for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const user = (role: UserRole): AuthUser => ({ name: 'Tester', email: 't@x.co', role, department: 'x', employeeId: 3, staffId: 'GLN-003' });
async function mount(which: 'inventory' | 'invoicing', role: UserRole) {
  document.body.innerHTML = '<div id="root"></div>';
  root = createRoot(document.getElementById('root')!);
  const C = which === 'inventory' ? InventoryWorkspace : InvoicingWorkspace;
  await act(async () => { root!.render(createElement(C, { user: user(role) })); });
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
const submit = async () => { await act(async () => { document.querySelector('[role="dialog"] form')!.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })); }); await flush(); };
const posts = () => calls.filter((c) => c.method === 'POST');
const rowOf = (t: string) => [...document.querySelectorAll('tbody tr')].find((tr) => tr.textContent?.includes(t)) as HTMLElement;

beforeEach(async () => {
  if (root) { await act(async () => root!.unmount()); root = null; }
  tokenStore.set('A1', 'R1'); reset(); document.body.innerHTML = '';
});

// ------------------------------------------------------------------------- inventory
test('inventory: live catalog with server status, and the movement log in Nairobi time', async () => {
  await mount('inventory', 'Inventory Officer');
  assert.match(rowOf('GLN-RTR-100').textContent!, /Router.*20 units.*In Stock/s);
  assert.match(rowOf('GLN-ONT-200').textContent!, /3 units.*Low Stock/s);
  assert.match(text(), /Equipment Catalog \(2\)/);
  await click(btn(/Stock Movement Log/));
  assert.match(text(), /Opening stock/);
  assert.match(text(), /14 Dec 2026, 08:11/, '05:11 UTC shows as 08:11 Nairobi');
});

test('inventory: register a product sends the right body and refreshes', async () => {
  await mount('inventory', 'Inventory Officer');
  await click(btn(/Register Product/));
  await setField('prod-sku', 'gln-new-1'); await setField('prod-name', 'Wall Box'); await setField('prod-price', '1250.5');
  await setField('prod-stock', '7');
  await act(async () => { (document.querySelector('[role="dialog"] input[type="checkbox"]') as HTMLInputElement).click(); });
  await submit();
  const call = posts().find((c) => c.url === 'inventory/products/')!;
  assert.deepEqual(call.body, { sku: 'gln-new-1', name: 'Wall Box', category: 1, description: '', unit: 'units', unit_price: 1250.5, vat_exempt: true, min_stock: 5, opening_stock: 7 });
  assert.ok(!document.querySelector('[role="dialog"]'));
  assert.match(text(), /Wall Box registered as GLN-NEW-1 with 7 in stock/);
  assert.match(rowOf('GLN-NEW-1').textContent!, /7 units/);
});

test('inventory: a server refusal stays inside the dialog', async () => {
  await mount('inventory', 'Inventory Officer');
  await click(btn('Adjust stock for ONT Device'));
  await setField('adj-type', 'ADJUSTMENT'); await setField('adj-qty', '-99'); await setField('adj-ref', 'audit');
  failNext = json(400, ['Not enough stock for ONT Device: 3 units available, 99 requested.']);
  await submit();
  assert.ok(document.querySelector('[role="dialog"]'), 'dialog stays open');
  assert.match(document.querySelector('[role="alert"]')!.textContent!, /Not enough stock for ONT Device/);
});

test('inventory: stock-in sends a positive quantity, adjustment keeps the sign', async () => {
  await mount('inventory', 'Super Administrator');
  await click(btn('Adjust stock for Router'));
  await setField('adj-qty', '-5'); await setField('adj-ref', 'PO-1');
  await submit();
  assert.deepEqual(posts()[0].body, { quantity: 5, reference: 'PO-1' }, 'stock-in always positive');
  await click(btn('Adjust stock for Router'));
  await setField('adj-type', 'ADJUSTMENT'); await setField('adj-qty', '-2'); await setField('adj-ref', 'damaged');
  await submit();
  assert.deepEqual(posts()[1].body, { delta: -2, reference: 'damaged' });
  assert.match(posts()[1].url, /products\/1\/adjust\/$/);
});

test('inventory: management sees stock but no buttons to change it', async () => {
  await mount('inventory', 'Management');
  assert.match(text(), /GLN-RTR-100/);
  assert.ok(!btn(/Register Product/));
  assert.ok(!btn('Adjust stock for Router'));
  assert.ok(!btn('Edit Router'));
  assert.match(text(), /Only the inventory officer or an administrator can change it/);
});

test('inventory: add category goes to the server', async () => {
  await mount('inventory', 'Inventory Officer');
  await click(btn(/^Categories/));
  await setField('new-category', 'Power Supplies');
  await act(async () => { document.querySelector('form')!.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })); }); await flush();
  assert.deepEqual(posts()[0], { url: 'inventory/categories/', method: 'POST', body: { name: 'Power Supplies' } });
});

// ------------------------------------------------------------------------- invoicing
test('invoicing: statuses, filters and who gets which buttons', async () => {
  await mount('invoicing', 'Sales Representative');
  assert.match(rowOf('INV-2026-0001').textContent!, /Unpaid/);
  assert.match(rowOf('INV-2026-0002').textContent!, /Overdue/);
  assert.match(rowOf('DRAFT-12').textContent!, /Not issued.*Draft/s);
  assert.ok(btn('Record payment for INV-2026-0001'));
  assert.ok(!btn('Record payment for INV-2026-0003'), 'paid: nothing to collect');
  assert.ok(btn('Issue DRAFT-12') && btn('Edit DRAFT-12') && btn('Delete DRAFT-12'), 'draft actions');
  await click(btn(/^Overdue/));
  assert.ok(rowOf('INV-2026-0002')); assert.ok(!rowOf('INV-2026-0001'));
});

test('invoicing: Issue Invoice posts issue:true; Save as Draft posts issue:false; totals are an estimate', async () => {
  await mount('invoicing', 'Finance Officer');
  await click(btn(/New Invoice/));
  await setField('inv-qty', '2'); await click(btn('Add Line'));
  assert.match(text(), /Subtotal: KES 2,000\.00/); assert.match(text(), /VAT \(16%\): KES 320\.00/); assert.match(text(), /Total: KES 2,320\.00/);
  assert.match(text(), /Estimate/);
  await click(btn('Save as Draft'));
  assert.equal(posts()[0].body.issue, false);
  assert.match(text(), /Draft saved/);
  await click(btn(/New Invoice/));
  await click(btn('Add Line'));
  await submit();
  const issued = posts()[1].body;
  assert.deepEqual([issued.issue, issued.send_email, issued.items, issued.customer], [true, true, [{ product: 1, quantity: 1 }], 1]);
  assert.match(text(), /Invoice INV-2026-0009 issued for KES 2,320\.00\. Stock has been updated\./);
});

test('invoicing: an empty invoice is refused on screen without calling the server', async () => {
  await mount('invoicing', 'Finance Officer');
  await click(btn(/New Invoice/)); await click(btn('Save as Draft'));
  assert.match(document.querySelector('[role="alert"]')!.textContent!, /Add at least one equipment line/);
  assert.equal(posts().length, 0);
});

test('invoicing: a sales rep must type a staff number to take cash; it is sent with the payment', async () => {
  await mount('invoicing', 'Sales Representative');
  await click(btn('Record payment for INV-2026-0001'));
  assert.equal((document.getElementById('pay-staff') as HTMLInputElement).required, true);
  assert.match(text(), /Cash/); assert.match(text(), /M-Pesa is coming soon/);
  await setField('pay-amt', '500'); await setField('pay-staff', 'GLN-003');
  await submit();
  assert.deepEqual(posts()[0], { url: 'invoicing/invoices/11/payments/', method: 'POST', body: { amount: 500, method: 'CASH', signoff_staff_id: 'GLN-003', note: '' } });
  assert.match(text(), /Payment of KES 500\.00 recorded on INV-2026-0001/);
});

test('invoicing: finance does not have to sign off; a refused sign-off shows in the dialog', async () => {
  await mount('invoicing', 'Finance Officer');
  await click(btn('Record payment for INV-2026-0001'));
  assert.equal((document.getElementById('pay-staff') as HTMLInputElement).required, false);
  await setField('pay-staff', 'GLN-999');
  failNext = json(400, { signoff_staff_id: ['That staff number does not match your account.'] });
  await submit();
  assert.ok(document.querySelector('[role="dialog"]'));
  assert.match(document.querySelector('[role="alert"]')!.textContent!, /does not match your account/);
});

test('invoicing: cancel needs a reason, goes to the server, and drafts can be deleted', async () => {
  await mount('invoicing', 'Super Administrator');
  await click(btn('Cancel INV-2026-0002'));
  assert.equal((document.getElementById('cancel-reason') as HTMLInputElement).required, true);
  await setField('cancel-reason', 'Customer changed mind'); await submit();
  assert.deepEqual(posts()[0], { url: 'invoicing/invoices/13/cancel/', method: 'POST', body: { reason: 'Customer changed mind' } });
  assert.match(text(), /cancelled and its stock returned/);
  await click(btn('Delete DRAFT-12')); await click(btn('Delete Draft'));
  assert.ok(calls.some((c) => c.method === 'DELETE' && c.url === 'invoicing/invoices/12/'));
});

test('invoicing: issuing a draft from the row, and the failure banner when stock is short', async () => {
  await mount('invoicing', 'Sales Representative');
  failNext = json(400, ['Not enough stock for Router: 0 units available, 1 requested.']);
  await click(btn('Issue DRAFT-12'));
  assert.match(text(), /Not enough stock for Router/);
  await click(btn('Issue DRAFT-12'));
  assert.deepEqual(posts().at(-1)!.body, { send_email: false });
  assert.match(text(), /Invoice INV-2026-0010 issued/);
});

test('invoicing: management is read-only; the invoice view lists payments with sign-off', async () => {
  invoices[0] = inv({ id: 11, can_pay: false, paid_amount: '500.00', balance: '660.00', status: 'Partially Paid', payments: [{ id: 1, amount: '500.00', method: 'CASH', method_label: 'Cash', received_by_name: 'Sam T', signed_off_by: 'GLN-003', note: '', received_at: '2026-12-11T10:00:00Z' }] });
  await mount('invoicing', 'Management');
  assert.ok(!btn(/New Invoice/)); assert.ok(!btn('Record payment for INV-2026-0001'));
  await click(btn('View INV-2026-0001'));
  assert.match(text(), /Cash · Sam T \(signed off GLN-003\)/);
  assert.ok(!btn(/Send via Email|Resend Email/), 'management cannot email');
});
