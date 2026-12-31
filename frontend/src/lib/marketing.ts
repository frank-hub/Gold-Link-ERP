/** Marketing campaigns. The backend lives under /api/v1/marketing/. Email and SMS (Onfon) are live; M-Pesa promos are coming. */
import type { UserRole } from '../types/erp';
import { api, listAll } from './api';

export const canManageMarketing = (role: UserRole): boolean => role === 'Super Administrator' || role === 'Marketing Officer';

export type Channel = 'Email Service' | 'SMS Gateway' | 'M-Pesa Promo';
export type Segment = 'All Customers' | 'Business Accounts' | 'Individual Buyers' | 'Open Leads';
export type CampaignStatus = 'Active' | 'Completed' | 'Cancelled';

export const CHANNELS: { value: Channel; live: boolean }[] = [
  { value: 'Email Service', live: true },
  { value: 'SMS Gateway', live: true },
  { value: 'M-Pesa Promo', live: false },
];
export const SEGMENTS: Segment[] = ['Business Accounts', 'All Customers', 'Individual Buyers', 'Open Leads'];
export const CONVERSION_WINDOW_DAYS = 14;
/** The text itself; the opt-out line and the customer's name are added on top. */
export const SMS_MAX_CHARS = 400;

export type SendableChannel = 'Email Service' | 'SMS Gateway';
export type SegmentCounts = Record<SendableChannel, Record<Segment, number>>;

interface ApiCampaign {
  id: number;
  name: string;
  channel: Channel;
  segment: Segment;
  subject: string;
  message: string;
  status: CampaignStatus;
  audience_count: number;
  sent_count: number;
  failed_count: number;
  pending_count: number;
  conversion_count: number;
  launch_date: string;
  created_by_name: string;
  can_send: boolean;
  batch?: { sent: number; failed: number; skipped: number };
}

export interface Campaign {
  id: number;
  name: string;
  channel: Channel;
  segment: Segment;
  subject: string;
  message: string;
  status: CampaignStatus;
  audienceCount: number;
  sentCount: number;
  failedCount: number;
  pendingCount: number;
  conversionCount: number;
  launchDate: string;
  createdBy: string;
  canSend: boolean;
}

export interface BatchResult {
  sent: number;
  failed: number;
  skipped: number;
}

const mapCampaign = (c: ApiCampaign): Campaign => ({
  id: c.id, name: c.name, channel: c.channel, segment: c.segment, subject: c.subject, message: c.message, status: c.status,
  audienceCount: c.audience_count, sentCount: c.sent_count, failedCount: c.failed_count, pendingCount: c.pending_count,
  conversionCount: c.conversion_count, launchDate: c.launch_date, createdBy: c.created_by_name, canSend: c.can_send,
});

export interface CampaignInput {
  name: string;
  channel: Channel;
  segment: Segment;
  subject: string;
  message: string;
}

export const fetchCampaigns = async (): Promise<Campaign[]> => (await listAll<ApiCampaign>('marketing/campaigns/')).map(mapCampaign);
export const fetchSegmentCounts = (): Promise<SegmentCounts> => api.get<SegmentCounts>('marketing/segments/');
export const launchCampaign = async (i: CampaignInput) => mapCampaign(await api.post<ApiCampaign>('marketing/campaigns/', i));
export const sendNextBatch = async (id: number): Promise<{ campaign: Campaign; batch: BatchResult }> => {
  const raw = await api.post<ApiCampaign>(`marketing/campaigns/${id}/send-batch/`);
  return { campaign: mapCampaign(raw), batch: raw.batch ?? { sent: 0, failed: 0, skipped: 0 } };
};
export const cancelCampaign = async (id: number) => mapCampaign(await api.post<ApiCampaign>(`marketing/campaigns/${id}/cancel/`));
export const sendTestEmail = (subject: string, message: string) =>
  api.post<{ sent: boolean; to: string }>('marketing/test-email/', { subject, message });
export const sendTestSms = (phone: string, message: string) =>
  api.post<{ sent: boolean; to: string }>('marketing/test-sms/', { phone, message });
