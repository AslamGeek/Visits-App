import React, { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { visitSchema, type VisitFormValues } from '../../lib/validation';
import type { Doctor, Product, VisitInput } from '../../types/crm';
import { Modal } from '../ui/Modal';
import { MultiSelectSearch } from '../ui/MultiSelectSearch';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../ui/Toast';

interface VisitFormModalProps {
  open: boolean;
  onClose: () => void;
  defaultDoctorId?: string;
  doctors: Pick<Doctor, 'id' | 'name' | 'specialty' | 'city' | 'area'>[];
  products: Product[];
  onSaved: () => void;
}

function nowForDatetimeLocal(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 16);
}

export const VisitFormModal: React.FC<VisitFormModalProps> = ({
  open,
  onClose,
  defaultDoctorId,
  doctors,
  products,
  onSaved,
}) => {
  const { repository, activeOrg, refreshPendingSync } = useAuth();
  const { showToast } = useToast();

  const {
    register,
    control,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<VisitFormValues>({
    resolver: zodResolver(visitSchema),
    defaultValues: {
      doctor_id: defaultDoctorId ?? '',
      visited_at: nowForDatetimeLocal(),
      notes: '',
      follow_up_date: '',
      follow_up_status: 'none',
      product_ids: [],
    },
  });

  useEffect(() => {
    if (open) {
      reset({
        doctor_id: defaultDoctorId ?? doctors[0]?.id ?? '',
        visited_at: nowForDatetimeLocal(),
        notes: '',
        follow_up_date: '',
        follow_up_status: 'none',
        product_ids: [],
      });
    }
  }, [open, defaultDoctorId, doctors, reset]);

  const followUpDate = watch('follow_up_date');
  useEffect(() => {
    if (followUpDate && watch('follow_up_status') === 'none') {
      setValue('follow_up_status', 'pending');
    }
  }, [followUpDate, setValue, watch]);

  const onSubmit = async (raw: VisitFormValues) => {
    if (!activeOrg) return;
    try {
      const parsed = visitSchema.parse(raw) as VisitInput;
      const isoDate = new Date(parsed.visited_at).toISOString();
      await repository.createVisit(activeOrg.id, {
        ...parsed,
        visited_at: isoDate,
        follow_up_status: parsed.follow_up_date && parsed.follow_up_status === 'none' ? 'pending' : parsed.follow_up_status,
      });
      showToast('Visit recorded');
      onSaved();
      onClose();
    } catch (err) {
      await refreshPendingSync();
      showToast('Could not save visit', {
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: err instanceof Error && err.message.startsWith('Offline:') ? 'info' : 'error',
      });
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record visit"
      subtitle="Log interaction details and optional follow-up"
      size="md"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="visit-form"
            disabled={isSubmitting}
            className="min-h-[42px] rounded-lg bg-blue-700 px-5 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60"
          >
            {isSubmitting ? 'Saving...' : 'Save visit'}
          </button>
        </>
      }
    >
      <form id="visit-form" onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4">
        <div>
          <label htmlFor="visit-doctor" className="text-xs font-medium text-slate-700">Doctor *</label>
          <select
            id="visit-doctor"
            {...register('doctor_id')}
            className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          >
            <option value="">Select a doctor...</option>
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}{d.specialty ? ` (${d.specialty})` : ''}
              </option>
            ))}
          </select>
          {errors.doctor_id && <p className="mt-1 text-xs text-rose-700">{errors.doctor_id.message}</p>}
        </div>

        <div>
          <label htmlFor="visit-at" className="text-xs font-medium text-slate-700">Date &amp; time *</label>
          <input
            id="visit-at"
            type="datetime-local"
            {...register('visited_at')}
            className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />
        </div>

        <div>
          <label htmlFor="visit-notes" className="text-xs font-medium text-slate-700">Visit notes *</label>
          <textarea
            id="visit-notes"
            rows={3}
            placeholder="Key discussion points, samples shared, next step..."
            {...register('notes')}
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />
          {errors.notes && <p className="mt-1 text-xs text-rose-700">{errors.notes.message}</p>}
        </div>

        <Controller
          control={control}
          name="product_ids"
          render={({ field }) => (
            <MultiSelectSearch
              label="Products discussed (optional)"
              selectedIds={field.value ?? []}
              onChange={field.onChange}
              options={products
                .filter((p) => !p.archived_at)
                .map((p) => ({ id: p.id, label: p.name, sublabel: p.category ?? undefined }))}
              placeholder="Select products discussed..."
            />
          )}
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="visit-followup" className="text-xs font-medium text-slate-700">Follow-up date (optional)</label>
            <input
              id="visit-followup"
              type="date"
              {...register('follow_up_date')}
              className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
            />
          </div>
          <div>
            <label htmlFor="visit-fu-status" className="text-xs font-medium text-slate-700">Follow-up status</label>
            <select
              id="visit-fu-status"
              {...register('follow_up_status')}
              className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
            >
              <option value="none">No follow-up</option>
              <option value="pending">Pending</option>
              <option value="completed">Completed</option>
              <option value="missed">Missed</option>
            </select>
          </div>
        </div>
      </form>
    </Modal>
  );
};
