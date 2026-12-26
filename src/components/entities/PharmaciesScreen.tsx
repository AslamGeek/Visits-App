import React, { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CaretRight, MagnifyingGlass, PencilSimple, Plus, Trash, Users, X } from '@phosphor-icons/react';
import type { Doctor, Pharmacy, PharmacyInput } from '../../types/crm';
import { pharmacySchema, type PharmacyFormValues } from '../../lib/validation';
import { useAuth } from '../../context/AuthContext';
import { useDebounce } from '../../hooks/useOnlineStatus';
import { useToast } from '../ui/Toast';
import { Modal } from '../ui/Modal';
import { FloatingInput, FloatingTextarea } from '../ui/FloatingField';
import { MultiSelectSearch } from '../ui/MultiSelectSearch';
import { ConfirmDialog } from '../ui/ConfirmDialog';

export const PharmaciesScreen: React.FC<{ onOpenDoctor: (doctorId: string) => void }> = ({
  onOpenDoctor,
}) => {
  const { repository, activeOrg } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const orgId = activeOrg?.id ?? '';
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [search, setSearch] = useState('');
  const debounced = useDebounce(search, 250);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Pharmacy | null>(null);
  const [viewing, setViewing] = useState<Pharmacy | null>(null);
  const [viewingDoctors, setViewingDoctors] = useState<Doctor[]>([]);
  const [deleting, setDeleting] = useState<Pharmacy | null>(null);
  const [busy, setBusy] = useState(false);

  const listQuery = useQuery({
    queryKey: ['pharmacies', orgId, debounced],
    queryFn: () => repository.listPharmacies(orgId, debounced),
    enabled: Boolean(orgId),
  });

  const doctorsQuery = useQuery({
    queryKey: ['doctors-slim', orgId],
    queryFn: () => repository.listAllDoctorsSlim(orgId),
    enabled: Boolean(orgId),
  });

  const { register, control, handleSubmit, reset, formState: { errors, isSubmitting } } =
    useForm<PharmacyFormValues>({ resolver: zodResolver(pharmacySchema) });

  const refreshAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['pharmacies', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['doctors-directory', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['doctor-detail', orgId] });
  };

  const openCreate = () => {
    setEditing(null);
    reset({
      name: '', contact_person: '', phone: '', alternate_phone: '', email: '',
      area: '', city: '', district: '', state: '', pin_code: '',
      notes: '', is_active: true, doctor_ids: [],
    });
    setFormOpen(true);
  };

  const openEdit = async (ph: Pharmacy) => {
    setEditing(ph);
    const linked = await repository.getPharmacyDoctors(orgId, ph.id);
    reset({
      name: ph.name, contact_person: ph.contact_person ?? '', phone: ph.phone ?? '',
      alternate_phone: ph.alternate_phone ?? '', email: ph.email ?? '',
      area: ph.area ?? '', city: ph.city ?? '',
      district: ph.district ?? '', state: ph.state ?? '', pin_code: ph.pin_code ?? '',
      notes: ph.notes ?? '', is_active: ph.is_active, doctor_ids: linked.map((d) => d.id),
    });
    setFormOpen(true);
  };

  const openDetail = async (ph: Pharmacy) => {
    setViewing(ph);
    const docs = await repository.getPharmacyDoctors(orgId, ph.id);
    setViewingDoctors(docs);
  };

  const onSubmit = async (raw: PharmacyFormValues) => {
    if (!orgId) return;
    try {
      const parsed = pharmacySchema.parse(raw) as PharmacyInput;
      if (editing) {
        await repository.updatePharmacy(orgId, editing.id, parsed);
        showToast('Pharmacy updated', { description: parsed.name });
      } else {
        await repository.createPharmacy(orgId, parsed);
        showToast('Pharmacy added', { description: parsed.name });
      }
      refreshAll();
      setFormOpen(false);
    } catch (err) {
      showToast('Could not save pharmacy', {
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    }
  };

  const handleDelete = async () => {
    if (!deleting || !orgId) return;
    setBusy(true);
    try {
      await repository.deletePharmacy(orgId, deleting.id);
      showToast('Pharmacy removed', { description: deleting.name });
      refreshAll();
      setDeleting(null);
      if (viewing?.id === deleting.id) setViewing(null);
    } finally {
      setBusy(false);
    }
  };

  const items = listQuery.data ?? [];

  return (
    <div className="space-y-4 md:space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 md:text-2xl">Pharmacies</h1>
          <p className="mt-0.5 hidden text-xs text-slate-500 sm:block">Track partner chemists and linked prescribing doctors.</p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
        >
          <Plus weight="bold" className="h-4 w-4" />
          Add Pharmacy
        </button>
      </div>

      <div className="relative">
        <MagnifyingGlass className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          ref={searchInputRef}
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search pharmacies"
          placeholder="Search pharmacy name or area..."
          className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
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

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {listQuery.isLoading ? (
          <div className="space-y-3 p-5">
            {[1, 2, 3].map((i) => <div key={i} className="h-14 animate-pulse rounded-lg bg-slate-100" />)}
          </div>
        ) : items.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-semibold text-slate-900">No pharmacies found</p>
            <p className="mt-1 text-xs text-slate-500">Add a pharmacy to start linking doctors.</p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {items.map((ph) => {
              return (
                <li key={ph.id} className="flex items-center gap-2 px-4 py-3 hover:bg-slate-50/80 md:px-5">
                  <button
                    type="button"
                    onClick={() => void openDetail(ph)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate text-sm font-semibold text-slate-900">{ph.name}</p>
                    <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                      {`${ph.doctor_count ?? 0} linked doctor${ph.doctor_count === 1 ? '' : 's'}`}
                    </p>
                  </button>
                  <div className="flex shrink-0 items-center gap-1">
                    <button type="button" onClick={() => void openEdit(ph)} aria-label={`Edit ${ph.name}`} className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900">
                      <PencilSimple className="h-4 w-4" />
                    </button>
                    <button type="button" onClick={() => setDeleting(ph)} aria-label={`Delete ${ph.name}`} className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700">
                      <Trash className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Form Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit pharmacy' : 'Add pharmacy'}
        size="md"
        footer={
          <>
            <button type="button" onClick={() => setFormOpen(false)} className="min-h-[42px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap">Cancel</button>
            <button type="submit" form="pharmacy-form" disabled={isSubmitting} className="min-h-[42px] rounded-lg bg-blue-700 px-5 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap disabled:opacity-60">
              {isSubmitting ? 'Saving...' : 'Save pharmacy'}
            </button>
          </>
        }
      >
        <form id="pharmacy-form" onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4 pt-1.5">
          <FloatingInput
            id="ph-name"
            type="text"
            label="Pharmacy Name *"
            error={errors.name?.message}
            {...register('name')}
          />
          <FloatingInput
            id="ph-area"
            type="text"
            label="Area"
            {...register('area')}
          />

          <Controller
            control={control}
            name="doctor_ids"
            render={({ field }) => (
              <MultiSelectSearch
                label="Linked Doctors"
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

          <FloatingTextarea
            id="ph-notes"
            label="Notes"
            rows={2}
            {...register('notes')}
          />
        </form>
      </Modal>

      {/* Associated Doctors Modal */}
      <Modal
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={viewing?.name ?? ''}
        subtitle={viewing?.area || undefined}
        size="sm"
      >
        {viewing && (
          <div className="space-y-4">
            <div className="border-t border-slate-100 pt-3">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <Users className="h-3.5 w-3.5" /> Associated Doctors ({viewingDoctors.length})
              </h3>
              {viewingDoctors.length === 0 ? (
                <p className="py-5 text-center text-xs text-slate-500">No doctors linked to this pharmacy yet.</p>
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
                        <CaretRight weight="bold" className="h-4 w-4 text-slate-400" />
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
        title={`Delete ${deleting?.name ?? 'pharmacy'}?`}
        description="This removes the pharmacy from active lists while keeping historical doctor records intact."
        confirmLabel="Delete pharmacy"
        isBusy={busy}
      />
    </div>
  );
};
