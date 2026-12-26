import React, { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { Doctor, Pharmacy, PharmacyInput } from '../../types/crm';
import { pharmacySchema, type PharmacyFormValues } from '../../lib/validation';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../ui/Toast';
import { Modal } from '../ui/Modal';
import { FloatingInput, FloatingTextarea } from '../ui/FloatingField';
import { MultiSelectSearch } from '../ui/MultiSelectSearch';

type DoctorOption = Pick<Doctor, 'id' | 'name' | 'specialty' | 'area' | 'city'>;

interface PharmacyFormModalProps {
  open: boolean;
  onClose: () => void;
  editing: Pharmacy | null;
  doctors: DoctorOption[];
  onSaved: () => void;
}

export const PharmacyFormModal: React.FC<PharmacyFormModalProps> = ({
  open,
  onClose,
  editing,
  doctors,
  onSaved,
}) => {
  const { repository, activeOrg } = useAuth();
  const { showToast } = useToast();
  const orgId = activeOrg?.id ?? '';

  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<PharmacyFormValues>({ resolver: zodResolver(pharmacySchema) });

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    if (editing) {
      reset({
        name: editing.name,
        contact_person: editing.contact_person ?? '',
        phone: editing.phone ?? '',
        alternate_phone: editing.alternate_phone ?? '',
        email: editing.email ?? '',
        area: editing.area ?? '',
        city: editing.city ?? '',
        district: editing.district ?? '',
        state: editing.state ?? '',
        pin_code: editing.pin_code ?? '',
        notes: editing.notes ?? '',
        is_active: editing.is_active,
        doctor_ids: [],
      });

      if (orgId) {
        void repository.getPharmacyDoctors(orgId, editing.id).then((linked) => {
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
      reset({
        name: '',
        contact_person: '',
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
      onSaved();
      onClose();
    } catch (err) {
      showToast('Could not save pharmacy', {
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Edit pharmacy' : 'Add pharmacy'}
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
            form="pharmacy-form"
            disabled={isSubmitting}
            className="min-h-[42px] rounded-lg bg-blue-700 px-5 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap disabled:opacity-60"
          >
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
              options={doctors.map((d) => ({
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
  );
};
