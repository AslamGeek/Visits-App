import React, { useState } from 'react';
import {
  ArrowLeft,
  Clock,
  Edit3,
  Trash2,
} from 'lucide-react';
import type { DoctorDetail } from '../../types/crm';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../ui/Toast';
import { getEffectivePrescriberStatus, parseDoctorMeta } from '../../lib/doctors/doctorMeta';

interface DoctorDetailViewProps {
  doctor: DoctorDetail;
  onBack: () => void;
  onEdit: () => void;
  onDeleted: () => void;
}

export const DoctorDetailView: React.FC<DoctorDetailViewProps> = ({
  doctor,
  onBack,
  onEdit,
  onDeleted,
}) => {
  const { repository, activeOrg } = useAuth();
  const { showToast } = useToast();

  const parsedMeta = parseDoctorMeta(doctor.notes);
  const activeProductCount = doctor.products.filter((p) => !p.archived_at).length;
  const effectiveStatus = getEffectivePrescriberStatus(parsedMeta.prescriberStatus, activeProductCount);
  const isRx = effectiveStatus.toLowerCase() === 'rx';

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleDelete = async () => {
    if (!activeOrg) return;
    setBusy(true);
    try {
      await repository.deleteDoctor(activeOrg.id, doctor.id);
      showToast('Doctor removed', { description: doctor.name });
      onDeleted();
    } catch {
      showToast('Could not delete doctor', { variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const primaryHospital = doctor.hospitals[0] ?? doctor.primary_hospital ?? null;
  const linkedPharmacy = doctor.pharmacies[0] ?? null;
  const campNames = doctor.camps.map((c) => c.name).filter(Boolean);
  const areaName = doctor.area?.trim() || null;
  const specialtyLine = [doctor.specialty, doctor.qualification].filter(Boolean).join(' · ');

  const practiceRows: Array<{ label: string; value: string | null; emptyText: string }> = [
    {
      label: 'Hospital',
      value: primaryHospital?.name ?? doctor.clinic_name ?? null,
      emptyText: 'Not linked',
    },
    {
      label: 'Pharmacy',
      value: linkedPharmacy?.name ?? null,
      emptyText: 'Not linked',
    },
    {
      label: 'Camp',
      value: campNames.length > 0 ? campNames.join(', ') : null,
      emptyText: 'Not linked',
    },
    {
      label: 'Area',
      value: areaName,
      emptyText: 'Not set',
    },
  ];

  const hasHeroMeta = Boolean(effectiveStatus || parsedMeta.callSchedule || specialtyLine);

  return (
    <div className="space-y-4">
      {/* Right-aligned back navigation for thumb reach */}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[40px] items-center gap-1.5 px-1 text-sm font-medium text-slate-600 transition-colors hover:text-slate-900 whitespace-nowrap"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Doctors
        </button>
      </div>

      {/* Single elevated clinical dossier sheet */}
      <article className="overflow-hidden rounded-3xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
        {/* Hero Band */}
        <header
          className={`relative px-4 py-5 sm:px-8 sm:py-7 ${
            isRx
              ? 'bg-gradient-to-br from-[#0f295c] via-[#133575] to-[#0b1f47] text-white'
              : 'bg-gradient-to-br from-[#131d2e] via-[#182438] to-[#0f1726] text-white'
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1.5 sm:space-y-2">
              <h1
                title={doctor.name}
                className="truncate whitespace-nowrap font-display text-lg font-semibold leading-tight tracking-tight text-white sm:text-2xl md:text-3xl"
              >
                {doctor.name}
              </h1>

              {hasHeroMeta && (
                <div className="flex flex-nowrap items-center gap-x-2 overflow-hidden whitespace-nowrap pt-0.5 text-sm">
                  {specialtyLine && (
                    <span
                      title={specialtyLine}
                      className={`min-w-0 truncate text-xs font-medium tracking-wide ${isRx ? 'text-blue-100' : 'text-slate-200'}`}
                    >
                      {specialtyLine}
                    </span>
                  )}
                  {specialtyLine && (effectiveStatus || parsedMeta.callSchedule) && (
                    <span className="shrink-0 text-white/30" aria-hidden="true">·</span>
                  )}
                  {effectiveStatus && (
                    <span
                      className={`shrink-0 whitespace-nowrap font-mono text-xs tracking-wider ${
                        isRx
                          ? 'font-semibold text-sky-300'
                          : 'font-medium text-slate-300'
                      }`}
                    >
                      {effectiveStatus}
                    </span>
                  )}
                  {effectiveStatus && parsedMeta.callSchedule && (
                    <span className="shrink-0 text-white/30" aria-hidden="true">·</span>
                  )}
                  {parsedMeta.callSchedule && (
                    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-medium text-white/90">
                      <Clock className="h-3.5 w-3.5 shrink-0 text-white/60" aria-hidden="true" />
                      {parsedMeta.callSchedule}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => setDeleteOpen(true)}
                aria-label={`Delete ${doctor.name}`}
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white/80 transition-colors hover:border-rose-400/50 hover:bg-rose-500/25 hover:text-rose-100 sm:min-h-[40px] sm:min-w-[40px]"
              >
                <Trash2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onEdit}
                aria-label="Edit doctor"
                className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-2.5 py-2 text-xs font-medium text-white transition-colors hover:bg-white/20 whitespace-nowrap sm:min-h-[40px] sm:min-w-[40px] sm:px-3.5"
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Edit</span>
              </button>
            </div>
          </div>
        </header>

        {/* Read-only Editorial Two-Column Body — edit everything via Edit button */}
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Practice Ledger */}
          <section
            aria-label="Practice details"
            className="border-b border-slate-200 px-5 py-6 sm:px-8 lg:col-span-5 lg:border-b-0 lg:border-r dark:border-slate-800"
          >
            <h2 className="font-display text-xs font-semibold tracking-wide text-slate-500">
              Practice
            </h2>

            <dl className="mt-3 divide-y divide-slate-100 dark:divide-slate-800/80">
              {practiceRows.map((row) => (
                <div
                  key={row.label}
                  className="flex items-baseline justify-between gap-4 py-3.5 first:pt-2 last:pb-1"
                >
                  <dt className="shrink-0 text-xs font-medium text-slate-500">
                    {row.label}
                  </dt>
                  <dd className="min-w-0 text-right">
                    {row.value ? (
                      <span className="text-sm font-semibold leading-snug text-slate-900">
                        {row.value}
                      </span>
                    ) : (
                      <span className="text-sm text-slate-400">{row.emptyText}</span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>

            {parsedMeta.cleanNotes && (
              <div className="mt-6 border-t border-slate-100 pt-5 dark:border-slate-800/80">
                <h2 className="font-display text-xs font-semibold tracking-wide text-slate-500">
                  Notes
                </h2>
                <p className="mt-2.5 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                  {parsedMeta.cleanNotes}
                </p>
              </div>
            )}
          </section>

          {/* Prescribing Products Formulary (read-only) */}
          <section
            aria-label="Prescribing products"
            className="px-5 py-6 sm:px-8 lg:col-span-7"
          >
            <div className="flex items-baseline gap-2.5">
              <h2 className="font-display text-xs font-semibold tracking-wide text-slate-500">
                Prescribing Products
              </h2>
              <span className="font-mono text-xs tabular-nums text-slate-400">
                {doctor.products.length}
              </span>
            </div>

            {doctor.products.length === 0 ? (
              <p className="mt-4 border-t border-slate-100 py-8 text-sm text-slate-400 dark:border-slate-800/80">
                No prescribing products linked yet.
              </p>
            ) : (
              <ol className="mt-3 divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800/80 dark:border-slate-800/80">
                {doctor.products.map((p, index) => (
                  <li key={p.id} className="flex items-baseline gap-3.5 py-3.5">
                    <span className="w-5 shrink-0 font-mono text-xs tabular-nums text-slate-400">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <div className="min-w-0">
                      <p
                        className={`truncate text-[15px] font-semibold leading-snug ${
                          isRx ? 'text-blue-950' : 'text-slate-900'
                        }`}
                      >
                        {p.name}
                      </p>
                      {(p.brand_name || p.category) && (
                        <p className="mt-0.5 truncate text-xs text-slate-500">
                          {[p.brand_name, p.category].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </article>

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={() => void handleDelete()}
        title={`Permanently delete ${doctor.name}?`}
        description="This permanently removes the doctor profile, all linked associations, and all historical visit records. This cannot be undone."
        confirmLabel="Delete permanently"
        isBusy={busy}
      />
    </div>
  );
};
