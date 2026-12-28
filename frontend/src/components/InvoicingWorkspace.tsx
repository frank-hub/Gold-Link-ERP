import React, { useState } from 'react';
import {
  canWorkInvoices, cancelInvoice, createInvoice, deleteDraftInvoice, issueInvoice, recordPayment,
  sendInvoiceEmail, updateDraftInvoice, type InvInvoice, type PaymentInput, type SaveInvoiceInput,
} from '../lib/invoicing';
import { useInvoicingData } from '../hooks/useInvoicingData';
import type { AuthUser } from '../types/erp';
import { formatKes } from '../utils/erpLogic';
import { InvoicingView } from './InvoicingView';

interface InvoicingWorkspaceProps {
  user: AuthUser;
}

const emailNote = (wanted: boolean, sent: boolean) =>
  !wanted ? '' : sent ? ' It was emailed to the customer.' : ' The email could not be sent, so use "Send via Email" from the invoice later.';

/** Loads invoices from the API and turns clicks into API calls. InvoicingView only draws. */
export const InvoicingWorkspace: React.FC<InvoicingWorkspaceProps> = ({ user }) => {
  const data = useInvoicingData();
  const [notice, setNotice] = useState<string | null>(null);

  // The dialogs show the server's reason themselves, so these let errors through.
  const handleSave = async (input: SaveInvoiceInput, editing: InvInvoice | null) => {
    const saved = editing ? await updateDraftInvoice(editing.id, input) : await createInvoice(input);
    await data.refresh();
    setNotice(
      input.issue
        ? `Invoice ${saved.number} issued for ${formatKes(saved.total)}. Stock has been updated.${emailNote(input.sendEmail, saved.emailed)}`
        : `Draft saved for ${saved.customerName}. Nothing has left stock yet.`
    );
  };

  const handleIssue = async (invoice: InvInvoice, sendEmail: boolean) => {
    const saved = await issueInvoice(invoice.id, sendEmail);
    await data.refresh();
    setNotice(`Invoice ${saved.number} issued for ${formatKes(saved.total)}. Stock has been updated.`);
  };

  const handleDelete = async (invoice: InvInvoice) => {
    await deleteDraftInvoice(invoice.id);
    await data.refresh();
    setNotice(`Draft ${invoice.number} deleted.`);
  };

  const handlePayment = async (invoice: InvInvoice, input: PaymentInput) => {
    await recordPayment(invoice.id, input);
    await data.refresh();
    setNotice(`Payment of ${formatKes(input.amount)} recorded on ${invoice.number}.`);
  };

  const handleCancel = async (invoice: InvInvoice, reason: string) => {
    await cancelInvoice(invoice.id, reason);
    await data.refresh();
    setNotice(`Invoice ${invoice.number} cancelled and its stock returned.`);
  };

  const handleEmail = async (invoice: InvInvoice) => {
    await sendInvoiceEmail(invoice.id);
    await data.refresh();
    setNotice(`Invoice ${invoice.number} emailed to ${invoice.customerEmail}.`);
  };

  if (data.status === 'loading') {
    return <div role="status" className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">Loading invoices…</div>;
  }

  if (data.status === 'error') {
    return (
      <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-[#B91C1C] space-y-3">
        <p>{data.error}</p>
        <button type="button" onClick={() => void data.reload()} className="px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C]">
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {notice && (
        <div role="status" className="flex items-start justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-[#116B43]">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss message" className="font-medium">Dismiss</button>
        </div>
      )}
      <InvoicingView
        invoices={data.invoices}
        customers={data.customers}
        products={data.products}
        role={user.role}
        canWork={canWorkInvoices(user.role)}
        onSave={handleSave}
        onIssue={handleIssue}
        onDeleteDraft={handleDelete}
        onRecordPayment={handlePayment}
        onCancel={handleCancel}
        onSendEmail={handleEmail}
      />
    </div>
  );
};
