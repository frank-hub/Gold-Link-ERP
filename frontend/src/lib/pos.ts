/**
 * Point of sale: a till sale is a normal invoice that is issued and paid in one step.
 * The server prices the lines, adds VAT, takes the stock and records the cash; estimateTotals()
 * (from ./invoicing) is only the live preview on the till screen.
 */
import type { UserRole } from '../types/erp';
import { api } from './api';
import { canWorkInvoices, mapInvoice, requiresSignoff, type InvInvoice } from './invoicing';

/** Sales Representative, Finance Officer and Admin ring up sales; Management can only read the history. */
export const canSell = (role: UserRole): boolean => canWorkInvoices(role);
export const canViewPos = (role: UserRole): boolean => canWorkInvoices(role) || role === 'Management';
export { requiresSignoff };

export type PosRange = 'today' | 'all';
export type PosSale = InvInvoice;

export interface PosSaleInput {
  items: { productId: number; quantity: number }[];
  discount: number;
  /** null = walk-in customer */
  customerId: number | null;
  /** null = exact cash */
  amountTendered: number | null;
  signoffStaffId: string;
  sendEmail: boolean;
}

export const fetchPosSales = async (range: PosRange): Promise<PosSale[]> => {
  const rows = await api.get<Parameters<typeof mapInvoice>[0][]>('invoicing/pos/sales/', range === 'all' ? { date: 'all' } : undefined);
  return rows.map(mapInvoice);
};

export const createPosSale = async (input: PosSaleInput): Promise<PosSale> =>
  mapInvoice(
    await api.post<Parameters<typeof mapInvoice>[0]>('invoicing/pos/sales/', {
      items: input.items.map((i) => ({ product: i.productId, quantity: i.quantity })),
      discount: input.discount,
      customer: input.customerId,
      amount_tendered: input.amountTendered,
      signoff_staff_id: input.signoffStaffId.trim(),
      send_email: input.sendEmail,
    })
  );

/** Cash change for a sale (0 when the customer paid exactly). */
export const changeDue = (sale: PosSale): number => {
  const paid = sale.payments[0];
  return paid && paid.tendered != null ? Math.max(0, Math.round((paid.tendered - paid.amount) * 100) / 100) : 0;
};
