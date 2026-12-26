import React, { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CaretRight, MagnifyingGlass, PencilSimple, Plus, Trash, Users, X } from '@phosphor-icons/react';
import type { Doctor, Hospital, HospitalInput } from '../../types/crm';
import { hospitalSchema, type HospitalFormValues } from '../../lib/validation';
import { useAuth } from '../../context/AuthContext';
import { useDebounce } from '../../hooks/useOnlineStatus';
import { useToast } from '../ui/Toast';
import { Modal } from '../ui/Modal';
import { FloatingInput, FloatingTextarea } from '../ui/FloatingField';
import { MultiSelectSearch } from '../ui/MultiSelectSearch';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { joinLocation } from '../../lib/utils/format';
import { composeHospitalMeta, parseHospitalMeta } from '../../lib/hospitals/hospitalMeta';
import { extractExternalId } from '../../lib/import/sheetMeta';

export const HospitalsScreen: React.FC<{ onOpenDoctor: (doctorId: string) => void }> = ({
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
  const [editing, setEditing] = useState<Hospital | null>(null);
  const [viewing, setViewing] = useState<Hospital | null>(null);
  const [viewingDoctors, setViewingDoctors] = useState<Doctor[]>([]);
  const [deleting, setDeleting] = useState<Hospital | null>(null);
  const [selectedPharmacyIds, setSelectedPharmacyIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const listQuery = useQuery({
    queryKey: ['hospitals', orgId, debounced],
    queryFn: () => repository.listHospitals(orgId, debounced),
    enabled: Boolean(orgId),
  });

  const doctorsQuery = useQuery({
    queryKey: ['doctors-slim', orgId],
    queryFn: () => repository.listAllDoctorsSlim(orgId),
    enabled: Boolean(orgId),
  });

  const pharmaciesQuery = useQuery({
    queryKey: ['pharmacies', orgId],
    queryFn: () => repository.listPharmacies(orgId),
    enabled: Boolean(orgId),
  });

  const { register, control, handleSubmit, reset, formState: { errors, isSubmitting } } =
    useForm<HospitalFormValues>({ resolver: zodResolver(hospitalSchema) });

  const refreshAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['hospitals', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['doctors-directory', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['doctor-detail', orgId] });
  };

  const openCreate = () => {
    setEditing(null);
    setSelectedPharmacyIds([]);
    reset({
      name: '', phone: '', alternate_phone: '', email: '',
      area: '', city: '', district: '', state: '', pin_code: '', notes: '',
      is_active: true, doctor_ids: [],
    });
    setFormOpen(true);
  };

  const openEdit = async (h: Hospital) => {
    setEditing(h);
    const meta = parseHospitalMeta(h.notes);
    setSelectedPharmacyIds(meta.linkedPharmacyId ? [meta.linkedPharmacyId] : []);
    const linked = await repository.getHospitalDoctors(orgId, h.id);
    reset({
      name: h.name, phone: h.phone ?? '', alternate_phone: h.alternate_phone ?? '',
      email: h.email ?? '', area: h.area ?? '',
      city: h.city ?? '', district: h.district ?? '', state: h.state ?? '',
      pin_code: h.pin_code ?? '', notes: meta.cleanNotes, is_active: h.is_active,
      doctor_ids: linked.map((d) => d.id),
    });
    setFormOpen(true);
  };

  const openDetail = async (h: Hospital) => {
    setViewing(h);
    setViewingDoctors(await repository.getHospitalDoctors(orgId, h.id));
  };

  const onSubmit = async (raw: HospitalFormValues) => {
    if (!orgId) return;
    try {
      const pharmacyId = selectedPharmacyIds[0] ?? null;
      const pharmacy = pharmacyId
        ? (pharmaciesQuery.data ?? []).find((p) => p.id === pharmacyId)
        : null;
      const composedNotes = composeHospitalMeta({
        linkedPharmacyId: pharmacy?.id ?? null,
        linkedPharmacyName: pharmacy?.name ?? null,
        notes: raw.notes,
      });
      const parsed = hospitalSchema.parse({
        ...raw,
        notes: composedNotes,
      }) as HospitalInput;
      if (editing) {
        await repository.updateHospital(orgId, editing.id, parsed);
        showToast('Hospital updated', { description: parsed.name });
      } else {
        await repository.createHospital(orgId, parsed);
        showToast('Hospital added', { description: parsed.name });
      }
      refreshAll();
      setFormOpen(false);
    } catch (err) {
      showToast('Could not save hospital', {
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    }
  };

  const handleDelete = async () => {
    if (!deleting || !orgId) return;
    setBusy(true);
    try {
      await repository.deleteHospital(orgId, deleting.id);
      showToast('Hospital removed', { description: deleting.name });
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
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 md:text-2xl">Hospitals</h1>
          <p className="mt-0.5 hidden text-xs text-slate-500 sm:block">Manage hospitals, clinics, and affiliated doctors.</p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
        >
          <Plus weight="bold" className="h-4 w-4" />
          Add Hospital
        </button>
      </div>

      <div className="relative">
        <MagnifyingGlass className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          ref={searchInputRef}
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search hospitals"
          placeholder="Search hospital name or area..."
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
            <p className="text-sm font-semibold text-slate-900">No hospitals found</p>
            <p className="mt-1 text-xs text-slate-500">Add a hospital to associate doctors with it.</p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {items.map((h) => {
              const meta = parseHospitalMeta(h.notes);
              const linkedPharm =
                (meta.linkedPharmacyId
                  ? (pharmaciesQuery.data ?? []).find((p) => p.id === meta.linkedPharmacyId)?.name
                  : null) || meta.linkedPharmacyName;
              const summaryParts = [
                linkedPharm || null,
                `${h.doctor_count ?? 0} doctor${h.doctor_count === 1 ? '' : 's'}`,
              ].filter(Boolean);
              return (
                <li key={h.id} className="flex items-center gap-2 px-4 py-3 hover:bg-slate-50/80 md:px-5">
                  <button type="button" onClick={() => void openDetail(h)} className="min-w-0 flex-1 text-left">
                    <p className="truncate text-sm font-semibold text-slate-900">{h.name}</p>
                    <p className="mt-0.5 truncate text-xs text-slate-600 tabular-nums">
                      {summaryParts.join(' · ')}
                    </p>
                  </button>
                  <div className="flex shrink-0 items-center gap-1">
                    <button type="button" onClick={() => void openEdit(h)} aria-label={`Edit ${h.name}`} className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900">
                      <PencilSimple className="h-4 w-4" />
                    </button>
                    <button type="button" onClick={() => setDeleting(h)} aria-label={`Delete ${h.name}`} className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700">
                      <Trash className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit hospital' : 'Add hospital'}
        size="md"
        footer={
          <>
            <button type="button" onClick={() => setFormOpen(false)} className="min-h-[42px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap">Cancel</button>
            <button type="submit" form="hospital-form" disabled={isSubmitting} className="min-h-[42px] rounded-lg bg-blue-700 px-5 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap disabled:opacity-60">
              {isSubmitting ? 'Saving...' : 'Save hospital'}
            </button>
          </>
        }
      >
        <form id="hospital-form" onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4 pt-1.5">
          <FloatingInput
            id="h-name"
            type="text"
            label="Hospital Name *"
            error={errors.name?.message}
            {...register('name')}
          />
          <FloatingInput
            id="h-area"
            type="text"
            label="Area"
            {...register('area')}
          />

          <MultiSelectSearch
            label="Linked Pharmacy"
            floatingLabel
            single
            selectedIds={selectedPharmacyIds}
            onChange={(ids) => setSelectedPharmacyIds(ids.slice(0, 1))}
            options={(pharmaciesQuery.data ?? []).map((p) => {
              const extId = extractExternalId(p.notes, 'pharmacy');
              return {
                id: p.id,
                label: p.name,
                sublabel: [extId, joinLocation(p.area, p.city)].filter(Boolean).join(' · ') || undefined,
              };
            })}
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

          <FloatingTextarea
            id="h-notes"
            label="Notes"
            rows={2}
            {...register('notes')}
          />
        </form>
      </Modal>

      <Modal
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={viewing?.name ?? ''}
        subtitle={viewing?.area || undefined}
        size="sm"
      >
        {viewing && (() => {
          const meta = parseHospitalMeta(viewing.notes);
          const linkedPharm =
            (meta.linkedPharmacyId
              ? (pharmaciesQuery.data ?? []).find((p) => p.id === meta.linkedPharmacyId)?.name
              : null) || meta.linkedPharmacyName;
          return (
          <div className="space-y-4">
            {linkedPharm && (
              <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs">
                <span className="text-slate-500">Linked Pharmacy</span>
                <span className="font-medium text-slate-900">{linkedPharm}</span>
              </div>
            )}
            {meta.cleanNotes && <p className="text-xs text-slate-600">{meta.cleanNotes}</p>}
            <div className="border-t border-slate-100 pt-3">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <Users className="h-3.5 w-3.5" /> Affiliated Doctors ({viewingDoctors.length})
              </h3>
              {viewingDoctors.length === 0 ? (
                <p className="py-5 text-center text-xs text-slate-500">No doctors linked to this hospital yet.</p>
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
          );
        })()}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => void handleDelete()}
        title={`Delete ${deleting?.name ?? 'hospital'}?`}
        description="This archives the hospital record while keeping doctors intact."
        confirmLabel="Delete hospital"
        isBusy={busy}
      />
    </div>
  );
};
