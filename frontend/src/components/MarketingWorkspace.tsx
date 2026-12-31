import React, { useState } from 'react';
import { useMarketingData } from '../hooks/useMarketingData';
import { cancelCampaign, launchCampaign, sendNextBatch, sendTestEmail, sendTestSms, type Campaign, type CampaignInput } from '../lib/marketing';
import type { AuthUser } from '../types/erp';
import { MarketingView } from './MarketingView';

export const MarketingWorkspace: React.FC<{ user: AuthUser }> = ({ user }) => {
  const data = useMarketingData();
  const [notice, setNotice] = useState<string | null>(null);

  if (data.status === 'loading') {
    return <div role="status" className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">Loading campaigns…</div>;
  }
  if (data.status === 'error') {
    return (
      <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-[#B91C1C] space-y-3">
        <p>{data.error}</p>
        <button type="button" onClick={() => void data.reload()} className="px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C]">Try again</button>
      </div>
    );
  }

  const launch = async (input: CampaignInput) => {
    const c = await launchCampaign(input);
    await data.refresh();
    setNotice(`${c.name} is queued for ${c.audienceCount} ${c.audienceCount === 1 ? 'person' : 'people'}. Click Send now to send the next batch, or let the scheduled sender do it.`);
  };

  const sendBatch = async (c: Campaign) => {
    const { batch, campaign } = await sendNextBatch(c.id);
    await data.refresh();
    const parts = [`Sent ${batch.sent}`];
    if (batch.failed) parts.push(`${batch.failed} failed`);
    if (batch.skipped) parts.push(`${batch.skipped} skipped (opted out)`);
    setNotice(`${campaign.name}: ${parts.join(', ')}. ${campaign.pendingCount > 0 ? `${campaign.pendingCount} still waiting.` : 'All done.'}`);
  };

  const cancel = async (c: Campaign) => {
    await cancelCampaign(c.id);
    await data.refresh();
    setNotice(`${c.name} cancelled. Emails already sent stay sent.`);
  };

  const test = async (subject: string, message: string) => (await sendTestEmail(subject, message)).to;
  const testSms = async (phone: string, message: string) => (await sendTestSms(phone, message)).to;

  return (
    <MarketingView
      user={user}
      campaigns={data.campaigns}
      segmentCounts={data.segmentCounts}
      notice={notice}
      onLaunch={launch}
      onSendBatch={sendBatch}
      onCancel={cancel}
      onTestEmail={test}
      onTestSms={testSms}
    />
  );
};
