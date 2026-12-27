import React, { useState } from 'react';
import {
  ArrowLeft,
  CaretRight,
  Clock,
  PencilSimple,
  Trash,
} from '@phosphor-icons/react';
import type { DoctorDetail } from '../../types/crm';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../ui/Toast';
import { getEffectivePrescriberStatus, parseDoctorMeta } from '../../lib/doctors/doctorMeta';
import { parseNumericPrice, parseProductMeta } from '../../lib/products/productMeta';

function formatWholeRupee(raw: string | number | null | undefined): string | null {
  const num = typeof raw === 'number' ? raw : parseNumericPrice(raw);
  if (num === null) return null;
  return `₹ ${Math.round(num).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

interface DoctorDetailViewProps {
  doctor: DoctorDetail;
  onBack: () => void;
  onEdit: () => void;
  onDeleted: () => void;
  onOpenProduct?: (productId: string) => void;
}

export const DoctorDetailView: React.FC<DoctorDetailViewProps> = ({
  doctor,
  onBack,
  onEdit,
  onDeleted,
  onOpenProduct,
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
    <div className="space-y-3 sm:space-y-4">
      {/* Top action bar: Delete/Edit on the left, Back to Doctors on the right for thumb reach */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setDeleteOpen(true)}
            aria-label={`Delete ${doctor.name}`}
            title="Delete doctor"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-[background-color,border-color,color,transform] duration-150 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 active:scale-95"
          >
            <Trash className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onEdit}
            aria-label="Edit doctor"
            title="Edit doctor"
            className="cf-press inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 shadow-xs hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700 whitespace-nowrap"
          >
            <PencilSimple className="h-3.5 w-3.5" />
            <span>Edit</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onBack}
          className="cf-back-btn"
        >
          <ArrowLeft weight="bold" className="cf-back-arrow h-4 w-4" />
          Back to Doctors
        </button>
      </div>

      {/* Single elevated clinical dossier sheet */}
      <article className="overflow-hidden rounded-3xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
        {/* Full-width Hero Band (no action buttons crowding the name) */}
        <header
          className={`relative px-4 py-5 sm:px-8 sm:py-7 ${
            isRx
              ? 'bg-gradient-to-br from-[#0f295c] via-[#133575] to-[#0b1f47] text-white'
              : 'bg-gradient-to-br from-[#131d2e] via-[#182438] to-[#0f1726] text-white'
          }`}
        >
          <div className="min-w-0 space-y-1.5 sm:space-y-2">
            <h1
              title={doctor.name}
              className="truncate whitespace-nowrap font-display text-[17px] font-semibold leading-tight tracking-tight text-white sm:text-2xl md:text-3xl"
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
                    <Clock weight="duotone" className="h-3.5 w-3.5 shrink-0 text-white/60" aria-hidden="true" />
                    {parsedMeta.callSchedule}
                  </span>
                )}
              </div>
            )}
          </div>
        </header>

        {/* Read-only Editorial Two-Column Body — edit everything via Edit button */}
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Practice Ledger */}
          <section
            aria-label="Practice details"
            className="border-b border-slate-200 px-5 py-5 sm:px-8 sm:py-6 lg:col-span-5 lg:border-b-0 lg:border-r dark:border-slate-800"
          >
            <dl className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {practiceRows.map((row) => (
                <div
                  key={row.label}
                  className="flex items-baseline justify-between gap-4 py-3 first:pt-0 last:pb-0"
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
            className="px-5 py-5 sm:px-8 sm:py-6 lg:col-span-7"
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
                {doctor.products.map((p, index) => {
                  const pm = parseProductMeta(p.description);
                  const priceParts: string[] = [];
                  const mrp = formatWholeRupee(pm.mrp);
                  const ptr = formatWholeRupee(pm.ptr);
                  const pts = formatWholeRupee(pm.pts);
                  if (mrp) priceParts.push(`MRP ${mrp}`);
                  if (ptr) priceParts.push(`PTR ${ptr}`);
                  if (pts) priceParts.push(`PTS ${pts}`);
                  if (pm.scheme) priceParts.push(`Scheme ${pm.scheme}`);
                  return (
                    <li key={p.id}>
                      <button
                        type="button"
                        disabled={!onOpenProduct}
                        onClick={() => onOpenProduct?.(p.id)}
                        className="flex w-full items-center gap-3.5 rounded-lg py-3.5 text-left transition-colors hover:bg-slate-50/80 active:bg-slate-100/70 disabled:cursor-default disabled:hover:bg-transparent"
                      >
                        <span className="w-5 shrink-0 font-mono text-xs tabular-nums text-slate-400">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p
                            className={`truncate text-[15px] font-semibold leading-snug ${
                              isRx ? 'text-blue-950' : 'text-slate-900'
                            }`}
                          >
                            {p.name}
                          </p>
                          {p.category && (
                            <p className="mt-0.5 truncate text-xs text-slate-500">
                              {p.category}
                            </p>
                          )}
                          {priceParts.length > 0 && (
                            <p className="mt-0.5 truncate text-xs text-slate-500 tabular-nums">
                              {priceParts.join(' · ')}
                            </p>
                          )}
                        </div>
                        {onOpenProduct && (
                          <CaretRight weight="bold" className="h-4 w-4 shrink-0 text-slate-400" />
                        )}
                      </button>
                    </li>
                  );
                })}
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
