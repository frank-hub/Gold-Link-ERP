import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessages } from '../lib/api';
import { fetchCampaigns, fetchSegmentCounts, type Campaign, type SegmentCounts } from '../lib/marketing';

export interface MarketingData {
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  campaigns: Campaign[];
  segmentCounts: SegmentCounts | null;
  reload: () => Promise<void>;
  refresh: () => Promise<void>;
}

export function useMarketingData(): MarketingData {
  const [status, setStatus] = useState<MarketingData['status']>('loading');
  const [error, setError] = useState<string | null>(null);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [segmentCounts, setSegmentCounts] = useState<SegmentCounts | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    const [c, s] = await Promise.all([fetchCampaigns(), fetchSegmentCounts()]);
    if (!alive.current) return;
    setCampaigns(c);
    setSegmentCounts(s);
  }, []);

  const reload = useCallback(async () => {
    setStatus('loading');
    setError(null);
    try {
      await load();
      if (alive.current) setStatus('ready');
    } catch (err) {
      if (!alive.current) return;
      setError(errorMessages(err)[0]);
      setStatus('error');
    }
  }, [load]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { status, error, campaigns, segmentCounts, reload, refresh: load };
}
