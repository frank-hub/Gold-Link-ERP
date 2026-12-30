import React, { useState } from 'react';
import { Minus, Plus, Search, ShoppingBag, Trash2, Banknote, BadgeCheck } from 'lucide-react';
import type { AuthUser } from '../types/erp';
import { errorMessages } from '../lib/api';
import { formatStamp, type InvProduct } from '../lib/inventory';
import { estimateTotals, type InvCustomer, type InvLine } from '../lib/invoicing';
import { canSell, requiresSignoff, type PosRange, type PosSale, type PosSaleInput } from '../lib/pos';
import { formatKes } from '../utils/erpLogic';
import { ModalShell } from './ModalShell';
import { PosReceiptModal } from './PosReceiptModal';
import { StatusTag } from './StatusTag';

const playAddToCartSound = () => {
  try {
    const audioContext = new window.AudioContext();
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(880, audioContext.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(1320, audioContext.currentTime + 0.08);
    gainNode.gain.setValueAtTime(0.0001, audioContext.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.12, audioContext.currentTime + 0.01);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, audioContext.currentTime + 0.16);
    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);
    oscillator.start();
    oscillator.stop(audioContext.currentTime + 0.16);
    oscillator.onended = () => {
      void audioContext.close();
    };
  } catch {
    // No audio available (or blocked by the browser): the sale works the same without the beep.
  }
};

interface PosViewProps {
  user: AuthUser;
  products: InvProduct[];
  customers: InvCustomer[];
  sales: PosSale[];
  range: PosRange;
  onRangeChange: (range: PosRange) => void;
  /** Rings up the sale. Resolves with the saved sale, or throws with the server's reason. */
  onCheckout: (input: PosSaleInput) => Promise<PosSale>;
  onVoid: (sale: PosSale, reason: string) => Promise<void>;
  onEmailReceipt: (sale: PosSale) => Promise<void>;
  notice?: string | null;
}

const WALK_IN = 'walk-in';

export const PosView: React.FC<PosViewProps> = ({
  user, products, customers, sales, range, onRangeChange, onCheckout, onVoid, onEmailReceipt, notice,
}) => {
  const allowedToSell = canSell(user.role);
  const needsSignoff = requiresSignoff(user.role);
  const [activeTab, setActiveTab] = useState<'terminal' | 'history'>(allowedToSell ? 'terminal' : 'history');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<InvLine[]>([]);
  const [customerId, setCustomerId] = useState<string>(WALK_IN);
  const [discountInput, setDiscountInput] = useState('0');
  const [tenderedInput, setTenderedInput] = useState('');
  const [signoff, setSignoff] = useState('');
  const [sendEmail, setSendEmail] = useState(true);
  const [errors, setErrors] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<{ sale: PosSale; justSold: boolean; emailRequested: boolean } | null>(null);
  const [voiding, setVoiding] = useState<PosSale | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voidError, setVoidError] = useState<string | null>(null);

  const q = search.trim().toLowerCase();
  const filteredProducts = products.filter(
    (p) => !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)
  );
  const selectedCustomer = customers.find((c) => String(c.id) === customerId) ?? null;
  const canEmail = Boolean(selectedCustomer?.email);

  const addToCart = (product: InvProduct) => {
    setErrors([]);
    const existing = cart.find((i) => i.productId === product.id);
    if (product.stock <= 0 || (existing && existing.quantity >= product.stock)) return;
    setCart((prev) => {
      const found = prev.find((i) => i.productId === product.id);
      if (found) return prev.map((i) => (i.productId === product.id ? { ...i, quantity: i.quantity + 1 } : i));
      return [...prev, { productId: product.id, sku: product.sku, name: product.name, quantity: 1, unitPrice: product.unitPrice, vatExempt: product.vatExempt }];
    });
    playAddToCartSound();
  };

  const updateCartQty = (productId: number, delta: number) => {
    const prod = products.find((p) => p.id === productId);
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.productId !== productId) return item;
          const next = item.quantity + delta;
          if (next <= 0) return null;
          if (prod && next > prod.stock) return item;
          return { ...item, quantity: next };
        })
        .filter((x): x is InvLine => x !== null)
    );
  };

  const discount = Number(discountInput) || 0;
  const totals = estimateTotals(cart, discount);
  const tendered = tenderedInput.trim() === '' ? null : Number(tenderedInput);
  const short = tendered !== null && tendered + 0.005 < totals.total;
  const change = tendered !== null && !short ? Math.round((tendered - totals.total) * 100) / 100 : 0;

  const handleCompleteSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || cart.length === 0) return;
    setErrors([]);
    setSubmitting(true);
    try {
      const wantsEmail = canEmail && sendEmail;
      const sale = await onCheckout({
        items: cart.map((i) => ({ productId: i.productId, quantity: i.quantity })),
        discount,
        customerId: selectedCustomer ? selectedCustomer.id : null,
        amountTendered: tendered,
        signoffStaffId: signoff,
        sendEmail: wantsEmail,
      });
      setCart([]);
      setDiscountInput('0');
      setTenderedInput('');
      setSignoff('');
      setReceipt({ sale, justSold: true, emailRequested: wantsEmail });
    } catch (err) {
      setErrors(errorMessages(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleVoid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voiding) return;
    setVoidError(null);
    try {
      await onVoid(voiding, voidReason);
      setVoiding(null);
      setVoidReason('');
    } catch (err) {
      setVoidError(errorMessages(err)[0]);
    }
  };

  const volume = sales.filter((s) => s.status !== 'Cancelled').reduce((sum, s) => sum + s.total, 0);

  const tabClass = (on: boolean) =>
    `px-4 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${on ? 'bg-white text-[#0F233A] shadow-sm' : 'text-slate-600 hover:text-[#0F233A]'}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg" role="tablist" aria-label="POS views">
          {allowedToSell && (
            <button type="button" role="tab" aria-selected={activeTab === 'terminal'} onClick={() => setActiveTab('terminal')} className={tabClass(activeTab === 'terminal')}>
              POS Checkout Terminal
            </button>
          )}
          <button type="button" role="tab" aria-selected={activeTab === 'history'} onClick={() => setActiveTab('history')} className={tabClass(activeTab === 'history')}>
            Transaction History ({sales.length})
          </button>
        </div>

        <div className="text-xs text-slate-600 font-mono-num">
          Recorded POS Volume ({range === 'today' ? 'today' : 'all dates'}): <span className="font-semibold text-[#0F233A]">{formatKes(volume)}</span>
        </div>
      </div>

      {notice && (
        <div role="status" className="rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-xs text-[#116B43]">
          {notice}
        </div>
      )}

      {!allowedToSell && (
        <div className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600">
          You can review sales here. Only Sales, Finance and Admin staff can ring up sales.
        </div>
      )}

      {activeTab === 'terminal' && allowedToSell ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Catalogue */}
          <div className="xl:col-span-7 space-y-4">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <label htmlFor="pos-product-search" className="sr-only">Search equipment by name, SKU, or category</label>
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
                  const outOfStock = product.stock <= 0;
                  const inCart = cart.find((c) => c.productId === product.id);
                  return (
                    <div key={product.id} className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3 hover:border-[#1594B3]/60 transition-colors">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-mono-num text-[11px] text-slate-500">{product.sku}</span>
                          <StatusTag
                            label={`${product.stock} ${product.unit}`}
                            tone={product.stockStatus === 'Out of Stock' ? 'danger' : product.stockStatus === 'Low Stock' ? 'warning' : 'success'}
                            showIcon={false}
                          />
                        </div>
                        <h3 className="mt-1.5 text-sm font-semibold text-[#0F233A] leading-snug">{product.name}</h3>
                        <p className="mt-1 text-xs text-slate-500 line-clamp-2">{product.description}</p>
                      </div>
                      <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                        <span className="font-mono-num text-sm font-bold text-[#124273]">{formatKes(product.unitPrice)}</span>
                        <button
                          type="button"
                          disabled={outOfStock}
                          onClick={() => addToCart(product)}
                          aria-label={`Add ${product.name} to cart`}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${outOfStock ? 'bg-slate-100 text-slate-400 cursor-not-allowed' : 'bg-[#124273] text-white hover:bg-[#0B2B4C]'}`}
                        >
                          {outOfStock ? 'Out of Stock' : inCart ? `In Cart (${inCart.quantity})` : 'Add to Cart'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Checkout */}
          <form onSubmit={(e) => void handleCompleteSale(e)} className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-4 w-4 text-[#D19A1B]" aria-hidden="true" />
                <h2 className="text-base font-display font-bold text-[#0F233A]">Checkout Cart</h2>
              </div>
              <span className="text-xs text-slate-500 font-mono-num">{cart.reduce((s, i) => s + i.quantity, 0)} items</span>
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
                      <div className="text-sm font-medium text-[#0F233A] truncate">{item.name}</div>
                      <div className="text-xs text-slate-500 font-mono-num">{formatKes(item.unitPrice)} each{item.vatExempt ? ' · VAT exempt' : ''}</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button type="button" onClick={() => updateCartQty(item.productId, -1)} aria-label={`Decrease quantity for ${item.name}`} className="h-7 w-7 rounded border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100">
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-7 text-center font-mono-num text-xs font-semibold">{item.quantity}</span>
                      <button type="button" onClick={() => updateCartQty(item.productId, 1)} aria-label={`Increase quantity for ${item.name}`} className="h-7 w-7 rounded border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100">
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" onClick={() => setCart((prev) => prev.filter((i) => i.productId !== item.productId))} aria-label={`Remove ${item.name} from cart`} className="h-7 w-7 rounded text-slate-400 hover:text-[#B91C1C] flex items-center justify-center">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-3 pt-2 border-t border-slate-200">
              <div>
                <label htmlFor="pos-customer" className="block text-xs font-medium text-slate-700 mb-1">Customer Account</label>
                <select
                  id="pos-customer"
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#0F233A] focus:border-[#124273] focus:outline-none"
                >
                  <option value={WALK_IN}>Walk-In Customer</option>
                  {customers.map((c) => (
                    <option key={c.id} value={String(c.id)}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pos-payment-method" className="block text-xs font-medium text-slate-700 mb-1">Payment Method</label>
                  <select id="pos-payment-method" value="CASH" disabled onChange={() => undefined} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-600">
                    <option value="CASH">Cash</option>
                  </select>
                  <p className="mt-1 text-[11px] text-slate-500">M-Pesa is coming soon.</p>
                </div>
                <div>
                  <label htmlFor="pos-discount" className="block text-xs font-medium text-slate-700 mb-1">Discount (KES)</label>
                  <input id="pos-discount" type="number" min={0} value={discountInput} onChange={(e) => setDiscountInput(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-num text-[#0F233A] focus:border-[#124273] focus:outline-none" />
                </div>
              </div>

              <div>
                <label htmlFor="pos-tendered" className="block text-xs font-medium text-slate-700 mb-1">Cash Received (KES)</label>
                <div className="relative">
                  <Banknote className="h-4 w-4 text-[#1594B3] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    id="pos-tendered"
                    type="number"
                    min={0}
                    step="0.01"
                    value={tenderedInput}
                    onChange={(e) => setTenderedInput(e.target.value)}
                    placeholder={cart.length ? `${totals.total.toFixed(2)} (exact)` : 'Exact amount'}
                    className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm font-mono-num text-[#0F233A] focus:border-[#124273] focus:outline-none"
                  />
                </div>
                {short && <p role="alert" className="mt-1 text-[11px] text-[#B91C1C]">Short by {formatKes(totals.total - (tendered ?? 0))}.</p>}
              </div>

              {needsSignoff && (
                <div>
                  <label htmlFor="pos-signoff" className="block text-xs font-medium text-slate-700 mb-1">Sign off with your staff number</label>
                  <div className="relative">
                    <BadgeCheck className="h-4 w-4 text-[#1594B3] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                    <input
                      id="pos-signoff"
                      type="text"
                      value={signoff}
                      onChange={(e) => setSignoff(e.target.value)}
                      placeholder="GLN-001"
                      autoComplete="off"
                      className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm font-mono-num uppercase text-[#0F233A] focus:border-[#124273] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {canEmail && (
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input id="pos-send-email" type="checkbox" checked={sendEmail} onChange={(e) => setSendEmail(e.target.checked)} className="rounded border-slate-300 text-[#124273] focus:ring-[#124273]" />
                  <span>Email the receipt to {selectedCustomer?.email}</span>
                </label>
              )}
            </div>

            <div className="bg-[#F8FAFC] border border-slate-200 rounded-lg p-4 space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600"><span>Subtotal</span><span className="font-mono-num">{formatKes(totals.subtotal)}</span></div>
              <div className="flex justify-between text-slate-600"><span>Discount</span><span className="font-mono-num">- {formatKes(totals.discount)}</span></div>
              <div className="flex justify-between text-slate-600"><span>VAT (16%)</span><span className="font-mono-num">{formatKes(totals.tax)}</span></div>
              <div className="flex justify-between text-sm font-bold text-[#0F233A] pt-2 border-t border-slate-200">
                <span>Total Payable</span><span className="font-mono-num text-[#124273]">{formatKes(totals.total)}</span>
              </div>
              {tendered !== null && !short && cart.length > 0 && (
                <div className="flex justify-between text-sm font-semibold text-[#116B43]" data-testid="pos-change">
                  <span>Change Due</span><span className="font-mono-num">{formatKes(change)}</span>
                </div>
              )}
            </div>

            {errors.length > 0 && (
              <div role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C] space-y-0.5">
                {errors.map((m) => (<div key={m}>{m}</div>))}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || cart.length === 0 || short}
              className="w-full py-2.5 px-4 rounded-lg bg-[#D19A1B] hover:bg-[#B88412] text-[#0F233A] font-semibold text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {submitting ? 'Recording sale…' : 'Complete Sale & Update Inventory'}
            </button>
          </form>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500">Show:</span>
            {(['today', 'all'] as const).map((r) => (
              <button key={r} type="button" aria-pressed={range === r} onClick={() => onRangeChange(r)} className={`px-3 py-1 rounded-full border font-medium ${range === r ? 'bg-[#124273] text-white border-[#124273]' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}>
                {r === 'today' ? 'Today' : 'All dates'}
              </button>
            ))}
          </div>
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
                  {sales.length === 0 && (
                    <tr><td colSpan={7} className="py-10 text-center text-sm text-slate-500">{range === 'today' ? 'No sales recorded today yet.' : 'No POS sales recorded.'}</td></tr>
                  )}
                  {sales.map((tx) => {
                    const paid = tx.payments[0];
                    const cancelled = tx.status === 'Cancelled';
                    return (
                      <tr key={tx.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono-num text-xs font-semibold text-[#124273]">{tx.number}</td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          <div className="font-mono-num">{paid ? formatStamp(paid.receivedAt) : tx.issueDate}</div>
                          <div>{tx.createdBy}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#0F233A]">{tx.customerName}</div>
                          {tx.customerEmail && <div className="text-xs text-slate-500">{tx.customerEmail}</div>}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">{tx.items.map((i) => `${i.quantity}x ${i.sku}`).join(', ')}</td>
                        <td className="py-3 px-4">
                          <StatusTag label={cancelled ? 'Voided' : `Cash${paid?.signedOffBy ? ` · ${paid.signedOffBy}` : ''}`} tone={cancelled ? 'danger' : 'neutral'} showIcon={false} />
                        </td>
                        <td className={`py-3 px-4 text-right font-mono-num font-semibold ${cancelled ? 'text-slate-400 line-through' : 'text-[#0F233A]'}`}>{formatKes(tx.total)}</td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-3">
                          <button type="button" onClick={() => setReceipt({ sale: tx, justSold: false, emailRequested: false })} aria-label={`View receipt ${tx.number}`} className="text-xs font-medium text-[#124273] hover:text-[#1594B3]">Receipt</button>
                          {tx.canCancel && (
                            <button type="button" onClick={() => { setVoiding(tx); setVoidReason(''); setVoidError(null); }} aria-label={`Void sale ${tx.number}`} className="text-xs font-medium text-[#B91C1C] hover:underline">Void</button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {receipt && (
        <PosReceiptModal
          sale={receipt.sale}
          justSold={receipt.justSold}
          emailRequested={receipt.emailRequested}
          onEmail={user.role === 'Management' ? undefined : async (s) => { await onEmailReceipt(s); setReceipt((r) => (r ? { ...r, sale: { ...r.sale, emailed: true } } : r)); }}
          onClose={() => setReceipt(null)}
        />
      )}

      {voiding && (
        <ModalShell titleId="pos-void-title" onClose={() => setVoiding(null)}>
          <form onSubmit={(e) => void handleVoid(e)} className="space-y-4">
            <h3 id="pos-void-title" className="text-lg font-display font-bold text-[#0F233A]">Void sale {voiding.number}</h3>
            <p className="text-xs text-slate-600">
              This returns the stock to inventory and marks the sale as voided. Refund {formatKes(voiding.total)} to the customer yourself.
            </p>
            <div>
              <label htmlFor="pos-void-reason" className="block text-xs font-medium text-slate-700 mb-1">Reason</label>
              <input id="pos-void-reason" value={voidReason} onChange={(e) => setVoidReason(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#124273] focus:outline-none" />
            </div>
            {voidError && <div role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">{voidError}</div>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setVoiding(null)} className="px-4 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 hover:bg-slate-50">Keep sale</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#B91C1C] text-white text-sm font-medium hover:bg-[#991B1B]">Void sale</button>
            </div>
          </form>
        </ModalShell>
      )}
    </div>
  );
};
