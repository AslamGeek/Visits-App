import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  MagnifyingGlass,
  Minus,
  PencilSimple,
  Plus,
  Trash,
  X,
} from '@phosphor-icons/react';
import type { Product } from '../../types/crm';
import { useAuth } from '../../context/AuthContext';
import { Modal } from '../ui/Modal';
import { FloatingInput } from '../ui/FloatingField';
import {
  calculateOrderAmount,
  formatReportDisplayDate,
  getPobOrderSchemeMultiplier,
  roundPobAmount,
  sumPobOrders,
  type PobOrderItem,
} from '../../lib/reports/dailyReport';
import {
  formatInr,
  parseNumericPrice,
  parseProductMeta,
} from '../../lib/products/productMeta';

interface PobOrdersModalProps {
  open: boolean;
  onClose: () => void;
  dateKey: string;
  orders: PobOrderItem[];
  onChangeOrders: (updater: (prev: PobOrderItem[]) => PobOrderItem[]) => void;
}

interface ProductPtrInfo {
  ptr: number | null;
  scheme: string;
  schemePaid: number;
  schemeOffer: number;
  packSize: string;
}

function getProductPtrInfo(product: Product): ProductPtrInfo {
  const meta = parseProductMeta(product.description);
  const ptr = parseNumericPrice(meta.ptr);
  const paidNum = parseNumericPrice(meta.schemePaid);
  const offerNum = parseNumericPrice(meta.schemeOffer);
  const hasScheme = paidNum !== null && paidNum > 0 && offerNum !== null && offerNum > 0;
  return {
    ptr: ptr !== null ? roundPobAmount(ptr) : null,
    scheme: hasScheme ? `${formatQty(paidNum)}+${formatQty(offerNum)}` : '',
    schemePaid: hasScheme ? paidNum : 0,
    schemeOffer: hasScheme ? offerNum : 0,
    packSize: meta.packSize,
  };
}

function formatQty(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return Number.isInteger(value) ? String(value) : String(roundPobAmount(value));
}

function makeOrderId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `pob_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export const PobOrdersModal: React.FC<PobOrdersModalProps> = ({
  open,
  onClose,
  dateKey,
  orders,
  onChangeOrders,
}) => {
  const { repository, activeOrg } = useAuth();
  const orgId = activeOrg?.id ?? '';

  const productsQuery = useQuery({
    queryKey: ['products', orgId, 'active-catalog'],
    queryFn: () => repository.listProducts(orgId, '', false),
    enabled: Boolean(orgId) && open,
  });

  const pharmaciesQuery = useQuery({
    queryKey: ['pharmacies', orgId],
    queryFn: () => repository.listPharmacies(orgId),
    enabled: Boolean(orgId) && open,
  });

  const products = useMemo(
    () => (productsQuery.data ?? []).filter((p) => !p.archived_at && p.is_active !== false),
    [productsQuery.data]
  );

  const productById = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const pharmacyNames = useMemo(
    () =>
      (pharmaciesQuery.data ?? [])
        .filter((p) => !p.archived_at && p.name.trim())
        .map((p) => p.name.trim())
        .sort((a, b) => a.localeCompare(b)),
    [pharmaciesQuery.data]
  );

  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [productQuery, setProductQuery] = useState('');
  const [browseOpen, setBrowseOpen] = useState(false);
  const [qtyDraft, setQtyDraft] = useState('1');
  const [rateDraft, setRateDraft] = useState('');
  const [activeScheme, setActiveScheme] = useState<{
    label: string;
    paid: number;
    offer: number;
  } | null>(null);
  const [partyDraft, setPartyDraft] = useState('');

  const productInputRef = useRef<HTMLInputElement>(null);
  const qtyInputRef = useRef<HTMLInputElement>(null);

  const resetForm = () => {
    setEditingId(null);
    setSelectedProductId('');
    setProductQuery('');
    setBrowseOpen(false);
    setQtyDraft('1');
    setRateDraft('');
    setActiveScheme(null);
    setPartyDraft('');
  };

  useEffect(() => {
    if (!open) {
      resetForm();
    }
  }, [open]);

  const filteredProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    const list = q
      ? products.filter((p) => {
          const hay = [p.name, p.brand_name, p.category].filter(Boolean).join(' ').toLowerCase();
          return hay.includes(q);
        })
      : products;
    return list.slice(0, 40);
  }, [products, productQuery]);

  // Keep matching options visible inline even after the mobile keyboard closes / input blurs
  const showProductResults =
    !selectedProductId && (productQuery.trim().length > 0 || browseOpen);

  const selectedProduct = selectedProductId ? productById.get(selectedProductId) ?? null : null;
  const selectedPtrInfo = useMemo(
    () => (selectedProduct ? getProductPtrInfo(selectedProduct) : null),
    [selectedProduct]
  );

  const parsedQty = useMemo(() => {
    const n = Number(qtyDraft.trim());
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }, [qtyDraft]);

  const parsedRate = useMemo(() => {
    const n = Number(rateDraft.trim());
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }, [rateDraft]);

  const hasScheme = Boolean(activeScheme && activeScheme.paid > 0 && activeScheme.offer > 0);
  const billedUnits = hasScheme && activeScheme ? roundPobAmount(parsedQty * activeScheme.paid) : parsedQty;
  const freeUnits = hasScheme && activeScheme ? roundPobAmount(parsedQty * activeScheme.offer) : 0;

  const lineAmount = useMemo(
    () =>
      calculateOrderAmount(
        parsedQty,
        parsedRate,
        hasScheme ? activeScheme?.paid : undefined,
        hasScheme ? activeScheme?.offer : undefined
      ),
    [parsedQty, parsedRate, hasScheme, activeScheme]
  );

  const totalPob = useMemo(() => sumPobOrders(orders), [orders]);

  const canSubmit =
    Boolean(productQuery.trim() || partyDraft.trim()) && parsedQty > 0 && parsedRate > 0;

  const handlePickProduct = (product: Product) => {
    const info = getProductPtrInfo(product);
    setSelectedProductId(product.id);
    setProductQuery(product.name);
    setBrowseOpen(false);
    setQtyDraft('1');
    setRateDraft(info.ptr !== null ? String(info.ptr) : '');
    setActiveScheme(
      info.schemePaid > 0 && info.schemeOffer > 0
        ? { label: info.scheme, paid: info.schemePaid, offer: info.schemeOffer }
        : null
    );
    window.requestAnimationFrame(() => {
      qtyInputRef.current?.focus();
      qtyInputRef.current?.select();
    });
  };

  const handleStepQty = (delta: number) => {
    const next = Math.max(0, roundPobAmount(parsedQty + delta));
    setQtyDraft(String(next));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    const productName = productQuery.trim();
    const partyName = partyDraft.trim();
    const label = [productName, partyName].filter(Boolean).join(' · ');
    const itemRate = roundPobAmount(parsedRate);
    const schemePaid = hasScheme ? activeScheme?.paid : undefined;
    const schemeOffer = hasScheme ? activeScheme?.offer : undefined;
    const schemeLabel = hasScheme ? activeScheme?.label : undefined;
    const amount = calculateOrderAmount(parsedQty, itemRate, schemePaid, schemeOffer);

    if (editingId) {
      onChangeOrders((prev) =>
        prev.map((item) =>
          item.id === editingId
            ? {
                ...item,
                productId: selectedProductId || undefined,
                productName: productName || undefined,
                partyName: partyName || undefined,
                qty: parsedQty,
                rate: itemRate,
                scheme: schemeLabel,
                schemePaid,
                schemeOffer,
                label,
                amount,
              }
            : item
        )
      );
      resetForm();
      return;
    }

    const nextItem: PobOrderItem = {
      id: makeOrderId(),
      ...(selectedProductId ? { productId: selectedProductId } : {}),
      ...(productName ? { productName } : {}),
      ...(partyName ? { partyName } : {}),
      qty: parsedQty,
      rate: itemRate,
      ...(schemeLabel && schemePaid && schemeOffer
        ? {
            scheme: schemeLabel,
            schemePaid,
            schemeOffer,
          }
        : {}),
      label,
      amount,
      createdAt: new Date().toISOString(),
    };
    onChangeOrders((prev) => [...prev, nextItem]);
    setSelectedProductId('');
    setProductQuery('');
    setBrowseOpen(false);
    setQtyDraft('1');
    setRateDraft('');
    setActiveScheme(null);
    // Keep partyName so reps booking multiple products at the same pharmacy don't re-type it
  };

  const handleStartEdit = (item: PobOrderItem) => {
    const schemeInfo = getPobOrderSchemeMultiplier(item);
    setEditingId(item.id);
    setSelectedProductId(item.productId ?? '');
    setProductQuery(item.productName ?? item.label);
    setPartyDraft(item.partyName ?? '');
    setQtyDraft(String(item.qty));
    setRateDraft(String(item.rate));
    setActiveScheme(
      schemeInfo.hasScheme
        ? {
            label: item.scheme || `${formatQty(schemeInfo.paid)}+${formatQty(schemeInfo.offer)}`,
            paid: schemeInfo.paid,
            offer: schemeInfo.offer,
          }
        : null
    );
    setBrowseOpen(false);
    window.requestAnimationFrame(() => qtyInputRef.current?.focus());
  };

  const handleDelete = (id: string) => {
    onChangeOrders((prev) => prev.filter((item) => item.id !== id));
    if (editingId === id) {
      resetForm();
    }
  };

  const qtyUnitLabel = parsedQty === 1 ? 'box' : 'boxes';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="POB Form"
      subtitle={`${formatReportDisplayDate(dateKey)} · PTR-based · Auto-fills Today's POB`}
      size="md"
      footer={
        <div className="flex w-full items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500">
              Total POB ({orders.length} {orders.length === 1 ? 'order' : 'orders'})
            </p>
            <p className="font-mono text-base font-semibold text-slate-900 tabular-nums">
              {formatInr(totalPob) ?? `₹${totalPob}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] shrink-0 rounded-lg bg-blue-700 px-5 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
          >
            Done
          </button>
        </div>
      }
    >
      <div className="min-h-[55dvh] space-y-5 md:min-h-0">
        {/* Add / Edit PTR Order Form */}
        <form onSubmit={handleSubmit} className="space-y-3.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
          {/* Product Search Picker — results render inline so keyboard dismissal never hides them */}
          <div className="space-y-1.5">
            <div className="relative">
              <label
                htmlFor="pob-product-input"
                className="pointer-events-none absolute -top-2 left-2.5 z-10 bg-slate-50 px-1 text-[11px] font-medium leading-4 text-slate-600"
              >
                Product
              </label>
              <div className="relative">
                <MagnifyingGlass className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  ref={productInputRef}
                  id="pob-product-input"
                  type="text"
                  enterKeyHint="done"
                  autoComplete="off"
                  data-multiselect-input="true"
                  value={productQuery}
                  onFocus={() => {
                    if (!selectedProductId) setBrowseOpen(true);
                  }}
                  onChange={(e) => {
                    setProductQuery(e.target.value);
                    setSelectedProductId('');
                    setActiveScheme(null);
                    setBrowseOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && browseOpen && !productQuery.trim()) {
                      e.stopPropagation();
                      setBrowseOpen(false);
                    }
                  }}
                  placeholder="Search product or type name..."
                  className="h-11 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                />
                {productQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setProductQuery('');
                      setSelectedProductId('');
                      setRateDraft('');
                      setActiveScheme(null);
                      setBrowseOpen(true);
                      productInputRef.current?.focus();
                    }}
                    aria-label="Clear product"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            {showProductResults && (
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-3 py-1.5">
                  <span className="text-[11px] font-medium text-slate-500">
                    {productsQuery.isLoading
                      ? 'Loading products...'
                      : filteredProducts.length > 0
                        ? `Select product (${filteredProducts.length})`
                        : 'No matching catalog product'}
                  </span>
                  {!productQuery.trim() && (
                    <button
                      type="button"
                      onClick={() => setBrowseOpen(false)}
                      className="text-[11px] font-medium text-slate-500 hover:text-slate-800"
                    >
                      Hide
                    </button>
                  )}
                </div>
                <div
                  role="listbox"
                  aria-label="Products"
                  className="max-h-56 overflow-y-auto overscroll-contain divide-y divide-slate-100 [touch-action:pan-y]"
                >
                  {productsQuery.isLoading ? (
                    <div className="p-3 text-xs text-slate-400">Loading products...</div>
                  ) : filteredProducts.length === 0 ? (
                    <div className="p-3 text-xs text-slate-500">
                      {productQuery.trim()
                        ? `No catalog match — enter PTR rate to add "${productQuery.trim()}" manually.`
                        : 'No active products found.'}
                    </div>
                  ) : (
                    filteredProducts.map((prod) => {
                      const info = getProductPtrInfo(prod);
                      const rateLabel = info.ptr !== null
                        ? `PTR ${formatInr(info.ptr) ?? `₹${info.ptr}`}`
                        : '';
                      const sub = [info.packSize, info.scheme ? `Scheme ${info.scheme}` : '']
                        .filter(Boolean)
                        .join(' · ');
                      return (
                        <button
                          key={prod.id}
                          type="button"
                          role="option"
                          aria-selected={prod.id === selectedProductId}
                          onClick={() => handlePickProduct(prod)}
                          className="flex min-h-[46px] w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm transition-colors hover:bg-blue-50/50 active:bg-blue-50"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-slate-900">{prod.name}</p>
                            {sub && <p className="truncate text-[11px] text-slate-500">{sub}</p>}
                          </div>
                          {rateLabel && (
                            <span className="shrink-0 font-mono text-xs font-medium text-blue-700 tabular-nums whitespace-nowrap">
                              {rateLabel}
                            </span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Product Scheme / PTR note when selected */}
          {(hasScheme || (selectedPtrInfo && selectedPtrInfo.ptr === null)) && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              {hasScheme && activeScheme ? (
                <span className="font-medium text-blue-800">
                  Scheme {activeScheme.label} · 1 box = {formatQty(activeScheme.paid)} paid +{' '}
                  {formatQty(activeScheme.offer)} free
                </span>
              ) : null}
              {selectedPtrInfo && selectedPtrInfo.ptr === null && (
                <span className="text-amber-700">No PTR saved — enter PTR rate manually</span>
              )}
            </div>
          )}

          {/* Qty (Boxes when scheme applies) & PTR Rate */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <div className="relative">
              <label
                htmlFor="pob-qty-input"
                className="pointer-events-none absolute -top-2 left-2.5 z-10 bg-slate-50 px-1 text-[11px] font-medium leading-4 text-slate-600"
              >
                {hasScheme ? 'Qty (Boxes)' : 'Qty'}
              </label>
              <div className="flex h-11 overflow-hidden rounded-lg border border-slate-200 bg-white focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/15">
                <button
                  type="button"
                  onClick={() => handleStepQty(-1)}
                  disabled={parsedQty <= 0}
                  aria-label="Decrease quantity"
                  className="flex w-9 shrink-0 items-center justify-center border-r border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-35"
                >
                  <Minus weight="bold" className="h-3.5 w-3.5" />
                </button>
                <input
                  ref={qtyInputRef}
                  id="pob-qty-input"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  value={qtyDraft}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => setQtyDraft(e.target.value)}
                  className="w-full min-w-0 bg-transparent px-1 text-center font-mono text-sm font-medium text-slate-900 tabular-nums focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                <button
                  type="button"
                  onClick={() => handleStepQty(1)}
                  aria-label="Increase quantity"
                  className="flex w-9 shrink-0 items-center justify-center border-l border-slate-200 text-slate-600 hover:bg-slate-50"
                >
                  <Plus weight="bold" className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <FloatingInput
              id="pob-rate-input"
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              alwaysFloat
              label="PTR Rate (₹)"
              value={rateDraft}
              onChange={(e) => setRateDraft(e.target.value)}
            />
          </div>

          {/* Optional Pharmacy / Party */}
          <FloatingInput
            id="pob-party-input"
            type="text"
            list="pob-pharmacy-suggestions"
            alwaysFloat
            label="Pharmacy / Party (optional)"
            value={partyDraft}
            onChange={(e) => setPartyDraft(e.target.value)}
          />
          {pharmacyNames.length > 0 && (
            <datalist id="pob-pharmacy-suggestions">
              {pharmacyNames.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          )}

          {/* Live Calculation + Add/Update Button */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <p className="min-w-0 font-mono text-xs text-slate-600 tabular-nums">
              {parsedQty > 0 && parsedRate > 0 ? (
                hasScheme && activeScheme ? (
                  <>
                    {formatQty(parsedQty)} {qtyUnitLabel} ({formatQty(billedUnits)}+{formatQty(freeUnits)}) × ₹
                    {parsedRate} ={' '}
                    <strong className="font-semibold text-slate-900">
                      {formatInr(lineAmount) ?? `₹${lineAmount}`}
                    </strong>
                  </>
                ) : (
                  <>
                    {formatQty(parsedQty)} × ₹{parsedRate} ={' '}
                    <strong className="font-semibold text-slate-900">
                      {formatInr(lineAmount) ?? `₹${lineAmount}`}
                    </strong>
                  </>
                )
              ) : (
                'Enter qty & PTR rate to calculate'
              )}
            </p>
            <div className="ml-auto flex shrink-0 items-center gap-1.5">
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="inline-flex min-h-[38px] items-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={!canSubmit}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
              >
                {editingId ? 'Update' : (
                  <>
                    <Plus weight="bold" className="h-3.5 w-3.5" />
                    Add Order
                  </>
                )}
              </button>
            </div>
          </div>
        </form>

        {/* Order List */}
        <div>
          <p className="mb-2 text-xs font-medium text-slate-600 tabular-nums">
            Orders for this day ({orders.length})
          </p>
          {orders.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-500">
              No orders added yet. Pick a product above to calculate its PTR order automatically.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
              {orders.map((item, idx) => {
                const isEditing = editingId === item.id;
                const title = item.productName || item.label || `Order ${idx + 1}`;
                const schemeInfo = getPobOrderSchemeMultiplier(item);
                const qtyBreakdown = schemeInfo.hasScheme
                  ? `${formatQty(item.qty)} ${item.qty === 1 ? 'box' : 'boxes'} (${formatQty(
                      roundPobAmount(item.qty * schemeInfo.paid)
                    )}+${formatQty(roundPobAmount(item.qty * schemeInfo.offer))}) × ₹${item.rate}`
                  : `${formatQty(item.qty)} × ₹${item.rate}`;
                const subParts = [
                  item.partyName && item.productName ? item.partyName : '',
                  qtyBreakdown,
                ].filter(Boolean);
                return (
                  <li
                    key={item.id}
                    className={`flex items-center justify-between gap-2 px-3 py-2.5 ${
                      isEditing ? 'bg-blue-50/60' : ''
                    }`}
                  >
                    <div className="flex min-w-0 items-baseline gap-2">
                      <span className="w-5 shrink-0 text-right font-mono text-xs text-slate-400 tabular-nums">
                        {idx + 1}.
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900">{title}</p>
                        <p className="truncate font-mono text-[11px] text-slate-500 tabular-nums">
                          {subParts.join(' · ')}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <span className="mr-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                        {formatInr(item.amount) ?? `₹${item.amount}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleStartEdit(item)}
                        aria-label={`Edit ${title}`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-blue-700"
                      >
                        <PencilSimple className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(item.id)}
                        aria-label={`Delete ${title}`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash className="h-4 w-4" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </Modal>
  );
};
