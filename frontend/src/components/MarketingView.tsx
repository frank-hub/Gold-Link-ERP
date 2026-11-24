import React, { useState } from 'react';
import { Plus, Send } from 'lucide-react';
import type { MarketingCampaign } from '../types/erp';
import { StatusTag } from './StatusTag';

interface MarketingViewProps {
  campaigns: MarketingCampaign[];
  onCreateCampaign: (cmp: Omit<MarketingCampaign, 'id' | 'conversionCount' | 'sentCount' | 'launchDate'>) => void;
}

const SEGMENT_ESTIMATES: Record<MarketingCampaign['segment'], number> = {
  'All Customers': 280,
  'Business Accounts': 142,
  'Individual Buyers': 95,
  'Open Leads': 48,
};

export const MarketingView: React.FC<MarketingViewProps> = ({
  campaigns,
  onCreateCampaign,
}) => {
  const [showModal, setShowModal] = useState(false);
  const [name, setName] = useState('');
  const [channel, setChannel] = useState<MarketingCampaign['channel']>('SMS Gateway');
  const [segment, setSegment] = useState<MarketingCampaign['segment']>('Business Accounts');
  const [messagePreview, setMessagePreview] = useState('');

  const handleLaunch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !messagePreview.trim()) return;
    onCreateCampaign({
      name: name.trim(),
      channel,
      segment,
      audienceCount: SEGMENT_ESTIMATES[segment],
      status: 'Active',
      messagePreview: messagePreview.trim(),
    });
    setShowModal(false);
    setName('');
    setMessagePreview('');
  };

  const totalSent = campaigns.reduce((s, c) => s + c.sentCount, 0);
  const totalConversions = campaigns.reduce((s, c) => s + c.conversionCount, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="text-xs text-slate-600">
          Total messages delivered: <span className="font-mono-num font-semibold text-[#0F233A]">{totalSent}</span>
          <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
          Attributed conversions: <span className="font-mono-num font-semibold text-[#116B43]">{totalConversions}</span>
        </div>

        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C] whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          <span>Launch Campaign</span>
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-3 px-4">Campaign</th>
                <th className="py-3 px-4">Channel & Segment</th>
                <th className="py-3 px-4">Message Copy</th>
                <th className="py-3 px-4 text-right">Delivered</th>
                <th className="py-3 px-4 text-right">Conversions</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {campaigns.map((cmp) => (
                <tr key={cmp.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4">
                    <div className="font-medium text-[#0F233A]">{cmp.name}</div>
                    <div className="text-xs text-slate-400 font-mono-num">
                      Launched {cmp.launchDate}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-xs">
                    <div className="font-medium text-[#124273]">{cmp.channel}</div>
                    <div className="text-slate-500">{cmp.segment}</div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 max-w-md">
                    {cmp.messagePreview}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num">
                    {cmp.sentCount} / {cmp.audienceCount}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num font-semibold text-[#116B43]">
                    {cmp.conversionCount}
                  </td>
                  <td className="py-3 px-4">
                    <StatusTag
                      label={cmp.status}
                      tone={
                        cmp.status === 'Active'
                          ? 'success'
                          : cmp.status === 'Completed'
                          ? 'info'
                          : 'neutral'
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="launch-cmp-title"
        >
          <form
            onSubmit={handleLaunch}
            className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4"
          >
            <h3 id="launch-cmp-title" className="text-lg font-display font-bold text-[#0F233A]">
              Create & Launch Campaign
            </h3>
            <div>
              <label htmlFor="cmp-name" className="block text-xs font-medium text-slate-700 mb-1">
                Campaign Title
              </label>
              <input
                id="cmp-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="December Fiber Equipment Clearance"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="cmp-channel" className="block text-xs font-medium text-slate-700 mb-1">
                  Delivery Channel
                </label>
                <select
                  id="cmp-channel"
                  value={channel}
                  onChange={(e) => setChannel(e.target.value as MarketingCampaign['channel'])}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="SMS Gateway">SMS Gateway</option>
                  <option value="Email Service">Email Service</option>
                  <option value="M-Pesa Promo">M-Pesa Promo</option>
                </select>
              </div>
              <div>
                <label htmlFor="cmp-segment" className="block text-xs font-medium text-slate-700 mb-1">
                  Target Segment ({SEGMENT_ESTIMATES[segment]} recipients)
                </label>
                <select
                  id="cmp-segment"
                  value={segment}
                  onChange={(e) => setSegment(e.target.value as MarketingCampaign['segment'])}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="Business Accounts">Business Accounts (142)</option>
                  <option value="All Customers">All Customers (280)</option>
                  <option value="Individual Buyers">Individual Buyers (95)</option>
                  <option value="Open Leads">Open Leads (48)</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="cmp-msg" className="block text-xs font-medium text-slate-700 mb-1">
                Campaign Message
              </label>
              <textarea
                id="cmp-msg"
                rows={3}
                required
                value={messagePreview}
                onChange={(e) => setMessagePreview(e.target.value)}
                placeholder="Goldlink Fiber Solutions: Special trade pricing on MikroTik routers and GPON ONTs this week..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C]"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Send Campaign</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
