import React, { useEffect, useMemo, useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { doctorSchema, type DoctorFormValues } from '../../lib/validation';
import type { Camp, DoctorDetail, DoctorInput, Hospital, Pharmacy, Product } from '../../types/crm';
import { Modal } from '../ui/Modal';
import { FloatingInput, FloatingTextarea } from '../ui/FloatingField';
import { MultiSelectSearch } from '../ui/MultiSelectSearch';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../ui/Toast';
import { clearFormDraft, loadFormDraft, saveFormDraft } from '../../lib/offline/db';
import {
  CALL_SCHEDULE_PRESETS,
  composeDoctorMeta,
  DEFAULT_CAMPS,
  DEFAULT_SPECIALTIES,
  formatSpecialties,
  parseDoctorMeta,
  parseSpecialties,
  PRESCRIBER_STATUSES,
} from '../../lib/doctors/doctorMeta';

interface DoctorFormModalProps {
  open: boolean;
  onClose: () => void;
  existingDoctor?: DoctorDetail | null;
  hospitals: Hospital[];
  pharmacies: Pharmacy[];
  products: Product[];
  camps: Camp[];
  onSaved: (doctorId: string) => void;
  onEntitiesUpdated: () => void;
}

const DRAFT_KEY = 'doctor_create_draft_v2';

interface DraftState {
  name: string;
  specialties: string[];
  prescriberStatus: string;
  callSchedule: string;
  area: string;
  notes: string;
  primary_hospital_id: string | null;
  hospital_ids: string[];
  pharmacy_ids: string[];
  product_ids: string[];
  camp_ids: string[];
}

export const DoctorFormModal: React.FC<DoctorFormModalProps> = ({
  open,
  onClose,
  existingDoctor,
  hospitals,
  pharmacies,
  products,
  camps,
  onSaved,
  onEntitiesUpdated,
}) => {
  const { repository, activeOrg, refreshPendingSync } = useAuth();
  const { showToast } = useToast();

  // Local minimal form state for multi-specialty, prescriber status, and call schedule
  const [selectedSpecialties, setSelectedSpecialties] = useState<string[]>([]);
  const [customSpecialties, setCustomSpecialties] = useState<string[]>([]);
  const [prescriberStatus, setPrescriberStatus] = useState('');
  const [callSchedule, setCallSchedule] = useState('');
  const [pendingPresetCamps, setPendingPresetCamps] = useState<string[]>([]);

  // Quick-create nested modal state (preserves all doctor form data)
  const [quickCreate, setQuickCreate] = useState<{
    type: 'hospital' | 'pharmacy' | 'product' | 'camp';
    name: string;
    area: string;
    city: string;
    brand_name?: string;
    camp_date?: string;
  } | null>(null);
  const [quickBusy, setQuickBusy] = useState(false);

  const [localHospitals, setLocalHospitals] = useState<Hospital[]>(hospitals);
  const [localPharmacies, setLocalPharmacies] = useState<Pharmacy[]>(pharmacies);
  const [localProducts, setLocalProducts] = useState<Product[]>(products);
  const [localCamps, setLocalCamps] = useState<Camp[]>(camps);

  useEffect(() => setLocalHospitals(hospitals), [hospitals]);
  useEffect(() => setLocalPharmacies(pharmacies), [pharmacies]);
  useEffect(() => setLocalProducts(products), [products]);
  useEffect(() => setLocalCamps(camps), [camps]);

  const {
    register,
    control,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<DoctorFormValues>({
    resolver: zodResolver(doctorSchema),
    defaultValues: {
      name: '',
      specialty: '',
      area: '',
      notes: '',
      is_active: true,
      primary_hospital_id: null,
      hospital_ids: [],
      pharmacy_ids: [],
      product_ids: [],
      camp_ids: [],
    },
  });

  useEffect(() => {
    if (!open) return;
    if (existingDoctor) {
      const parsedSpecs = parseSpecialties(existingDoctor.specialty);
      const parsedMeta = parseDoctorMeta(existingDoctor.notes);
      setSelectedSpecialties(parsedSpecs);
      setCustomSpecialties(
        parsedSpecs.filter(
          (s) => !DEFAULT_SPECIALTIES.some((d) => d.toLowerCase() === s.toLowerCase())
        )
      );
      setPrescriberStatus(parsedMeta.prescriberStatus);
      setCallSchedule(parsedMeta.callSchedule);
      setPendingPresetCamps([]);

      reset({
        name: existingDoctor.name,
        specialty: existingDoctor.specialty ?? '',
        qualification: existingDoctor.qualification ?? '',
        registration_number: existingDoctor.registration_number ?? '',
        phone: existingDoctor.phone ?? '',
        alternate_phone: existingDoctor.alternate_phone ?? '',
        email: existingDoctor.email ?? '',
        clinic_name: existingDoctor.clinic_name ?? '',
        primary_hospital_id: existingDoctor.primary_hospital_id,
        address: existingDoctor.address ?? '',
        area: existingDoctor.area ?? '',
        city: existingDoctor.city ?? '',
        district: existingDoctor.district ?? '',
        state: existingDoctor.state ?? '',
        pin_code: existingDoctor.pin_code ?? '',
        notes: parsedMeta.cleanNotes,
        is_active: existingDoctor.is_active,
        pharmacy_ids: existingDoctor.pharmacies.map((p) => p.id),
        hospital_ids: existingDoctor.hospitals.map((h) => h.id),
        product_ids: existingDoctor.products.map((p) => p.id),
        camp_ids: existingDoctor.camps.map((c) => c.id),
      });
    } else {
      void (async () => {
        const draft = await loadFormDraft<DraftState>(DRAFT_KEY);
        if (draft) {
          setSelectedSpecialties(draft.specialties ?? []);
          setCustomSpecialties(
            (draft.specialties ?? []).filter(
              (s) => !DEFAULT_SPECIALTIES.some((d) => d.toLowerCase() === s.toLowerCase())
            )
          );
          setPrescriberStatus(draft.prescriberStatus ?? '');
          setCallSchedule(draft.callSchedule ?? '');
          setPendingPresetCamps([]);
          reset({
            name: draft.name ?? '',
            specialty: formatSpecialties(draft.specialties ?? []) ?? '',
            area: draft.area ?? '',
            notes: draft.notes ?? '',
            is_active: true,
            primary_hospital_id: draft.primary_hospital_id ?? null,
            hospital_ids: draft.hospital_ids ?? [],
            pharmacy_ids: draft.pharmacy_ids ?? [],
            product_ids: draft.product_ids ?? [],
            camp_ids: draft.camp_ids ?? [],
          });
        } else {
          setSelectedSpecialties([]);
          setCustomSpecialties([]);
          setPrescriberStatus('');
          setCallSchedule('');
          setPendingPresetCamps([]);
          reset({
            name: '',
            specialty: '',
            area: '',
            notes: '',
            is_active: true,
            primary_hospital_id: null,
            hospital_ids: [],
            pharmacy_ids: [],
            product_ids: [],
            camp_ids: [],
          });
        }
      })();
    }
  }, [open, existingDoctor, reset]);

  // Autosave minimal create draft
  const watchedName = watch('name');
  const watchedArea = watch('area');
  const watchedNotes = watch('notes');
  const watchedPrimaryHosp = watch('primary_hospital_id');
  const watchedHospIds = watch('hospital_ids');
  const watchedPharmIds = watch('pharmacy_ids');
  const watchedProductIds = watch('product_ids');
  const watchedCampIds = watch('camp_ids');

  useEffect(() => {
    if (!open || existingDoctor) return;
    const id = window.setTimeout(() => {
      if (watchedName || watchedArea || selectedSpecialties.length > 0 || prescriberStatus || callSchedule) {
        const draft: DraftState = {
          name: watchedName ?? '',
          specialties: selectedSpecialties,
          prescriberStatus,
          callSchedule,
          area: watchedArea ?? '',
          notes: watchedNotes ?? '',
          primary_hospital_id: watchedPrimaryHosp ?? null,
          hospital_ids: watchedHospIds ?? [],
          pharmacy_ids: watchedPharmIds ?? [],
          product_ids: watchedProductIds ?? [],
          camp_ids: watchedCampIds ?? [],
        };
        void saveFormDraft(DRAFT_KEY, draft);
      }
    }, 350);
    return () => window.clearTimeout(id);
  }, [
    open,
    existingDoctor,
    watchedName,
    watchedArea,
    watchedNotes,
    watchedPrimaryHosp,
    watchedHospIds,
    watchedPharmIds,
    watchedProductIds,
    watchedCampIds,
    selectedSpecialties,
    prescriberStatus,
    callSchedule,
  ]);

  const specialtyOptions = useMemo(() => {
    const all = Array.from(new Set([...DEFAULT_SPECIALTIES, ...customSpecialties]));
    return all.map((s) => ({ id: s, label: s }));
  }, [customSpecialties]);

  const togglePresetCamp = (campName: string) => {
    const existing = localCamps.find((c) => c.name.trim().toLowerCase() === campName.toLowerCase());
    if (existing) {
      const currentIds = watch('camp_ids') ?? [];
      if (currentIds.includes(existing.id)) {
        setValue('camp_ids', currentIds.filter((id) => id !== existing.id));
      } else {
        setValue('camp_ids', [...currentIds, existing.id]);
      }
      return;
    }
    setPendingPresetCamps((prev) =>
      prev.includes(campName) ? prev.filter((name) => name !== campName) : [...prev, campName]
    );
  };

  const onSubmit = async (raw: DoctorFormValues) => {
    if (!activeOrg) return;
    try {
      const finalCampIds = [...(raw.camp_ids ?? [])];
      for (const presetName of pendingPresetCamps) {
        const existing = localCamps.find((c) => c.name.trim().toLowerCase() === presetName.toLowerCase());
        if (existing) {
          if (!finalCampIds.includes(existing.id)) finalCampIds.push(existing.id);
        } else {
          const createdCamp = await repository.createCamp(activeOrg.id, {
            name: presetName,
            status: 'planned',
          });
          setLocalCamps((prev) => [...prev, createdCamp]);
          finalCampIds.push(createdCamp.id);
        }
      }
      if (pendingPresetCamps.length > 0) {
        onEntitiesUpdated();
      }

      const combinedNotes = composeDoctorMeta({
        prescriberStatus,
        callSchedule,
        notes: raw.notes,
      });

      const primaryHospitalId = raw.hospital_ids?.[0] ?? raw.primary_hospital_id ?? null;

      const parsed = doctorSchema.parse({
        ...raw,
        specialty: formatSpecialties(selectedSpecialties),
        primary_hospital_id: primaryHospitalId,
        product_ids:
          prescriberStatus.toLowerCase() === 'nrx' ? [] : (raw.product_ids ?? []),
        camp_ids: Array.from(new Set(finalCampIds)),
        notes: combinedNotes,
      }) as DoctorInput;

      if (existingDoctor) {
        const updated = await repository.updateDoctor(activeOrg.id, existingDoctor.id, parsed);
        showToast('Doctor updated', { description: updated.name });
        onSaved(updated.id);
      } else {
        const created = await repository.createDoctor(activeOrg.id, parsed);
        await clearFormDraft(DRAFT_KEY);
        showToast('Doctor added', { description: created.name });
        onSaved(created.id);
      }
      onClose();
    } catch (err) {
      await refreshPendingSync();
      showToast(existingDoctor ? 'Could not update doctor' : 'Could not save doctor', {
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: err instanceof Error && err.message.startsWith('Offline:') ? 'info' : 'error',
      });
    }
  };

  const handleQuickCreateSubmit = async () => {
    if (!quickCreate || !activeOrg || quickCreate.name.trim().length < 2) return;
    setQuickBusy(true);
    try {
      if (quickCreate.type === 'hospital') {
        const created = await repository.createHospital(activeOrg.id, {
          name: quickCreate.name.trim(),
          area: quickCreate.area.trim() || null,
          city: quickCreate.city.trim() || null,
          is_active: true,
        });
        setLocalHospitals((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
        const currentIds = watch('hospital_ids') ?? [];
        if (!currentIds.includes(created.id)) {
          setValue('hospital_ids', [...currentIds, created.id]);
        }
        if (!watch('primary_hospital_id')) {
          setValue('primary_hospital_id', created.id);
        }
        showToast('Hospital created and linked', { description: created.name });
      } else if (quickCreate.type === 'pharmacy') {
        const created = await repository.createPharmacy(activeOrg.id, {
          name: quickCreate.name.trim(),
          area: quickCreate.area.trim() || null,
          city: quickCreate.city.trim() || null,
          is_active: true,
        });
        setLocalPharmacies((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
        const currentIds = watch('pharmacy_ids') ?? [];
        if (!currentIds.includes(created.id)) {
          setValue('pharmacy_ids', [...currentIds, created.id]);
        }
        showToast('Pharmacy created and linked', { description: created.name });
      } else if (quickCreate.type === 'product') {
        const created = await repository.createProduct(activeOrg.id, {
          name: quickCreate.name.trim(),
          brand_name: quickCreate.brand_name?.trim() || null,
          is_active: true,
        });
        setLocalProducts((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
        const currentIds = watch('product_ids') ?? [];
        if (!currentIds.includes(created.id)) {
          setValue('product_ids', [...currentIds, created.id]);
        }
        showToast('Product created and linked', { description: created.name });
      } else {
        const created = await repository.createCamp(activeOrg.id, {
          name: quickCreate.name.trim(),
          camp_date: quickCreate.camp_date || null,
          area: quickCreate.area.trim() || null,
          city: quickCreate.city.trim() || null,
          status: 'planned',
        });
        setLocalCamps((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
        const currentIds = watch('camp_ids') ?? [];
        if (!currentIds.includes(created.id)) {
          setValue('camp_ids', [...currentIds, created.id]);
        }
        showToast('Camp created and linked', { description: created.name });
      }
      onEntitiesUpdated();
      setQuickCreate(null);
    } catch (err) {
      showToast('Could not create record', {
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setQuickBusy(false);
    }
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={existingDoctor ? 'Edit doctor' : 'Add doctor'}
        subtitle={existingDoctor ? existingDoctor.name : 'Only Doctor Name is required.'}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="doctor-form"
              disabled={isSubmitting}
              className="min-h-[42px] rounded-lg bg-blue-700 px-5 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap disabled:opacity-60"
            >
              {isSubmitting ? 'Saving...' : existingDoctor ? 'Save changes' : 'Save doctor'}
            </button>
          </>
        }
      >
        <form id="doctor-form" onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-5 pt-1.5">
          {/* 1. Doctor Name */}
          <FloatingInput
            id="doc-name"
            type="text"
            label="Doctor Name *"
            autoFocus={!existingDoctor}
            error={errors.name?.message}
            {...register('name')}
          />

          {/* 2. Specialty (Multi-select + custom add) */}
          <MultiSelectSearch
            label="Specialty"
            floatingLabel
            options={specialtyOptions}
            selectedIds={selectedSpecialties}
            onChange={(ids) => setSelectedSpecialties(ids)}
            emptyText="No preset match"
            quickCreateLabel="Custom"
            quickCreateAriaLabel="Add custom specialty"
            onQuickCreate={(initial) => {
              const name = initial.trim();
              if (!name) return;
              if (!customSpecialties.some((c) => c.toLowerCase() === name.toLowerCase()) &&
                  !DEFAULT_SPECIALTIES.some((d) => d.toLowerCase() === name.toLowerCase())) {
                setCustomSpecialties((prev) => [...prev, name]);
              }
              if (!selectedSpecialties.some((s) => s.toLowerCase() === name.toLowerCase())) {
                setSelectedSpecialties((prev) => [...prev, name]);
              }
            }}
          />

          {/* 3. Prescriber Status (Rx / NRx) + conditional Prescribing Products */}
          <div className="space-y-3">
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-slate-700">Prescriber Status</span>
              <div className="grid max-w-[220px] grid-cols-2 gap-2">
                {PRESCRIBER_STATUSES.map((status) => {
                  const active = prescriberStatus.toLowerCase() === status.toLowerCase();
                  return (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setPrescriberStatus(active ? '' : status)}
                      className={`min-h-[40px] rounded-lg border px-4 text-sm font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'border-blue-700 bg-blue-50 text-blue-800'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {status}
                    </button>
                  );
                })}
              </div>
            </div>

            {prescriberStatus.toLowerCase() === 'rx' && (
              <Controller
                control={control}
                name="product_ids"
                render={({ field }) => (
                  <MultiSelectSearch
                    label="Prescribing Products"
                    floatingLabel
                    selectedIds={field.value ?? []}
                    onChange={field.onChange}
                    options={localProducts
                      .filter((p) => !p.archived_at)
                      .map((p) => ({
                        id: p.id,
                        label: p.name,
                        sublabel: [p.brand_name, p.category].filter(Boolean).join(' · ') || undefined,
                      }))}
                    emptyText="No matching products"
                    quickCreateLabel="New"
                    quickCreateAriaLabel="New product"
                    onQuickCreate={(initial) =>
                      setQuickCreate({
                        type: 'product',
                        name: initial,
                        area: '',
                        city: '',
                        brand_name: '',
                      })
                    }
                  />
                )}
              />
            )}
          </div>

          {/* 4. Area */}
          <FloatingInput
            id="doc-area"
            type="text"
            label="Area"
            {...register('area')}
          />

          {/* 5. Call Schedule */}
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-700">Call Schedule</span>
            <div className="grid max-w-[260px] grid-cols-2 gap-2">
              {CALL_SCHEDULE_PRESETS.map((preset) => {
                const active = callSchedule.toLowerCase() === preset.toLowerCase();
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setCallSchedule(active ? '' : preset)}
                    className={`min-h-[40px] rounded-lg border px-4 text-sm font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'border-blue-700 bg-blue-50 text-blue-800'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 6. Hospital */}
          <Controller
            control={control}
            name="hospital_ids"
            render={({ field }) => (
              <MultiSelectSearch
                label="Hospital"
                floatingLabel
                selectedIds={field.value ?? []}
                onChange={field.onChange}
                options={localHospitals.map((h) => ({
                  id: h.id,
                  label: h.name,
                  sublabel: [h.area, h.city].filter(Boolean).join(', ') || undefined,
                }))}
                quickCreateLabel="New"
                quickCreateAriaLabel="New hospital"
                onQuickCreate={(initial) =>
                  setQuickCreate({
                    type: 'hospital',
                    name: initial,
                    area: watch('area') ?? '',
                    city: existingDoctor?.city ?? '',
                  })
                }
              />
            )}
          />

          {/* 7. Pharmacy */}
          <Controller
            control={control}
            name="pharmacy_ids"
            render={({ field }) => (
              <MultiSelectSearch
                label="Pharmacy"
                floatingLabel
                selectedIds={field.value ?? []}
                onChange={field.onChange}
                options={localPharmacies.map((p) => ({
                  id: p.id,
                  label: p.name,
                  sublabel: [p.area, p.city].filter(Boolean).join(', ') || undefined,
                }))}
                quickCreateLabel="New"
                quickCreateAriaLabel="New pharmacy"
                onQuickCreate={(initial) =>
                  setQuickCreate({
                    type: 'pharmacy',
                    name: initial,
                    area: watch('area') ?? '',
                    city: existingDoctor?.city ?? '',
                  })
                }
              />
            )}
          />

          {/* 8. Camp */}
          <div className="space-y-2">
            <Controller
              control={control}
              name="camp_ids"
              render={({ field }) => (
                <MultiSelectSearch
                  label="Camp"
                  floatingLabel
                  forceFloat={pendingPresetCamps.length > 0}
                  selectedIds={field.value ?? []}
                  onChange={field.onChange}
                  options={localCamps.map((c) => ({
                    id: c.id,
                    label: c.name,
                    sublabel: [c.camp_date, c.area || c.city].filter(Boolean).join(' · ') || undefined,
                  }))}
                  quickCreateLabel="New"
                  quickCreateAriaLabel="New camp"
                  onQuickCreate={(initial) =>
                    setQuickCreate({
                      type: 'camp',
                      name: initial,
                      area: watch('area') ?? '',
                      city: existingDoctor?.city ?? '',
                      camp_date: '',
                    })
                  }
                />
              )}
            />
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Preset camps">
              {DEFAULT_CAMPS.map((campName) => {
                const matched = localCamps.find((c) => c.name.trim().toLowerCase() === campName.toLowerCase());
                const selectedIds = watch('camp_ids') ?? [];
                const active = matched
                  ? selectedIds.includes(matched.id)
                  : pendingPresetCamps.includes(campName);
                return (
                  <button
                    key={campName}
                    type="button"
                    onClick={() => togglePresetCamp(campName)}
                    className={`min-h-[34px] rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'border-blue-700 bg-blue-50 text-blue-800'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {campName}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 9. Notes */}
          <FloatingTextarea
            id="doc-notes"
            label="Notes"
            rows={3}
            {...register('notes')}
          />
        </form>
      </Modal>

      {/* Nested Quick-Create Modal for Hospital / Pharmacy / Product / Camp */}
      <Modal
        open={Boolean(quickCreate)}
        onClose={() => setQuickCreate(null)}
        title={
          quickCreate?.type === 'hospital'
            ? 'Quick-create hospital'
            : quickCreate?.type === 'pharmacy'
              ? 'Quick-create pharmacy'
              : quickCreate?.type === 'product'
                ? 'Quick-create product'
                : 'Quick-create camp'
        }
        subtitle="Your doctor form data stays intact."
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setQuickCreate(null)}
              className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={quickBusy || !quickCreate || quickCreate.name.trim().length < 2}
              onClick={() => void handleQuickCreateSubmit()}
              className="min-h-[40px] rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60"
            >
              {quickBusy ? 'Creating...' : 'Create & link'}
            </button>
          </>
        }
      >
        {quickCreate && (
          <div className="space-y-4 pt-1.5">
            <FloatingInput
              id="quick-name"
              type="text"
              autoFocus
              label={
                quickCreate.type === 'hospital'
                  ? 'Hospital name *'
                  : quickCreate.type === 'pharmacy'
                    ? 'Pharmacy name *'
                    : quickCreate.type === 'product'
                      ? 'Product name *'
                      : 'Camp name *'
              }
              value={quickCreate.name}
              onChange={(e) => setQuickCreate({ ...quickCreate, name: e.target.value })}
            />
            {quickCreate.type === 'product' ? (
              <FloatingInput
                id="quick-brand"
                type="text"
                label="Brand / Molecule (optional)"
                value={quickCreate.brand_name ?? ''}
                onChange={(e) => setQuickCreate({ ...quickCreate, brand_name: e.target.value })}
              />
            ) : (
              <FloatingInput
                id="quick-area"
                type="text"
                label="Area"
                value={quickCreate.area}
                onChange={(e) => setQuickCreate({ ...quickCreate, area: e.target.value })}
              />
            )}
            {quickCreate.type === 'camp' && (
              <FloatingInput
                id="quick-camp-date"
                type="date"
                alwaysFloat
                label="Camp Date (optional)"
                value={quickCreate.camp_date ?? ''}
                onChange={(e) => setQuickCreate({ ...quickCreate, camp_date: e.target.value })}
              />
            )}
          </div>
        )}
      </Modal>
    </>
  );
};
