import React, { useState } from 'react';
import { Plus, Send } from 'lucide-react';
import type { AuthUser } from '../types/erp';
import { errorMessages } from '../lib/api';
import {
  CHANNELS, CONVERSION_WINDOW_DAYS, SEGMENTS, SMS_MAX_CHARS, canManageMarketing,
  type Campaign, type CampaignInput, type Channel, type Segment, type SegmentCounts,
} from '../lib/marketing';
import { ModalShell } from './ModalShell';
import { StatusTag } from './StatusTag';

interface MarketingViewProps {
  user: AuthUser;
  campaigns: Campaign[];
  segmentCounts: SegmentCounts | null;
  notice?: string | null;
  /** These throw with the server's reason when it refuses. */
  onLaunch: (input: CampaignInput) => Promise<void>;
  onSendBatch: (campaign: Campaign) => Promise<void>;
  onCancel: (campaign: Campaign) => Promise<void>;
  /** Resolves with the address the test was sent to. */
  onTestEmail: (subject: string, message: string) => Promise<string>;
  /** Sends one real text to the number typed; resolves with the cleaned number. */
  onTestSms: (phone: string, message: string) => Promise<string>;
}

const EMPTY: CampaignInput = { name: '', channel: 'Email Service', segment: 'Business Accounts', subject: '', message: '' };
const inputClass = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#124273] focus:outline-none';
const labelClass = 'block text-xs font-medium text-slate-700 mb-1';

export const MarketingView: React.FC<MarketingViewProps> = ({ user, campaigns, segmentCounts, notice, onLaunch, onSendBatch, onCancel, onTestEmail, onTestSms }) => {
  const manage = canManageMarketing(user.role);
  const [form, setForm] = useState<CampaignInput | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [testMsg, setTestMsg] = useState<string | null>(null);
  const [testPhone, setTestPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [rowError, setRowError] = useState<string | null>(null);
  const [working, setWorking] = useState<number | null>(null);

  const totalSent = campaigns.reduce((s, c) => s + c.sentCount, 0);
  const totalConversions = campaigns.reduce((s, c) => s + c.conversionCount, 0);
  const isSms = form?.channel === 'SMS Gateway';
  const count = (s: Segment) => (form && segmentCounts ? segmentCounts[isSms ? 'SMS Gateway' : 'Email Service'][s] : 0);

  const open = () => { setForm(EMPTY); setErrors([]); setTestMsg(null); setTestPhone(''); };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setBusy(true);
    setErrors([]);
    try {
      await onLaunch(form);
      setForm(null);
    } catch (err) {
      setErrors(errorMessages(err));
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    if (!form) return;
    setTestMsg(null);
    setErrors([]);
    try {
      setTestMsg(isSms
        ? `Test text sent to ${await onTestSms(testPhone, form.message)}. Check the phone.`
        : `Test email sent to ${await onTestEmail(form.subject, form.message)}. Check your inbox.`);
    } catch (err) {
      setErrors(errorMessages(err));
    }
  };

  const rowAction = async (c: Campaign, fn: () => Promise<void>) => {
    setRowError(null);
    setWorking(c.id);
    try {
      await fn();
    } catch (err) {
      setRowError(errorMessages(err)[0]);
    } finally {
      setWorking(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="text-xs text-slate-600">
          Messages delivered: <span className="font-mono-num font-semibold text-[#0F233A]">{totalSent}</span>
          <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
          Purchases within {CONVERSION_WINDOW_DAYS} days: <span className="font-mono-num font-semibold text-[#116B43]">{totalConversions}</span>
        </div>
        {manage && (
          <button type="button" onClick={open} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C] whitespace-nowrap">
            <Plus className="h-4 w-4" />
            <span>Launch Campaign</span>
          </button>
        )}
      </div>

      {notice && <div role="status" className="rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-xs text-[#116B43]">{notice}</div>}
      {rowError && <div role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#B91C1C]">{rowError}</div>}
      {!manage && <div className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600">You can review campaigns. Only Marketing and Admin staff can launch them.</div>}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-3 px-4">Campaign</th>
                <th className="py-3 px-4">Channel & Segment</th>
                <th className="py-3 px-4">Message Copy</th>
                <th className="py-3 px-4 text-right">Delivered</th>
                <th className="py-3 px-4 text-right">Purchases</th>
                <th className="py-3 px-4">Status</th>
                {manage && <th className="py-3 px-4 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {campaigns.length === 0 && <tr><td colSpan={manage ? 7 : 6} className="py-10 text-center text-sm text-slate-500">No campaigns yet.</td></tr>}
              {campaigns.map((cmp) => (
                <tr key={cmp.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4">
                    <div className="font-medium text-[#0F233A]">{cmp.name}</div>
                    <div className="text-xs text-slate-400 font-mono-num">Launched {cmp.launchDate} · {cmp.createdBy}</div>
                  </td>
                  <td className="py-3 px-4 text-xs">
                    <div className="font-medium text-[#124273]">{cmp.channel}</div>
                    <div className="text-slate-500">{cmp.segment}</div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 max-w-md">
                    {cmp.subject && <div className="font-medium text-[#0F233A]">{cmp.subject}</div>}
                    <div className="line-clamp-2">{cmp.message}</div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num">
                    {cmp.sentCount} / {cmp.audienceCount}
                    {cmp.pendingCount > 0 && <div className="text-[11px] text-slate-500">{cmp.pendingCount} waiting</div>}
                    {cmp.failedCount > 0 && <div className="text-[11px] text-[#B91C1C]">{cmp.failedCount} failed</div>}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num font-semibold text-[#116B43]">{cmp.conversionCount}</td>
                  <td className="py-3 px-4">
                    <StatusTag label={cmp.status} tone={cmp.status === 'Active' ? 'success' : cmp.status === 'Completed' ? 'info' : 'neutral'} />
                  </td>
                  {manage && (
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-3">
                      {cmp.canSend && (
                        <button type="button" disabled={working === cmp.id} onClick={() => void rowAction(cmp, () => onSendBatch(cmp))} aria-label={`Send next batch of ${cmp.name}`} className="text-xs font-medium text-[#124273] hover:text-[#1594B3] disabled:opacity-50">
                          {working === cmp.id ? 'Sending…' : 'Send now'}
                        </button>
                      )}
                      {cmp.status === 'Active' && (
                        <button type="button" disabled={working === cmp.id} onClick={() => void rowAction(cmp, () => onCancel(cmp))} aria-label={`Cancel ${cmp.name}`} className="text-xs font-medium text-[#B91C1C] hover:underline disabled:opacity-50">Cancel</button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {form && (
        <ModalShell titleId="launch-cmp-title" width="max-w-lg" onClose={() => setForm(null)}>
          <form onSubmit={(e) => void submit(e)} className="space-y-4">
            <h3 id="launch-cmp-title" className="text-lg font-display font-bold text-[#0F233A]">Create & Launch Campaign</h3>
            <div>
              <label htmlFor="cmp-name" className={labelClass}>Campaign Title</label>
              <input id="cmp-name" type="text" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="December Fiber Equipment Clearance" className={inputClass} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="cmp-channel" className={labelClass}>Delivery Channel</label>
                <select id="cmp-channel" value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value as Channel })} className={`${inputClass} bg-white`}>
                  {CHANNELS.map((c) => (<option key={c.value} value={c.value} disabled={!c.live}>{c.live ? c.value : `${c.value} (coming soon)`}</option>))}
                </select>
              </div>
              <div>
                <label htmlFor="cmp-segment" className={labelClass}>Target Segment ({count(form.segment)} recipients)</label>
                <select id="cmp-segment" value={form.segment} onChange={(e) => setForm({ ...form, segment: e.target.value as Segment })} className={`${inputClass} bg-white`}>
                  {SEGMENTS.map((s) => (<option key={s} value={s}>{s} ({count(s)})</option>))}
                </select>
              </div>
            </div>
            {!isSms && (
              <div>
                <label htmlFor="cmp-subject" className={labelClass}>Email Subject</label>
                <input id="cmp-subject" type="text" required value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} className={inputClass} />
              </div>
            )}
            <div>
              <label htmlFor="cmp-msg" className={labelClass}>Campaign Message</label>
              <textarea id="cmp-msg" rows={4} required maxLength={isSms ? SMS_MAX_CHARS : undefined} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder="Hello {name}, special trade pricing on MikroTik routers and GPON ONTs this week..." className={inputClass} />
              {isSms ? (
                <p id="cmp-sms-help" className="mt-1 text-[11px] text-slate-500">
                  {form.message.length}/{SMS_MAX_CHARS} characters. A text over 160 characters is billed as more than one message. Type {'{name}'} to greet each person by name. An opt-out line is added to every text, and people marked as opted out are skipped. Only people with a Kenyan mobile number are counted.
                </p>
              ) : (
                <p className="mt-1 text-[11px] text-slate-500">Type {'{name}'} to greet each person by name. Every email gets an unsubscribe link, and people who unsubscribe are skipped. Only people with an email address are counted.</p>
              )}
            </div>
            {isSms && (
              <div>
                <label htmlFor="cmp-test-phone" className={labelClass}>Phone for a test text</label>
                <input id="cmp-test-phone" type="tel" value={testPhone} onChange={(e) => setTestPhone(e.target.value)} placeholder="0712345678" className={`${inputClass} font-mono-num`} />
              </div>
            )}
            {testMsg && <div role="status" className="rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-3 py-2 text-xs text-[#116B43]">{testMsg}</div>}
            {errors.length > 0 && (
              <div role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C] space-y-0.5">
                {errors.map((m) => (<div key={m}>{m}</div>))}
              </div>
            )}
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button type="button" onClick={() => setForm(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700">Cancel</button>
              <button type="button" onClick={() => void test()} className="px-4 py-2 rounded-lg border border-[#124273] text-xs font-medium text-[#124273] hover:bg-slate-50">{isSms ? 'Send test text' : 'Send test to me'}</button>
              <button type="submit" disabled={busy} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C] disabled:opacity-60">
                <Send className="h-3.5 w-3.5" />
                <span>{busy ? 'Queuing…' : 'Queue Campaign'}</span>
              </button>
            </div>
          </form>
        </ModalShell>
      )}
    </div>
  );
};
