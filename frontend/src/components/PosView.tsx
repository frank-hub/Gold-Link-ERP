import React, { useState } from 'react';
import { Minus, Plus, Search, ShoppingBag, Smartphone, Trash2, CheckCircle2, Printer } from 'lucide-react';
import type {
  Customer,
  LineItem,
  PaymentMethod,
  PosTransaction,
  Product,
} from '../types/erp';
import { calculateLineTotals, computeInventoryStatus, formatKes } from '../utils/erpLogic';
import { StatusTag } from './StatusTag';

const playAddToCartSound = () => {
  try {
    const audioContext = new window.AudioContext();

    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();

    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(880, audioContext.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(
      1320,
      audioContext.currentTime + 0.08
    );

    gainNode.gain.setValueAtTime(0.0001, audioContext.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(
      0.12,
      audioContext.currentTime + 0.01
    );
    gainNode.gain.exponentialRampToValueAtTime(
      0.0001,
      audioContext.currentTime + 0.16
    );

    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);

    oscillator.start();
    oscillator.stop(audioContext.currentTime + 0.16);

    oscillator.onended = () => {
      void audioContext.close();
    };
  } catch (error) {
    console.warn('Could not play add-to-cart sound:', error);
  }
};


interface PosViewProps {
  products: Product[];
  customers: Customer[];
  transactions: PosTransaction[];
  onCheckout: (input: {
    items: LineItem[];
    discount: number;
    customerId: string;
    customerName: string;
    customerPhone: string;
    paymentMethod: PaymentMethod;
    sendSmsReceipt: boolean;
  }) => { ok: boolean; error?: string; transaction?: PosTransaction };
}

export const PosView: React.FC<PosViewProps> = ({
  products,
  customers,
  transactions,
  onCheckout,
}) => {
  const [activeTab, setActiveTab] = useState<'terminal' | 'history'>('terminal');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<LineItem[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState(customers[0]?.id ?? 'walk-in');
  const [customerPhone, setCustomerPhone] = useState(customers[0]?.phone ?? '');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('M-Pesa');
  const [discountInput, setDiscountInput] = useState('0');
  const [sendSmsReceipt, setSendSmsReceipt] = useState(true);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [lastReceipt, setLastReceipt] = useState<PosTransaction | null>(null);

  const filteredProducts = products.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q)
    );
  });

  const handleCustomerSelect = (custId: string) => {
    setSelectedCustomerId(custId);
    const found = customers.find((c) => c.id === custId);
    if (found) {
      setCustomerPhone(found.phone);
    } else {
      setCustomerPhone('');
    }
  };

const addToCart = (product: Product) => {
  setCheckoutError(null);

  if (product.stock <= 0) return;

  const existing = cart.find((i) => i.productId === product.id);

  // Don't play a sound if the product has reached its stock limit.
  if (existing && existing.quantity >= product.stock) return;

  setCart((prev) => {
    const existingItem = prev.find((i) => i.productId === product.id);

    if (existingItem) {
      return prev.map((i) =>
        i.productId === product.id
          ? { ...i, quantity: i.quantity + 1 }
          : i
      );
    }

    return [
      ...prev,
      {
        productId: product.id,
        sku: product.sku,
        name: product.name,
        quantity: 1,
        unitPrice: product.unitPrice,
      },
    ];
  });

  playAddToCartSound();
};

  const updateCartQty = (productId: string, delta: number) => {
    const prod = products.find((p) => p.id === productId);
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.productId !== productId) return item;
          const nextQty = item.quantity + delta;
          if (nextQty <= 0) return null;
          if (prod && nextQty > prod.stock) return item;
          return { ...item, quantity: nextQty };
        })
        .filter((x): x is LineItem => x !== null)
    );
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.productId !== productId));
  };

  const discount = Number(discountInput) || 0;
  const totals = calculateLineTotals(cart, discount);

  const handleCompleteSale = (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError(null);
    const customer = customers.find((c) => c.id === selectedCustomerId);
    const res = onCheckout({
      items: cart,
      discount,
      customerId: customer?.id ?? 'walk-in',
      customerName: customer?.name ?? 'Walk-In Customer',
      customerPhone,
      paymentMethod,
      sendSmsReceipt,
    });

    if (!res.ok) {
      setCheckoutError(res.error ?? 'Could not complete sale.');
      return;
    }

    setCart([]);
    setDiscountInput('0');
    if (res.transaction) {
      setLastReceipt(res.transaction);
    }
  };

  const todayTotal = transactions.reduce((s, t) => s + t.total, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg" role="tablist" aria-label="POS views">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'terminal'}
            onClick={() => setActiveTab('terminal')}
            className={`px-4 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'terminal'
                ? 'bg-white text-[#0F233A] shadow-sm'
                : 'text-slate-600 hover:text-[#0F233A]'
            }`}
          >
            POS Checkout Terminal
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'history'}
            onClick={() => setActiveTab('history')}
            className={`px-4 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'history'
                ? 'bg-white text-[#0F233A] shadow-sm'
                : 'text-slate-600 hover:text-[#0F233A]'
            }`}
          >
            Transaction History ({transactions.length})
          </button>
        </div>

        <div className="text-xs text-slate-600 font-mono-num">
          Recorded POS Volume: <span className="font-semibold text-[#0F233A]">{formatKes(todayTotal)}</span>
        </div>
      </div>

      {activeTab === 'terminal' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Equipment Selection Grid */}
          <div className="xl:col-span-7 space-y-4">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <label htmlFor="pos-product-search" className="sr-only">
                Search equipment by name, SKU, or category
              </label>
              <input
                id="pos-product-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search routers, ONTs, SFP+ modules, or SKU..."
                className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2.5 text-sm text-[#0F233A] placeholder:text-slate-400 focus:border-[#124273] focus:outline-none focus:ring-2 focus:ring-[#124273]/20"
              />
            </div>

            {filteredProducts.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500 bg-white border border-slate-200 rounded-xl">
                No matching networking equipment found for "{search}".
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {filteredProducts.map((product) => {
                  const status = computeInventoryStatus(product.stock, product.minStock);
                  const outOfStock = product.stock <= 0;
                  const inCart = cart.find((c) => c.productId === product.id);

                  return (
                    <div
                      key={product.id}
                      className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3 hover:border-[#1594B3]/60 transition-colors"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-mono-num text-[11px] text-slate-500">
                            {product.sku}
                          </span>
                          <StatusTag
                            label={`${product.stock} ${product.unit}`}
                            tone={
                              status === 'Out of Stock'
                                ? 'danger'
                                : status === 'Low Stock'
                                ? 'warning'
                                : 'success'
                            }
                            showIcon={false}
                          />
                        </div>
                        <h3 className="mt-1.5 text-sm font-semibold text-[#0F233A] leading-snug">
                          {product.name}
                        </h3>
                        <p className="mt-1 text-xs text-slate-500 line-clamp-2">
                          {product.description}
                        </p>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                        <span className="font-mono-num text-sm font-bold text-[#124273]">
                          {formatKes(product.unitPrice)}
                        </span>
                        <button
                          type="button"
                          disabled={outOfStock}
                          onClick={() => addToCart(product)}
                          aria-label={`Add ${product.name} to cart`}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                            outOfStock
                              ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                              : 'bg-[#124273] text-white hover:bg-[#0B2B4C]'
                          }`}
                        >
                          {outOfStock
                            ? 'Out of Stock'
                            : inCart
                            ? `In Cart (${inCart.quantity})`
                            : 'Add to Cart'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Checkout Panel */}
          <form
            onSubmit={handleCompleteSale}
            className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-4 w-4 text-[#D19A1B]" aria-hidden="true" />
                <h2 className="text-base font-display font-bold text-[#0F233A]">
                  Checkout Cart
                </h2>
              </div>
              <span className="text-xs text-slate-500 font-mono-num">
                {cart.reduce((s, i) => s + i.quantity, 0)} items
              </span>
            </div>

            {cart.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
                Select equipment from the catalog to start a sale.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto pr-1">
                {cart.map((item) => (
                  <div key={item.productId} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#0F233A] truncate">
                        {item.name}
                      </div>
                      <div className="text-xs text-slate-500 font-mono-num">
                        {formatKes(item.unitPrice)} each
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.productId, -1)}
                        aria-label={`Decrease quantity for ${item.name}`}
                        className="h-7 w-7 rounded border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-7 text-center font-mono-num text-xs font-semibold">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.productId, 1)}
                        aria-label={`Increase quantity for ${item.name}`}
                        className="h-7 w-7 rounded border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeFromCart(item.productId)}
                        aria-label={`Remove ${item.name} from cart`}
                        className="h-7 w-7 rounded text-slate-400 hover:text-[#B91C1C] flex items-center justify-center"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-3 pt-2 border-t border-slate-200">
              <div>
                <label htmlFor="pos-customer" className="block text-xs font-medium text-slate-700 mb-1">
                  Customer Account
                </label>
                <select
                  id="pos-customer"
                  value={selectedCustomerId}
                  onChange={(e) => handleCustomerSelect(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#0F233A] focus:border-[#124273] focus:outline-none"
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.type})
                    </option>
                  ))}
                  <option value="walk-in">Walk-In Customer</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pos-payment-method" className="block text-xs font-medium text-slate-700 mb-1">
                    Payment Method
                  </label>
                  <select
                    id="pos-payment-method"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#0F233A] focus:border-[#124273] focus:outline-none"
                  >
                    <option value="M-Pesa">M-Pesa (Daraja)</option>
                    <option value="Bank Transfer">Bank Transfer / EFT</option>
                    <option value="Cash">Cash</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="pos-discount" className="block text-xs font-medium text-slate-700 mb-1">
                    Discount (KES)
                  </label>
                  <input
                    id="pos-discount"
                    type="number"
                    min={0}
                    value={discountInput}
                    onChange={(e) => setDiscountInput(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-num text-[#0F233A] focus:border-[#124273] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="pos-phone" className="block text-xs font-medium text-slate-700 mb-1">
                  {paymentMethod === 'M-Pesa'
                    ? 'M-Pesa Phone Number (STK Push & SMS Receipt)'
                    : 'Customer Phone (Optional for SMS Receipt)'}
                </label>
                <div className="relative">
                  <Smartphone className="h-4 w-4 text-[#1594B3] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    id="pos-phone"
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="0712345678"
                    className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm font-mono-num text-[#0F233A] focus:border-[#124273] focus:outline-none"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sendSmsReceipt}
                  onChange={(e) => setSendSmsReceipt(e.target.checked)}
                  className="rounded border-slate-300 text-[#124273] focus:ring-[#124273]"
                />
                <span>Send automated SMS receipt upon payment confirmation</span>
              </label>
            </div>

            <div className="bg-[#F8FAFC] border border-slate-200 rounded-lg p-4 space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-mono-num">{formatKes(totals.subtotal)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Discount</span>
                <span className="font-mono-num">- {formatKes(totals.discount)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>VAT (16%)</span>
                <span className="font-mono-num">{formatKes(totals.tax)}</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-[#0F233A] pt-2 border-t border-slate-200">
                <span>Total Payable</span>
                <span className="font-mono-num text-[#124273]">{formatKes(totals.total)}</span>
              </div>
            </div>

            {checkoutError && (
              <div role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
                {checkoutError}
              </div>
            )}

            <button
              type="submit"
              className="w-full py-2.5 px-4 rounded-lg bg-[#D19A1B] hover:bg-[#B88412] text-[#0F233A] font-semibold text-sm transition-colors"
            >
              {paymentMethod === 'M-Pesa'
                ? 'Process M-Pesa Payment & Complete Sale'
                : 'Complete Sale & Update Inventory'}
            </button>
          </form>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Receipt No</th>
                  <th className="py-3 px-4">Date & Cashier</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Items</th>
                  <th className="py-3 px-4">Payment</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {transactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono-num text-xs font-semibold text-[#124273]">
                      {tx.receiptNo}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      <div className="font-mono-num">{tx.timestamp}</div>
                      <div>{tx.cashier}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#0F233A]">{tx.customerName}</div>
                      <div className="text-xs text-slate-500 font-mono-num">{tx.customerPhone}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {tx.items.map((i) => `${i.quantity}x ${i.sku}`).join(', ')}
                    </td>
                    <td className="py-3 px-4">
                      <StatusTag
                        label={
                          tx.paymentMethod === 'M-Pesa' && tx.mpesaRef
                            ? `M-Pesa · ${tx.mpesaRef}`
                            : tx.paymentMethod
                        }
                        tone={tx.paymentMethod === 'M-Pesa' ? 'info' : 'neutral'}
                        showIcon={false}
                      />
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-[#0F233A]">
                      {formatKes(tx.total)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setLastReceipt(tx)}
                        aria-label={`View receipt ${tx.receiptNo}`}
                        className="text-xs font-medium text-[#124273] hover:text-[#1594B3]"
                      >
                        Receipt
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Digital Receipt Modal */}
      {lastReceipt && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pos-receipt-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#116B43]">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Sale Recorded & Inventory Updated</span>
                </div>
                <h3 id="pos-receipt-title" className="text-lg font-display font-bold text-[#0F233A] mt-1">
                  Receipt {lastReceipt.receiptNo}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print</span>
              </button>
            </div>

            <div className="text-xs text-slate-600 space-y-1">
              <div>Customer: <span className="font-medium text-[#0F233A]">{lastReceipt.customerName}</span></div>
              <div>Payment: <span className="font-medium text-[#0F233A]">{lastReceipt.paymentMethod}{lastReceipt.mpesaRef ? ` (${lastReceipt.mpesaRef})` : ''}</span></div>
              <div>SMS Notification: <span className="font-medium text-[#0F233A]">{lastReceipt.smsSent ? `Sent to ${lastReceipt.customerPhone}` : 'Not requested'}</span></div>
            </div>

            <div className="border-t border-b border-slate-200 py-3 space-y-2 text-xs">
              {lastReceipt.items.map((item) => (
                <div key={item.productId} className="flex justify-between gap-2">
                  <span>{item.quantity} x {item.name}</span>
                  <span className="font-mono-num font-medium">{formatKes(item.quantity * item.unitPrice)}</span>
                </div>
              ))}
            </div>

            <div className="space-y-1 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-mono-num">{formatKes(lastReceipt.subtotal)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>VAT (16%)</span>
                <span className="font-mono-num">{formatKes(lastReceipt.tax)}</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-[#0F233A] pt-1">
                <span>Total Paid</span>
                <span className="font-mono-num">{formatKes(lastReceipt.total)}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setLastReceipt(null)}
              className="w-full py-2 rounded-lg bg-[#124273] text-white text-sm font-medium hover:bg-[#0B2B4C]"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
