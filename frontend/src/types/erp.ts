export type ModuleId =
  | 'dashboard'
  | 'hr'
  | 'inventory'
  | 'pos'
  | 'invoicing'
  | 'crm'
  | 'marketing'
  | 'admin';

export type UserRole =
  | 'Super Administrator'
  | 'Management'
  | 'HR Officer'
  | 'Finance Officer'
  | 'Inventory Officer'
  | 'Sales Representative'
  | 'Marketing Officer';

export interface AuthUser {
  id?: number;
  name: string;
  email: string;
  role: UserRole;
  department: string;
  employeeId?: number | null;
  staffId?: string | null;
}

export type AttendanceStatus = 'Checked In' | 'Checked Out' | 'Absent' | 'On Leave';

export interface Employee {
  id: string;
  code: string;
  name: string;
  email: string;
  phone: string;
  department: 'Sales & Commercial' | 'Warehouse & Logistics' | 'Finance & Admin' | 'Human Resources' | 'Marketing';
  roleTitle: string;
  attendanceStatus: AttendanceStatus;
  checkInTime: string | null;
  leaveBalanceDays: number;
  joinDate: string;
}

export type LeaveDecisionStatus = 'Pending' | 'Approved' | 'Rejected';

export interface LeaveRequest {
  id: string;
  employeeId: string;
  employeeName: string;
  department: string;
  leaveType: 'Annual' | 'Sick' | 'Compassionate';
  startDate: string;
  endDate: string;
  days: number;
  reason: string;
  status: LeaveDecisionStatus;
}

export type ProductCategory =
  | 'Routers & Gateways'
  | 'ONT / ONU Devices'
  | 'Optical Transceivers'
  | 'Fiber Cabling & Patch'
  | 'Splicing & Test Tools'
  | 'Switches & OLT';

export interface Product {
  id: string;
  sku: string;
  name: string;
  category: ProductCategory;
  description: string;
  unitPrice: number;
  stock: number;
  minStock: number;
  unit: string;
}

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  type: 'Stock-In' | 'POS Sale' | 'Invoice' | 'Adjustment';
  quantityChange: number;
  reference: string;
  performedBy: string;
  timestamp: string;
}

export interface LineItem {
  productId: string;
  sku: string;
  name: string;
  quantity: number;
  unitPrice: number;
}

export type PaymentMethod = 'M-Pesa' | 'Bank Transfer' | 'Cash';

export interface PosTransaction {
  id: string;
  receiptNo: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  items: LineItem[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  paymentMethod: PaymentMethod;
  mpesaRef: string | null;
  smsSent: boolean;
  timestamp: string;
  cashier: string;
}

export type InvoiceStatus = 'Paid' | 'Unpaid' | 'Overdue';

export interface Invoice {
  id: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  issueDate: string;
  dueDate: string;
  items: LineItem[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  paidAmount: number;
  status: InvoiceStatus;
  emailSent: boolean;
}

export type LeadStage = 'New' | 'Qualified' | 'Proposal' | 'Won' | 'Lost';

export interface Customer {
  id: string;
  name: string;
  type: 'Business' | 'Individual';
  contactPerson: string;
  email: string;
  phone: string;
  location: string;
  totalSpent: number;
  ordersCount: number;
  lastInteraction: string;
  notes: string;
}

export interface SalesLead {
  id: string;
  title: string;
  customerName: string;
  contactPhone: string;
  estimatedValue: number;
  stage: LeadStage;
  owner: string;
  updatedAt: string;
}

export interface MarketingCampaign {
  id: string;
  name: string;
  channel: 'SMS Gateway' | 'Email Service' | 'M-Pesa Promo';
  segment: 'All Customers' | 'Business Accounts' | 'Individual Buyers' | 'Open Leads';
  audienceCount: number;
  sentCount: number;
  conversionCount: number;
  status: 'Active' | 'Completed' | 'Scheduled';
  launchDate: string;
  messagePreview: string;
}

export interface ErpState {
  employees: Employee[];
  leaveRequests: LeaveRequest[];
  products: Product[];
  stockMovements: StockMovement[];
  posTransactions: PosTransaction[];
  invoices: Invoice[];
  customers: Customer[];
  leads: SalesLead[];
  campaigns: MarketingCampaign[];
}
