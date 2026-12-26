import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  MagnifyingGlass,
  Package,
  SlidersHorizontal,
  SortAscending,
  SortDescending,
  Tag,
  TrendDown,
  TrendUp,
  Users,
  X,
} from '@phosphor-icons/react';
import type { Product, ProductInput } from '../../types/crm';
import { productSchema, type ProductFormValues } from '../../lib/validation';
import {
  DEFAULT_GST,
  DOSAGE_FORMS,
  GST_OPTIONS,
  PACK_UNIT_GROUPS,
  SCHEME_PRESETS,
  composeProductMeta,
  computeEffectivePriceExGst,
  computeProductMargins,
  formatInr,
  formatPackSizeParts,
  formatSchemeParts,
  getDefaultUnitForForm,
  getEffectiveGst,
  getPackSizePresetsForForm,
  parsePackSizeParts,
  parseProductMeta,
  parseSchemeParts,
} from '../../lib/products/productMeta';
import { DEFAULT_SPECIALTIES, parseSpecialties } from '../../lib/doctors/doctorMeta';
import {
  DEFAULT_PRODUCT_FILTERS,
  PRODUCT_SORT_LABELS,
  countActiveProductFilters,
  filterAndSortProducts,
  getNextProductSort,
  loadProductFilters,
  saveProductFilters,
  type ProductFilters,
  type ProductSortOption,
} from '../../lib/products/productFilter';
import { useAuth } from '../../context/AuthContext';
import { useBackButtonHandler } from '../../lib/utils/backStack';
import { useToast } from '../ui/Toast';
import { Modal } from '../ui/Modal';
import { FloatingInput, FloatingSelect, FloatingTextarea } from '../ui/FloatingField';
import { MultiSelectSearch } from '../ui/MultiSelectSearch';
import { ProductDetailView } from './ProductDetailView';
import { ProductFiltersSheet } from './ProductFiltersSheet';

interface ProductsScreenProps {
  onOpenDoctor: (doctorId: string) => void;
  selectedProductId: string | null;
  onSelectProductId: (id: string | null) => void;
}

export const ProductsScreen: React.FC<ProductsScreenProps> = ({
  onOpenDoctor,
  selectedProductId,
  onSelectProductId,
}) => {
  const { repository, activeOrg } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const savedListScrollYRef = useRef<number | null>(null);
  const shouldRestoreScrollRef = useRef(false);
  const lastScrolledProductIdRef = useRef<string | null>(null);
  const lastOpenedProductIdRef = useRef<string | null>(null);
  const [highlightedProductId, setHighlightedProductId] = useState<string | null>(null);
  const orgId = activeOrg?.id ?? '';
  const scrollStorageKey = orgId ? `cf-product-scroll:${orgId}` : '';

  const saveScrollSnapshot = (y: number, productId: string | null = lastOpenedProductIdRef.current) => {
    if (!scrollStorageKey || typeof window === 'undefined') return;
    try {
      window.sessionStorage.setItem(
        scrollStorageKey,
        JSON.stringify({ y: Math.max(0, Math.round(y)), productId })
      );
    } catch {
      // sessionStorage may be unavailable
    }
  };

  const loadScrollSnapshot = (): { y: number; productId: string | null } | null => {
    if (!scrollStorageKey || typeof window === 'undefined') return null;
    try {
      const raw = window.sessionStorage.getItem(scrollStorageKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { y?: unknown; productId?: unknown };
      const y = typeof parsed.y === 'number' && Number.isFinite(parsed.y) ? parsed.y : 0;
      const productId = typeof parsed.productId === 'string' ? parsed.productId : null;
      return { y, productId };
    } catch {
      return null;
    }
  };

  const restoredOnMountRef = useRef(false);

  const [filters, setFilters] = useState<ProductFilters>(() => loadProductFilters(orgId));
  const hydratedOrgRef = useRef(orgId);

  useEffect(() => {
    if (!orgId) return;
    if (hydratedOrgRef.current !== orgId) {
      hydratedOrgRef.current = orgId;
      setFilters(loadProductFilters(orgId));
      return;
    }
    saveProductFilters(orgId, filters);
  }, [orgId, filters]);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [sortHint, setSortHint] = useState<ProductSortOption | null>(null);
  const sortHintTimerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (sortHintTimerRef.current !== null) {
        window.clearTimeout(sortHintTimerRef.current);
      }
    },
    []
  );

  const handleCycleSort = () => {
    const next = getNextProductSort(filters.sort);
    setFilters((f) => ({ ...f, sort: next }));
    setSortHint(next);
    if (sortHintTimerRef.current !== null) {
      window.clearTimeout(sortHintTimerRef.current);
    }
    sortHintTimerRef.current = window.setTimeout(() => {
      setSortHint(null);
      sortHintTimerRef.current = null;
    }, 1500);
  };

  const renderSortIcon = (sort: ProductSortOption) => {
    const cls = 'cf-icon-pop h-[18px] w-[18px] shrink-0';
    switch (sort) {
      case 'name_asc':
        return <SortAscending key={sort} weight="bold" className={cls} />;
      case 'name_desc':
        return <SortDescending key={sort} weight="bold" className={cls} />;
      case 'scheme_first':
        return <Tag key={sort} weight="duotone" className={cls} />;
      case 'mrp_asc':
        return <TrendUp key={sort} weight="bold" className={cls} />;
      case 'mrp_desc':
        return <TrendDown key={sort} weight="bold" className={cls} />;
      case 'doctors_desc':
      default:
        return <Users key={sort} weight="duotone" className={cls} />;
    }
  };

  const listQuery = useQuery({
    queryKey: ['products', orgId, 'active-catalog'],
    queryFn: () => repository.listProducts(orgId, undefined, false),
    enabled: Boolean(orgId),
  });

  // Keep a full non-filtered list cached so opening a product profile from a Doctor page always resolves it
  const allProductsQuery = useQuery({
    queryKey: ['products', orgId],
    queryFn: () => repository.listProducts(orgId, undefined, true),
    enabled: Boolean(orgId && selectedProductId),
  });

  const doctorsQuery = useQuery({
    queryKey: ['doctors-slim', orgId],
    queryFn: () => repository.listAllDoctorsSlim(orgId),
    enabled: Boolean(orgId),
  });

  const selectedProductDoctorsQuery = useQuery({
    queryKey: ['product-doctors', orgId, selectedProductId],
    queryFn: () => repository.getProductDoctors(orgId, selectedProductId!),
    enabled: Boolean(orgId && selectedProductId),
  });

  const selectedProduct =
    (listQuery.data ?? []).find((p) => p.id === selectedProductId) ??
    (allProductsQuery.data ?? []).find((p) => p.id === selectedProductId) ??
    null;

  useBackButtonHandler(Boolean(selectedProductId && !formOpen), () => {
    shouldRestoreScrollRef.current = true;
    onSelectProductId(null);
  }, 2);

  // Track list scroll position so switching tabs or returning from a profile restores cleanly
  useEffect(() => {
    if (selectedProductId || !scrollStorageKey || typeof window === 'undefined') return;
    let frame: number | null = null;
    const handleScroll = () => {
      if (frame !== null) return;
      frame = window.requestAnimationFrame(() => {
        frame = null;
        if (!selectedProductId) {
          saveScrollSnapshot(window.scrollY);
        }
      });
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', handleScroll);
    };
  }, [selectedProductId, scrollStorageKey]);

  // Restore saved scroll position after returning from another tab once catalog data is ready
  useLayoutEffect(() => {
    if (selectedProductId || restoredOnMountRef.current || listQuery.isLoading) return;
    restoredOnMountRef.current = true;
    const saved = loadScrollSnapshot();
    if (!saved || saved.y <= 0) return;
    window.scrollTo({ top: saved.y, behavior: 'auto' });
    const raf = window.requestAnimationFrame(() => {
      window.scrollTo({ top: saved.y, behavior: 'auto' });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [selectedProductId, listQuery.isLoading, scrollStorageKey]);

  // Auto-scroll past the mobile header when opening a profile; restore exact list position & highlight card on return
  useLayoutEffect(() => {
    if (selectedProductId) {
      if (lastScrolledProductIdRef.current === selectedProductId) return;
      lastScrolledProductIdRef.current = selectedProductId;

      const scrollToProfileTop = () => {
        window.scrollTo({ top: 0, behavior: 'auto' });
      };

      scrollToProfileTop();
      const raf = window.requestAnimationFrame(scrollToProfileTop);
      return () => window.cancelAnimationFrame(raf);
    }

    lastScrolledProductIdRef.current = null;
    if (shouldRestoreScrollRef.current) {
      shouldRestoreScrollRef.current = false;
      const saved = loadScrollSnapshot();
      const targetY = savedListScrollYRef.current ?? saved?.y ?? null;
      savedListScrollYRef.current = null;
      const returningId = lastOpenedProductIdRef.current ?? saved?.productId ?? null;
      if (returningId) {
        setHighlightedProductId(returningId);
      }
      if (targetY !== null) {
        window.scrollTo({ top: targetY, behavior: 'auto' });
        const raf = window.requestAnimationFrame(() => {
          window.scrollTo({ top: targetY, behavior: 'auto' });
        });
        const highlightTimer = returningId
          ? window.setTimeout(
              () => setHighlightedProductId((cur) => (cur === returningId ? null : cur)),
              1100
            )
          : null;
        return () => {
          window.cancelAnimationFrame(raf);
          if (highlightTimer !== null) window.clearTimeout(highlightTimer);
        };
      }
      if (returningId) {
        const highlightTimer = window.setTimeout(
          () => setHighlightedProductId((cur) => (cur === returningId ? null : cur)),
          1100
        );
        return () => window.clearTimeout(highlightTimer);
      }
    }
  }, [selectedProductId]);

  const { register, control, handleSubmit, reset, watch, setValue, formState: { errors, isSubmitting } } =
    useForm<ProductFormValues>({ resolver: zodResolver(productSchema) });

  const watchedMrp = watch('mrp');
  const watchedPtr = watch('ptr');
  const watchedPts = watch('pts');
  const watchedSchemePaid = watch('scheme_paid');
  const watchedSchemeOffer = watch('scheme_offer');
  const watchedDosageForm = watch('dosage_form');
  const watchedPackQty = watch('pack_qty');
  const watchedPackUnit = watch('pack_unit');
  const packSizePresets = getPackSizePresetsForForm(watchedDosageForm);
  const watchedPackSize = formatPackSizeParts(watchedPackQty, watchedPackUnit);
  const prevFormDefaultUnitRef = useRef<string>('');
  const watchedScheme = formatSchemeParts(watchedSchemePaid, watchedSchemeOffer);
  const liveMargins = computeProductMargins(watchedMrp, watchedPtr, watchedPts);

  const allProducts = listQuery.data ?? [];
  const specialtyOptions = useMemo(() => {
    const seen = new Set<string>();
    const options: Array<{ id: string; label: string }> = [];
    const add = (raw: string) => {
      const cleaned = raw.trim();
      if (!cleaned) return;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      options.push({ id: cleaned, label: cleaned });
    };

    for (const s of DEFAULT_SPECIALTIES) add(s);

    const extra: string[] = [];
    for (const d of doctorsQuery.data ?? []) {
      for (const s of parseSpecialties(d.specialty)) {
        extra.push(s);
      }
    }
    if (editing) {
      for (const s of parseProductMeta(editing.description).specialties) {
        extra.push(s);
      }
    }
    extra.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
    for (const s of extra) add(s);

    return options;
  }, [doctorsQuery.data, editing]);

  const canonicalSpecialtyMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const opt of specialtyOptions) {
      map.set(opt.id.toLowerCase(), opt.id);
    }
    return map;
  }, [specialtyOptions]);

  const items = useMemo(
    () => filterAndSortProducts(allProducts, filters),
    [allProducts, filters]
  );
  const activeFilterCount = countActiveProductFilters(filters);
  const hasAnyFilter = activeFilterCount > 0 || Boolean(filters.search.trim());
  const clearFilters = () => {
    if (sortHintTimerRef.current !== null) {
      window.clearTimeout(sortHintTimerRef.current);
      sortHintTimerRef.current = null;
    }
    setSortHint(null);
    setFilters({ ...DEFAULT_PRODUCT_FILTERS });
  };

  const refreshAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['products', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['product-doctors', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['doctors-directory', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['doctor-detail', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['visits', orgId] });
  };

  const openProfile = (p: Product) => {
    const y = window.scrollY;
    savedListScrollYRef.current = y;
    lastOpenedProductIdRef.current = p.id;
    shouldRestoreScrollRef.current = true;
    saveScrollSnapshot(y, p.id);
    setHighlightedProductId(null);
    onSelectProductId(p.id);
  };

  const closeProfile = () => {
    shouldRestoreScrollRef.current = true;
    onSelectProductId(null);
  };

  const openEdit = async (p: Product) => {
    setEditing(p);
    const linked = await repository.getProductDoctors(orgId, p.id);
    const meta = parseProductMeta(p.description);
    const packParts = parsePackSizeParts(meta.packSize);
    prevFormDefaultUnitRef.current = getDefaultUnitForForm(meta.dosageForm);
    reset({
      name: p.name,
      brand_name: p.brand_name ?? '',
      category: p.category ?? '',
      mrp: meta.mrp,
      ptr: meta.ptr,
      pts: meta.pts,
      scheme_paid: meta.schemePaid,
      scheme_offer: meta.schemeOffer,
      pack_qty: packParts.qty,
      pack_unit: packParts.unit,
      dosage_form: meta.dosageForm,
      gst: getEffectiveGst(meta.gst),
      hsn_code: meta.hsnCode,
      specialties: meta.specialties.map((s) => canonicalSpecialtyMap.get(s.toLowerCase()) ?? s),
      description: meta.cleanDescription,
      is_active: p.is_active,
      doctor_ids: linked.map((d) => d.id),
    });
    setFormOpen(true);
  };

  const onSubmit = async (raw: ProductFormValues) => {
    if (!orgId) return;
    try {
      const parsed = productSchema.parse(raw);
      const composedDescription = composeProductMeta({
        mrp: parsed.mrp,
        ptr: parsed.ptr,
        pts: parsed.pts,
        scheme: formatSchemeParts(parsed.scheme_paid, parsed.scheme_offer),
        packSize: formatPackSizeParts(parsed.pack_qty, parsed.pack_unit),
        dosageForm: parsed.dosage_form,
        gst: parsed.gst,
        hsnCode: parsed.hsn_code,
        specialties: parsed.specialties,
        description: parsed.description,
      });
      const payload: ProductInput = {
        name: parsed.name,
        brand_name: parsed.brand_name,
        category: editing?.category ?? null,
        description: composedDescription,
        is_active: parsed.is_active,
        doctor_ids: parsed.doctor_ids,
      };
      if (editing) {
        await repository.updateProduct(orgId, editing.id, payload);
        showToast('Product updated', { description: payload.name });
      } else {
        await repository.createProduct(orgId, payload);
        showToast('Product added', { description: payload.name });
      }
      refreshAll();
      setFormOpen(false);
    } catch (err) {
      showToast('Could not save product', {
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    }
  };

  const productFormModal = (
    <Modal
      open={formOpen}
      onClose={() => setFormOpen(false)}
      title={editing ? 'Edit product' : 'Add product'}
      size="lg"
      footer={
        <>
          <button
            type="button"
            onClick={() => setFormOpen(false)}
            className="min-h-[42px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="product-form"
            disabled={isSubmitting}
            className="min-h-[42px] rounded-lg bg-blue-700 px-5 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap disabled:opacity-60"
          >
            {isSubmitting ? 'Saving...' : 'Save product'}
          </button>
        </>
      }
    >
      <form id="product-form" onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4 pt-1.5">
        <FloatingInput
          id="prod-name"
          type="text"
          label="Product Name *"
          error={errors.name?.message}
          {...register('name')}
        />
        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:p-4">
          <p className="text-xs font-semibold tracking-wide text-slate-600">Pricing &amp; Trade Terms</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <FloatingInput
              id="prod-mrp"
              type="text"
              inputMode="decimal"
              label="MRP (₹)"
              error={errors.mrp?.message}
              {...register('mrp')}
            />
            <FloatingInput
              id="prod-ptr"
              type="text"
              inputMode="decimal"
              label="PTR (₹)"
              error={errors.ptr?.message}
              {...register('ptr')}
            />
            <FloatingInput
              id="prod-pts"
              type="text"
              inputMode="decimal"
              label="PTS (₹)"
              error={errors.pts?.message}
              {...register('pts')}
            />
          </div>

          {(liveMargins.retailerMarginPct !== null || liveMargins.stockistMarginPct !== null) && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 tabular-nums">
              {liveMargins.retailerMarginPct !== null && (
                <span>
                  Retailer margin:{' '}
                  <span className="font-semibold text-blue-700">
                    {liveMargins.retailerMarginPct.toFixed(1)}%
                  </span>
                  {liveMargins.retailerMarginAmt !== null && (
                    <span className="text-slate-500"> ({formatInr(liveMargins.retailerMarginAmt)})</span>
                  )}
                </span>
              )}
              {liveMargins.stockistMarginPct !== null && (
                <span>
                  Stockist margin:{' '}
                  <span className="font-semibold text-emerald-700">
                    {liveMargins.stockistMarginPct.toFixed(1)}%
                  </span>
                  {liveMargins.stockistMarginAmt !== null && (
                    <span className="text-slate-500"> ({formatInr(liveMargins.stockistMarginAmt)})</span>
                  )}
                </span>
              )}
            </div>
          )}

          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-600">Scheme</p>
              {watchedScheme && (
                <span className="text-xs font-semibold text-emerald-700 tabular-nums">
                  {watchedScheme}
                </span>
              )}
            </div>
            <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-2">
              <FloatingInput
                id="prod-scheme-paid"
                type="text"
                inputMode="decimal"
                label="Paid Qty"
                error={errors.scheme_paid?.message}
                {...register('scheme_paid')}
              />
              <span className="mt-3 text-sm font-semibold text-slate-400" aria-hidden="true">+</span>
              <FloatingInput
                id="prod-scheme-offer"
                type="text"
                inputMode="decimal"
                label="Offer Qty"
                error={errors.scheme_offer?.message}
                {...register('scheme_offer')}
              />
            </div>
            <div className="flex flex-wrap gap-x-2.5 gap-y-1">
              {SCHEME_PRESETS.map((preset) => {
                const active = watchedScheme === preset;
                const parts = parseSchemeParts(preset);
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setValue('scheme_paid', active ? '' : parts.paid, {
                        shouldDirty: true,
                        shouldValidate: true,
                      });
                      setValue('scheme_offer', active ? '' : parts.offer, {
                        shouldDirty: true,
                        shouldValidate: true,
                      });
                    }}
                    className={`text-[11px] font-medium transition-colors ${
                      active
                        ? 'text-blue-700 underline underline-offset-2'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
            <FloatingSelect id="prod-gst" label="GST %" {...register('gst')}>
              {GST_OPTIONS.map((rate) => (
                <option key={rate} value={rate}>{rate}{rate === DEFAULT_GST ? ' (Default)' : ''}</option>
              ))}
            </FloatingSelect>
            <FloatingInput
              id="prod-hsn"
              type="text"
              inputMode="numeric"
              label="HSN Code"
              {...register('hsn_code')}
            />
          </div>
        </div>

        <FloatingInput
          id="prod-brand"
          type="text"
          label="Brand / Composition"
          {...register('brand_name')}
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_1.2fr]">
          <div>
            <FloatingInput
              id="prod-form"
              type="text"
              list="prod-dosage-forms"
              label="Dosage Form"
              {...register('dosage_form', {
                onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                  const nextDefaultUnit = getDefaultUnitForForm(e.target.value);
                  if (!nextDefaultUnit) return;
                  const currentUnit = (watchedPackUnit ?? '').trim();
                  if (!currentUnit || currentUnit === prevFormDefaultUnitRef.current) {
                    setValue('pack_unit', nextDefaultUnit, { shouldDirty: true });
                  }
                  prevFormDefaultUnitRef.current = nextDefaultUnit;
                },
              })}
            />
            <datalist id="prod-dosage-forms">
              {DOSAGE_FORMS.map((f) => <option key={f} value={f} />)}
            </datalist>
          </div>
          <div className="space-y-1.5">
            <div className="grid grid-cols-[1fr_118px] gap-2">
              <FloatingInput
                id="prod-pack-qty"
                type="text"
                label="Pack / Qty"
                {...register('pack_qty')}
              />
              <FloatingSelect id="prod-pack-unit" label="Unit" {...register('pack_unit')}>
                <option value="">Unit</option>
                {PACK_UNIT_GROUPS.map((group) => (
                  <optgroup key={group.label} label={group.label}>
                    {group.units.map((unit) => (
                      <option key={unit} value={unit}>{unit}</option>
                    ))}
                  </optgroup>
                ))}
              </FloatingSelect>
            </div>
            <div className="flex flex-wrap gap-x-2.5 gap-y-1">
              {packSizePresets.map((preset) => {
                const active = watchedPackSize.trim().toLowerCase() === preset.toLowerCase();
                const parts = parsePackSizeParts(preset);
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setValue('pack_qty', active ? '' : parts.qty, {
                        shouldDirty: true,
                        shouldValidate: true,
                      });
                      setValue('pack_unit', active ? '' : parts.unit, {
                        shouldDirty: true,
                        shouldValidate: true,
                      });
                    }}
                    className={`text-[11px] font-medium transition-colors ${
                      active
                        ? 'text-blue-700 underline underline-offset-2'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <Controller
          control={control}
          name="specialties"
          render={({ field }) => (
            <MultiSelectSearch
              label="Specialties"
              floatingLabel
              selectedIds={field.value ?? []}
              onChange={field.onChange}
              options={specialtyOptions}
              placeholder="Select specialties..."
            />
          )}
        />

        <FloatingTextarea
          id="prod-desc"
          label="Notes / Description"
          rows={2}
          {...register('description')}
        />
        <Controller
          control={control}
          name="doctor_ids"
          render={({ field }) => (
            <MultiSelectSearch
              label="Associated Doctors"
              floatingLabel
              selectedIds={field.value ?? []}
              onChange={field.onChange}
              options={(doctorsQuery.data ?? []).map((d) => ({
                id: d.id,
                label: d.name,
                sublabel: [d.specialty, d.area || d.city].filter(Boolean).join(' · '),
              }))}
            />
          )}
        />
      </form>
    </Modal>
  );

  if (selectedProductId && selectedProduct) {
    return (
      <>
        <div key={selectedProduct.id} className="cf-page-in">
          <ProductDetailView
            product={selectedProduct}
            doctors={selectedProductDoctorsQuery.data ?? []}
            isLoadingDoctors={selectedProductDoctorsQuery.isLoading}
            onBack={closeProfile}
            onEdit={() => void openEdit(selectedProduct)}
            onOpenDoctor={onOpenDoctor}
          />
        </div>
        {productFormModal}
      </>
    );
  }

  return (
    <div className="space-y-4 md:space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 md:text-2xl">Products</h1>
        <p className="mt-0.5 hidden text-xs text-slate-500 sm:block">Brand catalog with MRP, PTR, PTS, scheme, pack size, and linked doctors.</p>
      </div>

      {/* Search + Filters + Sort toolbar matching DoctorsScreen */}
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <MagnifyingGlass className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            ref={searchInputRef}
            type="search"
            value={filters.search}
            onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
            placeholder="Search product, brand, scheme, pack..."
            className="h-11 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />
          {filters.search && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setFilters((f) => ({ ...f, search: '' }));
                searchInputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setFilterSheetOpen(true)}
          aria-label={activeFilterCount > 0 ? `Filters (${activeFilterCount} active)` : 'Filters'}
          title="Filters"
          className={`inline-flex h-11 shrink-0 items-center justify-center rounded-lg border text-sm font-medium transition-[background-color,border-color,color,transform] duration-150 active:scale-95 whitespace-nowrap sm:gap-2 sm:px-3.5 ${
            activeFilterCount > 0
              ? 'border-blue-700 bg-blue-50 px-2.5 gap-1.5 text-blue-800'
              : 'w-11 border-slate-200 bg-white text-slate-700 hover:bg-slate-50 sm:w-auto'
          }`}
        >
          <SlidersHorizontal weight={activeFilterCount > 0 ? 'duotone' : 'regular'} className="h-[18px] w-[18px] shrink-0" />
          <span className="hidden sm:inline">Filters</span>
          {activeFilterCount > 0 && (
            <span className="tabular-nums text-xs font-semibold">{activeFilterCount}</span>
          )}
        </button>

        <div className="relative shrink-0">
          <button
            type="button"
            onClick={handleCycleSort}
            aria-label={`Sort: ${PRODUCT_SORT_LABELS[filters.sort]}. Tap to change.`}
            title={`Sort: ${PRODUCT_SORT_LABELS[filters.sort]} (tap to switch)`}
            className={`cf-press inline-flex h-11 w-11 items-center justify-center rounded-lg border ${
              filters.sort !== DEFAULT_PRODUCT_FILTERS.sort
                ? 'border-blue-700 bg-blue-50 text-blue-800 shadow-xs'
                : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
            }`}
          >
            {renderSortIcon(filters.sort)}
          </button>
          {sortHint && (
            <span
              key={sortHint}
              role="status"
              aria-live="polite"
              className="cf-banner-in pointer-events-none absolute right-0 top-[calc(100%+6px)] z-20 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 shadow-lg"
            >
              {PRODUCT_SORT_LABELS[sortHint]}
            </span>
          )}
        </div>
      </div>

      {/* Active Filter Summary */}
      {(hasAnyFilter || filters.sort !== DEFAULT_PRODUCT_FILTERS.sort) && (
        <div className="cf-banner-in flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 sm:text-xs">
          {hasAnyFilter && (
            <span>
              <strong className="font-semibold text-slate-900 tabular-nums">{items.length}</strong> matching product{items.length === 1 ? '' : 's'}
            </span>
          )}
          {hasAnyFilter && filters.sort !== DEFAULT_PRODUCT_FILTERS.sort && (
            <span aria-hidden="true">·</span>
          )}
          {filters.sort !== DEFAULT_PRODUCT_FILTERS.sort && (
            <span className="font-medium text-blue-700">
              {PRODUCT_SORT_LABELS[filters.sort]}
            </span>
          )}
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={clearFilters}
            className="font-medium text-blue-700 hover:text-blue-800"
          >
            {hasAnyFilter ? 'Clear filters' : 'Reset sort'}
          </button>
        </div>
      )}

      {listQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-2 sm:gap-3 lg:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4"
            >
              <div className="h-4 w-2/5 animate-pulse rounded bg-slate-200" />
              <div className="mt-2 h-3 w-3/5 animate-pulse rounded bg-slate-100" />
              <div className="mt-3 grid grid-cols-3 gap-2">
                <div className="h-8 animate-pulse rounded-lg bg-slate-100" />
                <div className="h-8 animate-pulse rounded-lg bg-slate-100" />
                <div className="h-8 animate-pulse rounded-lg bg-slate-100" />
              </div>
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center">
          <p className="text-sm font-semibold text-slate-900">
            {hasAnyFilter ? 'No products match your current filters' : 'No products found'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {hasAnyFilter
              ? 'Try clearing a filter or broadening your search term.'
              : 'Products linked to your territory will appear here.'}
          </p>
          {hasAnyFilter && (
            <button
              type="button"
              onClick={clearFilters}
              className="mt-4 min-h-[40px] rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <ul className="cf-stagger grid grid-cols-1 gap-2 sm:gap-3 lg:grid-cols-2">
          {items.map((p) => {
            const meta = parseProductMeta(p.description);
            const mrpFmt = formatInr(meta.mrp);
            const ptrFmt = formatInr(meta.ptr);
            const effectiveInfo = computeEffectivePriceExGst(meta.ptr, meta.schemePaid, meta.schemeOffer);
            const effectiveFmt = effectiveInfo ? formatInr(effectiveInfo.effectivePtr) : null;
            const packLine = [meta.dosageForm, meta.packSize].filter(Boolean).join(' · ');
            const hasScheme = Boolean(meta.scheme && meta.scheme.toLowerCase() !== 'none');
            const hasPrices = Boolean(mrpFmt || ptrFmt || effectiveFmt);
            return (
              <li
                key={p.id}
                className={`group flex flex-col rounded-2xl border transition-[background-color,border-color,box-shadow,transform] duration-150 active:scale-[0.988] sm:hover:-translate-y-0.5 sm:hover:shadow-sm ${
                  hasScheme
                    ? 'border-blue-200 bg-white hover:border-blue-300 hover:bg-blue-50/25'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                } ${highlightedProductId === p.id ? 'cf-card-return-highlight' : ''}`}
              >
                <button
                  type="button"
                  onClick={() => openProfile(p)}
                  aria-label={`Open ${p.name} profile`}
                  className="flex w-full flex-col p-3 text-left sm:p-4"
                >
                  {/* Top row: Product name + brand on left, Scheme on right */}
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-semibold leading-snug text-slate-900">
                        {p.name}
                      </p>
                      {p.brand_name && (
                        <p className="mt-0.5 truncate text-xs font-medium text-slate-600">
                          {p.brand_name}
                        </p>
                      )}
                    </div>

                    {hasScheme ? (
                      <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap pt-0.5 text-xs font-bold tracking-wide text-emerald-700">
                        <Tag weight="duotone" className="h-3 w-3 shrink-0" aria-hidden="true" />
                        {meta.scheme}
                      </span>
                    ) : !p.is_active ? (
                      <span className="shrink-0 whitespace-nowrap pt-0.5 text-xs font-medium text-slate-500">
                        Inactive
                      </span>
                    ) : null}
                  </div>

                  {/* Core Pricing Strip: MRP | PTR | Effective (ex-GST) */}
                  {hasPrices && (
                    <div className="mt-2.5 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 px-2.5 py-2 tabular-nums sm:mt-3 sm:px-3">
                      <div className="min-w-0">
                        <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500">MRP</p>
                        <p className="mt-0.5 truncate text-xs font-bold text-slate-900 sm:text-[13px]">
                          {mrpFmt ?? '—'}
                        </p>
                      </div>
                      <div className="min-w-0 border-l border-slate-200 pl-2">
                        <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500">PTR</p>
                        <p className="mt-0.5 truncate text-xs font-semibold text-slate-800 sm:text-[13px]">
                          {ptrFmt ?? '—'}
                        </p>
                      </div>
                      <div className="min-w-0 border-l border-slate-200 pl-2">
                        <p className="truncate text-[10px] font-medium uppercase tracking-wider text-slate-500">
                          Eff. <span className="normal-case tracking-normal text-slate-400">ex-GST</span>
                        </p>
                        <p
                          className={`mt-0.5 truncate text-xs font-bold sm:text-[13px] ${
                            effectiveInfo?.hasSchemeDiscount ? 'text-emerald-700' : 'text-slate-800'
                          }`}
                        >
                          {effectiveFmt ?? '—'}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Footer meta row: Pack/Form + Linked Doctors */}
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-slate-600 sm:mt-2.5">
                    <div className="flex min-w-0 items-center gap-2">
                      {packLine && (
                        <span className="inline-flex min-w-0 items-center gap-1.5 truncate font-medium text-slate-700">
                          <Package weight="duotone" className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                          <span className="truncate">{packLine}</span>
                        </span>
                      )}
                    </div>

                    <span className="inline-flex shrink-0 items-center gap-1 font-medium text-slate-500 tabular-nums">
                      <Users weight="duotone" className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                      {p.doctor_count ?? 0}
                    </span>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <ProductFiltersSheet
        open={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        filters={filters}
        products={allProducts}
        onApply={(next) => setFilters((prev) => ({ ...prev, ...next }))}
        onClearAll={clearFilters}
      />

      {productFormModal}
    </div>
  );
};
