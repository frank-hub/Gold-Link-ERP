import type {
  Employee,
  ErpState,
  Invoice,
  LeaveDecisionStatus,
  LeaveRequest,
  LineItem,
  ModuleId,
  PaymentMethod,
  PosTransaction,
  Product,
  StockMovement,
  UserRole,
} from '../types/erp';

export const VAT_RATE = 0.16;

export interface LineTotals {
  subtotal: number;
  discount: number;
  taxableAmount: number;
  tax: number;
  total: number;
}

export function formatKes(amount: number): string {
  return `KES ${Math.round(amount).toLocaleString('en-KE')}`;
}

export function calculateLineTotals(
  items: LineItem[],
  discountInput = 0,
  taxRate = VAT_RATE
): LineTotals {
  const subtotal = items.reduce(
    (sum, item) => sum + Math.max(0, item.quantity) * Math.max(0, item.unitPrice),
    0
  );
  const discount = Math.min(Math.max(0, discountInput), subtotal);
  const taxableAmount = Math.max(0, subtotal - discount);
  const tax = Math.round(taxableAmount * taxRate);
  const total = taxableAmount + tax;
  return { subtotal, discount, taxableAmount, tax, total };
}

export type StockLevelStatus = 'In Stock' | 'Low Stock' | 'Out of Stock';

export function computeInventoryStatus(stock: number, minStock: number): StockLevelStatus {
  if (stock <= 0) return 'Out of Stock';
  if (stock <= minStock) return 'Low Stock';
  return 'In Stock';
}

export interface CheckoutInput {
  items: LineItem[];
  discount: number;
  customerId: string;
  customerName: string;
  customerPhone: string;
  paymentMethod: PaymentMethod;
  mpesaRef?: string;
  sendSmsReceipt: boolean;
  cashier: string;
  timestamp: string;
}

export interface CheckoutResult {
  ok: boolean;
  error?: string;
  products: Product[];
  transaction?: PosTransaction;
  movements?: StockMovement[];
}

export function applyPosCheckout(
  products: Product[],
  input: CheckoutInput,
  existingTxCount: number
): CheckoutResult {
  if (input.items.length === 0) {
    return { ok: false, error: 'Add at least one product to checkout.', products };
  }

  for (const item of input.items) {
    if (item.quantity <= 0) {
      return { ok: false, error: `Quantity for ${item.name} must be at least 1.`, products };
    }
    const prod = products.find((p) => p.id === item.productId);
    if (!prod) {
      return { ok: false, error: `Product ${item.name} was not found in inventory.`, products };
    }
    if (prod.stock < item.quantity) {
      return {
        ok: false,
        error: `Insufficient stock for ${prod.name}. Available: ${prod.stock} ${prod.unit}.`,
        products,
      };
    }
  }

  if (input.paymentMethod === 'M-Pesa') {
    const cleanPhone = input.customerPhone.replace(/\s+/g, '');
    if (!/^(07|01|\+254)\d{8,9}$/.test(cleanPhone)) {
      return {
        ok: false,
        error: 'Enter a valid Kenyan M-Pesa phone number (e.g. 0712345678).',
        products,
      };
    }
  }

  const totals = calculateLineTotals(input.items, input.discount);
  const receiptNo = `POS-${String(2026001 + existingTxCount)}`;
  const mpesaCode =
    input.paymentMethod === 'M-Pesa'
      ? input.mpesaRef?.trim() || `SL${String(840210 + existingTxCount)}K`
      : null;

  const updatedProducts = products.map((product) => {
    const cartItem = input.items.find((i) => i.productId === product.id);
    if (!cartItem) return product;
    return {
      ...product,
      stock: product.stock - cartItem.quantity,
    };
  });

  const movements: StockMovement[] = input.items.map((item, idx) => ({
    id: `mov-${Date.now()}-${idx}`,
    productId: item.productId,
    productName: item.name,
    sku: item.sku,
    type: 'POS Sale',
    quantityChange: -item.quantity,
    reference: receiptNo,
    performedBy: input.cashier,
    timestamp: input.timestamp,
  }));

  const transaction: PosTransaction = {
    id: `pos-${Date.now()}`,
    receiptNo,
    customerId: input.customerId,
    customerName: input.customerName,
    customerPhone: input.customerPhone,
    items: input.items,
    subtotal: totals.subtotal,
    discount: totals.discount,
    tax: totals.tax,
    total: totals.total,
    paymentMethod: input.paymentMethod,
    mpesaRef: mpesaCode,
    smsSent: input.sendSmsReceipt,
    timestamp: input.timestamp,
    cashier: input.cashier,
  };

  return {
    ok: true,
    products: updatedProducts,
    transaction,
    movements,
  };
}

export function applyLeaveDecision(
  requests: LeaveRequest[],
  employees: Employee[],
  requestId: string,
  decision: Exclude<LeaveDecisionStatus, 'Pending'>
): { requests: LeaveRequest[]; employees: Employee[] } {
  const target = requests.find((r) => r.id === requestId);
  if (!target || target.status !== 'Pending') {
    return { requests, employees };
  }

  const updatedRequests = requests.map((r) =>
    r.id === requestId ? { ...r, status: decision } : r
  );

  const updatedEmployees =
    decision === 'Approved'
      ? employees.map((emp) =>
          emp.id === target.employeeId
            ? {
                ...emp,
                leaveBalanceDays: Math.max(0, emp.leaveBalanceDays - target.days),
              }
            : emp
        )
      : employees;

  return { requests: updatedRequests, employees: updatedEmployees };
}

export function recordInvoicePayment(
  invoices: Invoice[],
  invoiceId: string,
  amountPaid: number
): Invoice[] {
  return invoices.map((inv) => {
    if (inv.id !== invoiceId) return inv;
    const nextPaid = Math.min(inv.total, inv.paidAmount + Math.max(0, amountPaid));
    const isSettled = nextPaid >= inv.total;
    return {
      ...inv,
      paidAmount: nextPaid,
      status: isSettled ? 'Paid' : inv.status,
    };
  });
}

export interface DashboardMetrics {
  totalEmployees: number;
  checkedInCount: number;
  pendingLeavesCount: number;
  totalPosSales: number;
  totalInvoicedPaid: number;
  totalRevenue: number;
  outstandingInvoicesAmount: number;
  outstandingInvoicesCount: number;
  overdueInvoicesCount: number;
  totalStockUnits: number;
  lowStockProductsCount: number;
  activeLeadsCount: number;
  pipelineValue: number;
  activeCampaignsCount: number;
  totalCampaignReach: number;
}

export function computeDashboardMetrics(state: ErpState): DashboardMetrics {
  const totalEmployees = state.employees.length;
  const checkedInCount = state.employees.filter(
    (e) => e.attendanceStatus === 'Checked In'
  ).length;
  const pendingLeavesCount = state.leaveRequests.filter(
    (l) => l.status === 'Pending'
  ).length;

  const totalPosSales = state.posTransactions.reduce((sum, t) => sum + t.total, 0);
  const totalInvoicedPaid = state.invoices.reduce((sum, inv) => sum + inv.paidAmount, 0);
  const totalRevenue = totalPosSales + totalInvoicedPaid;

  const outstandingList = state.invoices.filter((inv) => inv.status !== 'Paid');
  const outstandingInvoicesAmount = outstandingList.reduce(
    (sum, inv) => sum + Math.max(0, inv.total - inv.paidAmount),
    0
  );
  const overdueInvoicesCount = state.invoices.filter(
    (inv) => inv.status === 'Overdue'
  ).length;

  const totalStockUnits = state.products.reduce((sum, p) => sum + p.stock, 0);
  const lowStockProductsCount = state.products.filter(
    (p) => p.stock <= p.minStock
  ).length;

  const activeLeads = state.leads.filter(
    (l) => l.stage !== 'Won' && l.stage !== 'Lost'
  );
  const pipelineValue = activeLeads.reduce((sum, l) => sum + l.estimatedValue, 0);

  const activeCampaignsCount = state.campaigns.filter(
    (c) => c.status === 'Active'
  ).length;
  const totalCampaignReach = state.campaigns.reduce(
    (sum, c) => sum + c.sentCount,
    0
  );

  return {
    totalEmployees,
    checkedInCount,
    pendingLeavesCount,
    totalPosSales,
    totalInvoicedPaid,
    totalRevenue,
    outstandingInvoicesAmount,
    outstandingInvoicesCount: outstandingList.length,
    overdueInvoicesCount,
    totalStockUnits,
    lowStockProductsCount,
    activeLeadsCount: activeLeads.length,
    pipelineValue,
    activeCampaignsCount,
    totalCampaignReach,
  };
}

const ROLE_MODULE_ACCESS: Record<UserRole, ModuleId[]> = {
  'Super Administrator': [
    'dashboard',
    'hr',
    'inventory',
    'pos',
    'invoicing',
    'crm',
    'marketing',
    'admin',
  ],
  Management: ['dashboard', 'hr', 'inventory', 'pos', 'invoicing', 'crm', 'marketing'],
  'HR Officer': ['dashboard', 'hr'],
  'Finance Officer': ['dashboard', 'invoicing', 'pos'],
  'Inventory Officer': ['dashboard', 'inventory'],
  'Sales Representative': ['dashboard', 'pos', 'crm', 'invoicing'],
  'Marketing Officer': ['dashboard', 'marketing', 'crm'],
};

export function canAccessModule(role: UserRole, moduleId: ModuleId): boolean {
  return ROLE_MODULE_ACCESS[role].includes(moduleId);
}

export function getAccessibleModules(role: UserRole): ModuleId[] {
  return ROLE_MODULE_ACCESS[role];
}

export function inferRoleFromEmployee(employee: Employee): UserRole {
  const title = employee.roleTitle.toLowerCase();
  if (title.includes('finance')) return 'Finance Officer';
  if (title.includes('hr')) return 'HR Officer';
  if (title.includes('inventory')) return 'Inventory Officer';
  if (title.includes('marketing')) return 'Marketing Officer';
  if (title.includes('sales') || title.includes('account')) return 'Sales Representative';
  return 'Management';
}

export interface LoginValidationResult {
  ok: boolean;
  error?: string;
  user?: {
    name: string;
    email: string;
    role: UserRole;
    department: string;
  };
}

export function authenticateErpUser(
  emailInput: string,
  passwordInput: string,
  selectedRole: UserRole,
  employees: Employee[]
): LoginValidationResult {
  const email = emailInput.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Enter a valid Goldlink work email address.' };
  }
  if (!passwordInput || passwordInput.length < 6) {
    return { ok: false, error: 'Password must be at least 6 characters.' };
  }

  const matchedEmployee = employees.find(
    (emp) => emp.email.trim().toLowerCase() === email
  );

  if (matchedEmployee) {
    return {
      ok: true,
      user: {
        name: matchedEmployee.name,
        email: matchedEmployee.email,
        role: selectedRole,
        department: matchedEmployee.department,
      },
    };
  }

  const localPart = email.split('@')[0] || 'Staff';
  const displayName = localPart
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');

  return {
    ok: true,
    user: {
      name: displayName || 'Goldlink Staff',
      email,
      role: selectedRole,
      department: 'Operations',
    },
  };
}
