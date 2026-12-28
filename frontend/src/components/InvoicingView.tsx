import React, { useMemo, useState } from 'react';
import { Ban, CreditCard, FileText, Mail, Pencil, Plus, Printer, Send, Trash2 } from 'lucide-react';
import { errorMessages } from '../lib/api';
import { todayIso } from '../lib/hr';
import type { InvProduct } from '../lib/inventory';
import {
  estimateTotals, requiresSignoff, type InvCustomer, type InvInvoice, type InvLine, type InvoiceStatusLabel,
  type PaymentInput, type SaveInvoiceInput,
} from '../lib/invoicing';
import type { UserRole } from '../types/erp';
import { formatKes } from '../utils/erpLogic';
import { ModalShell } from './ModalShell';
import { StatusTag } from './StatusTag';

interface InvoicingViewProps {
  invoices: InvInvoice[];
  customers: InvCustomer[];
  products: InvProduct[];
  role: UserRole;
  /** Finance, Sales and Admin create invoices and take payments; Management only looks. */
  canWork: boolean;
  onSave: (input: SaveInvoiceInput, editing: InvInvoice | null) => Promise<void>;
  onIssue: (invoice: InvInvoice, sendEmail: boolean) => Promise<void>;
  onDeleteDraft: (invoice: InvInvoice) => Promise<void>;
  onRecordPayment: (invoice: InvInvoice, input: PaymentInput) => Promise<void>;
  onCancel: (invoice: InvInvoice, reason: string) => Promise<void>;
  onSendEmail: (invoice: InvInvoice) => Promise<void>;
}

const FILTERS: ('All' | InvoiceStatusLabel)[] = ['All', 'Draft', 'Unpaid', 'Partially Paid', 'Overdue', 'Paid', 'Cancelled'];

const tone = (s: InvoiceStatusLabel) =>
  s === 'Paid' ? 'success' : s === 'Overdue' ? 'danger' : s === 'Cancelled' ? 'neutral' : s === 'Draft' ? 'info' : 'warning';

const field = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm';
const label = 'block text-xs font-medium text-slate-700 mb-1';
const primaryBtn = 'inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C] disabled:opacity-60';
const goldBtn = 'inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#D19A1B] text-[#0F233A] text-xs font-semibold hover:bg-[#B88412] whitespace-nowrap';
const ghostBtn = 'inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 text-xs font-medium text-[#124273] hover:bg-slate-50 whitespace-nowrap';
const cancelBtn = 'px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50';

const plusDays = (iso: string, days: number): string => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

type Dialog =
  | { kind: 'form'; editing: InvInvoice | null }
  | { kind: 'pay'; invoice: InvInvoice }
  | { kind: 'cancel'; invoice: InvInvoice }
  | { kind: 'delete'; invoice: InvInvoice }
  | null;

export const InvoicingView: React.FC<InvoicingViewProps> = ({
  invoices, customers, products, role, canWork, onSave, onIssue, onDeleteDraft, onRecordPayment, onCancel, onSendEmail,
}) => {
  const [filter, setFilter] = useState<'All' | InvoiceStatusLabel>('All');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [previewId, setPreviewId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // invoice form
  const [customerId, setCustomerId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [discount, setDiscount] = useState('0');
  const [lines, setLines] = useState<InvLine[]>([]);
  const [pickProduct, setPickProduct] = useState('');
  const [pickQty, setPickQty] = useState('1');
  const [sendEmail, setSendEmail] = useState(true);

  // payment / cancel
  const [amount, setAmount] = useState('');
  const [staffNo, setStaffNo] = useState('');
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');

  const preview = invoices.find((i) => i.id === previewId) ?? null;
  const visible = useMemo(() => invoices.filter((i) => filter === 'All' || i.status === filter), [invoices, filter]);
  const counts = useMemo(() => {
    const c: Record<string, number> = { All: invoices.length };
    for (const i of invoices) c[i.status] = (c[i.status] ?? 0) + 1;
    return c;
  }, [invoices]);
  const stockOf = (productId: number) => products.find((p) => p.id === productId)?.stock ?? 0;
  const totals = estimateTotals(lines, Number(discount) || 0);

  const close = () => {
    setDialog(null);
    setError(null);
    setSaving(false);
  };

  const run = async (e: React.FormEvent | null, action: () => Promise<void>) => {
    e?.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await action();
      close();
    } catch (err) {
      setError(errorMessages(err).join(' '));
      setSaving(false);
    }
  };

  const openForm = (editing: InvInvoice | null) => {
    setCustomerId(String(editing?.customerId ?? customers[0]?.id ?? ''));
    setDueDate(editing?.dueDate ?? plusDays(todayIso(), 14));
    setDiscount(String(editing?.discount ?? 0));
    setLines(editing ? editing.items : []);
    setPickProduct(String(products[0]?.id ?? ''));
    setPickQty('1');
    setSendEmail(true);
    setError(null);
    setDialog({ kind: 'form', editing });
  };

  const openPay = (invoice: InvInvoice) => {
    setAmount(String(invoice.balance));
    setStaffNo('');
    setNote('');
    setError(null);
    setDialog({ kind: 'pay', invoice });
  };

  const addLine = () => {
    const product = products.find((p) => String(p.id) === pickProduct);
    const quantity = Math.max(1, Math.floor(Number(pickQty) || 1));
    if (!product) return;
    setError(null);
    setLines((prev) => {
      const existing = prev.find((l) => l.productId === product.id);
      if (existing) return prev.map((l) => (l.productId === product.id ? { ...l, quantity: l.quantity + quantity } : l));
      return [...prev, { productId: product.id, sku: product.sku, name: product.name, quantity, unitPrice: product.unitPrice, vatExempt: product.vatExempt }];
    });
  };

  const save = (e: React.FormEvent, issue: boolean) => {
    if (dialog?.kind !== 'form') return;
    const editing = dialog.editing;
    if (lines.length === 0) {
      e.preventDefault();
      setError('Add at least one equipment line item first.');
      return;
    }
    void run(e, () =>
      onSave(
        {
          customerId: Number(customerId), dueDate, discount: Number(discount) || 0,
          items: lines.map((l) => ({ productId: l.productId, quantity: l.quantity })), issue, sendEmail,
        },
        editing
      )
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg" role="group" aria-label="Filter invoices by status">
          {FILTERS.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilter(st)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                filter === st ? 'bg-white text-[#0F233A] shadow-sm' : 'text-slate-600 hover:text-[#0F233A]'
              }`}
            >
              {st}{counts[st] ? ` (${counts[st]})` : ''}
            </button>
          ))}
        </div>
        {canWork && (
          <button type="button" onClick={() => openForm(null)} className={`${primaryBtn} whitespace-nowrap`}>
            <Plus className="h-4 w-4" />
            <span>New Invoice</span>
          </button>
        )}
      </div>
      {!canWork && <p className="text-xs text-slate-500">You can view invoices here. Finance, Sales and administrators create them.</p>}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-3 px-4">Invoice #</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Issue / Due</th>
                <th className="py-3 px-4 text-right">Total</th>
                <th className="py-3 px-4 text-right">Balance Due</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {visible.map((inv) => (
                <tr key={inv.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-mono-num text-xs font-semibold text-[#124273]">
                    <div>{inv.number}</div>
                    <div className="text-[11px] font-normal text-slate-400">
                      {inv.status === 'Draft' ? 'Not issued yet' : inv.emailed ? 'Email delivered' : 'Not emailed'} · {inv.createdBy}
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-medium text-[#0F233A]">{inv.customerName}</div>
                    <div className="text-xs text-slate-500">{inv.customerEmail}</div>
                  </td>
                  <td className="py-3 px-4 font-mono-num text-xs text-slate-600">
                    <div>{inv.issueDate ? `Issued ${inv.issueDate}` : 'Not issued'}</div>
                    <div>Due {inv.dueDate}</div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num font-medium">{formatKes(inv.total)}</td>
                  <td className="py-3 px-4 text-right font-mono-num font-semibold text-[#0F233A]">
                    {inv.status === 'Cancelled' || inv.status === 'Draft' ? '—' : formatKes(inv.balance)}
                  </td>
                  <td className="py-3 px-4"><StatusTag label={inv.status} tone={tone(inv.status)} /></td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex flex-wrap items-center justify-end gap-2">
                      {inv.canPay && (
                        <button type="button" onClick={() => openPay(inv)} aria-label={`Record payment for ${inv.number}`} className={goldBtn}>
                          <CreditCard className="h-3 w-3" /><span>Record Payment</span>
                        </button>
                      )}
                      {inv.canEdit && (
                        <>
                          <button type="button" onClick={() => openForm(inv)} aria-label={`Edit ${inv.number}`} className={ghostBtn}>
                            <Pencil className="h-3 w-3" /><span>Edit</span>
                          </button>
                          <button type="button" onClick={() => run(null, () => onIssue(inv, false))} aria-label={`Issue ${inv.number}`} className={ghostBtn}>
                            <Send className="h-3 w-3" /><span>Issue</span>
                          </button>
                          <button type="button" onClick={() => { setError(null); setDialog({ kind: 'delete', invoice: inv }); }} aria-label={`Delete ${inv.number}`} className={ghostBtn}>
                            <Trash2 className="h-3 w-3" /><span>Delete</span>
                          </button>
                        </>
                      )}
                      <button type="button" onClick={() => setPreviewId(inv.id)} aria-label={`View ${inv.number}`} className={ghostBtn}>
                        <FileText className="h-3 w-3" /><span>View</span>
                      </button>
                      {inv.canCancel && (
                        <button type="button" onClick={() => { setReason(''); setError(null); setDialog({ kind: 'cancel', invoice: inv }); }} aria-label={`Cancel ${inv.number}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-red-200 text-xs font-medium text-[#B91C1C] hover:bg-red-50 whitespace-nowrap">
                          <Ban className="h-3 w-3" /><span>Cancel</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {visible.length === 0 && (
                <tr><td colSpan={7} className="py-10 text-center text-sm text-slate-500">No invoices found{filter === 'All' ? '' : ` with status "${filter}"`}.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* a one-click action (Issue) that fails shows its reason here, since it has no dialog of its own */}
      {error && !dialog && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-[#B91C1C]">{error}</div>}

      {dialog?.kind === 'form' && (
        <ModalShell titleId="create-inv-title" width="max-w-xl" onClose={close}>
          <form onSubmit={(e) => save(e, true)} className="space-y-4">
            <h3 id="create-inv-title" className="text-lg font-display font-bold text-[#0F233A]">
              {dialog.editing ? `Edit Draft ${dialog.editing.number}` : 'Create Customer Invoice'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="inv-cust" className={label}>Customer</label>
                <select id="inv-cust" value={customerId} onChange={(e) => setCustomerId(e.target.value)} className={`${field} bg-white`}>
                  {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="inv-due" className={label}>Due Date</label>
                <input id="inv-due" type="date" required value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={`${field} font-mono-num`} />
              </div>
            </div>

            <div className="border border-slate-200 rounded-lg p-3 space-y-3 bg-[#F8FAFC]">
              <div className="text-xs font-semibold text-slate-700">Add Line Items</div>
              <div className="flex flex-wrap items-end gap-2">
                <div className="flex-1 min-w-[180px]">
                  <label htmlFor="inv-prod" className="block text-xs text-slate-600 mb-1">Product</label>
                  <select id="inv-prod" value={pickProduct} onChange={(e) => setPickProduct(e.target.value)} className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white">
                    {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({formatKes(p.unitPrice)}) · {p.stock} in stock</option>)}
                  </select>
                </div>
                <div className="w-20">
                  <label htmlFor="inv-qty" className="block text-xs text-slate-600 mb-1">Qty</label>
                  <input id="inv-qty" type="number" min={1} value={pickQty} onChange={(e) => setPickQty(e.target.value)} className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono-num bg-white" />
                </div>
                <button type="button" onClick={addLine} className="px-3 py-1.5 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C]">Add Line</button>
              </div>
              {lines.length > 0 && (
                <div className="divide-y divide-slate-200 text-xs bg-white rounded border border-slate-200 px-3">
                  {lines.map((l) => (
                    <div key={l.productId} className="py-2 flex items-center justify-between gap-2">
                      <span>
                        {l.quantity}× {l.name}
                        {l.quantity > stockOf(l.productId) && <span className="ml-2 text-[#B91C1C]">only {stockOf(l.productId)} in stock</span>}
                      </span>
                      <span className="flex items-center gap-3">
                        <span className="font-mono-num font-medium">{formatKes(l.quantity * l.unitPrice)}</span>
                        <button type="button" onClick={() => setLines((prev) => prev.filter((x) => x.productId !== l.productId))} aria-label={`Remove ${l.name}`} className="text-slate-400 hover:text-[#B91C1C]">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <div>
                <label htmlFor="inv-discount" className={label}>Discount (KES)</label>
                <input id="inv-discount" type="number" min={0} value={discount} onChange={(e) => setDiscount(e.target.value)} className={`${field} font-mono-num`} />
              </div>
              <div className="text-right text-xs space-y-0.5 font-mono-num">
                <div className="text-slate-600">Subtotal: {formatKes(totals.subtotal)}</div>
                <div className="text-slate-600">VAT (16%): {formatKes(totals.tax)}</div>
                <div className="text-sm font-bold text-[#0F233A]">Total: {formatKes(totals.total)}</div>
                <div className="text-[10px] font-sans text-slate-400">Estimate. The system works out the final figures.</div>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input type="checkbox" checked={sendEmail} onChange={(e) => setSendEmail(e.target.checked)} className="rounded border-slate-300" />
              <span>Email the invoice to the customer when issued</span>
            </label>
            <p className="text-[11px] text-slate-500">Issuing takes the items out of stock and locks the invoice. A draft changes nothing.</p>
            {error && <div role="alert" className="text-xs text-[#B91C1C]">{error}</div>}
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button type="button" onClick={close} className={cancelBtn}>Cancel</button>
              <button type="button" disabled={saving} onClick={(e) => save(e as unknown as React.FormEvent, false)} className={`${cancelBtn} disabled:opacity-60`}>Save as Draft</button>
              <button type="submit" disabled={saving} className={primaryBtn}>{saving ? 'Saving…' : 'Issue Invoice'}</button>
            </div>
          </form>
        </ModalShell>
      )}

      {dialog?.kind === 'pay' && (
        <ModalShell titleId="record-pay-title" onClose={close}>
          <form
            onSubmit={(e) => run(e, () => onRecordPayment(dialog.invoice, { amount: Number(amount), signoffStaffId: staffNo, note }))}
            className="space-y-4"
          >
            <div>
              <h3 id="record-pay-title" className="text-lg font-display font-bold text-[#0F233A]">Record Payment · {dialog.invoice.number}</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {dialog.invoice.customerName} · Remaining balance{' '}
                <span className="font-mono-num font-semibold">{formatKes(dialog.invoice.balance)}</span>
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="pay-amt" className={label}>Amount Received (KES)</label>
                <input id="pay-amt" type="number" min={1} step="0.01" max={dialog.invoice.balance} required value={amount} onChange={(e) => setAmount(e.target.value)} className={`${field} font-mono-num`} />
              </div>
              <div>
                <label htmlFor="pay-method" className={label}>Method</label>
                <select id="pay-method" disabled value="CASH" className={`${field} bg-slate-50`} onChange={() => undefined}>
                  <option value="CASH">Cash</option>
                </select>
                <p className="text-[11px] text-slate-400 mt-1">M-Pesa is coming soon.</p>
              </div>
            </div>
            <div>
              <label htmlFor="pay-staff" className={label}>
                Your staff number (sign-off){requiresSignoff(role) ? '' : ' · optional'}
              </label>
              <input id="pay-staff" required={requiresSignoff(role)} value={staffNo} onChange={(e) => setStaffNo(e.target.value)} placeholder="GLN-004" className={`${field} font-mono-num uppercase`} autoComplete="off" />
              <p className="text-[11px] text-slate-500 mt-1">Confirms you received this cash. It must be your own staff number.</p>
            </div>
            <div>
              <label htmlFor="pay-note" className={label}>Note (optional)</label>
              <input id="pay-note" value={note} onChange={(e) => setNote(e.target.value)} className={field} />
            </div>
            {error && <div role="alert" className="text-xs text-[#B91C1C]">{error}</div>}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={close} className={cancelBtn}>Cancel</button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-[#D19A1B] text-[#0F233A] text-xs font-semibold hover:bg-[#B88412] disabled:opacity-60">
                {saving ? 'Saving…' : 'Confirm Payment'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {dialog?.kind === 'cancel' && (
        <ModalShell titleId="cancel-inv-title" onClose={close}>
          <form onSubmit={(e) => run(e, () => onCancel(dialog.invoice, reason.trim()))} className="space-y-4">
            <div>
              <h3 id="cancel-inv-title" className="text-lg font-display font-bold text-[#0F233A]">Cancel {dialog.invoice.number}</h3>
              <p className="text-xs text-slate-500 mt-0.5">The items go back into stock and the invoice stays on record as Cancelled. This cannot be undone.</p>
            </div>
            <div>
              <label htmlFor="cancel-reason" className={label}>Reason (required)</label>
              <input id="cancel-reason" required value={reason} onChange={(e) => setReason(e.target.value)} className={field} />
            </div>
            {error && <div role="alert" className="text-xs text-[#B91C1C]">{error}</div>}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={close} className={cancelBtn}>Keep Invoice</button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-[#B91C1C] text-white text-xs font-medium hover:bg-[#991B1B] disabled:opacity-60">
                {saving ? 'Cancelling…' : 'Cancel Invoice'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {dialog?.kind === 'delete' && (
        <ModalShell titleId="delete-inv-title" onClose={close}>
          <div className="space-y-4">
            <h3 id="delete-inv-title" className="text-lg font-display font-bold text-[#0F233A]">Delete {dialog.invoice.number}?</h3>
            <p className="text-sm text-slate-600">This draft for {dialog.invoice.customerName} will be removed. Nothing has left stock.</p>
            {error && <div role="alert" className="text-xs text-[#B91C1C]">{error}</div>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={close} className={cancelBtn}>Keep Draft</button>
              <button type="button" disabled={saving} onClick={() => run(null, () => onDeleteDraft(dialog.invoice))} className="px-4 py-2 rounded-lg bg-[#B91C1C] text-white text-xs font-medium hover:bg-[#991B1B] disabled:opacity-60">
                {saving ? 'Deleting…' : 'Delete Draft'}
              </button>
            </div>
          </div>
        </ModalShell>
      )}

      {preview && (
        <ModalShell titleId="pdf-inv-title" width="max-w-2xl" onClose={() => setPreviewId(null)}>
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
            <img src="/assets/aistudio/image_7b5bb30e.png" alt="Goldlink Fiber Solutions" referrerPolicy="no-referrer" className="h-10 w-auto object-contain" />
            <div className="text-right">
              <h3 id="pdf-inv-title" className="text-lg font-display font-bold text-[#124273]">INVOICE {preview.number}</h3>
              <div className="text-xs text-slate-500 font-mono-num">{preview.issueDate ? `Issued ${preview.issueDate}` : 'Draft'} · Due {preview.dueDate}</div>
            </div>
          </div>
          <div className="flex flex-wrap justify-between gap-4 text-xs">
            <div>
              <div className="font-semibold text-slate-500 uppercase tracking-wider">Billed To</div>
              <div className="text-sm font-bold text-[#0F233A] mt-1">{preview.customerName}</div>
              <div className="text-slate-600">{preview.customerEmail}</div>
            </div>
            <div className="text-right">
              <div className="font-semibold text-slate-500 uppercase tracking-wider">Status</div>
              <div className="mt-1"><StatusTag label={preview.status} tone={tone(preview.status)} /></div>
            </div>
          </div>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <th className="py-2 px-3">SKU</th><th className="py-2 px-3">Description</th><th className="py-2 px-3 text-right">Qty</th>
                <th className="py-2 px-3 text-right">Unit Price</th><th className="py-2 px-3 text-right">Line Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {preview.items.map((it) => (
                <tr key={it.productId}>
                  <td className="py-2.5 px-3 font-mono-num whitespace-nowrap">{it.sku}</td>
                  <td className="py-2.5 px-3 font-medium text-[#0F233A]">{it.name}{it.vatExempt ? ' (VAT exempt)' : ''}</td>
                  <td className="py-2.5 px-3 text-right font-mono-num">{it.quantity}</td>
                  <td className="py-2.5 px-3 text-right font-mono-num whitespace-nowrap">{formatKes(it.unitPrice)}</td>
                  <td className="py-2.5 px-3 text-right font-mono-num font-medium whitespace-nowrap">{formatKes(it.quantity * it.unitPrice)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex justify-end">
            <div className="w-64 space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600"><span>Subtotal</span><span className="font-mono-num">{formatKes(preview.subtotal)}</span></div>
              <div className="flex justify-between text-slate-600"><span>Discount</span><span className="font-mono-num">- {formatKes(preview.discount)}</span></div>
              <div className="flex justify-between text-slate-600"><span>VAT (16%)</span><span className="font-mono-num">{formatKes(preview.tax)}</span></div>
              <div className="flex justify-between text-sm font-bold text-[#0F233A] pt-2 border-t border-slate-200"><span>Invoice Total</span><span className="font-mono-num">{formatKes(preview.total)}</span></div>
              <div className="flex justify-between text-[#116B43] font-medium"><span>Paid to Date</span><span className="font-mono-num">{formatKes(preview.paidAmount)}</span></div>
            </div>
          </div>
          {preview.payments.length > 0 && (
            <div className="text-xs">
              <div className="font-semibold text-slate-500 uppercase tracking-wider mb-1">Payments</div>
              <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg px-3">
                {preview.payments.map((p) => (
                  <li key={p.id} className="py-2 flex flex-wrap justify-between gap-2">
                    <span>{p.methodLabel} · {p.receivedBy}{p.signedOffBy ? ` (signed off ${p.signedOffBy})` : ''}{p.note ? ` · ${p.note}` : ''}</span>
                    <span className="font-mono-num font-medium">{formatKes(p.amount)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {preview.status === 'Cancelled' && <p className="text-xs text-[#B91C1C]">Cancelled: {preview.cancelledReason}</p>}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200 no-print">
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50">
                <Printer className="h-3.5 w-3.5" /><span>Print / Save PDF</span>
              </button>
              {canWork && preview.status !== 'Draft' && preview.status !== 'Cancelled' && (
                <button type="button" onClick={() => run(null, async () => { await onSendEmail(preview); setPreviewId(preview.id); })}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#1594B3] text-xs font-medium text-[#0E6D87] hover:bg-[#EAF7FA]">
                  <Mail className="h-3.5 w-3.5" /><span>{preview.emailed ? 'Resend Email' : 'Send via Email'}</span>
                </button>
              )}
            </div>
            <button type="button" onClick={() => setPreviewId(null)} className={primaryBtn}>Close</button>
          </div>
          {error && <div role="alert" className="text-xs text-[#B91C1C]">{error}</div>}
        </ModalShell>
      )}
    </div>
  );
};
