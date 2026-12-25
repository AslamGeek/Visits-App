import React, { useEffect, useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { doctorSchema, type DoctorFormValues } from '../../lib/validation';
import type { Camp, DoctorDetail, DoctorInput, Hospital, Pharmacy, Product } from '../../types/crm';
import { Modal } from '../ui/Modal';
import { MultiSelectSearch } from '../ui/MultiSelectSearch';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../ui/Toast';
import { clearFormDraft, loadFormDraft, saveFormDraft } from '../../lib/offline/db';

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

const DRAFT_KEY = 'doctor_create_draft_v1';

const inputClass =
  'mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15';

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

  const [openSections, setOpenSections] = useState({
    basic: true,
    professional: true,
    relationships: false,
    additional: false,
  });

  // Quick-create nested modal state (never loses doctor form state)
  const [quickCreate, setQuickCreate] = useState<{
    type: 'hospital' | 'pharmacy';
    name: string;
    city: string;
    area: string;
    phone: string;
  } | null>(null);
  const [quickBusy, setQuickBusy] = useState(false);

  const [localHospitals, setLocalHospitals] = useState<Hospital[]>(hospitals);
  const [localPharmacies, setLocalPharmacies] = useState<Pharmacy[]>(pharmacies);

  useEffect(() => {
    setLocalHospitals(hospitals);
  }, [hospitals]);
  useEffect(() => {
    setLocalPharmacies(pharmacies);
  }, [pharmacies]);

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
      qualification: '',
      registration_number: '',
      phone: '',
      alternate_phone: '',
      email: '',
      clinic_name: '',
      primary_hospital_id: null,
      address: '',
      area: '',
      city: '',
      district: '',
      state: '',
      pin_code: '',
      notes: '',
      is_active: true,
      pharmacy_ids: [],
      hospital_ids: [],
      product_ids: [],
      camp_ids: [],
    },
  });

  useEffect(() => {
    if (!open) return;
    if (existingDoctor) {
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
        notes: existingDoctor.notes ?? '',
        is_active: existingDoctor.is_active,
        pharmacy_ids: existingDoctor.pharmacies.map((p) => p.id),
        hospital_ids: existingDoctor.hospitals.map((h) => h.id),
        product_ids: existingDoctor.products.map((p) => p.id),
        camp_ids: existingDoctor.camps.map((c) => c.id),
      });
      setOpenSections({ basic: true, professional: true, relationships: true, additional: true });
    } else {
      void (async () => {
        const draft = await loadFormDraft<DoctorFormValues>(DRAFT_KEY);
        if (draft) {
          reset(draft);
        } else {
          reset({
            name: '',
            specialty: '',
            qualification: '',
            registration_number: '',
            phone: '',
            alternate_phone: '',
            email: '',
            clinic_name: '',
            primary_hospital_id: null,
            address: '',
            area: '',
            city: '',
            district: '',
            state: '',
            pin_code: '',
            notes: '',
            is_active: true,
            pharmacy_ids: [],
            hospital_ids: [],
            product_ids: [],
            camp_ids: [],
          });
        }
      })();
      setOpenSections({ basic: true, professional: true, relationships: false, additional: false });
    }
  }, [open, existingDoctor, reset]);

  // Persist create draft automatically in IndexedDB
  const watchedValues = watch();
  useEffect(() => {
    if (!open || existingDoctor) return;
    const id = window.setTimeout(() => {
      if (watchedValues.name || watchedValues.phone || watchedValues.clinic_name) {
        void saveFormDraft(DRAFT_KEY, watchedValues);
      }
    }, 350);
    return () => window.clearTimeout(id);
  }, [open, existingDoctor, watchedValues]);

  const toggleSection = (key: keyof typeof openSections) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));

  const onSubmit = async (raw: DoctorFormValues) => {
    if (!activeOrg) return;
    try {
      const parsed = doctorSchema.parse(raw) as DoctorInput;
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
          phone: quickCreate.phone.trim() || null,
          is_active: true,
        });
        setLocalHospitals((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
        setValue('primary_hospital_id', created.id);
        const currentIds = watch('hospital_ids') ?? [];
        if (!currentIds.includes(created.id)) {
          setValue('hospital_ids', [...currentIds, created.id]);
        }
        showToast('Hospital created and selected', { description: created.name });
      } else {
        const created = await repository.createPharmacy(activeOrg.id, {
          name: quickCreate.name.trim(),
          area: quickCreate.area.trim() || null,
          city: quickCreate.city.trim() || null,
          phone: quickCreate.phone.trim() || null,
          is_active: true,
        });
        setLocalPharmacies((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
        const currentIds = watch('pharmacy_ids') ?? [];
        if (!currentIds.includes(created.id)) {
          setValue('pharmacy_ids', [...currentIds, created.id]);
        }
        showToast('Pharmacy created and linked', { description: created.name });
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

  const sectionHeader = (
    key: keyof typeof openSections,
    title: string,
    hint: string
  ) => (
    <button
      type="button"
      onClick={() => toggleSection(key)}
      aria-expanded={openSections[key]}
      className="flex w-full items-center justify-between gap-2 py-2.5 text-left"
    >
      <div>
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        <p className="text-xs text-slate-500">{hint}</p>
      </div>
      {openSections[key] ? (
        <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" />
      ) : (
        <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
      )}
    </button>
  );

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={existingDoctor ? 'Edit doctor' : 'Add doctor'}
        subtitle={existingDoctor ? existingDoctor.name : 'Only Doctor Name is required. Drafts autosave while typing.'}
        size="lg"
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
        <form id="doctor-form" onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="divide-y divide-slate-100">
          {/* Basic Information */}
          <div className="pb-4">
            {sectionHeader('basic', 'Basic Information', 'Name, specialty, registration, and contact details')}
            {openSections.basic && (
              <div className="mt-2 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="doc-name" className="text-xs font-medium text-slate-700">
                    Doctor Name *
                  </label>
                  <input
                    id="doc-name"
                    type="text"
                    placeholder="e.g. Dr. Arvind Subramanian"
                    {...register('name')}
                    className={inputClass}
                  />
                  {errors.name && <p className="mt-1 text-xs text-rose-700">{errors.name.message}</p>}
                </div>
                <div>
                  <label htmlFor="doc-specialty" className="text-xs font-medium text-slate-700">Specialty</label>
                  <input id="doc-specialty" type="text" placeholder="e.g. Cardiology" {...register('specialty')} className={inputClass} />
                </div>
                <div>
                  <label htmlFor="doc-qual" className="text-xs font-medium text-slate-700">Qualification</label>
                  <input id="doc-qual" type="text" placeholder="e.g. MD, DM" {...register('qualification')} className={inputClass} />
                </div>
                <div>
                  <label htmlFor="doc-reg" className="text-xs font-medium text-slate-700">Registration Number</label>
                  <input id="doc-reg" type="text" placeholder="Optional" {...register('registration_number')} className={inputClass} />
                </div>
                <div>
                  <label htmlFor="doc-phone" className="text-xs font-medium text-slate-700">Phone Number</label>
                  <input id="doc-phone" type="tel" placeholder="+91 98450 00000" {...register('phone')} className={inputClass} />
                </div>
                <div>
                  <label htmlFor="doc-alt-phone" className="text-xs font-medium text-slate-700">Alternate Phone</label>
                  <input id="doc-alt-phone" type="tel" placeholder="Optional" {...register('alternate_phone')} className={inputClass} />
                </div>
                <div>
                  <label htmlFor="doc-email" className="text-xs font-medium text-slate-700">Email</label>
                  <input id="doc-email" type="email" placeholder="doctor@clinic.com" {...register('email')} className={inputClass} />
                  {errors.email && <p className="mt-1 text-xs text-rose-700">{errors.email.message}</p>}
                </div>
              </div>
            )}
          </div>

          {/* Professional Information */}
          <div className="py-4">
            {sectionHeader('professional', 'Professional Information', 'Clinic, hospital, and full location')}
            {openSections.professional && (
              <div className="mt-2 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label htmlFor="doc-clinic" className="text-xs font-medium text-slate-700">Clinic Name</label>
                  <input id="doc-clinic" type="text" placeholder="e.g. HeartBeat Clinic" {...register('clinic_name')} className={inputClass} />
                </div>

                <div>
                  <Controller
                    control={control}
                    name="primary_hospital_id"
                    render={({ field }) => (
                      <MultiSelectSearch
                        label="Primary Hospital"
                        single
                        selectedIds={field.value ? [field.value] : []}
                        onChange={(ids) => field.onChange(ids[0] ?? null)}
                        options={localHospitals.map((h) => ({
                          id: h.id,
                          label: h.name,
                          sublabel: [h.area, h.city].filter(Boolean).join(', ') || undefined,
                        }))}
                        placeholder="Search hospitals..."
                        quickCreateLabel="New hospital"
                        onQuickCreate={(initial) =>
                          setQuickCreate({
                            type: 'hospital',
                            name: initial,
                            city: watch('city') ?? '',
                            area: watch('area') ?? '',
                            phone: '',
                          })
                        }
                      />
                    )}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="doc-address" className="text-xs font-medium text-slate-700">Address</label>
                  <input id="doc-address" type="text" placeholder="Street, building, landmark" {...register('address')} className={inputClass} />
                </div>
                <div>
                  <label htmlFor="doc-area" className="text-xs font-medium text-slate-700">Area</label>
                  <input id="doc-area" type="text" placeholder="e.g. Jayanagar" {...register('area')} className={inputClass} />
                </div>
                <div>
                  <label htmlFor="doc-city" className="text-xs font-medium text-slate-700">City</label>
                  <input id="doc-city" type="text" placeholder="e.g. Bengaluru" {...register('city')} className={inputClass} />
                </div>
                <div>
                  <label htmlFor="doc-district" className="text-xs font-medium text-slate-700">District</label>
                  <input id="doc-district" type="text" placeholder="Optional" {...register('district')} className={inputClass} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="doc-state" className="text-xs font-medium text-slate-700">State</label>
                    <input id="doc-state" type="text" placeholder="Optional" {...register('state')} className={inputClass} />
                  </div>
                  <div>
                    <label htmlFor="doc-pin" className="text-xs font-medium text-slate-700">PIN Code</label>
                    <input id="doc-pin" type="text" placeholder="560011" {...register('pin_code')} className={inputClass} />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Business Relationships */}
          <div className="py-4">
            {sectionHeader('relationships', 'Business Relationships', 'Link pharmacies, products, additional hospitals, and camps')}
            {openSections.relationships && (
              <div className="mt-3 space-y-4">
                <Controller
                  control={control}
                  name="pharmacy_ids"
                  render={({ field }) => (
                    <MultiSelectSearch
                      label="Linked Pharmacies"
                      selectedIds={field.value ?? []}
                      onChange={field.onChange}
                      options={localPharmacies.map((p) => ({
                        id: p.id,
                        label: p.name,
                        sublabel: [p.area, p.city].filter(Boolean).join(', ') || undefined,
                      }))}
                      placeholder="Search pharmacies to link..."
                      quickCreateLabel="New pharmacy"
                      onQuickCreate={(initial) =>
                        setQuickCreate({
                          type: 'pharmacy',
                          name: initial,
                          city: watch('city') ?? '',
                          area: watch('area') ?? '',
                          phone: '',
                        })
                      }
                    />
                  )}
                />

                <Controller
                  control={control}
                  name="product_ids"
                  render={({ field }) => (
                    <MultiSelectSearch
                      label="Associated Products"
                      selectedIds={field.value ?? []}
                      onChange={field.onChange}
                      options={products
                        .filter((p) => !p.archived_at)
                        .map((p) => ({
                          id: p.id,
                          label: p.name,
                          sublabel: [p.brand_name, p.category].filter(Boolean).join(' · ') || undefined,
                        }))}
                      placeholder="Search products to associate..."
                    />
                  )}
                />

                <Controller
                  control={control}
                  name="hospital_ids"
                  render={({ field }) => (
                    <MultiSelectSearch
                      label="Additional Hospitals"
                      selectedIds={field.value ?? []}
                      onChange={field.onChange}
                      options={localHospitals.map((h) => ({
                        id: h.id,
                        label: h.name,
                        sublabel: [h.area, h.city].filter(Boolean).join(', ') || undefined,
                      }))}
                      placeholder="Link additional hospitals..."
                    />
                  )}
                />

                <Controller
                  control={control}
                  name="camp_ids"
                  render={({ field }) => (
                    <MultiSelectSearch
                      label="Associated Camps"
                      selectedIds={field.value ?? []}
                      onChange={field.onChange}
                      options={camps.map((c) => ({
                        id: c.id,
                        label: c.name,
                        sublabel: [c.camp_date, c.city].filter(Boolean).join(' · ') || undefined,
                      }))}
                      placeholder="Link medical camps..."
                    />
                  )}
                />
              </div>
            )}
          </div>

          {/* Additional Information */}
          <div className="pt-4">
            {sectionHeader('additional', 'Additional Information', 'Notes and active/inactive status')}
            {openSections.additional && (
              <div className="mt-2 space-y-3.5">
                <div>
                  <label htmlFor="doc-notes" className="text-xs font-medium text-slate-700">Notes</label>
                  <textarea
                    id="doc-notes"
                    rows={3}
                    placeholder="Best visiting hours, clinical interests, preferences..."
                    {...register('notes')}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                  />
                </div>
                <label className="flex items-center gap-2.5 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    {...register('is_active')}
                    className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span>Doctor is active in territory</span>
                </label>
              </div>
            )}
          </div>
        </form>
      </Modal>

      {/* Nested Quick-Create Modal for Hospital / Pharmacy */}
      <Modal
        open={Boolean(quickCreate)}
        onClose={() => setQuickCreate(null)}
        title={quickCreate?.type === 'hospital' ? 'Quick-create hospital' : 'Quick-create pharmacy'}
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
          <div className="space-y-3">
            <div>
              <label htmlFor="quick-name" className="text-xs font-medium text-slate-700">Name *</label>
              <input
                id="quick-name"
                type="text"
                autoFocus
                value={quickCreate.name}
                onChange={(e) => setQuickCreate({ ...quickCreate, name: e.target.value })}
                placeholder={quickCreate.type === 'hospital' ? 'Hospital name' : 'Pharmacy name'}
                className={inputClass}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="quick-area" className="text-xs font-medium text-slate-700">Area</label>
                <input
                  id="quick-area"
                  type="text"
                  value={quickCreate.area}
                  onChange={(e) => setQuickCreate({ ...quickCreate, area: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="quick-city" className="text-xs font-medium text-slate-700">City</label>
                <input
                  id="quick-city"
                  type="text"
                  value={quickCreate.city}
                  onChange={(e) => setQuickCreate({ ...quickCreate, city: e.target.value })}
                  className={inputClass}
                />
              </div>
            </div>
            <div>
              <label htmlFor="quick-phone" className="text-xs font-medium text-slate-700">Phone</label>
              <input
                id="quick-phone"
                type="tel"
                value={quickCreate.phone}
                onChange={(e) => setQuickCreate({ ...quickCreate, phone: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>
        )}
      </Modal>
    </>
  );
};
