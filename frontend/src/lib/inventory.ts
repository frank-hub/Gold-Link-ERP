/**
 * Inventory module: API shapes, conversion to screen shapes, and the calls themselves.
 * The backend lives under /api/v1/inventory/. Stock only changes through movements on the server.
 */
import type { UserRole } from '../types/erp';
import { api, listAll } from './api';
import { DISPLAY_TIME_ZONE } from './hr';

/** Inventory officers and admins change stock; Finance, Sales and Management can look. */
export const canManageInventory = (role: UserRole): boolean =>
  role === 'Super Administrator' || role === 'Inventory Officer';

export type StockStatus = 'In Stock' | 'Low Stock' | 'Out of Stock';
export type MovementType = 'STOCK_IN' | 'ADJUSTMENT' | 'SALE' | 'RETURN';

interface ApiProduct {
  id: number;
  sku: string;
  name: string;
  category: number;
  category_name: string;
  description: string;
  unit: string;
  unit_price: string;
  vat_exempt: boolean;
  min_stock: number;
  stock: number;
  stock_status: StockStatus;
  is_active: boolean;
}

interface ApiCategory {
  id: number;
  name: string;
  product_count: number;
}

interface ApiMovement {
  id: number;
  product: number;
  product_name: string;
  sku: string;
  type: MovementType;
  type_label: string;
  quantity_change: number;
  balance_after: number;
  reference: string;
  performed_by_name: string;
  created_at: string;
}

export interface InvProduct {
  id: number;
  sku: string;
  name: string;
  categoryId: number;
  category: string;
  description: string;
  unit: string;
  unitPrice: number;
  vatExempt: boolean;
  minStock: number;
  stock: number;
  stockStatus: StockStatus;
  isActive: boolean;
}

export interface InvCategory {
  id: number;
  name: string;
  productCount: number;
}

export interface InvMovement {
  id: number;
  productId: number;
  productName: string;
  sku: string;
  type: MovementType;
  typeLabel: string;
  quantityChange: number;
  balanceAfter: number;
  reference: string;
  performedBy: string;
  timestamp: string;
}

export const mapProduct = (p: ApiProduct): InvProduct => ({
  id: p.id,
  sku: p.sku,
  name: p.name,
  categoryId: p.category,
  category: p.category_name,
  description: p.description,
  unit: p.unit,
  unitPrice: Number(p.unit_price),
  vatExempt: p.vat_exempt,
  minStock: p.min_stock,
  stock: p.stock,
  stockStatus: p.stock_status,
  isActive: p.is_active,
});

/** "14 Dec 2026, 08:11", always in Nairobi time so everyone sees the same clock. */
export function formatStamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: DISPLAY_TIME_ZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
}

export const mapMovement = (m: ApiMovement): InvMovement => ({
  id: m.id,
  productId: m.product,
  productName: m.product_name,
  sku: m.sku,
  type: m.type,
  typeLabel: m.type_label,
  quantityChange: m.quantity_change,
  balanceAfter: m.balance_after,
  reference: m.reference,
  performedBy: m.performed_by_name,
  timestamp: formatStamp(m.created_at),
});

// ------------------------------------------------------------------------------ calls
export const fetchProducts = async (): Promise<InvProduct[]> => (await listAll<ApiProduct>('inventory/products/')).map(mapProduct);

export const fetchCategories = async (): Promise<InvCategory[]> =>
  (await listAll<ApiCategory>('inventory/categories/')).map((c) => ({ id: c.id, name: c.name, productCount: c.product_count }));

export const fetchMovements = async (): Promise<InvMovement[]> =>
  (await listAll<ApiMovement>('inventory/movements/')).map(mapMovement);

export interface ProductInput {
  sku: string;
  name: string;
  categoryId: number;
  description: string;
  unit: string;
  unitPrice: number;
  vatExempt: boolean;
  minStock: number;
}

export interface CreateProductInput extends ProductInput {
  openingStock: number;
}

const productBody = (i: ProductInput) => ({
  sku: i.sku,
  name: i.name,
  category: i.categoryId,
  description: i.description,
  unit: i.unit,
  unit_price: i.unitPrice,
  vat_exempt: i.vatExempt,
  min_stock: i.minStock,
});

export const createProduct = async (input: CreateProductInput): Promise<InvProduct> =>
  mapProduct(await api.post<ApiProduct>('inventory/products/', { ...productBody(input), opening_stock: input.openingStock }));

export const updateProduct = async (id: number, input: ProductInput & { isActive: boolean }): Promise<InvProduct> =>
  mapProduct(await api.patch<ApiProduct>(`inventory/products/${id}/`, { ...productBody(input), is_active: input.isActive }));

export const stockIn = (productId: number, quantity: number, reference: string) =>
  api.post(`inventory/products/${productId}/stock-in/`, { quantity, reference });

export const adjustStock = (productId: number, delta: number, reference: string) =>
  api.post(`inventory/products/${productId}/adjust/`, { delta, reference });

export const createCategory = (name: string) => api.post<ApiCategory>('inventory/categories/', { name });
