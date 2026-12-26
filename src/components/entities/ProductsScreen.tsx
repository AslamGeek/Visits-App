import React, { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Archive,
  CheckSquare,
  ChevronRight,
  Edit3,
  Plus,
  RotateCcw,
  Search,
  Square,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { Doctor, Product, ProductInput } from '../../types/crm';
import { productSchema, type ProductFormValues } from '../../lib/validation';
import {
  DEFAULT_GST,
  DOSAGE_FORMS,
  GST_OPTIONS,
  SCHEME_PRESETS,
  composeProductMeta,
  computeProductMargins,
  formatInr,
  getEffectiveGst,
  hasAnyProductMeta,
  parseProductMeta,
} from '../../lib/products/productMeta';
import { useAuth } from '../../context/AuthContext';
import { useDebounce } from '../../hooks/useOnlineStatus';
import { useToast } from '../ui/Toast';
import { Modal } from '../ui/Modal';
import { FloatingInput, FloatingSelect, FloatingTextarea } from '../ui/FloatingField';
import { MultiSelectSearch } from '../ui/MultiSelectSearch';
import { ConfirmDialog } from '../ui/ConfirmDialog';

export const ProductsScreen: React.FC<{ onOpenDoctor: (doctorId: string) => void }> = ({
  onOpenDoctor,
}) => {
  const { repository, activeOrg } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const orgId = activeOrg?.id ?? '';

  const [search, setSearch] = useState('');
  const debounced = useDebounce(search, 250);
  const [showArchived, setShowArchived] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [viewing, setViewing] = useState<Product | null>(null);
  const [viewingDoctors, setViewingDoctors] = useState<Doctor[]>([]);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [deleteTargetIds, setDeleteTargetIds] = useState<string[] | null>(null);
  const [deleteTargetLabel, setDeleteTargetLabel] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const listQuery = useQuery({
    queryKey: ['products', orgId, debounced, showArchived],
    queryFn: () => repository.listProducts(orgId, debounced, showArchived),
    enabled: Boolean(orgId),
  });

  const doctorsQuery = useQuery({
    queryKey: ['doctors-slim', orgId],
    queryFn: () => repository.listAllDoctorsSlim(orgId),
    enabled: Boolean(orgId),
  });

  const { register, control, handleSubmit, reset, watch, setValue, formState: { errors, isSubmitting } } =
    useForm<ProductFormValues>({ resolver: zodResolver(productSchema) });

  const watchedMrp = watch('mrp');
  const watchedPtr = watch('ptr');
  const watchedPts = watch('pts');
  const watchedScheme = watch('scheme');
  const liveMargins = computeProductMargins(watchedMrp, watchedPtr, watchedPts);

  const refreshAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['products', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['doctors-directory', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['doctor-detail', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['visits', orgId] });
  };

  const openCreate = () => {
    setEditing(null);
    reset({
      name: '',
      brand_name: '',
      category: '',
      mrp: '',
      ptr: '',
      pts: '',
      scheme: '',
      pack_size: '',
      dosage_form: '',
      gst: DEFAULT_GST,
      hsn_code: '',
      description: '',
      is_active: true,
      doctor_ids: [],
    });
    setFormOpen(true);
  };

  const openEdit = async (p: Product) => {
    setEditing(p);
    const linked = await repository.getProductDoctors(orgId, p.id);
    const meta = parseProductMeta(p.description);
    reset({
      name: p.name,
      brand_name: p.brand_name ?? '',
      category: p.category ?? '',
      mrp: meta.mrp,
      ptr: meta.ptr,
      pts: meta.pts,
      scheme: meta.scheme,
      pack_size: meta.packSize,
      dosage_form: meta.dosageForm,
      gst: getEffectiveGst(meta.gst),
      hsn_code: meta.hsnCode,
      description: meta.cleanDescription,
      is_active: p.is_active,
      doctor_ids: linked.map((d) => d.id),
    });
    setFormOpen(true);
  };

  const openDetail = async (p: Product) => {
    setViewing(p);
    setViewingDoctors(await repository.getProductDoctors(orgId, p.id));
  };

  const onSubmit = async (raw: ProductFormValues) => {
    if (!orgId) return;
    try {
      const parsed = productSchema.parse(raw);
      const composedDescription = composeProductMeta({
        mrp: parsed.mrp,
        ptr: parsed.ptr,
        pts: parsed.pts,
        scheme: parsed.scheme,
        packSize: parsed.pack_size,
        dosageForm: parsed.dosage_form,
        gst: parsed.gst,
        hsnCode: parsed.hsn_code,
        description: parsed.description,
      });
      const payload: ProductInput = {
        name: parsed.name,
        brand_name: parsed.brand_name,
        category: parsed.category,
        description: composedDescription,
        is_active: parsed.is_active,
        doctor_ids: parsed.doctor_ids,
      };
      if (editing) {
        const updated = await repository.updateProduct(orgId, editing.id, payload);
        if (viewing?.id === editing.id) setViewing(updated);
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

  const toggleArchive = async (p: Product) => {
    const shouldArchive = !p.archived_at;
    await repository.archiveProduct(orgId, p.id, shouldArchive);
    showToast(shouldArchive ? 'Product archived' : 'Product restored', { description: p.name });
    refreshAll();
  };

  const items = listQuery.data ?? [];
  const visibleIds = items.map((p) => p.id);
  const selectedVisibleCount = visibleIds.filter((id) => selectedIds.has(id)).length;
  const allVisibleSelected = items.length > 0 && selectedVisibleCount === items.length;

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const id of visibleIds) next.delete(id);
      } else {
        for (const id of visibleIds) next.add(id);
      }
      return next;
    });
  };

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelectedIds(new Set());
  };

  const requestSingleDelete = (p: Product) => {
    setDeleteTargetIds([p.id]);
    setDeleteTargetLabel(p.name);
  };

  const requestBulkDelete = () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setDeleteTargetIds(ids);
    setDeleteTargetLabel(null);
  };

  const handleConfirmDelete = async () => {
    if (!orgId || !deleteTargetIds || deleteTargetIds.length === 0) return;
    setDeleteBusy(true);
    try {
      await repository.deleteProducts(orgId, deleteTargetIds);
      const count = deleteTargetIds.length;
      showToast(
        count === 1 ? 'Product deleted' : `Deleted ${count} products`,
        count === 1 && deleteTargetLabel
          ? { description: deleteTargetLabel }
          : { description: 'Removed permanently from catalog, doctors, and visits.' }
      );
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const id of deleteTargetIds) next.delete(id);
        return next;
      });
      if (selectMode && count >= selectedIds.size) {
        setSelectMode(false);
      }
      setDeleteTargetIds(null);
      setDeleteTargetLabel(null);
      refreshAll();
    } catch (err) {
      showToast('Could not delete products', {
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div className="space-y-4 md:space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 md:text-2xl">Products</h1>
          <p className="mt-0.5 hidden text-xs text-slate-500 sm:block">Brand catalog with MRP, PTR, PTS, scheme, pack size, and linked doctors.</p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          Add Product
        </button>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            ref={searchInputRef}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search product, brand, category, scheme, pack..."
            className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />
          {search && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setSearch('');
                searchInputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className={`inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border px-3.5 text-sm font-medium whitespace-nowrap sm:flex-initial ${
              showArchived ? 'border-blue-700 bg-blue-50 text-blue-800' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Archive className="h-4 w-4" />
            {showArchived ? 'Showing archived' : 'Include archived'}
          </button>

          {items.length > 0 && (
            <button
              type="button"
              onClick={() => (selectMode ? exitSelectMode() : setSelectMode(true))}
              className={`inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border px-3.5 text-sm font-medium whitespace-nowrap ${
                selectMode
                  ? 'border-blue-700 bg-blue-50 text-blue-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <CheckSquare className="h-4 w-4" />
              {selectMode ? 'Done' : 'Select'}
            </button>
          )}
        </div>
      </div>

      {selectMode && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-rose-200 bg-rose-50/70 px-4 py-2.5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleSelectAllVisible}
              className="inline-flex min-h-[34px] items-center gap-2 text-xs font-semibold text-slate-800 hover:text-slate-950"
            >
              {allVisibleSelected ? (
                <CheckSquare className="h-4 w-4 text-blue-700" />
              ) : (
                <Square className="h-4 w-4 text-slate-400" />
              )}
              {allVisibleSelected ? 'Deselect all' : `Select all (${items.length})`}
            </button>
            <span className="text-xs text-slate-600 tabular-nums">
              {selectedIds.size} selected
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={exitSelectMode}
              className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={selectedIds.size === 0}
              onClick={requestBulkDelete}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-rose-700 px-3 text-xs font-medium text-white hover:bg-rose-800 disabled:opacity-50 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete{selectedIds.size > 0 ? ` (${selectedIds.size})` : ''}
            </button>
          </div>
        </div>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {listQuery.isLoading ? (
          <div className="space-y-3 p-5">
            {[1, 2, 3].map((i) => <div key={i} className="h-14 animate-pulse rounded-lg bg-slate-100" />)}
          </div>
        ) : items.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-semibold text-slate-900">No products found</p>
            <p className="mt-1 text-xs text-slate-500">Add pharmaceutical products to associate with doctors and visits.</p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {items.map((p) => {
              const isSelected = selectedIds.has(p.id);
              const meta = parseProductMeta(p.description);
              const mrpFmt = formatInr(meta.mrp);
              const ptrFmt = formatInr(meta.ptr);
              const ptsFmt = formatInr(meta.pts);
              const hasPricing = Boolean(mrpFmt || ptrFmt || ptsFmt || meta.scheme);
              return (
                <li
                  key={p.id}
                  className={`flex items-center gap-2 px-4 py-3 md:px-5 ${
                    selectMode && isSelected ? 'bg-blue-50/55' : 'hover:bg-slate-50/80'
                  }`}
                >
                  {selectMode && (
                    <button
                      type="button"
                      onClick={() => toggleSelectId(p.id)}
                      aria-label={isSelected ? `Deselect ${p.name}` : `Select ${p.name}`}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                    >
                      {isSelected ? (
                        <CheckSquare className="h-4.5 w-4.5 text-blue-700" />
                      ) : (
                        <Square className="h-4.5 w-4.5 text-slate-400" />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => (selectMode ? toggleSelectId(p.id) : void openDetail(p))}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <p className="truncate text-sm font-semibold text-slate-900">{p.name}</p>
                      {(meta.packSize || meta.dosageForm) && (
                        <span className="text-xs text-slate-500">
                          {[meta.dosageForm, meta.packSize].filter(Boolean).join(' · ')}
                        </span>
                      )}
                      {p.archived_at ? (
                        <span className="text-xs font-medium text-amber-700">Archived</span>
                      ) : !p.is_active ? (
                        <span className="text-xs font-medium text-slate-500">Inactive</span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-600">
                      {[p.brand_name, p.category].filter(Boolean).join(' · ') || 'General'}
                    </p>
                    {hasPricing && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums">
                        {mrpFmt && (
                          <span className="text-slate-700">
                            <span className="font-medium text-slate-400">MRP</span>{' '}
                            <span className="font-semibold text-slate-900">{mrpFmt}</span>
                          </span>
                        )}
                        {ptrFmt && (
                          <span className="text-slate-700">
                            <span className="font-medium text-slate-400">PTR</span>{' '}
                            <span className="font-medium text-slate-800">{ptrFmt}</span>
                          </span>
                        )}
                        {ptsFmt && (
                          <span className="text-slate-700">
                            <span className="font-medium text-slate-400">PTS</span>{' '}
                            <span className="font-medium text-slate-800">{ptsFmt}</span>
                          </span>
                        )}
                        {meta.scheme && (
                          <span className="font-medium text-emerald-700">
                            Scheme: {meta.scheme}
                          </span>
                        )}
                      </div>
                    )}
                    <p className="mt-1 text-xs text-slate-500 tabular-nums">
                      {p.doctor_count ?? 0} associated doctor{p.doctor_count === 1 ? '' : 's'}
                      {` · GST ${getEffectiveGst(meta.gst)}`}
                    </p>
                  </button>
                  {!selectMode && (
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button type="button" onClick={() => void openEdit(p)} aria-label={`Edit ${p.name}`} className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900">
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleArchive(p)}
                        aria-label={p.archived_at ? `Restore ${p.name}` : `Archive ${p.name}`}
                        title={p.archived_at ? 'Restore product' : 'Archive product'}
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-amber-50 hover:text-amber-700"
                      >
                        {p.archived_at ? <RotateCcw className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => requestSingleDelete(p)}
                        aria-label={`Delete ${p.name}`}
                        title="Delete product"
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit product' : 'Add product'}
        size="lg"
        footer={
          <>
            <button type="button" onClick={() => setFormOpen(false)} className="min-h-[42px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap">Cancel</button>
            <button type="submit" form="product-form" disabled={isSubmitting} className="min-h-[42px] rounded-lg bg-blue-700 px-5 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap disabled:opacity-60">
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
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FloatingInput
              id="prod-brand"
              type="text"
              label="Brand / Composition"
              {...register('brand_name')}
            />
            <FloatingInput
              id="prod-category"
              type="text"
              label="Category / Therapy"
              {...register('category')}
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <FloatingInput
                id="prod-form"
                type="text"
                list="prod-dosage-forms"
                label="Dosage Form"
                {...register('dosage_form')}
              />
              <datalist id="prod-dosage-forms">
                {DOSAGE_FORMS.map((f) => <option key={f} value={f} />)}
              </datalist>
            </div>
            <FloatingInput
              id="prod-pack"
              type="text"
              label="Pack Size (e.g. 10x10 Tabs)"
              {...register('pack_size')}
            />
          </div>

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

            <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-3">
              <div>
                <FloatingInput
                  id="prod-scheme"
                  type="text"
                  label="Scheme / Offer"
                  {...register('scheme')}
                />
                <div className="mt-1.5 flex flex-wrap gap-x-2 gap-y-1">
                  {SCHEME_PRESETS.map((preset) => {
                    const active = (watchedScheme ?? '').trim().toLowerCase() === preset.toLowerCase();
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setValue('scheme', active ? '' : preset, { shouldDirty: true })}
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
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" {...register('is_active')} className="h-4 w-4 rounded border-slate-300 text-blue-700" />
            Active product
          </label>
        </form>
      </Modal>

      <Modal
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={viewing?.name ?? ''}
        subtitle={
          viewing
            ? (() => {
                const vm = parseProductMeta(viewing.description);
                return [viewing.brand_name, viewing.category, vm.dosageForm, vm.packSize].filter(Boolean).join(' · ') || undefined;
              })()
            : undefined
        }
        size="md"
        footer={
          viewing ? (
            <>
              <button
                type="button"
                onClick={() => setViewing(null)}
                className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = viewing;
                  setViewing(null);
                  void openEdit(target);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
              >
                <Edit3 className="h-4 w-4" />
                Edit Product
              </button>
            </>
          ) : undefined
        }
      >
        {viewing && (() => {
          const meta = parseProductMeta(viewing.description);
          const margins = computeProductMargins(meta.mrp, meta.ptr, meta.pts);
          const showMetaGrid = hasAnyProductMeta(meta);
          return (
            <div className="space-y-4">
              {showMetaGrid && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
                    <div>
                      <p className="text-[11px] font-medium text-slate-500">MRP</p>
                      <p className="mt-0.5 text-sm font-semibold text-slate-900 tabular-nums">
                        {formatInr(meta.mrp) ?? '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-slate-500">PTR (Retailer)</p>
                      <p className="mt-0.5 text-sm font-semibold text-slate-900 tabular-nums">
                        {formatInr(meta.ptr) ?? '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-slate-500">PTS (Stockist)</p>
                      <p className="mt-0.5 text-sm font-semibold text-slate-900 tabular-nums">
                        {formatInr(meta.pts) ?? '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-slate-500">Scheme</p>
                      <p className={`mt-0.5 text-sm font-semibold ${meta.scheme ? 'text-emerald-700' : 'text-slate-400'}`}>
                        {meta.scheme || '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-slate-500">GST %</p>
                      <p className="mt-0.5 text-sm font-medium text-slate-900 tabular-nums">
                        {getEffectiveGst(meta.gst)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-slate-500">HSN Code</p>
                      <p className="mt-0.5 font-mono text-sm text-slate-900 tabular-nums">
                        {meta.hsnCode || '—'}
                      </p>
                    </div>
                  </div>

                  {(margins.retailerMarginPct !== null || margins.stockistMarginPct !== null) && (
                    <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t border-slate-200 pt-2.5 text-xs text-slate-600 tabular-nums">
                      {margins.retailerMarginPct !== null && (
                        <span>
                          Retailer Margin:{' '}
                          <strong className="text-blue-700">{margins.retailerMarginPct.toFixed(1)}%</strong>
                          {margins.retailerMarginAmt !== null && ` (${formatInr(margins.retailerMarginAmt)})`}
                        </span>
                      )}
                      {margins.stockistMarginPct !== null && (
                        <span>
                          Stockist Margin:{' '}
                          <strong className="text-emerald-700">{margins.stockistMarginPct.toFixed(1)}%</strong>
                          {margins.stockistMarginAmt !== null && ` (${formatInr(margins.stockistMarginAmt)})`}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}

              {meta.cleanDescription && (
                <p className="text-sm leading-relaxed text-slate-600 whitespace-pre-line">{meta.cleanDescription}</p>
              )}

              <div className="border-t border-slate-100 pt-3">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <Users className="h-3.5 w-3.5" /> Associated Doctors ({viewingDoctors.length})
                </h3>
                {viewingDoctors.length === 0 ? (
                  <p className="py-5 text-center text-xs text-slate-500">No doctors associated yet.</p>
                ) : (
                  <ul className="mt-2 divide-y divide-slate-100">
                    {viewingDoctors.map((d) => (
                      <li key={d.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setViewing(null);
                            onOpenDoctor(d.id);
                          }}
                          className="flex w-full items-center justify-between py-2.5 text-left hover:bg-slate-50"
                        >
                          <div>
                            <p className="text-sm font-medium text-slate-900">{d.name}</p>
                            <p className="text-xs text-slate-500">{d.specialty || 'Doctor'}</p>
                          </div>
                          <ChevronRight className="h-4 w-4 text-slate-400" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          );
        })()}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTargetIds && deleteTargetIds.length > 0)}
        onClose={() => {
          if (!deleteBusy) {
            setDeleteTargetIds(null);
            setDeleteTargetLabel(null);
          }
        }}
        onConfirm={() => void handleConfirmDelete()}
        title={
          deleteTargetIds && deleteTargetIds.length === 1
            ? `Permanently delete ${deleteTargetLabel ?? 'product'}?`
            : `Permanently delete ${deleteTargetIds?.length ?? 0} products?`
        }
        description="This cannot be undone. These products will be permanently removed from your catalog and unlinked from associated doctors and visits."
        confirmLabel={
          deleteTargetIds && deleteTargetIds.length > 1
            ? `Delete ${deleteTargetIds.length} products`
            : 'Delete product'
        }
        isBusy={deleteBusy}
      />
    </div>
  );
};
