import React, { useState } from 'react';
import { Plus, Search, ArrowDownUp } from 'lucide-react';
import type { Product, ProductCategory, StockMovement } from '../types/erp';
import { computeInventoryStatus, formatKes } from '../utils/erpLogic';
import { StatusTag } from './StatusTag';

interface InventoryViewProps {
  products: Product[];
  movements: StockMovement[];
  onAddProduct: (product: Omit<Product, 'id'>) => void;
  onAdjustStock: (
    productId: string,
    delta: number,
    type: 'Stock-In' | 'Adjustment',
    reference: string
  ) => void;
}

const CATEGORIES: ProductCategory[] = [
  'Routers & Gateways',
  'ONT / ONU Devices',
  'Optical Transceivers',
  'Fiber Cabling & Patch',
  'Splicing & Test Tools',
  'Switches & OLT',
];

export const InventoryView: React.FC<InventoryViewProps> = ({
  products,
  movements,
  onAddProduct,
  onAdjustStock,
}) => {
  const [activeTab, setActiveTab] = useState<
  'catalog' | 'movements' | 'categories'
>('catalog');

const [categories, setCategories] = useState<string[]>(CATEGORIES);
const [newCategoryName, setNewCategoryName] = useState('');
const [categoryError, setCategoryError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [stockFilter, setStockFilter] = useState<'All' | 'Low'>('All');

  const [showAddModal, setShowAddModal] = useState(false);
  const [adjustTarget, setAdjustTarget] = useState<Product | null>(null);
  const [adjustType, setAdjustType] = useState<'Stock-In' | 'Adjustment'>('Stock-In');
  const [adjustQty, setAdjustQty] = useState('10');
  const [adjustRef, setAdjustRef] = useState('');

  const [newSku, setNewSku] = useState('');
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<ProductCategory>('ONT / ONU Devices');
  const [newDesc, setNewDesc] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [newStock, setNewStock] = useState('10');
  const [newMinStock, setNewMinStock] = useState('5');
  const [newUnit, setNewUnit] = useState('units');
  const [formError, setFormError] = useState<string | null>(null);

  const filteredProducts = products.filter((p) => {
    const q = search.trim().toLowerCase();
    const matchesQ =
      !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q);
    const matchesCat = categoryFilter === 'All' || p.category === categoryFilter;
    const matchesLow = stockFilter === 'All' || p.stock <= p.minStock;
    return matchesQ && matchesCat && matchesLow;
  });

  const handleCreateProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSku.trim() || !newName.trim() || Number(newPrice) <= 0) {
      setFormError('SKU, product name, and valid unit price are required.');
      return;
    }
    onAddProduct({
      sku: newSku.trim().toUpperCase(),
      name: newName.trim(),
      category: newCategory,
      description: newDesc.trim() || 'Telecommunications networking equipment',
      unitPrice: Number(newPrice),
      stock: Math.max(0, Number(newStock) || 0),
      minStock: Math.max(1, Number(newMinStock) || 5),
      unit: newUnit.trim() || 'units',
    });
    setShowAddModal(false);
    setNewSku('');
    setNewName('');
    setNewDesc('');
    setNewPrice('');
    setFormError(null);
  };
  const handleAddCategory = (e: React.FormEvent) => {
  e.preventDefault();

  const category = newCategoryName.trim();

  if (!category) {
    setCategoryError('Please enter a category name.');
    return;
  }

  const exists = categories.some(
    (c) => c.toLowerCase() === category.toLowerCase()
  );

  if (exists) {
    setCategoryError('This category already exists.');
    return;
  }

  setCategories((prev) => [...prev, category]);
  setNewCategoryName('');
  setCategoryError(null);
};

  const handleApplyAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    const qty = Number(adjustQty);
    if (!qty || isNaN(qty)) return;
    const delta = adjustType === 'Stock-In' ? Math.abs(qty) : qty;
    onAdjustStock(
      adjustTarget.id,
      delta,
      adjustType,
      adjustRef.trim() || (adjustType === 'Stock-In' ? 'PO-2026-NEW' : 'ADJ-2026-MAN')
    );
    setAdjustTarget(null);
    setAdjustQty('10');
    setAdjustRef('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg" role="tablist" aria-label="Inventory tabs">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'catalog'}
            onClick={() => setActiveTab('catalog')}
            className={`px-4 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'catalog'
                ? 'bg-white text-[#0F233A] shadow-sm'
                : 'text-slate-600 hover:text-[#0F233A]'
            }`}
          >
            Equipment Catalog ({products.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'movements'}
            onClick={() => setActiveTab('movements')}
            className={`px-4 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'movements'
                ? 'bg-white text-[#0F233A] shadow-sm'
                : 'text-slate-600 hover:text-[#0F233A]'
            }`}
          >
            Stock Movement Log ({movements.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'categories'}
            onClick={() => setActiveTab('categories')}
            className={`px-4 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'categories'
                ? 'bg-white text-[#0F233A] shadow-sm'
                : 'text-slate-600 hover:text-[#0F233A]'
            }`}
          >
            Add Category ({categories.length})
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C] transition-colors whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          <span>Register Product</span>
        </button>
      </div>

      {activeTab === 'catalog' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <label htmlFor="inv-search" className="sr-only">Search inventory</label>
              <input
                id="inv-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search SKU or equipment..."
                className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-1.5 text-sm focus:border-[#124273] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="inv-category" className="sr-only">Filter by category</label>
              <select
                id="inv-category"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#0F233A]"
              >
                <option value="All">All Categories</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setStockFilter('All')}
                  className={`px-3 py-1 rounded text-xs font-medium ${
                    stockFilter === 'All' ? 'bg-white text-[#0F233A] shadow-sm' : 'text-slate-600'
                  }`}
                >
                  All Stock
                </button>
                <button
                  type="button"
                  onClick={() => setStockFilter('Low')}
                  className={`px-3 py-1 rounded text-xs font-medium ${
                    stockFilter === 'Low' ? 'bg-white text-[#B91C1C] shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Low / Out
                </button>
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
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredProducts.map((p) => {
                  const status = computeInventoryStatus(p.stock, p.minStock);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono-num text-xs font-semibold text-[#124273]">
                        {p.sku}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#0F233A]">{p.name}</div>
                        <div className="text-xs text-slate-500">{p.category}</div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-medium">
                        {formatKes(p.unitPrice)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-semibold text-[#0F233A]">
                        {p.stock} {p.unit}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-slate-500">
                        {p.minStock}
                      </td>
                      <td className="py-3 px-4">
                        <StatusTag
                          label={status}
                          tone={
                            status === 'Out of Stock'
                              ? 'danger'
                              : status === 'Low Stock'
                              ? 'warning'
                              : 'success'
                          }
                        />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setAdjustTarget(p);
                            setAdjustType('Stock-In');
                            setAdjustQty('10');
                          }}
                          aria-label={`Adjust stock for ${p.name}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 text-xs font-medium text-[#124273] hover:bg-slate-50 whitespace-nowrap"
                        >
                          <ArrowDownUp className="h-3 w-3" />
                          <span>Stock In / Adjust</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {filteredProducts.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-sm text-slate-500">
                      No equipment records match the active filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ): activeTab === 'movements' ? (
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
                    <th className="py-3 px-4">Performed By</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100 text-sm">
                  {movements.map((mov) => (
                    <tr key={mov.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono-num text-xs text-slate-500">
                        {mov.timestamp}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#0F233A]">{mov.productName}</div>
                        <div className="text-xs font-mono-num text-slate-500">{mov.sku}</div>
                      </td>
                      <td className="py-3 px-4">
                        <StatusTag
                          label={mov.type}
                          tone={mov.quantityChange > 0 ? 'success' : 'info'}
                          showIcon={false}
                        />
                      </td>
                      <td className="py-3 px-4 font-mono-num text-xs text-slate-700">
                        {mov.reference}
                      </td>
                      <td className={`py-3 px-4 text-right font-mono-num font-semibold ${
                        mov.quantityChange > 0 ? 'text-[#116B43]' : 'text-[#0F233A]'
                      }`}>
                        {mov.quantityChange > 0 ? `+${mov.quantityChange}` : mov.quantityChange}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        {mov.performedBy}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="max-w-xl">
              <h3 className="text-lg font-display font-bold text-[#0F233A]">
                Add Equipment Category
              </h3>

              <p className="text-sm text-slate-500 mt-1 mb-5">
                Create categories to organise your equipment inventory.
              </p>

              <form onSubmit={handleAddCategory} className="space-y-4">
                <div>
                  <label
                    htmlFor="new-category"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Category Name
                  </label>

                  <input
                    id="new-category"
                    type="text"
                    required
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    placeholder="e.g. Network Accessories"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                {categoryError && (
                  <p role="alert" className="text-xs text-[#B91C1C]">
                    {categoryError}
                  </p>
                )}

                <button
                  type="submit"
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C]"
                >
                  <Plus className="h-4 w-4" />
                  Add Category
                </button>
              </form>

              <div className="mt-8">
                <h4 className="text-sm font-semibold text-[#0F233A] mb-3">
                  Existing Categories ({categories.length})
                </h4>

                <div className="flex flex-wrap gap-2">
                  {categories.map((category) => (
                    <span
                      key={category}
                      className="px-3 py-1.5 rounded-lg bg-slate-100 text-xs font-medium text-slate-700"
                    >
                      {category}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

      {/* Register Product Modal */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-product-title"
        >
          <form
            onSubmit={handleCreateProduct}
            className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4"
          >
            <h3 id="add-product-title" className="text-lg font-display font-bold text-[#0F233A]">
              Register New Equipment
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="prod-sku" className="block text-xs font-medium text-slate-700 mb-1">
                  SKU Code
                </label>
                <input
                  id="prod-sku"
                  type="text"
                  required
                  value={newSku}
                  onChange={(e) => setNewSku(e.target.value)}
                  placeholder="GLN-ONT-900"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-num"
                />
              </div>
              <div>
                <label htmlFor="prod-cat" className="block text-xs font-medium text-slate-700 mb-1">
                  Category
                </label>
                <select
                  id="prod-cat"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as ProductCategory)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="prod-name" className="block text-xs font-medium text-slate-700 mb-1">
                Equipment Name
              </label>
              <input
                id="prod-name"
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Ubiquiti EdgeRouter 12"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="prod-desc" className="block text-xs font-medium text-slate-700 mb-1">
                Technical Description
              </label>
              <input
                id="prod-desc"
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="10-port Gigabit router with 2 SFP ports"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label htmlFor="prod-price" className="block text-xs font-medium text-slate-700 mb-1">
                  Unit Price (KES)
                </label>
                <input
                  id="prod-price"
                  type="number"
                  min={1}
                  required
                  value={newPrice}
                  onChange={(e) => setNewPrice(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-num"
                />
              </div>
              <div>
                <label htmlFor="prod-stock" className="block text-xs font-medium text-slate-700 mb-1">
                  Opening Stock
                </label>
                <input
                  id="prod-stock"
                  type="number"
                  min={0}
                  value={newStock}
                  onChange={(e) => setNewStock(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-num"
                />
              </div>
              <div>
                <label htmlFor="prod-min" className="block text-xs font-medium text-slate-700 mb-1">
                  Min Level
                </label>
                <input
                  id="prod-min"
                  type="number"
                  min={1}
                  value={newMinStock}
                  onChange={(e) => setNewMinStock(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-num"
                />
              </div>
              <div>
                <label htmlFor="prod-unit" className="block text-xs font-medium text-slate-700 mb-1">
                  Unit
                </label>
                <input
                  id="prod-unit"
                  type="text"
                  value={newUnit}
                  onChange={(e) => setNewUnit(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            {formError && (
              <div role="alert" className="text-xs text-[#B91C1C]">
                {formError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C]"
              >
                Save Product
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Stock Adjustment Modal */}
      {adjustTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="adjust-stock-title"
        >
          <form
            onSubmit={handleApplyAdjustment}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <div>
              <h3 id="adjust-stock-title" className="text-lg font-display font-bold text-[#0F233A]">
                Stock Movement · {adjustTarget.sku}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {adjustTarget.name} (Current: {adjustTarget.stock} {adjustTarget.unit})
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="adj-type" className="block text-xs font-medium text-slate-700 mb-1">
                  Movement Type
                </label>
                <select
                  id="adj-type"
                  value={adjustType}
                  onChange={(e) => setAdjustType(e.target.value as 'Stock-In' | 'Adjustment')}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="Stock-In">Stock-In (Receive)</option>
                  <option value="Adjustment">Manual Adjustment (+/-)</option>
                </select>
              </div>
              <div>
                <label htmlFor="adj-qty" className="block text-xs font-medium text-slate-700 mb-1">
                  Quantity
                </label>
                <input
                  id="adj-qty"
                  type="number"
                  required
                  value={adjustQty}
                  onChange={(e) => setAdjustQty(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-num"
                />
              </div>
            </div>

            <div>
              <label htmlFor="adj-ref" className="block text-xs font-medium text-slate-700 mb-1">
                Purchase Order / Reason Reference
              </label>
              <input
                id="adj-ref"
                type="text"
                value={adjustRef}
                onChange={(e) => setAdjustRef(e.target.value)}
                placeholder="PO-2026-094 or Audit count"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#124273] text-white text-xs font-medium hover:bg-[#0B2B4C]"
              >
                Apply Stock Update
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
