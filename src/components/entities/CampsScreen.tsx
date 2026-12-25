import React, { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ChevronRight, Edit3, Plus, Search, Trash2, Users, X } from 'lucide-react';
import type { Camp, CampInput, Doctor } from '../../types/crm';
import { campSchema, type CampFormValues } from '../../lib/validation';
import { useAuth } from '../../context/AuthContext';
import { useDebounce } from '../../hooks/useOnlineStatus';
import { useToast } from '../ui/Toast';
import { PRESET_CAMP_NAMES } from '../../lib/data/previewRepository';
import { Modal } from '../ui/Modal';
import { MultiSelectSearch } from '../ui/MultiSelectSearch';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { formatShortDate, joinLocation } from '../../lib/utils/format';

const inputClass =
  'mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15';

export const CampsScreen: React.FC<{ onOpenDoctor: (doctorId: string) => void }> = ({
  onOpenDoctor,
}) => {
  const { repository, activeOrg } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const orgId = activeOrg?.id ?? '';

  const [search, setSearch] = useState('');
  const debounced = useDebounce(search, 250);
  const [statusFilter, setStatusFilter] = useState('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Camp | null>(null);
  const [viewing, setViewing] = useState<Camp | null>(null);
  const [viewingDoctors, setViewingDoctors] = useState<Doctor[]>([]);
  const [deleting, setDeleting] = useState<Camp | null>(null);
  const [busy, setBusy] = useState(false);
  const [addingPresets, setAddingPresets] = useState(false);

  const allCampsQuery = useQuery({
    queryKey: ['camps', orgId],
    queryFn: () => repository.listCamps(orgId),
    enabled: Boolean(orgId),
  });

  const listQuery = useQuery({
    queryKey: ['camps', orgId, debounced, statusFilter],
    queryFn: () => repository.listCamps(orgId, debounced, statusFilter),
    enabled: Boolean(orgId),
  });

  const doctorsQuery = useQuery({
    queryKey: ['doctors-slim', orgId],
    queryFn: () => repository.listAllDoctorsSlim(orgId),
    enabled: Boolean(orgId),
  });

  const { register, control, handleSubmit, reset, formState: { errors, isSubmitting } } =
    useForm<CampFormValues>({ resolver: zodResolver(campSchema) });

  const refreshAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['camps', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['doctors-directory', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['doctor-detail', orgId] });
  };

  const openCreate = () => {
    setEditing(null);
    reset({
      name: '', camp_date: '', venue: '', area: '', city: '',
      description: '', status: 'planned', doctor_ids: [],
    });
    setFormOpen(true);
  };

  const openEdit = async (c: Camp) => {
    setEditing(c);
    const linked = await repository.getCampDoctors(orgId, c.id);
    reset({
      name: c.name, camp_date: c.camp_date ?? '', venue: c.venue ?? '',
      area: c.area ?? '', city: c.city ?? '', description: c.description ?? '',
      status: c.status, doctor_ids: linked.map((d) => d.id),
    });
    setFormOpen(true);
  };

  const openDetail = async (c: Camp) => {
    setViewing(c);
    setViewingDoctors(await repository.getCampDoctors(orgId, c.id));
  };

  const onSubmit = async (raw: CampFormValues) => {
    if (!orgId) return;
    try {
      const parsed = campSchema.parse(raw) as CampInput;
      if (editing) {
        await repository.updateCamp(orgId, editing.id, parsed);
        showToast('Camp updated', { description: parsed.name });
      } else {
        await repository.createCamp(orgId, parsed);
        showToast('Camp created', { description: parsed.name });
      }
      refreshAll();
      setFormOpen(false);
    } catch (err) {
      showToast('Could not save camp', {
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    }
  };

  const handleDelete = async () => {
    if (!deleting || !orgId) return;
    setBusy(true);
    try {
      await repository.deleteCamp(orgId, deleting.id);
      showToast('Camp removed');
      refreshAll();
      setDeleting(null);
    } finally {
      setBusy(false);
    }
  };

  const existingCampKeys = new Set(
    (allCampsQuery.data ?? []).map((c) => c.name.trim().toLowerCase())
  );
  const missingPresetCamps = allCampsQuery.isSuccess
    ? PRESET_CAMP_NAMES.filter((name) => !existingCampKeys.has(name.toLowerCase()))
    : [];

  const handleAddPresetCamps = async () => {
    if (!orgId || missingPresetCamps.length === 0) return;
    setAddingPresets(true);
    try {
      for (const name of missingPresetCamps) {
        await repository.createCamp(orgId, {
          name,
          camp_date: null,
          venue: null,
          area: null,
          city: null,
          description: null,
          status: 'planned',
        });
      }
      refreshAll();
      showToast('Camps added', {
        description: `Added ${missingPresetCamps.length} camp${missingPresetCamps.length === 1 ? '' : 's'}.`,
      });
    } catch (err) {
      showToast('Could not add camps', {
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    } finally {
      setAddingPresets(false);
    }
  };

  const items = listQuery.data ?? [];

  return (
    <div className="space-y-4 md:space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 md:text-2xl">Camps</h1>
          <p className="mt-0.5 hidden text-xs text-slate-500 sm:block">Coordinate screening camps, awareness drives, and participating doctors.</p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          New Camp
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
            placeholder="Search camp name, venue, city..."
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

        <select
          aria-label="Filter camp status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
        >
          <option value="all">All statuses</option>
          <option value="planned">Planned</option>
          <option value="ongoing">Ongoing</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      {missingPresetCamps.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-blue-900">
          <p>
            Quick-add missing camps: <span className="font-medium">{missingPresetCamps.join(', ')}</span>
          </p>
          <button
            type="button"
            disabled={addingPresets}
            onClick={() => void handleAddPresetCamps()}
            className="min-h-[36px] shrink-0 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
          >
            {addingPresets ? 'Adding...' : `Add ${missingPresetCamps.length} camp${missingPresetCamps.length === 1 ? '' : 's'}`}
          </button>
        </div>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {listQuery.isLoading ? (
          <div className="space-y-3 p-5">
            {[1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-lg bg-slate-100" />)}
          </div>
        ) : items.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-semibold text-slate-900">No camps scheduled</p>
            <p className="mt-1 text-xs text-slate-500">Create a camp and associate participating doctors.</p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {items.map((c) => (
              <li key={c.id} className="flex items-center gap-2 px-4 py-3.5 hover:bg-slate-50/80 md:px-5">
                <button type="button" onClick={() => void openDetail(c)} className="min-w-0 flex-1 text-left">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <p className="truncate text-sm font-semibold text-slate-900">{c.name}</p>
                    <span
                      className={`text-xs font-medium capitalize ${
                        c.status === 'completed'
                          ? 'text-emerald-700'
                          : c.status === 'cancelled'
                          ? 'text-rose-700'
                          : 'text-blue-700'
                      }`}
                    >
                      {c.status}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-slate-600">
                    {[c.camp_date ? formatShortDate(c.camp_date) : null, c.venue, joinLocation(c.area, c.city)]
                      .filter(Boolean)
                      .join(' · ') || 'Date / venue pending'}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                    {c.doctor_count ?? 0} associated doctor{c.doctor_count === 1 ? '' : 's'}
                  </p>
                </button>
                <div className="flex shrink-0 items-center gap-1">
                  <button type="button" onClick={() => void openEdit(c)} aria-label={`Edit ${c.name}`} className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100">
                    <Edit3 className="h-4 w-4" />
                  </button>
                  <button type="button" onClick={() => setDeleting(c)} aria-label={`Delete ${c.name}`} className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit camp' : 'New camp'}
        size="md"
        footer={
          <>
            <button type="button" onClick={() => setFormOpen(false)} className="min-h-[42px] rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700">Cancel</button>
            <button type="submit" form="camp-form" disabled={isSubmitting} className="min-h-[42px] rounded-lg bg-blue-700 px-5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60">
              {isSubmitting ? 'Saving...' : 'Save camp'}
            </button>
          </>
        }
      >
        <form id="camp-form" onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-3.5">
          <div>
            <label htmlFor="camp-name" className="text-xs font-medium text-slate-700">Camp Name *</label>
            <input id="camp-name" {...register('name')} className={inputClass} placeholder="e.g. Cardiac Screening Camp" />
            {errors.name && <p className="mt-1 text-xs text-rose-700">{errors.name.message}</p>}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="camp-date" className="text-xs font-medium text-slate-700">Date</label>
              <input id="camp-date" type="date" {...register('camp_date')} className={inputClass} />
            </div>
            <div>
              <label htmlFor="camp-status" className="text-xs font-medium text-slate-700">Status</label>
              <select id="camp-status" {...register('status')} className={inputClass}>
                <option value="planned">Planned</option>
                <option value="ongoing">Ongoing</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="camp-venue" className="text-xs font-medium text-slate-700">Venue</label>
            <input id="camp-venue" {...register('venue')} className={inputClass} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="camp-area" className="text-xs font-medium text-slate-700">Area</label>
              <input id="camp-area" {...register('area')} className={inputClass} />
            </div>
            <div>
              <label htmlFor="camp-city" className="text-xs font-medium text-slate-700">City</label>
              <input id="camp-city" {...register('city')} className={inputClass} />
            </div>
          </div>
          <div>
            <label htmlFor="camp-desc" className="text-xs font-medium text-slate-700">Description</label>
            <textarea id="camp-desc" rows={2} {...register('description')} className="mt-1 w-full rounded-lg border border-slate-200 p-3 text-sm focus:border-blue-600 focus:outline-none" />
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
                placeholder="Search doctors to invite..."
              />
            )}
          />
        </form>
      </Modal>

      <Modal
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={viewing?.name ?? ''}
        subtitle={viewing ? [viewing.camp_date ? formatShortDate(viewing.camp_date) : null, viewing.venue].filter(Boolean).join(' · ') : undefined}
        size="sm"
      >
        {viewing && (
          <div className="space-y-4">
            {viewing.description && <p className="text-sm text-slate-600">{viewing.description}</p>}
            <div className="border-t border-slate-100 pt-3">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <Users className="h-3.5 w-3.5" /> Participating Doctors ({viewingDoctors.length})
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
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => void handleDelete()}
        title={`Delete ${deleting?.name ?? 'camp'}?`}
        description="This removes the camp record while keeping participating doctor profiles intact."
        confirmLabel="Delete camp"
        isBusy={busy}
      />
    </div>
  );
};
