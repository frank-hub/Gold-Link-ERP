import React, { useState } from 'react';
import { FileText, Mail, Plus, Printer, CreditCard } from 'lucide-react';
import type { Customer, Invoice, InvoiceStatus, LineItem, Product } from '../types/erp';
import { calculateLineTotals, formatKes } from '../utils/erpLogic';
import { StatusTag } from './StatusTag';

interface InvoicingViewProps {
  invoices: Invoice[];
  customers: Customer[];
  products: Product[];
  onCreateInvoice: (input: {
    customerId: string;
    items: LineItem[];
    discount: number;
    dueDate: string;
    sendEmail: boolean;
  }) => void;
  onRecordPayment: (invoiceId: string, amount: number) => void;
  onSendEmail: (invoiceId: string) => void;
}

export const InvoicingView: React.FC<InvoicingViewProps> = ({
  invoices,
  customers,
  products,
  onCreateInvoice,
  onRecordPayment,
  onSendEmail,
}) => {
  const [statusFilter, setStatusFilter] = useState<'All' | InvoiceStatus>('All');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [paymentTarget, setPaymentTarget] = useState<Invoice | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);

  const [newCustomerId, setNewCustomerId] = useState(customers[0]?.id ?? '');
  const [newProductId, setNewProductId] = useState(products[0]?.id ?? '');
  const [newQty, setNewQty] = useState('1');
  const [draftItems, setDraftItems] = useState<LineItem[]>([]);
  const [newDiscount, setNewDiscount] = useState('0');
  const [newDueDate, setNewDueDate] = useState('2026-12-15');
  const [sendEmailOnSave, setSendEmailOnSave] = useState(true);
  const [createError, setCreateError] = useState<string | null>(null);

  const filteredInvoices = invoices.filter((inv) =>
    statusFilter === 'All' ? true : inv.status === statusFilter
  );

  const handleAddDraftLine = () => {
    const prod = products.find((p) => p.id === newProductId);
    const qty = Math.max(1, Number(newQty) || 1);
    if (!prod) return;
    setCreateError(null);

    setDraftItems((prev) => {
      const existing = prev.find((i) => i.productId === prod.id);
      if (existing) {
        return prev.map((i) =>
          i.productId === prod.id ? { ...i, quantity: i.quantity + qty } : i
        );
      }
      return [
        ...prev,
        {
          productId: prod.id,
          sku: prod.sku,
          name: prod.name,
          quantity: qty,
          unitPrice: prod.unitPrice,
        },
      ];
    });
  };

  const handleSubmitInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    if (draftItems.length === 0) {
      setCreateError('Add at least one equipment line item before creating the invoice.');
      return;
    }
    onCreateInvoice({
      customerId: newCustomerId,
      items: draftItems,
      discount: Number(newDiscount) || 0,
      dueDate: newDueDate,
      sendEmail: sendEmailOnSave,
    });
    setShowCreateModal(false);
    setDraftItems([]);
    setNewDiscount('0');
    setCreateError(null);
  };

  const handleSubmitPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentTarget) return;
    const amt = Number(paymentAmount);
    if (amt <= 0) return;
    onRecordPayment(paymentTarget.id, amt);
    setPaymentTarget(null);
    setPaymentAmount('');
  };

  const draftTotals = calculateLineTotals(draftItems, Number(newDiscount) || 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg" role="group" aria-label="Filter invoices by status">
          {(['All', 'Paid', 'Unpaid', 'Overdue'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                statusFilter === st
                  ? 'bg-white text-[#0F233A] shadow-sm'
                  : 'text-slate-600 hover:text-[#0F233A]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setShowCreateModal(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C] transition-colors whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          <span>New Invoice</span>
        </button>
      </div>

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
              {filteredInvoices.map((inv) => {
                const balance = Math.max(0, inv.total - inv.paidAmount);
                return (
                  <tr key={inv.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono-num text-xs font-semibold text-[#124273]">
                      <div>{inv.invoiceNumber}</div>
                      <div className="text-[11px] font-normal text-slate-400">
                        {inv.emailSent ? 'Email delivered' : 'Draft / Local'}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#0F233A]">{inv.customerName}</div>
                      <div className="text-xs text-slate-500">{inv.customerEmail}</div>
                    </td>
                    <td className="py-3 px-4 font-mono-num text-xs text-slate-600">
                      <div>Issued {inv.issueDate}</div>
                      <div>Due {inv.dueDate}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-medium">
                      {formatKes(inv.total)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-[#0F233A]">
                      {formatKes(balance)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusTag
                        label={inv.status}
                        tone={
                          inv.status === 'Paid'
                            ? 'success'
                            : inv.status === 'Overdue'
                            ? 'danger'
                            : 'warning'
                        }
                      />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        {inv.status !== 'Paid' && (
                          <button
                            type="button"
                            onClick={() => {
                              setPaymentTarget(inv);
                              setPaymentAmount(String(balance));
                            }}
                            aria-label={`Record payment for ${inv.invoiceNumber}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#D19A1B] text-[#0F233A] text-xs font-semibold hover:bg-[#B88412] whitespace-nowrap"
                          >
                            <CreditCard className="h-3 w-3" />
                            <span>Record Payment</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setPreviewInvoice(inv)}
                          aria-label={`View PDF for ${inv.invoiceNumber}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 text-xs font-medium text-[#124273] hover:bg-slate-50 whitespace-nowrap"
                        >
                          <FileText className="h-3 w-3" />
                          <span>View PDF</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredInvoices.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-slate-500">
                    No invoices found with status "{statusFilter}".
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Invoice Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-inv-title"
        >
          <form
            onSubmit={handleSubmitInvoice}
            className="bg-white border border-slate-200 rounded-xl max-w-xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <h3 id="create-inv-title" className="text-lg font-display font-bold text-[#0F233A]">
              Create Customer Invoice
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="inv-cust" className="block text-xs font-medium text-slate-700 mb-1">
                  Customer
                </label>
                <select
                  id="inv-cust"
                  value={newCustomerId}
                  onChange={(e) => setNewCustomerId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="inv-due" className="block text-xs font-medium text-slate-700 mb-1">
                  Due Date
                </label>
                <input
                  id="inv-due"
                  type="date"
                  value={newDueDate}
                  onChange={(e) => setNewDueDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-num"
                />
              </div>
            </div>

            <div className="border border-slate-200 rounded-lg p-3 space-y-3 bg-[#F8FAFC]">
              <div className="text-xs font-semibold text-slate-700">Add Line Items</div>
              <div className="flex flex-wrap items-end gap-2">
                <div className="flex-1 min-w-[180px]">
                  <label htmlFor="inv-prod" className="block text-xs text-slate-600 mb-1">
                    Product
                  </label>
                  <select
                    id="inv-prod"
                    value={newProductId}
                    onChange={(e) => setNewProductId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({formatKes(p.unitPrice)})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="w-20">
                  <label htmlFor="inv-qty" className="block text-xs text-slate-600 mb-1">
                    Qty
                  </label>
                  <input
                    id="inv-qty"
                    type="number"
                    min={1}
                    value={newQty}
                    onChange={(e) => setNewQty(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono-num bg-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddDraftLine}
                  className="px-3 py-1.5 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C]"
                >
                  Add Line
                </button>
              </div>

              {draftItems.length > 0 && (
                <div className="divide-y divide-slate-200 text-xs bg-white rounded border border-slate-200 px-3">
                  {draftItems.map((item) => (
                    <div key={item.productId} className="py-2 flex items-center justify-between gap-2">
                      <span>{item.quantity}x {item.name}</span>
                      <span className="font-mono-num font-medium">
                        {formatKes(item.quantity * item.unitPrice)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <div>
                <label htmlFor="inv-discount" className="block text-xs font-medium text-slate-700 mb-1">
                  Discount (KES)
                </label>
                <input
                  id="inv-discount"
                  type="number"
                  min={0}
                  value={newDiscount}
                  onChange={(e) => setNewDiscount(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-num"
                />
              </div>

              <div className="text-right text-xs space-y-0.5 font-mono-num">
                <div className="text-slate-600">Subtotal: {formatKes(draftTotals.subtotal)}</div>
                <div className="text-slate-600">VAT (16%): {formatKes(draftTotals.tax)}</div>
                <div className="text-sm font-bold text-[#0F233A]">
                  Total: {formatKes(draftTotals.total)}
                </div>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={sendEmailOnSave}
                onChange={(e) => setSendEmailOnSave(e.target.checked)}
                className="rounded border-slate-300 text-[#124273]"
              />
              <span>Email PDF invoice to customer immediately</span>
            </label>

            {createError && (
              <div role="alert" className="text-xs text-[#B91C1C]">
                {createError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C]"
              >
                Issue Invoice
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Record Payment Modal */}
      {paymentTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="record-pay-title"
        >
          <form
            onSubmit={handleSubmitPayment}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <div>
              <h3 id="record-pay-title" className="text-lg font-display font-bold text-[#0F233A]">
                Record Payment · {paymentTarget.invoiceNumber}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {paymentTarget.customerName} · Remaining balance{' '}
                <span className="font-mono-num font-semibold">
                  {formatKes(paymentTarget.total - paymentTarget.paidAmount)}
                </span>
              </p>
            </div>

            <div>
              <label htmlFor="pay-amt" className="block text-xs font-medium text-slate-700 mb-1">
                Amount Received (KES)
              </label>
              <input
                id="pay-amt"
                type="number"
                min={1}
                max={paymentTarget.total - paymentTarget.paidAmount}
                required
                value={paymentAmount}
                onChange={(e) => setPaymentAmount(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-num"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPaymentTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#D19A1B] text-[#0F233A] text-xs font-semibold hover:bg-[#B88412]"
              >
                Confirm Payment
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Printable Invoice PDF Preview Modal */}
      {previewInvoice && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pdf-inv-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div className="flex items-center gap-3">
                <img
                  src="/assets/aistudio/image_7b5bb30e.png"
                  alt="Goldlink Fiber Solutions"
                  referrerPolicy="no-referrer"
                  className="h-10 w-auto object-contain"
                />
              </div>
              <div className="text-right">
                <h3 id="pdf-inv-title" className="text-lg font-display font-bold text-[#124273]">
                  INVOICE {previewInvoice.invoiceNumber}
                </h3>
                <div className="text-xs text-slate-500 font-mono-num">
                  Issued {previewInvoice.issueDate} · Due {previewInvoice.dueDate}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap justify-between gap-4 text-xs">
              <div>
                <div className="font-semibold text-slate-500 uppercase tracking-wider">Billed To</div>
                <div className="text-sm font-bold text-[#0F233A] mt-1">{previewInvoice.customerName}</div>
                <div className="text-slate-600">{previewInvoice.customerEmail}</div>
              </div>
              <div className="text-right">
                <div className="font-semibold text-slate-500 uppercase tracking-wider">Status</div>
                <div className="mt-1">
                  <StatusTag
                    label={previewInvoice.status}
                    tone={
                      previewInvoice.status === 'Paid'
                        ? 'success'
                        : previewInvoice.status === 'Overdue'
                        ? 'danger'
                        : 'warning'
                    }
                  />
                </div>
              </div>
            </div>

            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                  <th className="py-2 px-3">SKU</th>
                  <th className="py-2 px-3">Description</th>
                  <th className="py-2 px-3 text-right">Qty</th>
                  <th className="py-2 px-3 text-right">Unit Price</th>
                  <th className="py-2 px-3 text-right">Line Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {previewInvoice.items.map((item) => (
                  <tr key={item.productId}>
                    <td className="py-2.5 px-3 font-mono-num whitespace-nowrap">{item.sku}</td>
                    <td className="py-2.5 px-3 font-medium text-[#0F233A]">{item.name}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num whitespace-nowrap">{item.quantity}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num whitespace-nowrap">{formatKes(item.unitPrice)}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-medium whitespace-nowrap">
                      {formatKes(item.quantity * item.unitPrice)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="flex justify-end">
              <div className="w-64 space-y-1.5 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span className="font-mono-num">{formatKes(previewInvoice.subtotal)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Discount</span>
                  <span className="font-mono-num">- {formatKes(previewInvoice.discount)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>VAT (16%)</span>
                  <span className="font-mono-num">{formatKes(previewInvoice.tax)}</span>
                </div>
                <div className="flex justify-between text-sm font-bold text-[#0F233A] pt-2 border-t border-slate-200">
                  <span>Invoice Total</span>
                  <span className="font-mono-num">{formatKes(previewInvoice.total)}</span>
                </div>
                <div className="flex justify-between text-[#116B43] font-medium">
                  <span>Paid to Date</span>
                  <span className="font-mono-num">{formatKes(previewInvoice.paidAmount)}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200 no-print">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print / Save PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSendEmail(previewInvoice.id);
                    setPreviewInvoice({ ...previewInvoice, emailSent: true });
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#1594B3] text-xs font-medium text-[#0E6D87] hover:bg-[#EAF7FA]"
                >
                  <Mail className="h-3.5 w-3.5" />
                  <span>{previewInvoice.emailSent ? 'Resend Email' : 'Send via Email'}</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setPreviewInvoice(null)}
                className="px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
