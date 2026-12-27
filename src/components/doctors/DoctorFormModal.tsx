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
import { PRESET_CAMP_NAMES } from '../../lib/data/constants';
import { clearFormDraft, loadFormDraft, saveFormDraft } from '../../lib/offline/db';
import { CalendarBlank } from '@phosphor-icons/react';
import { formatReportDisplayDate } from '../../lib/reports/dailyReport';
import { joinLocation } from '../../lib/utils/format';
import {
  CALL_SCHEDULE_PRESETS,
  composeDoctorMeta,
  DEFAULT_SPECIALTIES,
  formatSpecialties,
  getEffectivePrescriberStatus,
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
  existingSpecialties?: string[];
  onSaved: (doctorId: string) => void;
  onEntitiesUpdated: () => void;
}

const DRAFT_KEY = 'doctor_create_draft_v2';
const PRESET_CAMP_ID_PREFIX = '__preset_camp__:';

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
  existingSpecialties = [],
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
  const [productError, setProductError] = useState<string | null>(null);
  const [focusProductsOnRx, setFocusProductsOnRx] = useState(false);

  // Quick-create nested modal state (preserves all doctor form data)
  const [quickCreate, setQuickCreate] = useState<{
    type: 'hospital' | 'pharmacy' | 'product' | 'camp';
    name: string;
    area: string;
    city: string;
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
      const activeProductIds = existingDoctor.products
        .filter((p) => !p.archived_at)
        .map((p) => p.id);
      setPrescriberStatus(
        getEffectivePrescriberStatus(parsedMeta.prescriberStatus, activeProductIds.length)
      );
      setCallSchedule(parsedMeta.callSchedule);
      setProductError(null);
      setFocusProductsOnRx(false);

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
          setProductError(null);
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

    const extra = [...existingSpecialties, ...customSpecialties].sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: 'base' })
    );
    for (const s of extra) add(s);

    return options;
  }, [existingSpecialties, customSpecialties]);

  const canonicalSpecialtyMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const opt of specialtyOptions) {
      map.set(opt.id.toLowerCase(), opt.id);
    }
    return map;
  }, [specialtyOptions]);

  // Keep selected specialty IDs matched to canonical option casing so checkboxes stay synced
  const normalizedSelectedSpecialties = useMemo(
    () => selectedSpecialties.map((s) => canonicalSpecialtyMap.get(s.toLowerCase()) ?? s),
    [selectedSpecialties, canonicalSpecialtyMap]
  );

  const campOptions = useMemo(() => {
    const activeCamps = localCamps.filter((c) => !c.archived_at);
    const campByLowerName = new Map<string, Camp>();
    for (const c of activeCamps) {
      const key = c.name.trim().toLowerCase();
      if (!campByLowerName.has(key)) campByLowerName.set(key, c);
    }

    const usedIds = new Set<string>();
    const prioritized: Array<{ id: string; label: string; sublabel?: string }> = [];

    for (const presetName of PRESET_CAMP_NAMES) {
      const match = campByLowerName.get(presetName.toLowerCase());
      if (match) {
        usedIds.add(match.id);
        prioritized.push({
          id: match.id,
          label: match.name,
        });
      } else {
        prioritized.push({
          id: `${PRESET_CAMP_ID_PREFIX}${presetName}`,
          label: presetName,
        });
      }
    }

    const others = activeCamps
      .filter((c) => !usedIds.has(c.id))
      .map((c) => ({
        id: c.id,
        label: c.name,
        sublabel: joinLocation(c.area, c.city) || undefined,
      }));

    return [...prioritized, ...others];
  }, [localCamps]);

  const onSubmit = async (raw: DoctorFormValues) => {
    if (!activeOrg) return;
    const isRxSelected = prescriberStatus.toLowerCase() === 'rx';
    const selectedProductIds = isRxSelected
      ? Array.from(new Set(raw.product_ids ?? []))
      : [];

    if (isRxSelected && selectedProductIds.length === 0) {
      const msg = 'Select at least one prescribing product to save with Rx status.';
      setProductError(msg);
      showToast('Prescribing product required', {
        description: msg,
        variant: 'error',
      });
      return;
    }
    setProductError(null);

    try {
      const effectiveStatus = getEffectivePrescriberStatus(
        prescriberStatus,
        selectedProductIds.length
      );
      const combinedNotes = composeDoctorMeta({
        prescriberStatus: effectiveStatus,
        callSchedule,
        notes: raw.notes,
      });

      const singleHospitalId = raw.hospital_ids?.[0] ?? null;
      const singlePharmacyId = raw.pharmacy_ids?.[0] ?? null;

      // Resolve any selected preset camps that don't yet exist in the database
      const resolvedCampIds: string[] = [];
      let createdPresetCamp = false;
      const existingByLowerName = new Map(
        localCamps
          .filter((c) => !c.archived_at)
          .map((c) => [c.name.trim().toLowerCase(), c])
      );
      const newlyCreatedCamps: Camp[] = [];

      for (const id of new Set(raw.camp_ids ?? [])) {
        if (!id.startsWith(PRESET_CAMP_ID_PREFIX)) {
          resolvedCampIds.push(id);
          continue;
        }
        const presetName = id.slice(PRESET_CAMP_ID_PREFIX.length).trim();
        const existing = existingByLowerName.get(presetName.toLowerCase());
        if (existing) {
          resolvedCampIds.push(existing.id);
          continue;
        }
        const created = await repository.createCamp(activeOrg.id, {
          name: presetName,
          camp_date: null,
          venue: null,
          area: null,
          city: null,
          description: null,
          status: 'planned',
        });
        existingByLowerName.set(presetName.toLowerCase(), created);
        newlyCreatedCamps.push(created);
        resolvedCampIds.push(created.id);
        createdPresetCamp = true;
      }

      if (newlyCreatedCamps.length > 0) {
        setLocalCamps((prev) => [...prev, ...newlyCreatedCamps]);
      }

      const parsed = doctorSchema.parse({
        ...raw,
        specialty: formatSpecialties(selectedSpecialties),
        primary_hospital_id: singleHospitalId,
        hospital_ids: singleHospitalId ? [singleHospitalId] : [],
        pharmacy_ids: singlePharmacyId ? [singlePharmacyId] : [],
        product_ids: selectedProductIds,
        camp_ids: Array.from(new Set(resolvedCampIds)),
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
      if (createdPresetCamp) {
        onEntitiesUpdated();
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
        setValue('hospital_ids', [created.id]);
        setValue('primary_hospital_id', created.id);
        showToast('Hospital created and linked', { description: created.name });
      } else if (quickCreate.type === 'pharmacy') {
        const created = await repository.createPharmacy(activeOrg.id, {
          name: quickCreate.name.trim(),
          area: quickCreate.area.trim() || null,
          city: quickCreate.city.trim() || null,
          is_active: true,
        });
        setLocalPharmacies((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
        setValue('pharmacy_ids', [created.id]);
        showToast('Pharmacy created and linked', { description: created.name });
      } else if (quickCreate.type === 'product') {
        const created = await repository.createProduct(activeOrg.id, {
          name: quickCreate.name.trim(),
          brand_name: null,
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
            selectedIds={normalizedSelectedSpecialties}
            onChange={(ids) => setSelectedSpecialties(ids)}
            emptyText="No preset match"
            quickCreateLabel="Custom"
            quickCreateAriaLabel="Add custom specialty"
            onQuickCreate={(initial) => {
              const name = initial.trim();
              if (!name) return;
              const existing = canonicalSpecialtyMap.get(name.toLowerCase());
              const canonical = existing ?? name;
              if (!existing) {
                setCustomSpecialties((prev) =>
                  prev.some((c) => c.toLowerCase() === name.toLowerCase()) ? prev : [...prev, name]
                );
              }
              setSelectedSpecialties((prev) =>
                prev.some((s) => s.toLowerCase() === canonical.toLowerCase()) ? prev : [...prev, canonical]
              );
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
                      onClick={() => {
                        const nextStatus = active ? '' : status;
                        setPrescriberStatus(nextStatus);
                        setProductError(null);
                        setFocusProductsOnRx(nextStatus.toLowerCase() === 'rx');
                      }}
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
                  <div className="space-y-1.5">
                    <MultiSelectSearch
                      label="Prescribing Products *"
                      floatingLabel
                      autoFocusOpen={focusProductsOnRx}
                      onAutoFocusHandled={() => setFocusProductsOnRx(false)}
                      selectedIds={field.value ?? []}
                      onChange={(ids) => {
                        field.onChange(ids);
                        if (ids.length > 0) setProductError(null);
                      }}
                      options={localProducts
                        .filter((p) => !p.archived_at)
                        .map((p) => ({
                          id: p.id,
                          label: p.name,
                          sublabel: p.category || undefined,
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
                        })
                      }
                    />
                    {productError && (
                      <p className="text-xs font-medium text-rose-700">{productError}</p>
                    )}
                  </div>
                )}
              />
            )}
          </div>

          {/* 4. Call Schedule */}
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

          {/* 6. Hospital (one per doctor) */}
          <Controller
            control={control}
            name="hospital_ids"
            render={({ field }) => (
              <MultiSelectSearch
                label="Hospital"
                floatingLabel
                single
                selectedIds={field.value ?? []}
                onChange={field.onChange}
                options={localHospitals.map((h) => ({
                  id: h.id,
                  label: h.name,
                  sublabel: joinLocation(h.area, h.city) || undefined,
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

          {/* 7. Pharmacy (one per doctor) */}
          <Controller
            control={control}
            name="pharmacy_ids"
            render={({ field }) => (
              <MultiSelectSearch
                label="Pharmacy"
                floatingLabel
                single
                selectedIds={field.value ?? []}
                onChange={field.onChange}
                options={localPharmacies.map((p) => ({
                  id: p.id,
                  label: p.name,
                  sublabel: joinLocation(p.area, p.city) || undefined,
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
          <Controller
            control={control}
            name="camp_ids"
            render={({ field }) => (
              <MultiSelectSearch
                label="Camp"
                floatingLabel
                selectedIds={field.value ?? []}
                onChange={field.onChange}
                options={campOptions}
                emptyText="No matching camps"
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

          {/* 9. Area */}
          <FloatingInput
            id="doc-area"
            type="text"
            label="Area"
            error={errors.area?.message}
            {...register('area')}
          />

          {/* 10. Notes */}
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
            {quickCreate.type !== 'product' && (
              <FloatingInput
                id="quick-area"
                type="text"
                label="Area"
                value={quickCreate.area}
                onChange={(e) => setQuickCreate({ ...quickCreate, area: e.target.value })}
              />
            )}
            {quickCreate.type === 'camp' && (
              <div className="relative">
                <div className="flex h-11 w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 transition-colors focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/15">
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none truncate font-mono text-sm tabular-nums ${
                      quickCreate.camp_date ? 'text-slate-900' : 'text-slate-400'
                    }`}
                  >
                    {quickCreate.camp_date
                      ? formatReportDisplayDate(quickCreate.camp_date)
                      : 'DD/MM/YYYY'}
                  </span>
                  <CalendarBlank
                    aria-hidden="true"
                    className="pointer-events-none h-4 w-4 shrink-0 text-slate-500"
                  />
                </div>
                <label
                  htmlFor="quick-camp-date"
                  className="pointer-events-none absolute -top-2 left-2.5 bg-white px-1 text-[11px] font-medium text-slate-600"
                >
                  Camp Date (optional)
                </label>
                <input
                  id="quick-camp-date"
                  type="date"
                  aria-label="Camp Date (optional)"
                  value={quickCreate.camp_date ?? ''}
                  onChange={(e) => setQuickCreate({ ...quickCreate, camp_date: e.target.value })}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0"
                />
              </div>
            )}
          </div>
        )}
      </Modal>
    </>
  );
};
