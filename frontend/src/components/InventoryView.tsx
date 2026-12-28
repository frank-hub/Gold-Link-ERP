import React, { useState } from 'react';
import { ArrowDownUp, Pencil, Plus, Search } from 'lucide-react';
import { errorMessages } from '../lib/api';
import type { CreateProductInput, InvCategory, InvMovement, InvProduct, ProductInput } from '../lib/inventory';
import { formatKes } from '../utils/erpLogic';
import { ModalShell } from './ModalShell';
import { StatusTag } from './StatusTag';

interface InventoryViewProps {
  products: InvProduct[];
  movements: InvMovement[];
  categories: InvCategory[];
  /** Inventory officer / admin. Everyone else gets a read-only view. */
  canManage: boolean;
  onCreateProduct: (input: CreateProductInput) => Promise<void>;
  onUpdateProduct: (product: InvProduct, input: ProductInput & { isActive: boolean }) => Promise<void>;
  onStockIn: (product: InvProduct, quantity: number, reference: string) => Promise<void>;
  onAdjust: (product: InvProduct, delta: number, reason: string) => Promise<void>;
  onCreateCategory: (name: string) => Promise<void>;
}

type Tab = 'catalog' | 'movements' | 'categories';

const field = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm';
const label = 'block text-xs font-medium text-slate-700 mb-1';
const primaryBtn =
  'inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C] disabled:opacity-60';
const cancelBtn = 'px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50';

const statusTone = (s: InvProduct['stockStatus']) => (s === 'Out of Stock' ? 'danger' : s === 'Low Stock' ? 'warning' : 'success');

export const InventoryView: React.FC<InventoryViewProps> = ({
  products, movements, categories, canManage, onCreateProduct, onUpdateProduct, onStockIn, onAdjust, onCreateCategory,
}) => {
  const [tab, setTab] = useState<Tab>('catalog');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [lowOnly, setLowOnly] = useState(false);

  const [showAdd, setShowAdd] = useState(false);
  const [editTarget, setEditTarget] = useState<InvProduct | null>(null);
  const [stockTarget, setStockTarget] = useState<InvProduct | null>(null);

  // shared by the three dialogs
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // register / edit product form
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [vatExempt, setVatExempt] = useState(false);
  const [openingStock, setOpeningStock] = useState('0');
  const [minStock, setMinStock] = useState('5');
  const [unit, setUnit] = useState('units');
  const [isActive, setIsActive] = useState(true);

  // stock dialog
  const [moveType, setMoveType] = useState<'STOCK_IN' | 'ADJUSTMENT'>('STOCK_IN');
  const [qty, setQty] = useState('10');
  const [reference, setReference] = useState('');

  // category tab
  const [newCategory, setNewCategory] = useState('');
  const [categoryError, setCategoryError] = useState<string | null>(null);

  const q = search.trim().toLowerCase();
  const filtered = products.filter(
    (p) =>
      (!q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)) &&
      (categoryFilter === 'All' || String(p.categoryId) === categoryFilter) &&
      (!lowOnly || p.stock <= p.minStock)
  );

  const closeDialogs = () => {
    setShowAdd(false);
    setEditTarget(null);
    setStockTarget(null);
    setFormError(null);
    setSaving(false);
  };

  const openAdd = () => {
    setSku(''); setName(''); setDescription(''); setPrice(''); setVatExempt(false);
    setOpeningStock('0'); setMinStock('5'); setUnit('units'); setCategoryId(String(categories[0]?.id ?? ''));
    setFormError(null);
    setShowAdd(true);
  };

  const openEdit = (p: InvProduct) => {
    setSku(p.sku); setName(p.name); setDescription(p.description); setPrice(String(p.unitPrice));
    setVatExempt(p.vatExempt); setMinStock(String(p.minStock)); setUnit(p.unit); setIsActive(p.isActive);
    setCategoryId(String(p.categoryId));
    setFormError(null);
    setEditTarget(p);
  };

  const openStock = (p: InvProduct) => {
    setMoveType('STOCK_IN'); setQty('10'); setReference(''); setFormError(null);
    setStockTarget(p);
  };

  /** Runs a dialog's save, showing the server's reason inside the dialog if it refuses. */
  const submit = async (e: React.FormEvent, action: () => Promise<void>) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      await action();
      closeDialogs();
    } catch (err) {
      setFormError(errorMessages(err).join(' '));
      setSaving(false);
    }
  };

  const productFields = (): ProductInput => ({
    sku: sku.trim(), name: name.trim(), categoryId: Number(categoryId), description: description.trim(),
    unit: unit.trim() || 'units', unitPrice: Number(price), vatExempt, minStock: Math.max(0, Number(minStock) || 0),
  });

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setCategoryError(null);
    try {
      await onCreateCategory(newCategory.trim());
      setNewCategory('');
    } catch (err) {
      setCategoryError(errorMessages(err).join(' '));
    }
  };

  const tabs: { id: Tab; text: string }[] = [
    { id: 'catalog', text: `Equipment Catalog (${products.length})` },
    { id: 'movements', text: `Stock Movement Log (${movements.length})` },
    { id: 'categories', text: `Categories (${categories.length})` },
  ];

  const productDialogFields = (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor="prod-sku" className={label}>SKU Code</label>
          <input id="prod-sku" required value={sku} onChange={(e) => setSku(e.target.value)} placeholder="GLN-ONT-900" className={`${field} font-mono-num`} />
        </div>
        <div>
          <label htmlFor="prod-cat" className={label}>Category</label>
          <select id="prod-cat" required value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={`${field} bg-white`}>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
      </div>
      <div>
        <label htmlFor="prod-name" className={label}>Equipment Name</label>
        <input id="prod-name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Ubiquiti EdgeRouter 12" className={field} />
      </div>
      <div>
        <label htmlFor="prod-desc" className={label}>Technical Description</label>
        <input id="prod-desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="10-port Gigabit router with 2 SFP ports" className={field} />
      </div>
    </>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg" role="tablist" aria-label="Inventory tabs">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`px-4 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                tab === t.id ? 'bg-white text-[#0F233A] shadow-sm' : 'text-slate-600 hover:text-[#0F233A]'
              }`}
            >
              {t.text}
            </button>
          ))}
        </div>
        {canManage && (
          <button type="button" onClick={openAdd} className={`${primaryBtn} whitespace-nowrap`}>
            <Plus className="h-4 w-4" />
            <span>Register Product</span>
          </button>
        )}
      </div>

      {!canManage && (
        <p className="text-xs text-slate-500">You can view stock here. Only the inventory officer or an administrator can change it.</p>
      )}

      {tab === 'catalog' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <label htmlFor="inv-search" className="sr-only">Search inventory</label>
              <input id="inv-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search SKU or equipment..."
                className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-1.5 text-sm focus:border-[#124273] focus:outline-none" />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="inv-category" className="sr-only">Filter by category</label>
              <select id="inv-category" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#0F233A]">
                <option value="All">All Categories</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button type="button" onClick={() => setLowOnly(false)} className={`px-3 py-1 rounded text-xs font-medium ${!lowOnly ? 'bg-white text-[#0F233A] shadow-sm' : 'text-slate-600'}`}>All Stock</button>
                <button type="button" onClick={() => setLowOnly(true)} className={`px-3 py-1 rounded text-xs font-medium ${lowOnly ? 'bg-white text-[#B91C1C] shadow-sm' : 'text-slate-600'}`}>Low / Out</button>
              </div>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">SKU</th>
                  <th className="py-3 px-4">Product & Category</th>
                  <th className="py-3 px-4 text-right">Unit Price</th>
                  <th className="py-3 px-4 text-right">Available</th>
                  <th className="py-3 px-4 text-right">Reorder Min</th>
                  <th className="py-3 px-4">Status</th>
                  {canManage && <th className="py-3 px-4 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((p) => (
                  <tr key={p.id} className={`hover:bg-slate-50/70 ${p.isActive ? '' : 'opacity-60'}`}>
                    <td className="py-3 px-4 font-mono-num text-xs font-semibold text-[#124273]">{p.sku}</td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#0F233A]">{p.name}{!p.isActive && <span className="ml-2 text-[11px] font-normal text-slate-500">(inactive)</span>}</div>
                      <div className="text-xs text-slate-500">{p.category}{p.vatExempt ? ' · VAT exempt' : ''}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-medium">{formatKes(p.unitPrice)}</td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-[#0F233A]">{p.stock} {p.unit}</td>
                    <td className="py-3 px-4 text-right font-mono-num text-slate-500">{p.minStock}</td>
                    <td className="py-3 px-4"><StatusTag label={p.stockStatus} tone={statusTone(p.stockStatus)} /></td>
                    {canManage && (
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button type="button" onClick={() => openEdit(p)} aria-label={`Edit ${p.name}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap">
                            <Pencil className="h-3 w-3" /><span>Edit</span>
                          </button>
                          <button type="button" onClick={() => openStock(p)} aria-label={`Adjust stock for ${p.name}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 text-xs font-medium text-[#124273] hover:bg-slate-50 whitespace-nowrap">
                            <ArrowDownUp className="h-3 w-3" /><span>Stock In / Adjust</span>
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr><td colSpan={canManage ? 7 : 6} className="py-10 text-center text-sm text-slate-500">No equipment records match the active filter.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'movements' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4">Movement Type</th>
                  <th className="py-3 px-4">Reference</th>
                  <th className="py-3 px-4 text-right">Qty Change</th>
                  <th className="py-3 px-4 text-right">Balance</th>
                  <th className="py-3 px-4">Performed By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {movements.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono-num text-xs text-slate-500 whitespace-nowrap">{m.timestamp}</td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#0F233A]">{m.productName}</div>
                      <div className="text-xs font-mono-num text-slate-500">{m.sku}</div>
                    </td>
                    <td className="py-3 px-4"><StatusTag label={m.typeLabel} tone={m.quantityChange > 0 ? 'success' : 'info'} /></td>
                    <td className="py-3 px-4 font-mono-num text-xs text-slate-700">{m.reference}</td>
                    <td className={`py-3 px-4 text-right font-mono-num font-semibold ${m.quantityChange > 0 ? 'text-[#116B43]' : 'text-[#0F233A]'}`}>
                      {m.quantityChange > 0 ? `+${m.quantityChange}` : m.quantityChange}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-slate-600">{m.balanceAfter}</td>
                    <td className="py-3 px-4 text-xs text-slate-600">{m.performedBy}</td>
                  </tr>
                ))}
                {movements.length === 0 && (
                  <tr><td colSpan={7} className="py-10 text-center text-sm text-slate-500">No stock movements yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'categories' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="max-w-xl">
            <h3 className="text-lg font-display font-bold text-[#0F233A]">Equipment Categories</h3>
            <p className="text-sm text-slate-500 mt-1 mb-5">Categories organise the equipment catalog.</p>
            {canManage && (
              <form onSubmit={handleAddCategory} className="space-y-4">
                <div>
                  <label htmlFor="new-category" className={label}>Category Name</label>
                  <input id="new-category" required value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder="e.g. Network Accessories" className={field} />
                </div>
                {categoryError && <p role="alert" className="text-xs text-[#B91C1C]">{categoryError}</p>}
                <button type="submit" className={primaryBtn}><Plus className="h-4 w-4" />Add Category</button>
              </form>
            )}
            <div className="mt-8">
              <h4 className="text-sm font-semibold text-[#0F233A] mb-3">Existing Categories ({categories.length})</h4>
              <div className="flex flex-wrap gap-2">
                {categories.map((c) => (
                  <span key={c.id} className="px-3 py-1.5 rounded-lg bg-slate-100 text-xs font-medium text-slate-700">
                    {c.name} <span className="text-slate-400">· {c.productCount}</span>
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {showAdd && (
        <ModalShell titleId="add-product-title" width="max-w-lg" onClose={closeDialogs}>
          <form
            onSubmit={(e) => submit(e, () => onCreateProduct({ ...productFields(), openingStock: Math.max(0, Number(openingStock) || 0) }))}
            className="space-y-4"
          >
            <h3 id="add-product-title" className="text-lg font-display font-bold text-[#0F233A]">Register New Equipment</h3>
            {productDialogFields}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label htmlFor="prod-price" className={label}>Unit Price (KES)</label>
                <input id="prod-price" type="number" min={1} step="0.01" required value={price} onChange={(e) => setPrice(e.target.value)} className={`${field} font-mono-num`} />
              </div>
              <div>
                <label htmlFor="prod-stock" className={label}>Opening Stock</label>
                <input id="prod-stock" type="number" min={0} value={openingStock} onChange={(e) => setOpeningStock(e.target.value)} className={`${field} font-mono-num`} />
              </div>
              <div>
                <label htmlFor="prod-min" className={label}>Min Level</label>
                <input id="prod-min" type="number" min={0} value={minStock} onChange={(e) => setMinStock(e.target.value)} className={`${field} font-mono-num`} />
              </div>
              <div>
                <label htmlFor="prod-unit" className={label}>Unit</label>
                <input id="prod-unit" value={unit} onChange={(e) => setUnit(e.target.value)} className={field} />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input type="checkbox" checked={vatExempt} onChange={(e) => setVatExempt(e.target.checked)} className="rounded border-slate-300" />
              <span>VAT exempt (no VAT charged on invoices)</span>
            </label>
            {formError && <div role="alert" className="text-xs text-[#B91C1C]">{formError}</div>}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={closeDialogs} className={cancelBtn}>Cancel</button>
              <button type="submit" disabled={saving} className={primaryBtn}>{saving ? 'Saving…' : 'Save Product'}</button>
            </div>
          </form>
        </ModalShell>
      )}

      {editTarget && (
        <ModalShell titleId="edit-product-title" width="max-w-lg" onClose={closeDialogs}>
          <form onSubmit={(e) => submit(e, () => onUpdateProduct(editTarget, { ...productFields(), isActive }))} className="space-y-4">
            <div>
              <h3 id="edit-product-title" className="text-lg font-display font-bold text-[#0F233A]">Edit Equipment</h3>
              <p className="text-xs text-slate-500 mt-0.5">Stock is not edited here. Use Stock In / Adjust so the change is logged.</p>
            </div>
            {productDialogFields}
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="prod-price" className={label}>Unit Price (KES)</label>
                <input id="prod-price" type="number" min={1} step="0.01" required value={price} onChange={(e) => setPrice(e.target.value)} className={`${field} font-mono-num`} />
              </div>
              <div>
                <label htmlFor="prod-min" className={label}>Min Level</label>
                <input id="prod-min" type="number" min={0} value={minStock} onChange={(e) => setMinStock(e.target.value)} className={`${field} font-mono-num`} />
              </div>
              <div>
                <label htmlFor="prod-unit" className={label}>Unit</label>
                <input id="prod-unit" value={unit} onChange={(e) => setUnit(e.target.value)} className={field} />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input type="checkbox" checked={vatExempt} onChange={(e) => setVatExempt(e.target.checked)} className="rounded border-slate-300" />
              <span>VAT exempt</span>
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="rounded border-slate-300" />
              <span>Active (can be sold on invoices)</span>
            </label>
            {formError && <div role="alert" className="text-xs text-[#B91C1C]">{formError}</div>}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={closeDialogs} className={cancelBtn}>Cancel</button>
              <button type="submit" disabled={saving} className={primaryBtn}>{saving ? 'Saving…' : 'Save Changes'}</button>
            </div>
          </form>
        </ModalShell>
      )}

      {stockTarget && (
        <ModalShell titleId="adjust-stock-title" onClose={closeDialogs}>
          <form
            onSubmit={(e) =>
              submit(e, () =>
                moveType === 'STOCK_IN'
                  ? onStockIn(stockTarget, Math.abs(Number(qty)), reference.trim())
                  : onAdjust(stockTarget, Number(qty), reference.trim())
              )
            }
            className="space-y-4"
          >
            <div>
              <h3 id="adjust-stock-title" className="text-lg font-display font-bold text-[#0F233A]">Stock Movement · {stockTarget.sku}</h3>
              <p className="text-xs text-slate-500 mt-0.5">{stockTarget.name} (Current: {stockTarget.stock} {stockTarget.unit})</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="adj-type" className={label}>Movement Type</label>
                <select id="adj-type" value={moveType} onChange={(e) => setMoveType(e.target.value as 'STOCK_IN' | 'ADJUSTMENT')} className={`${field} bg-white`}>
                  <option value="STOCK_IN">Stock-In (Receive)</option>
                  <option value="ADJUSTMENT">Manual Adjustment (+/-)</option>
                </select>
              </div>
              <div>
                <label htmlFor="adj-qty" className={label}>Quantity</label>
                <input id="adj-qty" type="number" required step={1} value={qty} onChange={(e) => setQty(e.target.value)} className={`${field} font-mono-num`} />
              </div>
            </div>
            <div>
              <label htmlFor="adj-ref" className={label}>
                {moveType === 'STOCK_IN' ? 'Purchase Order / Delivery Reference' : 'Reason (required)'}
              </label>
              <input id="adj-ref" required={moveType === 'ADJUSTMENT'} value={reference} onChange={(e) => setReference(e.target.value)}
                placeholder={moveType === 'STOCK_IN' ? 'PO-2026-094' : 'Audit count, damaged in transit…'} className={field} />
              {moveType === 'ADJUSTMENT' && <p className="text-[11px] text-slate-500 mt-1">Use a negative number to remove stock.</p>}
            </div>
            {formError && <div role="alert" className="text-xs text-[#B91C1C]">{formError}</div>}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={closeDialogs} className={cancelBtn}>Cancel</button>
              <button type="submit" disabled={saving} className={primaryBtn}>{saving ? 'Saving…' : 'Apply Stock Update'}</button>
            </div>
          </form>
        </ModalShell>
      )}
    </div>
  );
};
