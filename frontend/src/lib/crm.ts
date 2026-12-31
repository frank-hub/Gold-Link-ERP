/**
 * CRM: customers and sales leads. The backend lives under /api/v1/crm/.
 * Lifetime spend, order count and last interaction are worked out on the server from real invoices and till sales.
 */
import type { UserRole } from '../types/erp';
import { api, listAll } from './api';

/** Sales reps and admins change CRM records; Management, Finance and Marketing can only look. */
export const canManageCrm = (role: UserRole): boolean => role === 'Super Administrator' || role === 'Sales Representative';
/** Whoever takes the "please stop texting me" call: Sales, Marketing and Admin. */
export const canMarkSmsOptOut = (role: UserRole): boolean => canManageCrm(role) || role === 'Marketing Officer';
export const canViewLeads = (role: UserRole): boolean => canManageCrm(role) || role === 'Management';

export type CustomerType = 'Business' | 'Individual';
export type LeadStage = 'New' | 'Qualified' | 'Proposal' | 'Won' | 'Lost';
export const LEAD_STAGES: LeadStage[] = ['New', 'Qualified', 'Proposal', 'Won', 'Lost'];

interface ApiCustomer {
  id: number;
  name: string;
  customer_type: CustomerType;
  contact_person: string;
  email: string;
  phone: string;
  location: string;
  notes: string;
  is_active: boolean;
  orders_count: number;
  total_spent: string;
  last_interaction: string;
  unsubscribed: boolean;
  sms_opted_out: boolean;
}

interface ApiLead {
  id: number;
  title: string;
  prospect_name: string;
  contact_phone: string;
  contact_email: string;
  estimated_value: string;
  stage: LeadStage;
  owner: number;
  owner_name: string;
  customer: number | null;
  customer_name: string | null;
  updated_on: string;
  can_edit: boolean;
  can_convert: boolean;
}

export interface CrmCustomer {
  id: number;
  name: string;
  type: CustomerType;
  contactPerson: string;
  email: string;
  phone: string;
  location: string;
  notes: string;
  isActive: boolean;
  ordersCount: number;
  totalSpent: number;
  lastInteraction: string;
  unsubscribed: boolean;
  smsOptedOut: boolean;
}

export interface CrmLead {
  id: number;
  title: string;
  prospectName: string;
  contactPhone: string;
  contactEmail: string;
  estimatedValue: number;
  stage: LeadStage;
  ownerId: number;
  ownerName: string;
  customerId: number | null;
  customerName: string | null;
  updatedOn: string;
  canEdit: boolean;
  canConvert: boolean;
}

export const mapCustomer = (c: ApiCustomer): CrmCustomer => ({
  id: c.id, name: c.name, type: c.customer_type, contactPerson: c.contact_person || c.name, email: c.email, phone: c.phone,
  location: c.location, notes: c.notes, isActive: c.is_active, ordersCount: c.orders_count, totalSpent: Number(c.total_spent),
  lastInteraction: c.last_interaction, unsubscribed: c.unsubscribed, smsOptedOut: c.sms_opted_out,
});

export const mapLead = (l: ApiLead): CrmLead => ({
  id: l.id, title: l.title, prospectName: l.prospect_name, contactPhone: l.contact_phone, contactEmail: l.contact_email,
  estimatedValue: Number(l.estimated_value), stage: l.stage, ownerId: l.owner, ownerName: l.owner_name, customerId: l.customer,
  customerName: l.customer_name, updatedOn: l.updated_on, canEdit: l.can_edit, canConvert: l.can_convert,
});

export interface CustomerInput {
  name: string;
  type: CustomerType;
  contactPerson: string;
  email: string;
  phone: string;
  location: string;
  notes: string;
}

export interface LeadInput {
  title: string;
  prospectName: string;
  contactPhone: string;
  contactEmail: string;
  estimatedValue: number;
  stage: LeadStage;
  /** null = not linked to a saved customer */
  customerId: number | null;
}

const customerBody = (i: CustomerInput) => ({
  name: i.name.trim(), customer_type: i.type, contact_person: i.contactPerson.trim(), email: i.email.trim(),
  phone: i.phone.trim(), location: i.location.trim(), notes: i.notes.trim(),
});

const leadBody = (i: LeadInput) => ({
  title: i.title.trim(), prospect_name: i.prospectName.trim(), contact_phone: i.contactPhone.trim(),
  contact_email: i.contactEmail.trim(), estimated_value: i.estimatedValue, stage: i.stage, customer: i.customerId,
});

export const fetchCrmCustomers = async (): Promise<CrmCustomer[]> => (await listAll<ApiCustomer>('crm/customers/')).map(mapCustomer);
export const createCrmCustomer = async (i: CustomerInput) => mapCustomer(await api.post<ApiCustomer>('crm/customers/', customerBody(i)));
export const updateCrmCustomer = async (id: number, i: CustomerInput) =>
  mapCustomer(await api.patch<ApiCustomer>(`crm/customers/${id}/`, customerBody(i)));
export const setCustomerActive = async (id: number, active: boolean) =>
  mapCustomer(await api.post<ApiCustomer>(`crm/customers/${id}/${active ? 'reactivate' : 'deactivate'}/`));

export const setSmsOptOut = async (id: number, optedOut: boolean) =>
  mapCustomer(await api.post<ApiCustomer>(`crm/customers/${id}/${optedOut ? 'sms-opt-out' : 'sms-opt-in'}/`));

export const fetchLeads = async (): Promise<CrmLead[]> => (await listAll<ApiLead>('crm/leads/')).map(mapLead);
export const createLead = async (i: LeadInput) => mapLead(await api.post<ApiLead>('crm/leads/', leadBody(i)));
export const updateLead = async (id: number, i: LeadInput) => mapLead(await api.patch<ApiLead>(`crm/leads/${id}/`, leadBody(i)));
export const setLeadStage = async (id: number, stage: LeadStage) => mapLead(await api.patch<ApiLead>(`crm/leads/${id}/`, { stage }));
export const convertLead = async (id: number, type: CustomerType) =>
  mapLead(await api.post<ApiLead>(`crm/leads/${id}/convert/`, { customer_type: type }));
