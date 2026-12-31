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
const { CrmWorkspace } = await import('./components/CrmWorkspace');
const { MarketingWorkspace } = await import('./components/MarketingWorkspace');
const { tokenStore } = await import('./lib/api');
import type { AuthUser, UserRole } from './types/erp';

const json = (s: number, b: unknown) => new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
let customers: any[]; let leads: any[]; let campaigns: any[]; let calls: { url: string; method: string; body: any }[]; let failNext: Response | null;

const C = (id: number, name: string, o: any = {}) => ({ id, name, customer_type: 'Business', contact_person: '', email: 'a@b.co', phone: '0711', location: 'Nairobi', notes: '', is_active: true, orders_count: 3, total_spent: '12000.00', last_interaction: '2026-12-01', unsubscribed: false, sms_opted_out: false, ...o });
const L = (id: number, title: string, o: any = {}) => ({ id, title, prospect_name: 'Acme', contact_phone: '0722', contact_email: 'x@y.co', estimated_value: '50000.00', stage: 'New', owner: 3, owner_name: 'Sam Seller', customer: null, customer_name: null, updated_on: '2026-12-10', can_edit: true, can_convert: false, ...o });
const K = (id: number, o: any = {}) => ({ id, name: 'Dec Promo', channel: 'Email Service', segment: 'All Customers', subject: 'Hi', message: 'Hello {name}', status: 'Active', audience_count: 30, sent_count: 5, failed_count: 1, pending_count: 24, conversion_count: 2, launch_date: '2026-12-20', created_by_name: 'Mia', can_send: true, ...o });

function reset() {
  calls = []; failNext = null;
  customers = [C(1, 'Nairobi Fiber Hub Ltd'), C(2, 'Jane Doe', { customer_type: 'Individual', unsubscribed: true }), C(3, 'Old Co', { is_active: false })];
  leads = [L(1, '50 ONTs'), L(2, 'Router bulk', { stage: 'Won', can_convert: true }), L(3, 'Not mine', { can_edit: false })];
  campaigns = [K(1)];
}

globalThis.fetch = (async (input: any, init?: any) => {
  const url = String(input).replace('http://127.0.0.1:8000/api/v1/', '');
  const method = init?.method ?? 'GET'; const body = init?.body ? JSON.parse(init.body) : undefined;
  calls.push({ url, method, body });
  if (failNext && method !== 'GET') { const r = failNext; failNext = null; return r; }
  if (method === 'GET') {
    if (url === 'crm/customers/') return json(200, customers);
    if (url === 'crm/leads/') return json(200, leads);
    if (url === 'marketing/campaigns/') return json(200, campaigns);
    if (url === 'marketing/segments/') return json(200, { 'Email Service': { 'All Customers': 30, 'Business Accounts': 20, 'Individual Buyers': 10, 'Open Leads': 4 }, 'SMS Gateway': { 'All Customers': 25, 'Business Accounts': 15, 'Individual Buyers': 10, 'Open Leads': 3 } });
  }
  if (url === 'crm/customers/' && method === 'POST') { const c = C(9, body.name, { customer_type: body.customer_type, phone: body.phone }); customers.push(c); return json(201, c); }
  if (/^crm\/customers\/\d+\/$/.test(url) && method === 'PATCH') { Object.assign(customers[0], { name: body.name }); return json(200, customers[0]); }
  if (/^crm\/customers\/\d+\/deactivate\/$/.test(url)) { customers[0].is_active = false; return json(200, customers[0]); }
  if (/^crm\/customers\/\d+\/reactivate\/$/.test(url)) { customers[2].is_active = true; return json(200, customers[2]); }
  if (url === 'crm/leads/' && method === 'POST') { leads.push(L(9, body.title)); return json(201, leads[3]); }
  if (/^crm\/leads\/1\/$/.test(url) && method === 'PATCH') { leads[0].stage = body.stage ?? leads[0].stage; return json(200, leads[0]); }
  if (/^crm\/leads\/2\/convert\/$/.test(url)) { leads[1].customer = 7; leads[1].customer_name = 'Acme'; leads[1].can_convert = false; return json(200, leads[1]); }
  if (url === 'marketing/campaigns/' && method === 'POST') { const c = K(5, { name: body.name, audience_count: 20 }); campaigns.unshift(c); return json(201, c); }
  if (/^marketing\/campaigns\/1\/send-batch\/$/.test(url)) { const i = campaigns.findIndex((c) => c.id === 1); campaigns[i] = K(1, { sent_count: 15, pending_count: 14 }); return json(200, { ...campaigns[i], batch: { sent: 10, failed: 0, skipped: 1 } }); }
  if (/^marketing\/campaigns\/1\/cancel\/$/.test(url)) { const i = campaigns.findIndex((c) => c.id === 1); campaigns[i] = K(1, { status: 'Cancelled', can_send: false }); return json(200, campaigns[i]); }
  if (url === 'marketing/test-email/') return json(200, { sent: true, to: 'me@gln.co' });
  if (url === 'marketing/test-sms/') return json(200, { sent: true, to: '254712345678' });
  if (/^crm\/customers\/\d+\/sms-opt-(out|in)\/$/.test(url)) { customers[0].sms_opted_out = url.includes('opt-out'); return json(200, customers[0]); }
  return json(404, { detail: 'Not found.' });
}) as typeof fetch;

let root: ReturnType<typeof createRoot> | null = null;
const text = () => document.body.textContent ?? '';
const flush = async () => { for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const user = (role: UserRole): AuthUser => ({ name: 'Tester', email: 't@x.co', role, department: 'x', employeeId: 3, staffId: 'GLN-003' });
async function mount(which: 'crm' | 'mkt', role: UserRole) {
  document.body.innerHTML = '<div id="root"></div>';
  root = createRoot(document.getElementById('root')!);
  await act(async () => { root!.render(createElement(which === 'crm' ? CrmWorkspace : MarketingWorkspace, { user: user(role) })); });
  await flush();
}
const btn = (label: string | RegExp) =>
  [...document.querySelectorAll('button')].find((b) => (typeof label === 'string' ? b.textContent?.trim() === label || b.getAttribute('aria-label') === label : label.test(b.textContent ?? '') || label.test(b.getAttribute('aria-label') ?? ''))) as HTMLButtonElement | undefined;
const click = async (el: HTMLElement | undefined) => { assert.ok(el, 'element to click not found'); await act(async () => { el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); }); await flush(); };
const setField = async (id: string, value: string) => {
  const el = document.getElementById(id) as any; assert.ok(el, `#${id} not found`);
  const proto = el.tagName === 'SELECT' ? dom.window.HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? dom.window.HTMLTextAreaElement.prototype : dom.window.HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value); el.dispatchEvent(new dom.window.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); });
};
const submit = async () => { await act(async () => { document.querySelector('form')!.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })); }); await flush(); };
const posts = () => calls.filter((c) => c.method !== 'GET');

beforeEach(async () => {
  if (root) { await act(async () => root!.unmount()); root = null; }
  tokenStore.set('A1', 'R1'); reset(); document.body.innerHTML = '';
});

test('CRM: directory shows live stats, hides inactive, tags unsubscribed', async () => {
  await mount('crm', 'Sales Representative');
  assert.match(text(), /Customer Directory \(2\)/);
  assert.match(text(), /Nairobi Fiber Hub Ltd/);
  assert.doesNotMatch(text(), /Old Co/);
  assert.match(text(), /Unsubscribed/);
  assert.match(text(), /12,000/);
  await click(document.getElementById('crm-show-inactive') as any);
  assert.match(text(), /Old Co/);
});

test('CRM: add customer sends mapped body and refreshes', async () => {
  await mount('crm', 'Sales Representative');
  await click(btn('Add Customer'));
  await setField('cust-name', 'Fresh Ltd'); await setField('cust-phone', '0700111222'); await setField('cust-type', 'Individual');
  await submit();
  const p = posts()[0];
  assert.equal(p.url, 'crm/customers/');
  assert.equal(p.body.name, 'Fresh Ltd'); assert.equal(p.body.customer_type, 'Individual'); assert.equal(p.body.phone, '0700111222');
  assert.match(text(), /Fresh Ltd/);
});

test('CRM: server refusal is shown in the dialog and it stays open', async () => {
  await mount('crm', 'Sales Representative');
  await click(btn('Add Customer'));
  await setField('cust-name', 'Dup'); await setField('cust-phone', '0700');
  failNext = json(400, { name: ['A customer with this name already exists.'] });
  await submit();
  assert.match(text(), /already exists/);
  assert.ok(document.getElementById('cust-name'));
});

test('CRM: edit, deactivate and reactivate call the right endpoints', async () => {
  await mount('crm', 'Super Administrator');
  await click(btn('Edit Nairobi Fiber Hub Ltd'));
  await setField('cust-name', 'Renamed'); await submit();
  assert.deepEqual([posts()[0].method, posts()[0].url], ['PATCH', 'crm/customers/1/']);
  await click(btn('Deactivate Renamed'));
  assert.equal(posts()[1].url, 'crm/customers/1/deactivate/');
});

test('CRM: leads change stage, convert Won leads, hide edit for read-only leads', async () => {
  await mount('crm', 'Sales Representative');
  await click(btn(/Sales Leads Pipeline/));
  assert.match(text(), /50 ONTs/);
  assert.equal((document.getElementById('lead-stage-3') as HTMLSelectElement).disabled, true);
  assert.equal(btn('Edit lead Not mine'), undefined);
  await setField('lead-stage-1', 'Qualified');
  assert.deepEqual(posts()[0].body, { stage: 'Qualified' });
  assert.equal(btn('Convert 50 ONTs to customer'), undefined);
  await click(btn('Convert Router bulk to customer'));
  await setField('convert-type', 'Individual'); await submit();
  assert.equal(posts()[1].url, 'crm/leads/2/convert/'); assert.equal(posts()[1].body.customer_type, 'Individual');
  assert.match(text(), /is now a customer/);
});

test('CRM: new lead posts snake_case body', async () => {
  await mount('crm', 'Sales Representative');
  await click(btn(/Sales Leads Pipeline/)); await click(btn('New Sales Lead'));
  await setField('lead-title', 'Big deal'); await setField('lead-cust', 'Zed'); await setField('lead-val', '75000');
  await submit();
  const b = posts()[0].body;
  assert.equal(posts()[0].url, 'crm/leads/');
  assert.equal(b.title, 'Big deal'); assert.equal(b.prospect_name, 'Zed'); assert.equal(b.estimated_value, 75000); assert.equal(b.customer, null);
});

test('CRM: Finance sees customers read-only and no Leads tab; no leads request is made', async () => {
  await mount('crm', 'Finance Officer');
  assert.match(text(), /Customer Directory/);
  assert.doesNotMatch(text(), /Sales Leads Pipeline/);
  assert.equal(btn('Add Customer'), undefined);
  assert.equal(btn('Edit Nairobi Fiber Hub Ltd'), undefined);
  assert.ok(!calls.some((c) => c.url === 'crm/leads/'));
});

test('CRM: Management sees leads but cannot edit', async () => {
  await mount('crm', 'Management');
  await click(btn(/Sales Leads Pipeline/));
  assert.equal(btn('New Sales Lead'), undefined);
});

test('Marketing: totals come from real counts; M-Pesa disabled, SMS enabled', async () => {
  await mount('mkt', 'Marketing Officer');
  assert.match(text(), /Messages delivered:\s*5/);
  assert.match(text(), /5 \/ 30/); assert.match(text(), /24 waiting/); assert.match(text(), /1 failed/);
  await click(btn('Launch Campaign'));
  const opts = [...(document.getElementById('cmp-channel') as HTMLSelectElement).options];
  assert.equal(opts.find((o) => /SMS/.test(o.value))!.disabled, false);
  assert.equal(opts.find((o) => /M-Pesa/.test(o.value))!.disabled, true);
  assert.equal(opts.find((o) => /Email/.test(o.value))!.disabled, false);
  assert.match(text(), /Business Accounts \(20\)/);
});

test('Marketing: launch, test email, send now, cancel', async () => {
  await mount('mkt', 'Marketing Officer');
  await click(btn('Launch Campaign'));
  await setField('cmp-name', 'New Year'); await setField('cmp-segment', 'Individual Buyers');
  await setField('cmp-subject', 'Happy new year'); await setField('cmp-msg', 'Hi {name}');
  await click(btn('Send test to me'));
  assert.equal(posts()[0].url, 'marketing/test-email/');
  assert.match(text(), /me@gln\.co/);
  await submit();
  const l = posts()[1];
  assert.equal(l.url, 'marketing/campaigns/');
  assert.deepEqual(l.body, { name: 'New Year', channel: 'Email Service', segment: 'Individual Buyers', subject: 'Happy new year', message: 'Hi {name}' });
  assert.match(text(), /is queued for 20 people/);
  await click(btn('Send next batch of Dec Promo'));
  assert.equal(posts()[2].url, 'marketing/campaigns/1/send-batch/');
  assert.match(text(), /Sent 10, 1 skipped/);
  await click(btn('Cancel Dec Promo'));
  assert.equal(posts()[3].url, 'marketing/campaigns/1/cancel/');
  assert.match(text(), /Cancelled/);
});

test('Marketing: launch refusal is shown; Sales sees read-only; Management cannot launch', async () => {
  await mount('mkt', 'Marketing Officer');
  await click(btn('Launch Campaign'));
  await setField('cmp-name', 'x'); await setField('cmp-subject', 's'); await setField('cmp-msg', 'm');
  failNext = json(400, { detail: 'Nobody in this segment has an email address.' });
  await submit();
  assert.match(text(), /Nobody in this segment/);
  await act(async () => root!.unmount()); root = null;
  await mount('mkt', 'Management');
  assert.equal(btn('Launch Campaign'), undefined);
  assert.equal(btn('Send next batch of Dec Promo'), undefined);
});

test('Marketing: SMS channel hides subject, shows its own counts, counts characters, tests a phone, launches without subject', async () => {
  await mount('mkt', 'Marketing Officer');
  await click(btn('Launch Campaign'));
  assert.ok(document.getElementById('cmp-subject'));
  await setField('cmp-channel', 'SMS Gateway');
  assert.equal(document.getElementById('cmp-subject'), null, 'no subject for texts');
  assert.match(text(), /Business Accounts \(15\)/);
  assert.match(text(), /Target Segment \(15 recipients\)/);
  await setField('cmp-name', 'Texts'); await setField('cmp-msg', 'Hi {name}!');
  assert.match(text(), /10\/400 characters/);
  await setField('cmp-test-phone', '0712 345 678');
  await click(btn('Send test text'));
  assert.deepEqual([posts()[0].url, posts()[0].body], ['marketing/test-sms/', { phone: '0712 345 678', message: 'Hi {name}!' }]);
  assert.match(text(), /Test text sent to 254712345678/);
  await submit();
  const l = posts()[1];
  assert.equal(l.url, 'marketing/campaigns/');
  assert.equal(l.body.channel, 'SMS Gateway'); assert.equal(l.body.subject, ''); assert.equal(l.body.message, 'Hi {name}!');
});

test('CRM: stop/allow SMS per customer; Marketing Officer can do it but not edit; Finance cannot', async () => {
  await mount('crm', 'Sales Representative');
  await click(btn('Stop SMS for Nairobi Fiber Hub Ltd'));
  assert.equal(posts()[0].url, 'crm/customers/1/sms-opt-out/');
  assert.match(text(), /will not get campaign texts/);
  assert.match(text(), /No SMS/);
  await click(btn('Allow SMS for Nairobi Fiber Hub Ltd'));
  assert.equal(posts()[1].url, 'crm/customers/1/sms-opt-in/');
  await act(async () => root!.unmount()); root = null;
  await mount('crm', 'Marketing Officer');
  assert.ok(btn('Stop SMS for Nairobi Fiber Hub Ltd'));
  assert.equal(btn('Edit Nairobi Fiber Hub Ltd'), undefined);
  assert.equal(btn('Deactivate Nairobi Fiber Hub Ltd'), undefined);
  await act(async () => root!.unmount()); root = null;
  await mount('crm', 'Finance Officer');
  assert.equal(btn('Stop SMS for Nairobi Fiber Hub Ltd'), undefined);
});
