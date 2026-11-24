import { useEffect, useState } from 'react';
import { Menu, ShoppingCart, RotateCcw } from 'lucide-react';
import type {
  Customer,
  Employee,
  ErpState,
  LeadStage,
  LeaveDecisionStatus,
  LineItem,
  MarketingCampaign,
  ModuleId,
  PaymentMethod,
  Product,
  SalesLead,
  UserRole,
} from './types/erp';
import { INITIAL_ERP_STATE } from './data/seedData';
import {
  applyLeaveDecision,
  applyPosCheckout,
  calculateLineTotals,
  canAccessModule,
  computeDashboardMetrics,
  recordInvoicePayment,
} from './utils/erpLogic';
import { Sidebar } from './components/Sidebar';
import { DashboardView } from './components/DashboardView';
import { PosView } from './components/PosView';
import { InventoryView } from './components/InventoryView';
import { InvoicingView } from './components/InvoicingView';
import { HrView } from './components/HrView';
import { CrmView } from './components/CrmView';
import { MarketingView } from './components/MarketingView';
import { AdminView } from './components/AdminView';

const STORAGE_KEY = 'goldlink_erp_state_v1';

const MODULE_META: Record<ModuleId, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Management Overview',
    subtitle: 'Centralised equipment sales, workforce, inventory, and receivables performance',
  },
  pos: {
    title: 'Point of Sale',
    subtitle: 'Equipment checkout, Safaricom M-Pesa processing, and instant inventory deduction',
  },
  invoicing: {
    title: 'Invoicing & Payments',
    subtitle: 'B2B & retail invoicing, PDF billing, email delivery, and collections tracking',
  },
  inventory: {
    title: 'Inventory Control',
    subtitle: 'Fiber & networking hardware stock levels, receiving, and reorder alerts',
  },
  hr: {
    title: 'HR & Attendance',
    subtitle: 'Staff directory, daily check-in/out tracking, and leave approval workflow',
  },
  crm: {
    title: 'CRM & Sales Leads',
    subtitle: 'Business and individual customer profiles, interaction history, and opportunity pipeline',
  },
  marketing: {
    title: 'Marketing Campaigns',
    subtitle: 'Audience segmentation and SMS / Email / M-Pesa promotional outreach',
  },
  admin: {
    title: 'Roles & Integrations',
    subtitle: 'Role-based access permissions and external service integrations',
  },
};

function loadInitialState(): ErpState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_ERP_STATE;
    const parsed = JSON.parse(raw) as ErpState;
    if (parsed && Array.isArray(parsed.products) && Array.isArray(parsed.employees)) {
      return parsed;
    }
    return INITIAL_ERP_STATE;
  } catch {
    return INITIAL_ERP_STATE;
  }
}

export default function App() {
  const [erpState, setErpState] = useState<ErpState>(loadInitialState);
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [activeRole, setActiveRole] = useState<UserRole>('Super Administrator');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(erpState));
    } catch {
      // Ignore storage quota errors in restricted frames
    }
  }, [erpState]);

  const handleRoleChange = (nextRole: UserRole) => {
    setActiveRole(nextRole);
    if (!canAccessModule(nextRole, activeModule)) {
      setActiveModule('dashboard');
    }
  };

  const handleResetDemoData = () => {
    setErpState(INITIAL_ERP_STATE);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  };

  const handlePosCheckout = (input: {
    items: LineItem[];
    discount: number;
    customerId: string;
    customerName: string;
    customerPhone: string;
    paymentMethod: PaymentMethod;
    sendSmsReceipt: boolean;
  }) => {
    const nowStr = new Date().toISOString().slice(0, 16).replace('T', ' ');
    const result = applyPosCheckout(
      erpState.products,
      {
        ...input,
        cashier: activeRole === 'Sales Representative' ? 'Brian Otieno' : activeRole,
        timestamp: nowStr,
      },
      erpState.posTransactions.length
    );

    if (!result.ok || !result.transaction) {
      return { ok: false, error: result.error };
    }

    const tx = result.transaction;
    setErpState((prev) => ({
      ...prev,
      products: result.products,
      posTransactions: [tx, ...prev.posTransactions],
      stockMovements: [...(result.movements ?? []), ...prev.stockMovements],
      customers: prev.customers.map((c) =>
        c.id === input.customerId
          ? {
              ...c,
              totalSpent: c.totalSpent + tx.total,
              ordersCount: c.ordersCount + 1,
              lastInteraction: nowStr.slice(0, 10),
            }
          : c
      ),
    }));

    return { ok: true, transaction: tx };
  };

  const handleAddProduct = (prod: Omit<Product, 'id'>) => {
    const newProd: Product = {
      ...prod,
      id: `prod-${Date.now()}`,
    };
    setErpState((prev) => ({
      ...prev,
      products: [newProd, ...prev.products],
    }));
  };

  const handleAdjustStock = (
    productId: string,
    delta: number,
    type: 'Stock-In' | 'Adjustment',
    reference: string
  ) => {
    const nowStr = new Date().toISOString().slice(0, 16).replace('T', ' ');
    setErpState((prev) => {
      const target = prev.products.find((p) => p.id === productId);
      if (!target) return prev;
      return {
        ...prev,
        products: prev.products.map((p) =>
          p.id === productId ? { ...p, stock: Math.max(0, p.stock + delta) } : p
        ),
        stockMovements: [
          {
            id: `mov-${Date.now()}`,
            productId: target.id,
            productName: target.name,
            sku: target.sku,
            type,
            quantityChange: delta,
            reference,
            performedBy: activeRole,
            timestamp: nowStr,
          },
          ...prev.stockMovements,
        ],
      };
    });
  };

  const handleCreateInvoice = (input: {
    customerId: string;
    items: LineItem[];
    discount: number;
    dueDate: string;
    sendEmail: boolean;
  }) => {
    const customer = erpState.customers.find((c) => c.id === input.customerId);
    if (!customer) return;
    const totals = calculateLineTotals(input.items, input.discount);
    const nextNum = `INV-2026-${115 + erpState.invoices.length}`;
    const today = new Date().toISOString().slice(0, 10);

    setErpState((prev) => ({
      ...prev,
      invoices: [
        {
          id: `inv-${Date.now()}`,
          invoiceNumber: nextNum,
          customerId: customer.id,
          customerName: customer.name,
          customerEmail: customer.email,
          issueDate: today,
          dueDate: input.dueDate,
          items: input.items,
          subtotal: totals.subtotal,
          discount: totals.discount,
          tax: totals.tax,
          total: totals.total,
          paidAmount: 0,
          status: 'Unpaid',
          emailSent: input.sendEmail,
        },
        ...prev.invoices,
      ],
    }));
  };

  const handleRecordInvoicePayment = (invoiceId: string, amount: number) => {
    setErpState((prev) => ({
      ...prev,
      invoices: recordInvoicePayment(prev.invoices, invoiceId, amount),
    }));
  };

  const handleSendInvoiceEmail = (invoiceId: string) => {
    setErpState((prev) => ({
      ...prev,
      invoices: prev.invoices.map((inv) =>
        inv.id === invoiceId ? { ...inv, emailSent: true } : inv
      ),
    }));
  };

  const handleToggleAttendance = (employeeId: string) => {
    const timeStr = new Date().toTimeString().slice(0, 5);
    setErpState((prev) => ({
      ...prev,
      employees: prev.employees.map((emp) => {
        if (emp.id !== employeeId || emp.attendanceStatus === 'On Leave') return emp;
        const nextStatus =
          emp.attendanceStatus === 'Checked In' ? 'Checked Out' : 'Checked In';
        return {
          ...emp,
          attendanceStatus: nextStatus,
          checkInTime: nextStatus === 'Checked In' ? timeStr : emp.checkInTime,
        };
      }),
    }));
  };

  const handleAddEmployee = (
    emp: Omit<Employee, 'id' | 'attendanceStatus' | 'checkInTime'>
  ) => {
    setErpState((prev) => ({
      ...prev,
      employees: [
        ...prev.employees,
        {
          ...emp,
          id: `emp-${Date.now()}`,
          attendanceStatus: 'Checked In',
          checkInTime: new Date().toTimeString().slice(0, 5),
        },
      ],
    }));
  };

  const handleLeaveDecision = (
    requestId: string,
    decision: Exclude<LeaveDecisionStatus, 'Pending'>
  ) => {
    setErpState((prev) => {
      const updated = applyLeaveDecision(
        prev.leaveRequests,
        prev.employees,
        requestId,
        decision
      );
      return {
        ...prev,
        leaveRequests: updated.requests,
        employees: updated.employees,
      };
    });
  };

  const handleSubmitLeave = (req: {
    employeeId: string;
    leaveType: 'Annual' | 'Sick' | 'Compassionate';
    startDate: string;
    endDate: string;
    days: number;
    reason: string;
  }) => {
    const emp = erpState.employees.find((e) => e.id === req.employeeId);
    if (!emp) return;
    setErpState((prev) => ({
      ...prev,
      leaveRequests: [
        {
          id: `lv-${Date.now()}`,
          employeeId: emp.id,
          employeeName: emp.name,
          department: emp.department,
          leaveType: req.leaveType,
          startDate: req.startDate,
          endDate: req.endDate,
          days: req.days,
          reason: req.reason,
          status: 'Pending',
        },
        ...prev.leaveRequests,
      ],
    }));
  };

  const handleAddCustomer = (
    c: Omit<Customer, 'id' | 'totalSpent' | 'ordersCount' | 'lastInteraction'>
  ) => {
    setErpState((prev) => ({
      ...prev,
      customers: [
        {
          ...c,
          id: `cust-${Date.now()}`,
          totalSpent: 0,
          ordersCount: 0,
          lastInteraction: new Date().toISOString().slice(0, 10),
        },
        ...prev.customers,
      ],
    }));
  };

  const handleAddLead = (l: Omit<SalesLead, 'id' | 'updatedAt'>) => {
    setErpState((prev) => ({
      ...prev,
      leads: [
        {
          ...l,
          id: `lead-${Date.now()}`,
          updatedAt: new Date().toISOString().slice(0, 10),
        },
        ...prev.leads,
      ],
    }));
  };

  const handleUpdateLeadStage = (leadId: string, stage: LeadStage) => {
    setErpState((prev) => ({
      ...prev,
      leads: prev.leads.map((l) =>
        l.id === leadId
          ? { ...l, stage, updatedAt: new Date().toISOString().slice(0, 10) }
          : l
      ),
    }));
  };

  const handleCreateCampaign = (
    cmp: Omit<MarketingCampaign, 'id' | 'conversionCount' | 'sentCount' | 'launchDate'>
  ) => {
    setErpState((prev) => ({
      ...prev,
      campaigns: [
        {
          ...cmp,
          id: `cmp-${Date.now()}`,
          sentCount: cmp.audienceCount,
          conversionCount: 0,
          launchDate: new Date().toISOString().slice(0, 10),
        },
        ...prev.campaigns,
      ],
    }));
  };

  const metrics = computeDashboardMetrics(erpState);
  const currentMeta = MODULE_META[activeModule];

  return (
    <div className="min-h-screen flex bg-[#F5F7FA] text-[#0F233A]">
      <Sidebar
        activeModule={activeModule}
        activeRole={activeRole}
        onSelectModule={setActiveModule}
        onChangeRole={handleRoleChange}
        lowStockCount={metrics.lowStockProductsCount}
        pendingLeavesCount={metrics.pendingLeavesCount}
        overdueInvoicesCount={metrics.overdueInvoicesCount}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-8 py-3.5 no-print">
          <div className="max-w-[1400px] mx-auto flex items-center justify-between gap-6">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden rounded-lg p-2 border border-slate-200 text-slate-700 hover:bg-slate-50 shrink-0"
              >
                <Menu className="h-5 w-5" />
              </button>

              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-slate-500 whitespace-nowrap">
                  <span className="font-medium text-[#124273]">Goldlink ERP</span>
                  <span aria-hidden="true">/</span>
                  <span className="truncate">{currentMeta.title}</span>
                </div>
                <h1 className="text-base sm:text-xl font-display font-bold text-[#0F233A] truncate">
                  {currentMeta.title}
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <span className="hidden md:inline text-xs text-slate-500 whitespace-nowrap">
                Role: <strong className="text-[#0F233A]">{activeRole}</strong>
              </span>

              {activeModule !== 'pos' && canAccessModule(activeRole, 'pos') ? (
                <button
                  type="button"
                  onClick={() => setActiveModule('pos')}
                  className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-lg bg-[#D19A1B] hover:bg-[#B88412] text-[#0F233A] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <ShoppingCart className="h-3.5 w-3.5" />
                  <span className="sm:hidden">POS</span>
                  <span className="hidden sm:inline">New POS Sale</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleResetDemoData}
                  title="Restore sample seed records"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset Sample Data</span>
                </button>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-8 py-6">
          <div className="max-w-[1400px] mx-auto space-y-5">
            <p className="text-sm text-slate-600">{currentMeta.subtitle}</p>

            {activeModule === 'dashboard' && (
              <DashboardView
                state={erpState}
                activeRole={activeRole}
                onNavigate={setActiveModule}
              />
            )}

            {activeModule === 'pos' && (
              <PosView
                products={erpState.products}
                customers={erpState.customers}
                transactions={erpState.posTransactions}
                onCheckout={handlePosCheckout}
              />
            )}

            {activeModule === 'inventory' && (
              <InventoryView
                products={erpState.products}
                movements={erpState.stockMovements}
                onAddProduct={handleAddProduct}
                onAdjustStock={handleAdjustStock}
              />
            )}

            {activeModule === 'invoicing' && (
              <InvoicingView
                invoices={erpState.invoices}
                customers={erpState.customers}
                products={erpState.products}
                onCreateInvoice={handleCreateInvoice}
                onRecordPayment={handleRecordInvoicePayment}
                onSendEmail={handleSendInvoiceEmail}
              />
            )}

            {activeModule === 'hr' && (
              <HrView
                employees={erpState.employees}
                leaveRequests={erpState.leaveRequests}
                onToggleAttendance={handleToggleAttendance}
                onAddEmployee={handleAddEmployee}
                onLeaveDecision={handleLeaveDecision}
                onSubmitLeave={handleSubmitLeave}
              />
            )}

            {activeModule === 'crm' && (
              <CrmView
                customers={erpState.customers}
                leads={erpState.leads}
                onAddCustomer={handleAddCustomer}
                onAddLead={handleAddLead}
                onUpdateLeadStage={handleUpdateLeadStage}
              />
            )}

            {activeModule === 'marketing' && (
              <MarketingView
                campaigns={erpState.campaigns}
                onCreateCampaign={handleCreateCampaign}
              />
            )}

            {activeModule === 'admin' && (
              <AdminView activeRole={activeRole} onSelectRole={handleRoleChange} />
            )}
          </div>
        </main>

        <footer className="border-t border-slate-200 bg-white px-4 sm:px-8 py-3 text-xs text-slate-500 no-print">
          <div className="max-w-[1400px] mx-auto flex flex-wrap items-center justify-between gap-2">
            <span>Gold Link Networks · Goldlink Fiber Solutions ERP</span>
            <span>Prepared by Signal Sphere LTD</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
