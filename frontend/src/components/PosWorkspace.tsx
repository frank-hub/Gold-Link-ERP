import React, { useState } from 'react';
import { usePosData } from '../hooks/usePosData';
import { cancelInvoice, sendInvoiceEmail } from '../lib/invoicing';
import { canSell, canViewPos, createPosSale, type PosSale, type PosSaleInput } from '../lib/pos';
import type { AuthUser } from '../types/erp';
import { formatKes } from '../utils/erpLogic';
import { PosView } from './PosView';

interface PosWorkspaceProps {
  user: AuthUser;
}

/** Loads live stock, customers and sales, and turns till actions into API calls. PosView only draws. */
export const PosWorkspace: React.FC<PosWorkspaceProps> = ({ user }) => {
  const data = usePosData({ withCatalog: canSell(user.role) });
  const [notice, setNotice] = useState<string | null>(null);

  if (!canViewPos(user.role)) {
    return <div role="alert" className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">You do not have access to the POS.</div>;
  }

  // The till and its dialogs show the server's reason themselves, so these let errors through.
  const handleCheckout = async (input: PosSaleInput): Promise<PosSale> => {
    const sale = await createPosSale(input);
    await data.refresh(); // stock changed: the catalogue must show the new numbers
    setNotice(null);
    return sale;
  };

  const handleVoid = async (sale: PosSale, reason: string) => {
    await cancelInvoice(sale.id, reason);
    await data.refresh();
    setNotice(`Sale ${sale.number} voided and its stock returned. Refund ${formatKes(sale.total)} to the customer.`);
  };

  const handleEmail = async (sale: PosSale) => {
    await sendInvoiceEmail(sale.id);
    await data.refresh();
  };

  if (data.status === 'loading') {
    return <div role="status" className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">Loading the till…</div>;
  }

  if (data.status === 'error') {
    return (
      <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-[#B91C1C] space-y-3">
        <p>{data.error}</p>
        <button type="button" onClick={() => void data.reload()} className="px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C]">Try again</button>
      </div>
    );
  }

  return (
    <PosView
      user={user}
      products={data.products}
      customers={data.customers}
      sales={data.sales}
      range={data.range}
      onRangeChange={data.setRange}
      onCheckout={handleCheckout}
      onVoid={handleVoid}
      onEmailReceipt={handleEmail}
      notice={notice}
    />
  );
};
