/**
 * Invoicing module: API shapes, screen shapes and calls. The backend lives under /api/v1/invoicing/.
 * All money is calculated by the server; estimateTotals() below is only a live preview in the form.
 */
import type { UserRole } from '../types/erp';
import { api, listAll } from './api';

export const VAT_RATE = 0.16;

export const canWorkInvoices = (role: UserRole): boolean =>
  role === 'Super Administrator' || role === 'Finance Officer' || role === 'Sales Representative';

/** Sales reps must type their own staff number to sign off every payment. */
export const requiresSignoff = (role: UserRole): boolean => role === 'Sales Representative';

export type InvoiceStatusLabel = 'Draft' | 'Unpaid' | 'Partially Paid' | 'Paid' | 'Overdue' | 'Cancelled';

interface ApiItem {
  id: number;
  product: number;
  sku: string;
  name: string;
  quantity: number;
  unit_price: string;
  vat_exempt: boolean;
  line_total: string;
}

interface ApiPayment {
  id: number;
  amount: string;
  tendered: string | null;
  method: string;
  method_label: string;
  received_by_name: string;
  signed_off_by: string;
  note: string;
  received_at: string;
}

interface ApiInvoice {
  id: number;
  number: string;
  source: 'INVOICE' | 'POS';
  customer: number;
  customer_name: string;
  customer_email: string;
  created_by_name: string;
  status: InvoiceStatusLabel;
  stored_status: 'DRAFT' | 'SENT' | 'CANCELLED';
  issue_date: string | null;
  due_date: string;
  subtotal: string;
  discount: string;
  tax: string;
  total: string;
  paid_amount: string;
  balance: string;
  emailed: boolean;
  cancelled_reason: string;
  items: ApiItem[];
  payments: ApiPayment[];
  can_edit: boolean;
  can_issue: boolean;
  can_pay: boolean;
  can_cancel: boolean;
}

interface ApiCustomer {
  id: number;
  name: string;
  email: string;
  phone: string;
  address: string;
}

export interface InvLine {
  productId: number;
  sku: string;
  name: string;
  quantity: number;
  unitPrice: number;
  vatExempt: boolean;
}

export interface InvPayment {
  id: number;
  amount: number;
  /** Cash handed over at the till (POS only); change = tendered - amount. */
  tendered: number | null;
  methodLabel: string;
  receivedBy: string;
  signedOffBy: string;
  note: string;
  receivedAt: string;
}

export interface InvInvoice {
  id: number;
  number: string;
  source: 'INVOICE' | 'POS';
  customerId: number;
  customerName: string;
  customerEmail: string;
  createdBy: string;
  status: InvoiceStatusLabel;
  issueDate: string | null;
  dueDate: string;
  items: InvLine[];
  payments: InvPayment[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  paidAmount: number;
  balance: number;
  emailed: boolean;
  cancelledReason: string;
  canEdit: boolean;
  canPay: boolean;
  canCancel: boolean;
}

export interface InvCustomer {
  id: number;
  name: string;
  email: string;
  phone: string;
  address: string;
}

export function mapInvoice(i: ApiInvoice): InvInvoice {
  return {
    id: i.id,
    number: i.number,
    source: i.source,
    customerId: i.customer,
    customerName: i.customer_name,
    customerEmail: i.customer_email,
    createdBy: i.created_by_name,
    status: i.status,
    issueDate: i.issue_date,
    dueDate: i.due_date,
    items: i.items.map((x) => ({
      productId: x.product, sku: x.sku, name: x.name, quantity: x.quantity,
      unitPrice: Number(x.unit_price), vatExempt: x.vat_exempt,
    })),
    payments: i.payments.map((p) => ({
      id: p.id, amount: Number(p.amount), tendered: p.tendered == null ? null : Number(p.tendered), methodLabel: p.method_label, receivedBy: p.received_by_name,
      signedOffBy: p.signed_off_by, note: p.note, receivedAt: p.received_at,
    })),
    subtotal: Number(i.subtotal),
    discount: Number(i.discount),
    tax: Number(i.tax),
    total: Number(i.total),
    paidAmount: Number(i.paid_amount),
    balance: Number(i.balance),
    emailed: i.emailed,
    cancelledReason: i.cancelled_reason,
    canEdit: i.can_edit,
    canPay: i.can_pay,
    canCancel: i.can_cancel,
  };
}

/** Live preview for the invoice form. The server's figures replace this the moment the invoice is saved. */
export function estimateTotals(lines: Pick<InvLine, 'unitPrice' | 'quantity' | 'vatExempt'>[], discount: number) {
  const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  const disc = Math.min(Math.max(discount || 0, 0), subtotal);
  const taxable = lines.filter((l) => !l.vatExempt).reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  const taxableAfter = subtotal ? (taxable * (subtotal - disc)) / subtotal : 0;
  const tax = Math.round(taxableAfter * VAT_RATE * 100) / 100;
  return { subtotal, discount: disc, tax, total: subtotal - disc + tax };
}

// ------------------------------------------------------------------------------ calls
export const fetchInvoices = async (): Promise<InvInvoice[]> => (await listAll<ApiInvoice>('invoicing/invoices/')).map(mapInvoice);

export const fetchCustomers = async (): Promise<InvCustomer[]> => listAll<ApiCustomer>('invoicing/customers/');

export interface SaveInvoiceInput {
  customerId: number;
  dueDate: string;
  discount: number;
  items: { productId: number; quantity: number }[];
  /** true = issue straight away (stock leaves), false = keep as a draft */
  issue: boolean;
  sendEmail: boolean;
}

const invoiceBody = (i: SaveInvoiceInput) => ({
  customer: i.customerId,
  due_date: i.dueDate,
  discount: i.discount,
  items: i.items.map((x) => ({ product: x.productId, quantity: x.quantity })),
  issue: i.issue,
  send_email: i.sendEmail,
});

export const createInvoice = async (input: SaveInvoiceInput): Promise<InvInvoice> =>
  mapInvoice(await api.post<ApiInvoice>('invoicing/invoices/', invoiceBody(input)));

export const updateDraftInvoice = async (id: number, input: SaveInvoiceInput): Promise<InvInvoice> =>
  mapInvoice(await api.patch<ApiInvoice>(`invoicing/invoices/${id}/`, invoiceBody(input)));

export const deleteDraftInvoice = (id: number) => api.delete(`invoicing/invoices/${id}/`);

export const issueInvoice = async (id: number, sendEmail: boolean): Promise<InvInvoice> =>
  mapInvoice(await api.post<ApiInvoice>(`invoicing/invoices/${id}/issue/`, { send_email: sendEmail }));

export interface PaymentInput {
  amount: number;
  signoffStaffId: string;
  note: string;
}

export const recordPayment = (id: number, input: PaymentInput) =>
  api.post(`invoicing/invoices/${id}/payments/`, {
    amount: input.amount, method: 'CASH', signoff_staff_id: input.signoffStaffId.trim(), note: input.note,
  });

export const cancelInvoice = async (id: number, reason: string): Promise<InvInvoice> =>
  mapInvoice(await api.post<ApiInvoice>(`invoicing/invoices/${id}/cancel/`, { reason }));

export const sendInvoiceEmail = async (id: number): Promise<InvInvoice> =>
  mapInvoice(await api.post<ApiInvoice>(`invoicing/invoices/${id}/send-email/`, {}));
