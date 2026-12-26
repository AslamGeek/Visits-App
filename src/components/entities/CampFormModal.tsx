import React, { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { Camp, CampInput, Doctor } from '../../types/crm';
import { campSchema, type CampFormValues } from '../../lib/validation';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../ui/Toast';
import { Modal } from '../ui/Modal';
import { FloatingInput, FloatingSelect, FloatingTextarea } from '../ui/FloatingField';
import { MultiSelectSearch } from '../ui/MultiSelectSearch';

type DoctorOption = Pick<Doctor, 'id' | 'name' | 'specialty' | 'area' | 'city'>;

interface CampFormModalProps {
  open: boolean;
  onClose: () => void;
  editing: Camp | null;
  doctors: DoctorOption[];
  onSaved: () => void;
}

export const CampFormModal: React.FC<CampFormModalProps> = ({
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
  } = useForm<CampFormValues>({ resolver: zodResolver(campSchema) });

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    if (editing) {
      reset({
        name: editing.name,
        camp_date: editing.camp_date ?? '',
        venue: editing.venue ?? '',
        area: editing.area ?? '',
        city: editing.city ?? '',
        description: editing.description ?? '',
        status: editing.status,
        doctor_ids: [],
      });

      if (orgId) {
        void repository.getCampDoctors(orgId, editing.id).then((linked) => {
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
        camp_date: '',
        venue: '',
        area: '',
        city: '',
        description: '',
        status: 'planned',
        doctor_ids: [],
      });
    }

    return () => {
      cancelled = true;
    };
  }, [open, editing, orgId, repository, reset, setValue]);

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
      onSaved();
      onClose();
    } catch (err) {
      showToast('Could not save camp', {
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Edit camp' : 'New camp'}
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
            form="camp-form"
            disabled={isSubmitting}
            className="min-h-[42px] rounded-lg bg-blue-700 px-5 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap disabled:opacity-60"
          >
            {isSubmitting ? 'Saving...' : 'Save camp'}
          </button>
        </>
      }
    >
      <form id="camp-form" onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4 pt-1.5">
        <FloatingInput
          id="camp-name"
          type="text"
          label="Camp Name *"
          error={errors.name?.message}
          {...register('name')}
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FloatingInput
            id="camp-date"
            type="date"
            alwaysFloat
            label="Date"
            {...register('camp_date')}
          />
          <FloatingSelect
            id="camp-status"
            label="Status"
            {...register('status')}
          >
            <option value="planned">Planned</option>
            <option value="ongoing">Ongoing</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </FloatingSelect>
        </div>
        <FloatingInput
          id="camp-venue"
          type="text"
          label="Venue"
          {...register('venue')}
        />
        <div className="grid grid-cols-2 gap-4">
          <FloatingInput
            id="camp-area"
            type="text"
            label="Area"
            {...register('area')}
          />
          <FloatingInput
            id="camp-city"
            type="text"
            label="City"
            {...register('city')}
          />
        </div>
        <FloatingTextarea
          id="camp-desc"
          label="Description"
          rows={2}
          {...register('description')}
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
      </form>
    </Modal>
  );
};
