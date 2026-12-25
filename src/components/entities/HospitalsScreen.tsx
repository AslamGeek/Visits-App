import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ChevronRight, Edit3, Phone, Plus, Search, Trash2, Users, X } from 'lucide-react';
import type { Doctor, Hospital, HospitalInput } from '../../types/crm';
import { hospitalSchema, type HospitalFormValues } from '../../lib/validation';
import { useAuth } from '../../context/AuthContext';
import { useDebounce } from '../../hooks/useOnlineStatus';
import { useToast } from '../ui/Toast';
import { Modal } from '../ui/Modal';
import { MultiSelectSearch } from '../ui/MultiSelectSearch';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { formatPhoneHref, joinLocation } from '../../lib/utils/format';
import { composeHospitalMeta, parseHospitalMeta } from '../../lib/hospitals/hospitalMeta';
import { extractExternalId } from '../../lib/import/sheetMeta';

const inputClass =
  'mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15';

export const HospitalsScreen: React.FC<{ onOpenDoctor: (doctorId: string) => void }> = ({
  onOpenDoctor,
}) => {
  const { repository, activeOrg } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const orgId = activeOrg?.id ?? '';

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
    void queryClient.invalidateQueries({ queryKey: ['counts', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['doctors', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['doctor-detail', orgId] });
  };

  const openCreate = () => {
    setEditing(null);
    setSelectedPharmacyIds([]);
    reset({
      name: '', phone: '', alternate_phone: '', email: '', address: '',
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
      email: h.email ?? '', address: h.address ?? '', area: h.area ?? '',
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
          <Plus className="h-4 w-4" />
          Add Hospital
        </button>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search hospital name, area, city, phone..."
          className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
        />
        {search && (
          <button type="button" onClick={() => setSearch('')} aria-label="Clear search" className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400">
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
              const phoneHref = formatPhoneHref(h.phone);
              const meta = parseHospitalMeta(h.notes);
              const linkedPharm =
                (meta.linkedPharmacyId
                  ? (pharmaciesQuery.data ?? []).find((p) => p.id === meta.linkedPharmacyId)?.name
                  : null) || meta.linkedPharmacyName;
              return (
                <li key={h.id} className="flex items-center gap-2 px-4 py-3 hover:bg-slate-50/80 md:px-5">
                  <button type="button" onClick={() => void openDetail(h)} className="min-w-0 flex-1 text-left">
                    <p className="truncate text-sm font-semibold text-slate-900">{h.name}</p>
                    <p className="mt-0.5 truncate text-xs text-slate-600">
                      {joinLocation(h.area, h.city) || h.address || 'Location not set'}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                      {[
                        linkedPharm ? `Pharmacy: ${linkedPharm}` : null,
                        h.phone,
                        `${h.doctor_count ?? 0} doctor${h.doctor_count === 1 ? '' : 's'}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </button>
                  <div className="flex shrink-0 items-center gap-1">
                    {phoneHref && (
                      <a href={phoneHref} aria-label={`Call ${h.name}`} className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-emerald-50 hover:text-emerald-700">
                        <Phone className="h-4 w-4" />
                      </a>
                    )}
                    <button type="button" onClick={() => void openEdit(h)} aria-label={`Edit ${h.name}`} className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900">
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button type="button" onClick={() => setDeleting(h)} aria-label={`Delete ${h.name}`} className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700">
                      <Trash2 className="h-4 w-4" />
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
            <button type="button" onClick={() => setFormOpen(false)} className="min-h-[42px] rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700">Cancel</button>
            <button type="submit" form="hospital-form" disabled={isSubmitting} className="min-h-[42px] rounded-lg bg-blue-700 px-5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60">
              {isSubmitting ? 'Saving...' : 'Save hospital'}
            </button>
          </>
        }
      >
        <form id="hospital-form" onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-3.5">
          <div>
            <label htmlFor="h-name" className="text-xs font-medium text-slate-700">Hospital Name *</label>
            <input id="h-name" {...register('name')} className={inputClass} placeholder="e.g. Apollo Multispeciality" />
            {errors.name && <p className="mt-1 text-xs text-rose-700">{errors.name.message}</p>}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="h-phone" className="text-xs font-medium text-slate-700">Phone Number</label>
              <input id="h-phone" type="tel" {...register('phone')} className={inputClass} />
            </div>
            <div>
              <label htmlFor="h-email" className="text-xs font-medium text-slate-700">Email</label>
              <input id="h-email" type="email" {...register('email')} className={inputClass} />
            </div>
          </div>
          <div>
            <label htmlFor="h-address" className="text-xs font-medium text-slate-700">Address</label>
            <input id="h-address" {...register('address')} className={inputClass} />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="h-area" className="text-xs font-medium text-slate-700">Area</label>
              <input id="h-area" {...register('area')} className={inputClass} />
            </div>
            <div>
              <label htmlFor="h-city" className="text-xs font-medium text-slate-700">City</label>
              <input id="h-city" {...register('city')} className={inputClass} />
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label htmlFor="h-pin" className="text-xs font-medium text-slate-700">PIN Code</label>
              <input id="h-pin" {...register('pin_code')} className={inputClass} />
            </div>
          </div>

          <MultiSelectSearch
            label="Linked Pharmacy (one per hospital)"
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
            placeholder="Search pharmacy to link..."
          />

          <Controller
            control={control}
            name="doctor_ids"
            render={({ field }) => (
              <MultiSelectSearch
                label="Associated Doctors (multiple)"
                selectedIds={field.value ?? []}
                onChange={field.onChange}
                options={(doctorsQuery.data ?? []).map((d) => ({
                  id: d.id,
                  label: d.name,
                  sublabel: [d.specialty, d.area || d.city].filter(Boolean).join(' · '),
                }))}
                placeholder="Search doctors to link..."
              />
            )}
          />

          <div>
            <label htmlFor="h-notes" className="text-xs font-medium text-slate-700">Notes</label>
            <textarea id="h-notes" rows={2} {...register('notes')} className="mt-1 w-full rounded-lg border border-slate-200 p-3 text-sm focus:border-blue-600 focus:outline-none" />
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={viewing?.name ?? ''}
        subtitle={viewing ? [joinLocation(viewing.area, viewing.city), viewing.phone].filter(Boolean).join(' · ') : undefined}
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
            {viewing.address && <p className="text-xs text-slate-600">{viewing.address}</p>}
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
