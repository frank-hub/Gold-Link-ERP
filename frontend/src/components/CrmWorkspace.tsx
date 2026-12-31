import React, { useState } from 'react';
import { useCrmData } from '../hooks/useCrmData';
import {
  canViewLeads, convertLead, createCrmCustomer, createLead, setCustomerActive, setSmsOptOut, setLeadStage, updateCrmCustomer, updateLead,
  type CrmCustomer, type CrmLead, type CustomerInput, type CustomerType, type LeadInput, type LeadStage,
} from '../lib/crm';
import type { AuthUser } from '../types/erp';
import { CrmView } from './CrmView';

export const CrmWorkspace: React.FC<{ user: AuthUser }> = ({ user }) => {
  const data = useCrmData(canViewLeads(user.role));
  const [notice, setNotice] = useState<string | null>(null);

  if (data.status === 'loading') {
    return <div role="status" className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">Loading customers…</div>;
  }
  if (data.status === 'error') {
    return (
      <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-[#B91C1C] space-y-3">
        <p>{data.error}</p>
        <button type="button" onClick={() => void data.reload()} className="px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C]">Try again</button>
      </div>
    );
  }

  const saveCustomer = async (id: number | null, input: CustomerInput) => {
    const saved = id === null ? await createCrmCustomer(input) : await updateCrmCustomer(id, input);
    await data.refresh();
    setNotice(`${saved.name} ${id === null ? 'added to' : 'updated in'} the customer directory.`);
  };
  const toggleActive = async (c: CrmCustomer, active: boolean) => {
    await setCustomerActive(c.id, active);
    await data.refresh();
    setNotice(`${c.name} ${active ? 'reactivated' : 'deactivated'}. ${active ? '' : 'It no longer appears when you pick a customer for an invoice or sale.'}`.trim());
  };
  const toggleSms = async (c: CrmCustomer, optedOut: boolean) => {
    await setSmsOptOut(c.id, optedOut);
    await data.refresh();
    setNotice(optedOut ? `${c.name} will not get campaign texts.` : `${c.name} can get campaign texts again.`);
  };
  const saveLead = async (id: number | null, input: LeadInput) => {
    if (id === null) await createLead(input);
    else await updateLead(id, input);
    await data.refresh();
    setNotice(null);
  };
  const changeStage = async (lead: CrmLead, stage: LeadStage) => {
    await setLeadStage(lead.id, stage);
    await data.refresh();
    setNotice(null);
  };
  const convert = async (lead: CrmLead, type: CustomerType) => {
    await convertLead(lead.id, type);
    await data.refresh();
    setNotice(`${lead.prospectName} is now a customer. You can invoice them or sell to them at the till.`);
  };

  return (
    <CrmView
      user={user}
      customers={data.customers}
      leads={data.leads}
      notice={notice}
      onSaveCustomer={saveCustomer}
      onSetCustomerActive={toggleActive}
      onSetSmsOptOut={toggleSms}
      onSaveLead={saveLead}
      onChangeStage={changeStage}
      onConvertLead={convert}
    />
  );
};
