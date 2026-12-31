import React, { useState } from 'react';
import { Plus, Search } from 'lucide-react';
import type { AuthUser } from '../types/erp';
import { errorMessages } from '../lib/api';
import {
  LEAD_STAGES, canManageCrm, canMarkSmsOptOut, canViewLeads,
  type CrmCustomer, type CrmLead, type CustomerInput, type CustomerType, type LeadInput, type LeadStage,
} from '../lib/crm';
import { formatKes } from '../utils/erpLogic';
import { ModalShell } from './ModalShell';
import { StatusTag } from './StatusTag';

interface CrmViewProps {
  user: AuthUser;
  customers: CrmCustomer[];
  leads: CrmLead[];
  notice?: string | null;
  /** All of these throw with the server's reason when it refuses; the dialogs show it. */
  onSaveCustomer: (id: number | null, input: CustomerInput) => Promise<void>;
  onSetCustomerActive: (customer: CrmCustomer, active: boolean) => Promise<void>;
  onSetSmsOptOut: (customer: CrmCustomer, optedOut: boolean) => Promise<void>;
  onSaveLead: (id: number | null, input: LeadInput) => Promise<void>;
  onChangeStage: (lead: CrmLead, stage: LeadStage) => Promise<void>;
  onConvertLead: (lead: CrmLead, type: CustomerType) => Promise<void>;
}

const EMPTY_CUSTOMER: CustomerInput = { name: '', type: 'Business', contactPerson: '', email: '', phone: '', location: '', notes: '' };
const EMPTY_LEAD: LeadInput = { title: '', prospectName: '', contactPhone: '', contactEmail: '', estimatedValue: 0, stage: 'New', customerId: null };

const inputClass = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#124273] focus:outline-none';
const labelClass = 'block text-xs font-medium text-slate-700 mb-1';

export const CrmView: React.FC<CrmViewProps> = ({
  user, customers, leads, notice, onSaveCustomer, onSetCustomerActive, onSetSmsOptOut, onSaveLead, onChangeStage, onConvertLead,
}) => {
  const manage = canManageCrm(user.role);
  const markSms = canMarkSmsOptOut(user.role);
  const showLeads = canViewLeads(user.role);
  const [activeTab, setActiveTab] = useState<'customers' | 'leads'>('customers');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'All' | CustomerType>('All');
  const [showInactive, setShowInactive] = useState(false);
  const [rowError, setRowError] = useState<string | null>(null);

  const [custForm, setCustForm] = useState<{ id: number | null; input: CustomerInput } | null>(null);
  const [leadForm, setLeadForm] = useState<{ id: number | null; input: LeadInput; value: string } | null>(null);
  const [converting, setConverting] = useState<{ lead: CrmLead; type: CustomerType } | null>(null);
  const [dialogError, setDialogError] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const q = search.trim().toLowerCase();
  const filteredCustomers = customers.filter((c) => {
    const matchesQ = !q || c.name.toLowerCase().includes(q) || c.contactPerson.toLowerCase().includes(q) || c.location.toLowerCase().includes(q);
    return matchesQ && (typeFilter === 'All' || c.type === typeFilter) && (showInactive || c.isActive);
  });
  const activeCount = customers.filter((c) => c.isActive).length;
  const activeCustomers = customers.filter((c) => c.isActive);

  const run = async (fn: () => Promise<void>, close: () => void) => {
    setBusy(true);
    setDialogError([]);
    try {
      await fn();
      close();
    } catch (err) {
      setDialogError(errorMessages(err));
    } finally {
      setBusy(false);
    }
  };

  const guarded = async (fn: () => Promise<void>) => {
    setRowError(null);
    try {
      await fn();
    } catch (err) {
      setRowError(errorMessages(err)[0]);
    }
  };

  const openCustomer = (c?: CrmCustomer) => {
    setDialogError([]);
    setCustForm(c
      ? { id: c.id, input: { name: c.name, type: c.type, contactPerson: c.contactPerson, email: c.email, phone: c.phone, location: c.location, notes: c.notes } }
      : { id: null, input: EMPTY_CUSTOMER });
  };

  const openLead = (l?: CrmLead) => {
    setDialogError([]);
    setLeadForm(l
      ? { id: l.id, value: String(l.estimatedValue), input: { title: l.title, prospectName: l.prospectName, contactPhone: l.contactPhone, contactEmail: l.contactEmail, estimatedValue: l.estimatedValue, stage: l.stage, customerId: l.customerId } }
      : { id: null, value: '', input: EMPTY_LEAD });
  };

  const tabClass = (on: boolean) =>
    `px-4 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${on ? 'bg-white text-[#0F233A] shadow-sm' : 'text-slate-600 hover:text-[#0F233A]'}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg" role="tablist" aria-label="CRM sections">
          <button type="button" role="tab" aria-selected={activeTab === 'customers'} onClick={() => setActiveTab('customers')} className={tabClass(activeTab === 'customers')}>
            Customer Directory ({activeCount})
          </button>
          {showLeads && (
            <button type="button" role="tab" aria-selected={activeTab === 'leads'} onClick={() => setActiveTab('leads')} className={tabClass(activeTab === 'leads')}>
              Sales Leads Pipeline ({leads.length})
            </button>
          )}
        </div>

        {manage && (
          <button
            type="button"
            onClick={() => (activeTab === 'customers' ? openCustomer() : openLead())}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C] whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>{activeTab === 'customers' ? 'Add Customer' : 'New Sales Lead'}</span>
          </button>
        )}
      </div>

      {notice && <div role="status" className="rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-xs text-[#116B43]">{notice}</div>}
      {rowError && <div role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#B91C1C]">{rowError}</div>}
      {!manage && (
        <div className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600">
          You can look at CRM records. Only Sales and Admin staff can change them.
        </div>
      )}

      {activeTab === 'customers' || !showLeads ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <label htmlFor="crm-search" className="sr-only">Search customers</label>
              <input id="crm-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search customer, contact, or city..." className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-1.5 text-sm focus:border-[#124273] focus:outline-none" />
            </div>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                <input id="crm-show-inactive" type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} className="rounded border-slate-300" />
                Show inactive
              </label>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(['All', 'Business', 'Individual'] as const).map((tp) => (
                  <button key={tp} type="button" onClick={() => setTypeFilter(tp)} className={`px-3 py-1 rounded text-xs font-medium ${typeFilter === tp ? 'bg-white text-[#0F233A] shadow-sm' : 'text-slate-600'}`}>{tp}</button>
                ))}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Customer Account</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Contact Details</th>
                  <th className="py-3 px-4 text-right">Orders</th>
                  <th className="py-3 px-4 text-right">Lifetime Spend</th>
                  <th className="py-3 px-4">Notes & Last Contact</th>
                  {(manage || markSms) && <th className="py-3 px-4 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredCustomers.length === 0 && (
                  <tr><td colSpan={manage || markSms ? 7 : 6} className="py-10 text-center text-sm text-slate-500">{customers.length === 0 ? 'No customers yet.' : 'No customers match.'}</td></tr>
                )}
                {filteredCustomers.map((c) => (
                  <tr key={c.id} className={`hover:bg-slate-50/70 ${c.isActive ? '' : 'opacity-60'}`}>
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#0F233A]">{c.name}</div>
                      <div className="text-xs text-slate-500">{c.location}</div>
                      <div className="mt-1 flex gap-1">
                        {!c.isActive && <StatusTag label="Inactive" tone="neutral" showIcon={false} />}
                        {c.unsubscribed && <StatusTag label="Unsubscribed" tone="warning" showIcon={false} />}
                        {c.smsOptedOut && <StatusTag label="No SMS" tone="warning" showIcon={false} />}
                      </div>
                    </td>
                    <td className="py-3 px-4"><StatusTag label={c.type} tone={c.type === 'Business' ? 'info' : 'neutral'} showIcon={false} /></td>
                    <td className="py-3 px-4 text-xs">
                      <div className="font-medium text-[#0F233A]">{c.contactPerson}</div>
                      <div className="text-slate-500 font-mono-num">{c.phone}{c.email ? ` · ${c.email}` : ''}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num">{c.ordersCount}</td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-[#124273]">{formatKes(c.totalSpent)}</td>
                    <td className="py-3 px-4 text-xs text-slate-600 max-w-xs">
                      <div>{c.notes}</div>
                      <div className="text-slate-400 font-mono-num mt-0.5">Last interaction: {c.lastInteraction}</div>
                    </td>
                    {(manage || markSms) && (
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-3">
                        {manage && <button type="button" onClick={() => openCustomer(c)} aria-label={`Edit ${c.name}`} className="text-xs font-medium text-[#124273] hover:text-[#1594B3]">Edit</button>}
                        {markSms && (
                          <button type="button" onClick={() => void guarded(() => onSetSmsOptOut(c, !c.smsOptedOut))} aria-label={`${c.smsOptedOut ? 'Allow SMS for' : 'Stop SMS for'} ${c.name}`} className="text-xs font-medium text-slate-500 hover:text-[#0F233A]">
                            {c.smsOptedOut ? 'Allow SMS' : 'Stop SMS'}
                          </button>
                        )}
                        {manage && (
                          <button type="button" onClick={() => void guarded(() => onSetCustomerActive(c, !c.isActive))} aria-label={`${c.isActive ? 'Deactivate' : 'Reactivate'} ${c.name}`} className="text-xs font-medium text-slate-500 hover:text-[#0F233A]">
                            {c.isActive ? 'Deactivate' : 'Reactivate'}
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Opportunity</th>
                  <th className="py-3 px-4">Prospect & Phone</th>
                  <th className="py-3 px-4 text-right">Est. Value</th>
                  <th className="py-3 px-4">Owner</th>
                  <th className="py-3 px-4">Stage</th>
                  {manage && <th className="py-3 px-4 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {leads.length === 0 && <tr><td colSpan={manage ? 6 : 5} className="py-10 text-center text-sm text-slate-500">No leads yet.</td></tr>}
                {leads.map((lead) => (
                  <tr key={lead.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#0F233A]">{lead.title}</div>
                      <div className="text-xs text-slate-400 font-mono-num">Updated {lead.updatedOn}</div>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <div className="font-medium text-[#0F233A]">{lead.prospectName}</div>
                      <div className="text-slate-500 font-mono-num">{lead.contactPhone}</div>
                      {lead.customerName && <div className="mt-1"><StatusTag label={`Customer: ${lead.customerName}`} tone="success" showIcon={false} /></div>}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-[#124273]">{formatKes(lead.estimatedValue)}</td>
                    <td className="py-3 px-4 text-xs text-slate-600">{lead.ownerName}</td>
                    <td className="py-3 px-4">
                      <label htmlFor={`lead-stage-${lead.id}`} className="sr-only">Update stage for {lead.title}</label>
                      <select
                        id={`lead-stage-${lead.id}`}
                        value={lead.stage}
                        disabled={!lead.canEdit}
                        onChange={(e) => void guarded(() => onChangeStage(lead, e.target.value as LeadStage))}
                        className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-[#0F233A] disabled:bg-slate-50 disabled:text-slate-500"
                      >
                        {LEAD_STAGES.map((st) => (<option key={st} value={st}>{st}</option>))}
                      </select>
                    </td>
                    {manage && (
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-3">
                        {lead.canEdit && <button type="button" onClick={() => openLead(lead)} aria-label={`Edit lead ${lead.title}`} className="text-xs font-medium text-[#124273] hover:text-[#1594B3]">Edit</button>}
                        {lead.canConvert && (
                          <button type="button" onClick={() => { setDialogError([]); setConverting({ lead, type: 'Business' }); }} aria-label={`Convert ${lead.title} to customer`} className="text-xs font-medium text-[#116B43] hover:underline">
                            Convert to customer
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {custForm && (
        <ModalShell titleId="add-cust-title" onClose={() => setCustForm(null)}>
          <form
            onSubmit={(e) => { e.preventDefault(); void run(() => onSaveCustomer(custForm.id, custForm.input), () => setCustForm(null)); }}
            className="space-y-4"
          >
            <h3 id="add-cust-title" className="text-lg font-display font-bold text-[#0F233A]">{custForm.id ? 'Edit Customer' : 'Register Customer'}</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="cust-name" className={labelClass}>Account Name</label>
                <input id="cust-name" type="text" required value={custForm.input.name} onChange={(e) => setCustForm({ ...custForm, input: { ...custForm.input, name: e.target.value } })} className={inputClass} />
              </div>
              <div>
                <label htmlFor="cust-type" className={labelClass}>Type</label>
                <select id="cust-type" value={custForm.input.type} onChange={(e) => setCustForm({ ...custForm, input: { ...custForm.input, type: e.target.value as CustomerType } })} className={`${inputClass} bg-white`}>
                  <option value="Business">Business</option>
                  <option value="Individual">Individual</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="cust-contact" className={labelClass}>Contact Person</label>
                <input id="cust-contact" type="text" value={custForm.input.contactPerson} onChange={(e) => setCustForm({ ...custForm, input: { ...custForm.input, contactPerson: e.target.value } })} className={inputClass} />
              </div>
              <div>
                <label htmlFor="cust-phone" className={labelClass}>Phone</label>
                <input id="cust-phone" type="tel" required value={custForm.input.phone} onChange={(e) => setCustForm({ ...custForm, input: { ...custForm.input, phone: e.target.value } })} placeholder="0712345678" className={`${inputClass} font-mono-num`} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="cust-email" className={labelClass}>Email</label>
                <input id="cust-email" type="email" value={custForm.input.email} onChange={(e) => setCustForm({ ...custForm, input: { ...custForm.input, email: e.target.value } })} className={inputClass} />
              </div>
              <div>
                <label htmlFor="cust-loc" className={labelClass}>Location</label>
                <input id="cust-loc" type="text" value={custForm.input.location} onChange={(e) => setCustForm({ ...custForm, input: { ...custForm.input, location: e.target.value } })} placeholder="Nairobi" className={inputClass} />
              </div>
            </div>
            <div>
              <label htmlFor="cust-notes" className={labelClass}>Interaction Notes</label>
              <input id="cust-notes" type="text" value={custForm.input.notes} onChange={(e) => setCustForm({ ...custForm, input: { ...custForm.input, notes: e.target.value } })} className={inputClass} />
            </div>
            <DialogErrors messages={dialogError} />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCustForm(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700">Cancel</button>
              <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium disabled:opacity-60">{busy ? 'Saving…' : 'Save Customer'}</button>
            </div>
          </form>
        </ModalShell>
      )}

      {leadForm && (
        <ModalShell titleId="add-lead-title" onClose={() => setLeadForm(null)}>
          <form
            onSubmit={(e) => { e.preventDefault(); void run(() => onSaveLead(leadForm.id, { ...leadForm.input, estimatedValue: Math.max(0, Number(leadForm.value) || 0) }), () => setLeadForm(null)); }}
            className="space-y-4"
          >
            <h3 id="add-lead-title" className="text-lg font-display font-bold text-[#0F233A]">{leadForm.id ? 'Edit Sales Lead' : 'New Sales Lead'}</h3>
            <div>
              <label htmlFor="lead-title" className={labelClass}>Opportunity Title</label>
              <input id="lead-title" type="text" required value={leadForm.input.title} onChange={(e) => setLeadForm({ ...leadForm, input: { ...leadForm.input, title: e.target.value } })} placeholder="50x Dual-Band ONTs for ISP Rollout" className={inputClass} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="lead-cust" className={labelClass}>Prospect Name</label>
                <input id="lead-cust" type="text" required value={leadForm.input.prospectName} onChange={(e) => setLeadForm({ ...leadForm, input: { ...leadForm.input, prospectName: e.target.value } })} className={inputClass} />
              </div>
              <div>
                <label htmlFor="lead-phone" className={labelClass}>Phone</label>
                <input id="lead-phone" type="tel" value={leadForm.input.contactPhone} onChange={(e) => setLeadForm({ ...leadForm, input: { ...leadForm.input, contactPhone: e.target.value } })} className={`${inputClass} font-mono-num`} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="lead-email" className={labelClass}>Email (optional)</label>
                <input id="lead-email" type="email" value={leadForm.input.contactEmail} onChange={(e) => setLeadForm({ ...leadForm, input: { ...leadForm.input, contactEmail: e.target.value } })} className={inputClass} />
              </div>
              <div>
                <label htmlFor="lead-val" className={labelClass}>Estimated Value (KES)</label>
                <input id="lead-val" type="number" min={0} required value={leadForm.value} onChange={(e) => setLeadForm({ ...leadForm, value: e.target.value })} className={`${inputClass} font-mono-num`} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="lead-stage" className={labelClass}>Stage</label>
                <select id="lead-stage" value={leadForm.input.stage} onChange={(e) => setLeadForm({ ...leadForm, input: { ...leadForm.input, stage: e.target.value as LeadStage } })} className={`${inputClass} bg-white`}>
                  {LEAD_STAGES.map((st) => (<option key={st} value={st}>{st}</option>))}
                </select>
              </div>
              <div>
                <label htmlFor="lead-customer" className={labelClass}>Existing customer (optional)</label>
                <select id="lead-customer" value={leadForm.input.customerId === null ? '' : String(leadForm.input.customerId)} onChange={(e) => setLeadForm({ ...leadForm, input: { ...leadForm.input, customerId: e.target.value ? Number(e.target.value) : null } })} className={`${inputClass} bg-white`}>
                  <option value="">Not linked</option>
                  {activeCustomers.map((c) => (<option key={c.id} value={String(c.id)}>{c.name}</option>))}
                </select>
              </div>
            </div>
            <DialogErrors messages={dialogError} />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setLeadForm(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700">Cancel</button>
              <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium disabled:opacity-60">{busy ? 'Saving…' : 'Save Lead'}</button>
            </div>
          </form>
        </ModalShell>
      )}

      {converting && (
        <ModalShell titleId="convert-title" onClose={() => setConverting(null)}>
          <form onSubmit={(e) => { e.preventDefault(); void run(() => onConvertLead(converting.lead, converting.type), () => setConverting(null)); }} className="space-y-4">
            <h3 id="convert-title" className="text-lg font-display font-bold text-[#0F233A]">Convert to customer</h3>
            <p className="text-xs text-slate-600">
              This creates a customer called <b>{converting.lead.prospectName}</b> with the lead's phone{converting.lead.contactEmail ? ' and email' : ''}, and links the lead to it.
            </p>
            <div>
              <label htmlFor="convert-type" className={labelClass}>Customer type</label>
              <select id="convert-type" value={converting.type} onChange={(e) => setConverting({ ...converting, type: e.target.value as CustomerType })} className={`${inputClass} bg-white`}>
                <option value="Business">Business</option>
                <option value="Individual">Individual</option>
              </select>
            </div>
            <DialogErrors messages={dialogError} />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setConverting(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700">Cancel</button>
              <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-[#116B43] text-white text-xs font-medium disabled:opacity-60">{busy ? 'Converting…' : 'Create customer'}</button>
            </div>
          </form>
        </ModalShell>
      )}
    </div>
  );
};

const DialogErrors: React.FC<{ messages: string[] }> = ({ messages }) =>
  messages.length === 0 ? null : (
    <div role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C] space-y-0.5">
      {messages.map((m) => (<div key={m}>{m}</div>))}
    </div>
  );
