import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessages } from '../lib/api';
import { fetchProducts, type InvProduct } from '../lib/inventory';
import { fetchCustomers, type InvCustomer } from '../lib/invoicing';
import { fetchPosSales, type PosRange, type PosSale } from '../lib/pos';

export interface PosData {
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  products: InvProduct[];
  customers: InvCustomer[];
  sales: PosSale[];
  range: PosRange;
  setRange: (range: PosRange) => void;
  reload: () => Promise<void>;
  /** After a sale or void: stock moved, so reload products and the history together. */
  refresh: () => Promise<void>;
}

/** Products (live stock), saved customers and the sales history for the till. */
export function usePosData(opts: { withCatalog: boolean }): PosData {
  const [status, setStatus] = useState<PosData['status']>('loading');
  const [error, setError] = useState<string | null>(null);
  const [products, setProducts] = useState<InvProduct[]>([]);
  const [customers, setCustomers] = useState<InvCustomer[]>([]);
  const [sales, setSales] = useState<PosSale[]>([]);
  const [range, setRangeState] = useState<PosRange>('today');
  const alive = useRef(true);
  const rangeRef = useRef<PosRange>('today');

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    const [history, prod, cust] = await Promise.all([
      fetchPosSales(rangeRef.current),
      opts.withCatalog ? fetchProducts() : Promise.resolve([] as InvProduct[]),
      opts.withCatalog ? fetchCustomers() : Promise.resolve([] as InvCustomer[]),
    ]);
    if (!alive.current) return;
    setSales(history);
    setProducts(prod.filter((p) => p.isActive));
    setCustomers(cust);
  }, [opts.withCatalog]);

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

  const setRange = useCallback(
    (next: PosRange) => {
      rangeRef.current = next;
      setRangeState(next);
      fetchPosSales(next).then((rows) => alive.current && rangeRef.current === next && setSales(rows), () => undefined);
    },
    []
  );

  return { status, error, products, customers, sales, range, setRange, reload, refresh: load };
}
