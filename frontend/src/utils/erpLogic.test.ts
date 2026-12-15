import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyLeaveDecision,
  applyPosCheckout,
  authenticateErpUser,
  calculateLineTotals,
  canAccessModule,
  computeDashboardMetrics,
  computeInventoryStatus,
  inferRoleFromEmployee,
  recordInvoicePayment,
} from './erpLogic';
import { INITIAL_ERP_STATE } from '../data/seedData';

test('calculateLineTotals computes subtotal, clamped discount, 16% VAT, and grand total', () => {
  const result = calculateLineTotals(
    [
      { productId: 'p1', sku: 'GLN-RTR-01', name: 'MikroTik RB4011', quantity: 2, unitPrice: 25000 },
      { productId: 'p2', sku: 'GLN-SFP-10', name: '10G SFP+ Module', quantity: 1, unitPrice: 5000 },
    ],
    5000
  );
  assert.equal(result.subtotal, 55000);
  assert.equal(result.discount, 5000);
  assert.equal(result.taxableAmount, 50000);
  assert.equal(result.tax, 8000);
  assert.equal(result.total, 58000);
});

test('computeInventoryStatus classifies In Stock, Low Stock, and Out of Stock accurately', () => {
  assert.equal(computeInventoryStatus(24, 10), 'In Stock');
  assert.equal(computeInventoryStatus(10, 10), 'Low Stock');
  assert.equal(computeInventoryStatus(3, 10), 'Low Stock');
  assert.equal(computeInventoryStatus(0, 10), 'Out of Stock');
});

test('applyPosCheckout deducts inventory stock and creates M-Pesa receipt', () => {
  const firstProduct = INITIAL_ERP_STATE.products[0];
  const initialStock = firstProduct.stock;

  const res = applyPosCheckout(
    INITIAL_ERP_STATE.products,
    {
      items: [
        {
          productId: firstProduct.id,
          sku: firstProduct.sku,
          name: firstProduct.name,
          quantity: 2,
          unitPrice: firstProduct.unitPrice,
        },
      ],
      discount: 0,
      customerId: 'cust-1',
      customerName: 'Savannah Fiber ISP',
      customerPhone: '0712345678',
      paymentMethod: 'M-Pesa',
      sendSmsReceipt: true,
      cashier: 'Brian Otieno',
      timestamp: '2026-11-24 10:15',
    },
    INITIAL_ERP_STATE.posTransactions.length
  );

  assert.equal(res.ok, true);
  assert.ok(res.transaction);
  assert.ok(res.transaction.mpesaRef?.startsWith('SL'));
  assert.equal(res.transaction.smsSent, true);
  const updatedProd = res.products.find((p) => p.id === firstProduct.id);
  assert.equal(updatedProd?.stock, initialStock - 2);
});

test('applyPosCheckout rejects invalid M-Pesa phone number or excessive quantity', () => {
  const firstProduct = INITIAL_ERP_STATE.products[0];

  const badPhone = applyPosCheckout(
    INITIAL_ERP_STATE.products,
    {
      items: [
        {
          productId: firstProduct.id,
          sku: firstProduct.sku,
          name: firstProduct.name,
          quantity: 1,
          unitPrice: firstProduct.unitPrice,
        },
      ],
      discount: 0,
      customerId: 'cust-1',
      customerName: 'Test Client',
      customerPhone: '12345',
      paymentMethod: 'M-Pesa',
      sendSmsReceipt: true,
      cashier: 'Brian Otieno',
      timestamp: '2026-11-24 10:15',
    },
    0
  );
  assert.equal(badPhone.ok, false);

  const overStock = applyPosCheckout(
    INITIAL_ERP_STATE.products,
    {
      items: [
        {
          productId: firstProduct.id,
          sku: firstProduct.sku,
          name: firstProduct.name,
          quantity: firstProduct.stock + 50,
          unitPrice: firstProduct.unitPrice,
        },
      ],
      discount: 0,
      customerId: 'cust-1',
      customerName: 'Test Client',
      customerPhone: '0712345678',
      paymentMethod: 'Cash',
      sendSmsReceipt: false,
      cashier: 'Brian Otieno',
      timestamp: '2026-11-24 10:15',
    },
    0
  );
  assert.equal(overStock.ok, false);
});

test('applyLeaveDecision approves pending leave and deducts employee leave balance', () => {
  const pendingReq = INITIAL_ERP_STATE.leaveRequests.find((r) => r.status === 'Pending');
  assert.ok(pendingReq);
  const empBefore = INITIAL_ERP_STATE.employees.find((e) => e.id === pendingReq.employeeId);
  assert.ok(empBefore);

  const { requests, employees } = applyLeaveDecision(
    INITIAL_ERP_STATE.leaveRequests,
    INITIAL_ERP_STATE.employees,
    pendingReq.id,
    'Approved'
  );

  const updatedReq = requests.find((r) => r.id === pendingReq.id);
  const updatedEmp = employees.find((e) => e.id === pendingReq.employeeId);
  assert.equal(updatedReq?.status, 'Approved');
  assert.equal(updatedEmp?.leaveBalanceDays, empBefore.leaveBalanceDays - pendingReq.days);
});

test('recordInvoicePayment transitions Unpaid invoice to Paid when full balance is settled', () => {
  const unpaidInv = INITIAL_ERP_STATE.invoices.find((i) => i.status === 'Unpaid');
  assert.ok(unpaidInv);
  const remaining = unpaidInv.total - unpaidInv.paidAmount;

  const updated = recordInvoicePayment(INITIAL_ERP_STATE.invoices, unpaidInv.id, remaining);
  const settled = updated.find((i) => i.id === unpaidInv.id);
  assert.equal(settled?.status, 'Paid');
  assert.equal(settled?.paidAmount, unpaidInv.total);
});

test('computeDashboardMetrics aggregates live metrics accurately', () => {
  const metrics = computeDashboardMetrics(INITIAL_ERP_STATE);
  assert.equal(metrics.totalEmployees, INITIAL_ERP_STATE.employees.length);
  assert.ok(metrics.totalRevenue > 0);
  assert.ok(metrics.lowStockProductsCount >= 2);
});

test('canAccessModule enforces Proposal Section 4 role boundaries', () => {
  assert.equal(canAccessModule('Super Administrator', 'admin'), true);
  assert.equal(canAccessModule('HR Officer', 'hr'), true);
  assert.equal(canAccessModule('HR Officer', 'pos'), false);
  assert.equal(canAccessModule('Sales Representative', 'pos'), true);
  assert.equal(canAccessModule('Sales Representative', 'hr'), false);
  assert.equal(canAccessModule('Marketing Officer', 'marketing'), true);
});

test('authenticateErpUser validates email and password and resolves staff profile', () => {
  const invalidEmail = authenticateErpUser('bad-email', 'secret12', 'Management', INITIAL_ERP_STATE.employees);
  assert.equal(invalidEmail.ok, false);

  const shortPass = authenticateErpUser('admin@goldlinknetworks.co.ke', '123', 'Super Administrator', INITIAL_ERP_STATE.employees);
  assert.equal(shortPass.ok, false);

  const staffMatch = authenticateErpUser('g.wanjiku@goldlinknetworks.co.ke', 'pass1234', 'Finance Officer', INITIAL_ERP_STATE.employees);
  assert.equal(staffMatch.ok, true);
  assert.equal(staffMatch.user?.name, 'Grace Wanjiku');
  assert.equal(staffMatch.user?.department, 'Finance & Admin');
});

test('inferRoleFromEmployee maps job titles to RBAC roles', () => {
  const financeEmp = INITIAL_ERP_STATE.employees.find((e) => e.email.startsWith('g.wanjiku'));
  const salesEmp = INITIAL_ERP_STATE.employees.find((e) => e.email.startsWith('b.otieno'));
  assert.ok(financeEmp && salesEmp);
  assert.equal(inferRoleFromEmployee(financeEmp), 'Finance Officer');
  assert.equal(inferRoleFromEmployee(salesEmp), 'Sales Representative');
});
