import React from 'react';
import { Check, Minus } from 'lucide-react';
import type { ModuleId, UserRole } from '../types/erp';
import { canAccessModule } from '../utils/erpLogic';
import { StatusTag } from './StatusTag';

interface AdminViewProps {
  activeRole: UserRole;
  onSelectRole: (role: UserRole) => void;
}

const ROLES: { role: UserRole; responsibilities: string }[] = [
  { role: 'Super Administrator', responsibilities: 'Overall system administration and configuration' },
  { role: 'Management', responsibilities: 'Business overview, reports and operational oversight' },
  { role: 'HR Officer', responsibilities: 'Employee records, attendance and leave management' },
  { role: 'Finance Officer', responsibilities: 'Invoices, payment records and financial reports' },
  { role: 'Inventory Officer', responsibilities: 'Products, stock movements and inventory records' },
  { role: 'Sales Representative', responsibilities: 'POS transactions and customer management' },
  { role: 'Marketing Officer', responsibilities: 'Campaigns and customer engagement' },
];

const MODULES: { id: ModuleId; short: string }[] = [
  { id: 'dashboard', short: 'Dashboard' },
  { id: 'pos', short: 'POS' },
  { id: 'invoicing', short: 'Invoicing' },
  { id: 'inventory', short: 'Inventory' },
  { id: 'hr', short: 'HR' },
  { id: 'crm', short: 'CRM' },
  { id: 'marketing', short: 'Marketing' },
  { id: 'admin', short: 'Admin' },
];

const INTEGRATIONS = [
  {
    name: 'Safaricom Daraja API',
    purpose: 'M-Pesa STK Push payment processing & transaction verification',
    provider: 'Client Safaricom Business Till / Paybill credentials',
    status: 'Configured' as const,
  },
  {
    name: 'SMS Gateway',
    purpose: 'Automated POS receipts, payment confirmations & marketing SMS',
    provider: 'Client Bulk SMS Sender ID',
    status: 'Configured' as const,
  },
  {
    name: 'Email Service (SMTP)',
    purpose: 'Customer PDF invoice delivery & HR leave notifications',
    provider: 'Goldlink Corporate Domain Mail',
    status: 'Configured' as const,
  },
  {
    name: 'PDF Invoice Engine',
    purpose: 'Downloadable & printable tax-compliant KES invoices',
    provider: 'Built-in ERP Document Renderer',
    status: 'Active' as const,
  },
];

export const AdminView: React.FC<AdminViewProps> = ({ activeRole, onSelectRole }) => {
  return (
    <div className="space-y-6">
      {/* Section 4: RBAC Matrix */}
      <section aria-label="Role-Based Access Control Matrix" className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-display font-bold text-[#0F233A]">
              Role-Based Access Control Matrix
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Click any role row to preview its module permissions across the ERP
            </p>
          </div>
          <span className="text-xs text-slate-600">
            Active Preview: <strong className="text-[#124273]">{activeRole}</strong>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-3 px-4">Role & Scope</th>
                {MODULES.map((m) => (
                  <th key={m.id} className="py-3 px-3 text-center">
                    {m.short}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {ROLES.map(({ role, responsibilities }) => {
                const isSelected = role === activeRole;
                return (
                  <tr
                    key={role}
                    className={isSelected ? 'bg-[#EAF7FA]/60' : 'hover:bg-slate-50/70'}
                  >
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => onSelectRole(role)}
                        className="text-left focus-visible:outline-none focus-visible:underline"
                      >
                        <div className="font-semibold text-[#0F233A]">{role}</div>
                        <div className="text-slate-500 mt-0.5">{responsibilities}</div>
                      </button>
                    </td>
                    {MODULES.map((m) => {
                      const allowed = canAccessModule(role, m.id);
                      return (
                        <td key={m.id} className="py-3 px-3 text-center">
                          {allowed ? (
                            <span className="inline-flex items-center justify-center h-6 w-6 rounded bg-[#ECFDF5] text-[#116B43]" aria-label={`${role} has access to ${m.short}`}>
                              <Check className="h-3.5 w-3.5" />
                            </span>
                          ) : (
                            <span className="inline-flex items-center justify-center h-6 w-6 rounded text-slate-300" aria-label={`${role} restricted from ${m.short}`}>
                              <Minus className="h-3.5 w-3.5" />
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 6: Third-Party Integrations & Scope Reference */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section aria-label="Third-Party Integrations" className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-base font-display font-bold text-[#0F233A]">
              Third-Party Service Integrations
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              External services provisioned for Gold Link Networks operations
            </p>
          </div>

          <div className="divide-y divide-slate-100">
            {INTEGRATIONS.map((intg) => (
              <div key={intg.name} className="py-3.5 flex items-start justify-between gap-4">
                <div>
                  <div className="font-semibold text-sm text-[#0F233A]">{intg.name}</div>
                  <div className="text-xs text-slate-600 mt-0.5">{intg.purpose}</div>
                  <div className="text-xs text-slate-400 mt-0.5">{intg.provider}</div>
                </div>
                <StatusTag label={intg.status} tone="success" />
              </div>
            ))}
          </div>
        </section>

        <section aria-label="Project Scope & Commercial Terms" className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-base font-display font-bold text-[#0F233A]">
              Proposal Scope & Delivery Summary
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Prepared by Signal Sphere LTD for Gold Link Networks
            </p>
          </div>

          <div className="space-y-2.5 text-xs border-t border-slate-100 pt-3">
            <div className="flex justify-between">
              <span className="text-slate-600">Agreed Project Value</span>
              <span className="font-mono-num text-slate-700">KES 130,000</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Gold Link Coupon ERP Discount</span>
              <span className="font-mono-num text-[#116B43]">- KES 10,000</span>
            </div>
            <div className="flex justify-between pt-2 border-t border-slate-200 font-semibold text-sm text-[#0F233A]">
              <span>Net Project Cost</span>
              <span className="font-mono-num text-[#124273]">KES 120,000</span>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-3 text-xs text-slate-600 space-y-1.5">
            <div className="font-semibold text-[#0F233A]">6-Phase Delivery Timeline (8 Weeks)</div>
            <div>1. Requirements, Planning & UI/UX Approval</div>
            <div>2. HR & Attendance Module</div>
            <div>3. Invoicing & Inventory Control</div>
            <div>4. POS & Safaricom M-Pesa / SMS Integrations</div>
            <div>5. CRM & Marketing Campaigns</div>
            <div>6. Integration Testing, Deployment & 30-Day Warranty</div>
          </div>
        </section>
      </div>
    </div>
  );
};
