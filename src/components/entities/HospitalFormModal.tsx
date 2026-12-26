import React, { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { Doctor, Hospital, HospitalInput, Pharmacy } from '../../types/crm';
import { hospitalSchema, type HospitalFormValues } from '../../lib/validation';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../ui/Toast';
import { Modal } from '../ui/Modal';
import { FloatingInput, FloatingTextarea } from '../ui/FloatingField';
import { MultiSelectSearch } from '../ui/MultiSelectSearch';
import { joinLocation } from '../../lib/utils/format';
import { composeHospitalMeta, parseHospitalMeta } from '../../lib/hospitals/hospitalMeta';
import { extractExternalId } from '../../lib/import/sheetMeta';

type DoctorOption = Pick<Doctor, 'id' | 'name' | 'specialty' | 'area' | 'city'>;

interface HospitalFormModalProps {
  open: boolean;
  onClose: () => void;
  editing: Hospital | null;
  doctors: DoctorOption[];
  pharmacies: Pharmacy[];
  onSaved: () => void;
}

export const HospitalFormModal: React.FC<HospitalFormModalProps> = ({
  open,
  onClose,
  editing,
  doctors,
  pharmacies,
  onSaved,
}) => {
  const { repository, activeOrg } = useAuth();
  const { showToast } = useToast();
  const orgId = activeOrg?.id ?? '';
  const [selectedPharmacyIds, setSelectedPharmacyIds] = useState<string[]>([]);

  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<HospitalFormValues>({ resolver: zodResolver(hospitalSchema) });

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    if (editing) {
      const meta = parseHospitalMeta(editing.notes);
      setSelectedPharmacyIds(meta.linkedPharmacyId ? [meta.linkedPharmacyId] : []);
      reset({
        name: editing.name,
        phone: editing.phone ?? '',
        alternate_phone: editing.alternate_phone ?? '',
        email: editing.email ?? '',
        area: editing.area ?? '',
        city: editing.city ?? '',
        district: editing.district ?? '',
        state: editing.state ?? '',
        pin_code: editing.pin_code ?? '',
        notes: meta.cleanNotes,
        is_active: editing.is_active,
        doctor_ids: [],
      });

      if (orgId) {
        void repository.getHospitalDoctors(orgId, editing.id).then((linked) => {
          if (!cancelled) {
            setValue(
              'doctor_ids',
              linked.map((d) => d.id),
              { shouldDirty: false }
            );
          }
        });
      }
    } else {
      setSelectedPharmacyIds([]);
      reset({
        name: '',
        phone: '',
        alternate_phone: '',
        email: '',
        area: '',
        city: '',
        district: '',
        state: '',
        pin_code: '',
        notes: '',
        is_active: true,
        doctor_ids: [],
      });
    }

    return () => {
      cancelled = true;
    };
  }, [open, editing, orgId, repository, reset, setValue]);

  const onSubmit = async (raw: HospitalFormValues) => {
    if (!orgId) return;
    try {
      const pharmacyId = selectedPharmacyIds[0] ?? null;
      const pharmacy = pharmacyId ? pharmacies.find((p) => p.id === pharmacyId) : null;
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
      onSaved();
      onClose();
    } catch (err) {
      showToast('Could not save hospital', {
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Edit hospital' : 'Add hospital'}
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
            form="hospital-form"
            disabled={isSubmitting}
            className="min-h-[42px] rounded-lg bg-blue-700 px-5 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap disabled:opacity-60"
          >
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
          options={pharmacies.map((p) => {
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
              options={doctors.map((d) => ({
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
  );
};
