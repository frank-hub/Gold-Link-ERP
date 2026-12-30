import React from 'react';
import { CheckCircle2, Mail, Printer } from 'lucide-react';
import { formatStamp } from '../lib/inventory';
import { changeDue, type PosSale } from '../lib/pos';
import { formatKes } from '../utils/erpLogic';
import { ModalShell } from './ModalShell';

interface PosReceiptModalProps {
  sale: PosSale;
  /** true right after ringing up the sale; false when reopened from the history. */
  justSold: boolean;
  /** Set when the receipt email was requested at the till: did it go out? */
  emailRequested?: boolean;
  onEmail?: (sale: PosSale) => Promise<void> | void;
  onClose: () => void;
}

// Printing shows only the receipt, not the whole ERP page behind it.
const PRINT_CSS = `@media print {
  body * { visibility: hidden !important; }
  #pos-receipt, #pos-receipt * { visibility: visible !important; }
  #pos-receipt { position: fixed; left: 0; top: 0; width: 100%; padding: 12px; }
  .no-print { display: none !important; }
}`;

export const PosReceiptModal: React.FC<PosReceiptModalProps> = ({ sale, justSold, emailRequested, onEmail, onClose }) => {
  const paid = sale.payments[0];
  const change = changeDue(sale);
  const cancelled = sale.status === 'Cancelled';
  const [emailing, setEmailing] = React.useState(false);
  const [emailMsg, setEmailMsg] = React.useState<string | null>(null);

  const sendEmail = async () => {
    if (!onEmail) return;
    setEmailing(true);
    setEmailMsg(null);
    try {
      await onEmail(sale);
      setEmailMsg(`Receipt emailed to ${sale.customerEmail}.`);
    } catch {
      setEmailMsg('The email could not be sent. Check the address and try again.');
    } finally {
      setEmailing(false);
    }
  };

  return (
    <ModalShell titleId="pos-receipt-title" onClose={onClose}>
      <style>{PRINT_CSS}</style>
      <div id="pos-receipt" className="space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            {justSold && !cancelled && (
              <div className="no-print flex items-center gap-1.5 text-xs font-semibold text-[#116B43]">
                <CheckCircle2 className="h-4 w-4" />
                <span>Sale Recorded & Inventory Updated</span>
              </div>
            )}
            {cancelled && <div className="text-xs font-semibold text-[#B91C1C]">VOIDED{sale.cancelledReason ? `: ${sale.cancelledReason}` : ''}</div>}
            <h3 id="pos-receipt-title" className="text-lg font-display font-bold text-[#0F233A] mt-1">
              Receipt {sale.number}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="no-print inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print</span>
          </button>
        </div>

        <div className="text-xs text-slate-600 space-y-1">
          <div>Date: <span className="font-medium text-[#0F233A]">{paid ? formatStamp(paid.receivedAt) : sale.issueDate}</span></div>
          <div>Customer: <span className="font-medium text-[#0F233A]">{sale.customerName}</span></div>
          <div>Served by: <span className="font-medium text-[#0F233A]">{sale.createdBy}{paid?.signedOffBy ? ` (${paid.signedOffBy})` : ''}</span></div>
          <div>Payment: <span className="font-medium text-[#0F233A]">{paid?.methodLabel ?? 'Cash'}</span></div>
        </div>

        <div className="border-t border-b border-slate-200 py-3 space-y-2 text-xs">
          {sale.items.map((item) => (
            <div key={item.productId} className="flex justify-between gap-2">
              <span>{item.quantity} x {item.name}</span>
              <span className="font-mono-num font-medium">{formatKes(item.quantity * item.unitPrice)}</span>
            </div>
          ))}
        </div>

        <div className="space-y-1 text-xs">
          <div className="flex justify-between text-slate-600">
            <span>Subtotal</span>
            <span className="font-mono-num">{formatKes(sale.subtotal)}</span>
          </div>
          {sale.discount > 0 && (
            <div className="flex justify-between text-slate-600">
              <span>Discount</span>
              <span className="font-mono-num">- {formatKes(sale.discount)}</span>
            </div>
          )}
          <div className="flex justify-between text-slate-600">
            <span>VAT (16%)</span>
            <span className="font-mono-num">{formatKes(sale.tax)}</span>
          </div>
          <div className="flex justify-between text-sm font-bold text-[#0F233A] pt-1">
            <span>Total Paid</span>
            <span className="font-mono-num">{formatKes(sale.total)}</span>
          </div>
          {paid?.tendered != null && (
            <>
              <div className="flex justify-between text-slate-600">
                <span>Cash received</span>
                <span className="font-mono-num">{formatKes(paid.tendered)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Change</span>
                <span className="font-mono-num">{formatKes(change)}</span>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="no-print space-y-3">
        {(emailRequested || emailMsg) && (
          <div role="status" className="text-xs text-slate-600">
            {emailMsg ?? (sale.emailed ? `Receipt emailed to ${sale.customerEmail}.` : 'The receipt email could not be sent. You can try again below.')}
          </div>
        )}
        {onEmail && sale.customerEmail && !cancelled && (
          <button
            type="button"
            disabled={emailing}
            onClick={() => void sendEmail()}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <Mail className="h-3.5 w-3.5" />
            <span>{emailing ? 'Sending…' : sale.emailed ? 'Email receipt again' : 'Email receipt'}</span>
          </button>
        )}
        <button type="button" onClick={onClose} className="w-full py-2 rounded-lg bg-[#124273] text-white text-sm font-medium hover:bg-[#0B2B4C]">
          Done
        </button>
      </div>
    </ModalShell>
  );
};
