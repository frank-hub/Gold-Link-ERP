import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessages } from '../lib/api';
import { fetchCategories, fetchMovements, fetchProducts, type InvCategory, type InvMovement, type InvProduct } from '../lib/inventory';

export interface InventoryData {
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  products: InvProduct[];
  categories: InvCategory[];
  movements: InvMovement[];
  /** Load everything again (Retry button). */
  reload: () => Promise<void>;
  /** After any change: stock, movements and category counts all move together. */
  refresh: () => Promise<void>;
}

export function useInventoryData(): InventoryData {
  const [status, setStatus] = useState<InventoryData['status']>('loading');
  const [error, setError] = useState<string | null>(null);
  const [products, setProducts] = useState<InvProduct[]>([]);
  const [categories, setCategories] = useState<InvCategory[]>([]);
  const [movements, setMovements] = useState<InvMovement[]>([]);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    const [p, c, m] = await Promise.all([fetchProducts(), fetchCategories(), fetchMovements()]);
    if (!alive.current) return;
    setProducts(p);
    setCategories(c);
    setMovements(m);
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

  return { status, error, products, categories, movements, reload, refresh: load };
}
