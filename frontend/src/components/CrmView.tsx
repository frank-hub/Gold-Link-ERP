import React, { useState } from 'react';
import { Plus, Search } from 'lucide-react';
import type { Customer, LeadStage, SalesLead } from '../types/erp';
import { formatKes } from '../utils/erpLogic';
import { StatusTag } from './StatusTag';

interface CrmViewProps {
  customers: Customer[];
  leads: SalesLead[];
  onAddCustomer: (c: Omit<Customer, 'id' | 'totalSpent' | 'ordersCount' | 'lastInteraction'>) => void;
  onAddLead: (l: Omit<SalesLead, 'id' | 'updatedAt'>) => void;
  onUpdateLeadStage: (leadId: string, stage: LeadStage) => void;
}

const LEAD_STAGES: LeadStage[] = ['New', 'Qualified', 'Proposal', 'Won', 'Lost'];

export const CrmView: React.FC<CrmViewProps> = ({
  customers,
  leads,
  onAddCustomer,
  onAddLead,
  onUpdateLeadStage,
}) => {
  const [activeTab, setActiveTab] = useState<'customers' | 'leads'>('customers');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'All' | 'Business' | 'Individual'>('All');

  const [showCustModal, setShowCustModal] = useState(false);
  const [cName, setCName] = useState('');
  const [cType, setCType] = useState<'Business' | 'Individual'>('Business');
  const [cContact, setCContact] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cLocation, setCLocation] = useState('');
  const [cNotes, setCNotes] = useState('');

  const [showLeadModal, setShowLeadModal] = useState(false);
  const [lTitle, setLTitle] = useState('');
  const [lCustomer, setLCustomer] = useState('');
  const [lPhone, setLPhone] = useState('');
  const [lValue, setLValue] = useState('');
  const [lStage, setLStage] = useState<LeadStage>('New');

  const filteredCustomers = customers.filter((c) => {
    const q = search.trim().toLowerCase();
    const matchesQ =
      !q ||
      c.name.toLowerCase().includes(q) ||
      c.contactPerson.toLowerCase().includes(q) ||
      c.location.toLowerCase().includes(q);
    const matchesType = typeFilter === 'All' || c.type === typeFilter;
    return matchesQ && matchesType;
  });

  const handleSaveCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim()) return;
    onAddCustomer({
      name: cName.trim(),
      type: cType,
      contactPerson: cContact.trim() || cName.trim(),
      email: cEmail.trim() || 'info@client.co.ke',
      phone: cPhone.trim() || '0700000000',
      location: cLocation.trim() || 'Nairobi',
      notes: cNotes.trim() || 'New customer profile registered in CRM.',
    });
    setShowCustModal(false);
    setCName('');
    setCContact('');
    setCEmail('');
    setCPhone('');
    setCLocation('');
    setCNotes('');
  };

  const handleSaveLead = (e: React.FormEvent) => {
    e.preventDefault();
    if (!lTitle.trim() || !lCustomer.trim()) return;
    onAddLead({
      title: lTitle.trim(),
      customerName: lCustomer.trim(),
      contactPhone: lPhone.trim() || '0712000000',
      estimatedValue: Math.max(0, Number(lValue) || 0),
      stage: lStage,
      owner: 'Brian Otieno',
    });
    setShowLeadModal(false);
    setLTitle('');
    setLCustomer('');
    setLPhone('');
    setLValue('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg" role="tablist" aria-label="CRM sections">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'customers'}
            onClick={() => setActiveTab('customers')}
            className={`px-4 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'customers'
                ? 'bg-white text-[#0F233A] shadow-sm'
                : 'text-slate-600 hover:text-[#0F233A]'
            }`}
          >
            Customer Directory ({customers.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'leads'}
            onClick={() => setActiveTab('leads')}
            className={`px-4 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'leads'
                ? 'bg-white text-[#0F233A] shadow-sm'
                : 'text-slate-600 hover:text-[#0F233A]'
            }`}
          >
            Sales Leads Pipeline ({leads.length})
          </button>
        </div>

        <button
          type="button"
          onClick={() =>
            activeTab === 'customers' ? setShowCustModal(true) : setShowLeadModal(true)
          }
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C] whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          <span>{activeTab === 'customers' ? 'Add Customer' : 'New Sales Lead'}</span>
        </button>
      </div>

      {activeTab === 'customers' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <label htmlFor="crm-search" className="sr-only">Search customers</label>
              <input
                id="crm-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customer, contact, or city..."
                className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-1.5 text-sm focus:border-[#124273] focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['All', 'Business', 'Individual'] as const).map((tp) => (
                <button
                  key={tp}
                  type="button"
                  onClick={() => setTypeFilter(tp)}
                  className={`px-3 py-1 rounded text-xs font-medium ${
                    typeFilter === tp ? 'bg-white text-[#0F233A] shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {tp}
                </button>
              ))}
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
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredCustomers.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#0F233A]">{c.name}</div>
                      <div className="text-xs text-slate-500">{c.location}</div>
                    </td>
                    <td className="py-3 px-4">
                      <StatusTag
                        label={c.type}
                        tone={c.type === 'Business' ? 'info' : 'neutral'}
                        showIcon={false}
                      />
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <div className="font-medium text-[#0F233A]">{c.contactPerson}</div>
                      <div className="text-slate-500 font-mono-num">{c.phone} · {c.email}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num">{c.ordersCount}</td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-[#124273]">
                      {formatKes(c.totalSpent)}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 max-w-xs">
                      <div>{c.notes}</div>
                      <div className="text-slate-400 font-mono-num mt-0.5">
                        Last interaction: {c.lastInteraction}
                      </div>
                    </td>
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
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {leads.map((lead) => (
                  <tr key={lead.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#0F233A]">{lead.title}</div>
                      <div className="text-xs text-slate-400 font-mono-num">
                        Updated {lead.updatedAt}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <div className="font-medium text-[#0F233A]">{lead.customerName}</div>
                      <div className="text-slate-500 font-mono-num">{lead.contactPhone}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-[#124273]">
                      {formatKes(lead.estimatedValue)}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">{lead.owner}</td>
                    <td className="py-3 px-4">
                      <label htmlFor={`lead-stage-${lead.id}`} className="sr-only">
                        Update stage for {lead.title}
                      </label>
                      <select
                        id={`lead-stage-${lead.id}`}
                        value={lead.stage}
                        onChange={(e) => onUpdateLeadStage(lead.id, e.target.value as LeadStage)}
                        className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-[#0F233A]"
                      >
                        {LEAD_STAGES.map((st) => (
                          <option key={st} value={st}>{st}</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Customer Modal */}
      {showCustModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-cust-title"
        >
          <form
            onSubmit={handleSaveCustomer}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <h3 id="add-cust-title" className="text-lg font-display font-bold text-[#0F233A]">
              Register Customer
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="cust-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Account Name
                </label>
                <input
                  id="cust-name"
                  type="text"
                  required
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="cust-type" className="block text-xs font-medium text-slate-700 mb-1">
                  Type
                </label>
                <select
                  id="cust-type"
                  value={cType}
                  onChange={(e) => setCType(e.target.value as 'Business' | 'Individual')}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="Business">Business</option>
                  <option value="Individual">Individual</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="cust-contact" className="block text-xs font-medium text-slate-700 mb-1">
                  Contact Person
                </label>
                <input
                  id="cust-contact"
                  type="text"
                  value={cContact}
                  onChange={(e) => setCContact(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="cust-phone" className="block text-xs font-medium text-slate-700 mb-1">
                  Phone
                </label>
                <input
                  id="cust-phone"
                  type="tel"
                  required
                  value={cPhone}
                  onChange={(e) => setCPhone(e.target.value)}
                  placeholder="0712345678"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-num"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="cust-email" className="block text-xs font-medium text-slate-700 mb-1">
                  Email
                </label>
                <input
                  id="cust-email"
                  type="email"
                  value={cEmail}
                  onChange={(e) => setCEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="cust-loc" className="block text-xs font-medium text-slate-700 mb-1">
                  Location
                </label>
                <input
                  id="cust-loc"
                  type="text"
                  value={cLocation}
                  onChange={(e) => setCLocation(e.target.value)}
                  placeholder="Nairobi"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label htmlFor="cust-notes" className="block text-xs font-medium text-slate-700 mb-1">
                Interaction Notes
              </label>
              <input
                id="cust-notes"
                type="text"
                value={cNotes}
                onChange={(e) => setCNotes(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCustModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium"
              >
                Save Customer
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Lead Modal */}
      {showLeadModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-lead-title"
        >
          <form
            onSubmit={handleSaveLead}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <h3 id="add-lead-title" className="text-lg font-display font-bold text-[#0F233A]">
              New Sales Lead
            </h3>
            <div>
              <label htmlFor="lead-title" className="block text-xs font-medium text-slate-700 mb-1">
                Opportunity Title
              </label>
              <input
                id="lead-title"
                type="text"
                required
                value={lTitle}
                onChange={(e) => setLTitle(e.target.value)}
                placeholder="50x Dual-Band ONTs for ISP Rollout"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="lead-cust" className="block text-xs font-medium text-slate-700 mb-1">
                  Prospect Name
                </label>
                <input
                  id="lead-cust"
                  type="text"
                  required
                  value={lCustomer}
                  onChange={(e) => setLCustomer(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="lead-phone" className="block text-xs font-medium text-slate-700 mb-1">
                  Phone
                </label>
                <input
                  id="lead-phone"
                  type="tel"
                  value={lPhone}
                  onChange={(e) => setLPhone(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-num"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="lead-val" className="block text-xs font-medium text-slate-700 mb-1">
                  Estimated Value (KES)
                </label>
                <input
                  id="lead-val"
                  type="number"
                  min={0}
                  required
                  value={lValue}
                  onChange={(e) => setLValue(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-num"
                />
              </div>
              <div>
                <label htmlFor="lead-stage" className="block text-xs font-medium text-slate-700 mb-1">
                  Initial Stage
                </label>
                <select
                  id="lead-stage"
                  value={lStage}
                  onChange={(e) => setLStage(e.target.value as LeadStage)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {LEAD_STAGES.map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowLeadModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium"
              >
                Save Lead
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
