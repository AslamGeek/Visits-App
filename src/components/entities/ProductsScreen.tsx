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
import { useAuth } from '../../context/AuthContext';
import { useDebounce } from '../../hooks/useOnlineStatus';
import { useToast } from '../ui/Toast';
import { Modal } from '../ui/Modal';
import { MultiSelectSearch } from '../ui/MultiSelectSearch';
import { ConfirmDialog } from '../ui/ConfirmDialog';

const inputClass =
  'mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15';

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

  const { register, control, handleSubmit, reset, formState: { errors, isSubmitting } } =
    useForm<ProductFormValues>({ resolver: zodResolver(productSchema) });

  const refreshAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['products', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['doctors-directory', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['doctor-detail', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['visits', orgId] });
  };

  const openCreate = () => {
    setEditing(null);
    reset({ name: '', brand_name: '', category: '', description: '', is_active: true, doctor_ids: [] });
    setFormOpen(true);
  };

  const openEdit = async (p: Product) => {
    setEditing(p);
    const linked = await repository.getProductDoctors(orgId, p.id);
    reset({
      name: p.name, brand_name: p.brand_name ?? '', category: p.category ?? '',
      description: p.description ?? '', is_active: p.is_active, doctor_ids: linked.map((d) => d.id),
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
      const parsed = productSchema.parse(raw) as ProductInput;
      if (editing) {
        await repository.updateProduct(orgId, editing.id, parsed);
        showToast('Product updated', { description: parsed.name });
      } else {
        await repository.createProduct(orgId, parsed);
        showToast('Product added', { description: parsed.name });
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
          <p className="mt-0.5 hidden text-xs text-slate-500 sm:block">Brand catalog linked to doctors via normalized relationship records.</p>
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
            placeholder="Search product, brand, category..."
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
                    <div className="flex items-baseline gap-2">
                      <p className="truncate text-sm font-semibold text-slate-900">{p.name}</p>
                      {p.archived_at ? (
                        <span className="text-xs font-medium text-amber-700">Archived</span>
                      ) : !p.is_active ? (
                        <span className="text-xs font-medium text-slate-500">Inactive</span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-600">
                      {[p.brand_name, p.category].filter(Boolean).join(' · ') || 'General'}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                      {p.doctor_count ?? 0} associated doctor{p.doctor_count === 1 ? '' : 's'}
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
        size="md"
        footer={
          <>
            <button type="button" onClick={() => setFormOpen(false)} className="min-h-[42px] rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700">Cancel</button>
            <button type="submit" form="product-form" disabled={isSubmitting} className="min-h-[42px] rounded-lg bg-blue-700 px-5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60">
              {isSubmitting ? 'Saving...' : 'Save product'}
            </button>
          </>
        }
      >
        <form id="product-form" onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-3.5">
          <div>
            <label htmlFor="prod-name" className="text-xs font-medium text-slate-700">Product Name *</label>
            <input id="prod-name" {...register('name')} className={inputClass} placeholder="e.g. Telmivas 40" />
            {errors.name && <p className="mt-1 text-xs text-rose-700">{errors.name.message}</p>}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="prod-brand" className="text-xs font-medium text-slate-700">Brand / Composition</label>
              <input id="prod-brand" {...register('brand_name')} className={inputClass} placeholder="e.g. Telmisartan 40mg" />
            </div>
            <div>
              <label htmlFor="prod-category" className="text-xs font-medium text-slate-700">Category</label>
              <input id="prod-category" {...register('category')} className={inputClass} placeholder="e.g. Cardiology" />
            </div>
          </div>
          <div>
            <label htmlFor="prod-desc" className="text-xs font-medium text-slate-700">Description</label>
            <textarea id="prod-desc" rows={2} {...register('description')} className="mt-1 w-full rounded-lg border border-slate-200 p-3 text-sm focus:border-blue-600 focus:outline-none" />
          </div>
          <Controller
            control={control}
            name="doctor_ids"
            render={({ field }) => (
              <MultiSelectSearch
                label="Associated Doctors"
                selectedIds={field.value ?? []}
                onChange={field.onChange}
                options={(doctorsQuery.data ?? []).map((d) => ({
                  id: d.id,
                  label: d.name,
                  sublabel: [d.specialty, d.area || d.city].filter(Boolean).join(' · '),
                }))}
                placeholder="Search doctors to associate..."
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
        subtitle={viewing ? [viewing.brand_name, viewing.category].filter(Boolean).join(' · ') : undefined}
        size="sm"
      >
        {viewing && (
          <div className="space-y-4">
            {viewing.description && <p className="text-sm text-slate-600">{viewing.description}</p>}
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
        )}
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
