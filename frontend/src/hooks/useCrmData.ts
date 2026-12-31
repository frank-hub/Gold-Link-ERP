import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessages } from '../lib/api';
import { fetchCrmCustomers, fetchLeads, type CrmCustomer, type CrmLead } from '../lib/crm';

export interface CrmData {
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  customers: CrmCustomer[];
  leads: CrmLead[];
  reload: () => Promise<void>;
  refresh: () => Promise<void>;
}

/** withLeads is false for roles that may see customers but not the pipeline (Finance, Marketing). */
export function useCrmData(withLeads: boolean): CrmData {
  const [status, setStatus] = useState<CrmData['status']>('loading');
  const [error, setError] = useState<string | null>(null);
  const [customers, setCustomers] = useState<CrmCustomer[]>([]);
  const [leads, setLeads] = useState<CrmLead[]>([]);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    const [c, l] = await Promise.all([fetchCrmCustomers(), withLeads ? fetchLeads() : Promise.resolve([] as CrmLead[])]);
    if (!alive.current) return;
    setCustomers(c);
    setLeads(l);
  }, [withLeads]);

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

  return { status, error, customers, leads, reload, refresh: load };
}
