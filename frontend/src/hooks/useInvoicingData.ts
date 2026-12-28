import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessages } from '../lib/api';
import { fetchProducts, type InvProduct } from '../lib/inventory';
import { fetchCustomers, fetchInvoices, type InvCustomer, type InvInvoice } from '../lib/invoicing';

export interface InvoicingData {
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  invoices: InvInvoice[];
  customers: InvCustomer[];
  /** Active products for the line-item picker, with live stock. */
  products: InvProduct[];
  reload: () => Promise<void>;
  /** After any change: invoices move and so does stock. */
  refresh: () => Promise<void>;
}

export function useInvoicingData(): InvoicingData {
  const [status, setStatus] = useState<InvoicingData['status']>('loading');
  const [error, setError] = useState<string | null>(null);
  const [invoices, setInvoices] = useState<InvInvoice[]>([]);
  const [customers, setCustomers] = useState<InvCustomer[]>([]);
  const [products, setProducts] = useState<InvProduct[]>([]);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    const [inv, cust, prod] = await Promise.all([fetchInvoices(), fetchCustomers(), fetchProducts()]);
    if (!alive.current) return;
    setInvoices(inv);
    setCustomers(cust);
    setProducts(prod.filter((p) => p.isActive));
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

  return { status, error, invoices, customers, products, reload, refresh: load };
}
