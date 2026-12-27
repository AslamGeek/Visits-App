import React, { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { Camp, CampInput, Doctor } from '../../types/crm';
import { campSchema, type CampFormValues } from '../../lib/validation';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../ui/Toast';
import { Modal } from '../ui/Modal';
import { CalendarBlank } from '@phosphor-icons/react';
import { formatReportDisplayDate } from '../../lib/reports/dailyReport';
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
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<CampFormValues>({ resolver: zodResolver(campSchema) });

  const watchedCampDate = watch('camp_date') ?? '';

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
          <div className="relative">
            <div className="flex h-11 w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 transition-colors focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/15">
              <span
                aria-hidden="true"
                className={`pointer-events-none truncate font-mono text-sm tabular-nums ${
                  watchedCampDate ? 'text-slate-900' : 'text-slate-400'
                }`}
              >
                {watchedCampDate ? formatReportDisplayDate(watchedCampDate) : 'DD/MM/YYYY'}
              </span>
              <CalendarBlank
                aria-hidden="true"
                className="pointer-events-none h-4 w-4 shrink-0 text-slate-500"
              />
            </div>
            <label
              htmlFor="camp-date"
              className="pointer-events-none absolute -top-2 left-2.5 bg-white px-1 text-[11px] font-medium text-slate-600"
            >
              Date
            </label>
            <input
              id="camp-date"
              type="date"
              aria-label="Date"
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0"
              {...register('camp_date')}
            />
          </div>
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
