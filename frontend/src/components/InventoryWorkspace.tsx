import React, { useState } from 'react';
import {
  adjustStock, canManageInventory, createCategory, createProduct, stockIn, updateProduct,
  type CreateProductInput, type InvProduct, type ProductInput,
} from '../lib/inventory';
import { useInventoryData } from '../hooks/useInventoryData';
import type { AuthUser } from '../types/erp';
import { InventoryView } from './InventoryView';

interface InventoryWorkspaceProps {
  user: AuthUser;
}

/** Loads stock from the API and turns clicks into API calls. InventoryView only draws. */
export const InventoryWorkspace: React.FC<InventoryWorkspaceProps> = ({ user }) => {
  const data = useInventoryData();
  const [notice, setNotice] = useState<string | null>(null);

  // The dialogs show the server's reason themselves, so these let errors through.
  const handleCreate = async (input: CreateProductInput) => {
    const p = await createProduct(input);
    await data.refresh();
    setNotice(`${p.name} registered as ${p.sku}${input.openingStock ? ` with ${input.openingStock} in stock` : ''}.`);
  };

  const handleUpdate = async (product: InvProduct, input: ProductInput & { isActive: boolean }) => {
    await updateProduct(product.id, input);
    await data.refresh();
    setNotice(`${input.name} updated.`);
  };

  const handleStockIn = async (product: InvProduct, quantity: number, reference: string) => {
    await stockIn(product.id, quantity, reference);
    await data.refresh();
    setNotice(`${quantity} ${product.unit} received for ${product.name}.`);
  };

  const handleAdjust = async (product: InvProduct, delta: number, reason: string) => {
    await adjustStock(product.id, delta, reason);
    await data.refresh();
    setNotice(`Stock for ${product.name} adjusted by ${delta > 0 ? '+' : ''}${delta}.`);
  };

  const handleCategory = async (name: string) => {
    await createCategory(name);
    await data.refresh();
    setNotice(`Category "${name}" added.`);
  };

  if (data.status === 'loading') {
    return <div role="status" className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">Loading inventory…</div>;
  }

  if (data.status === 'error') {
    return (
      <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-[#B91C1C] space-y-3">
        <p>{data.error}</p>
        <button type="button" onClick={() => void data.reload()} className="px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C]">
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {notice && (
        <div role="status" className="flex items-start justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-[#116B43]">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss message" className="font-medium">Dismiss</button>
        </div>
      )}
      <InventoryView
        products={data.products}
        movements={data.movements}
        categories={data.categories}
        canManage={canManageInventory(user.role)}
        onCreateProduct={handleCreate}
        onUpdateProduct={handleUpdate}
        onStockIn={handleStockIn}
        onAdjust={handleAdjust}
        onCreateCategory={handleCategory}
      />
    </div>
  );
};
