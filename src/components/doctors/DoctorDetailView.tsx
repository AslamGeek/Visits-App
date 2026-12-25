import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Clock,
  Edit3,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { DoctorDetail, Product } from '../../types/crm';
import { Modal } from '../ui/Modal';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../ui/Toast';
import { parseDoctorMeta } from '../../lib/doctors/doctorMeta';
import { SearchableLinkList } from './SearchableLinkList';

interface DoctorDetailViewProps {
  doctor: DoctorDetail;
  allProducts: Product[];
  onBack: () => void;
  onEdit: () => void;
  onDeleted: () => void;
  onRefresh: () => void;
  onOpenDirectory?: (section: 'pharmacies' | 'hospitals' | 'camps') => void;
}

export const DoctorDetailView: React.FC<DoctorDetailViewProps> = ({
  doctor,
  allProducts,
  onBack,
  onEdit,
  onDeleted,
  onRefresh,
  onOpenDirectory,
}) => {
  const { repository, activeOrg } = useAuth();
  const { showToast } = useToast();

  const parsedMeta = parseDoctorMeta(doctor.notes);
  const isRx = parsedMeta.prescriberStatus.toLowerCase() === 'rx';

  const [linkProductOpen, setLinkProductOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleLinkProduct = async (entityId: string) => {
    if (!activeOrg) return;
    setBusy(true);
    try {
      await repository.linkDoctorEntities(activeOrg.id, doctor.id, 'product', entityId);
      showToast('Product added');
      onRefresh();
    } catch (err) {
      showToast('Action failed', {
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleUnlinkProduct = async (entityId: string) => {
    if (!activeOrg) return;
    setBusy(true);
    try {
      await repository.unlinkDoctorEntities(activeOrg.id, doctor.id, 'product', entityId);
      showToast('Link removed');
      onRefresh();
    } catch {
      showToast('Could not unlink', { variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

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

  const availableProducts = allProducts.filter(
    (p) => !p.archived_at && !doctor.products.some((lp) => lp.id === p.id)
  );

  const primaryHospital = doctor.hospitals[0] ?? doctor.primary_hospital ?? null;
  const linkedPharmacy = doctor.pharmacies[0] ?? null;
  const campNames = doctor.camps.map((c) => c.name).filter(Boolean);
  const areaName = doctor.area?.trim() || null;
  const specialtyLine = [doctor.specialty, doctor.qualification].filter(Boolean).join(' · ');

  const practiceRows: Array<{
    label: string;
    value: string | null;
    emptyText: string;
    directory?: 'pharmacies' | 'camps';
  }> = [
    {
      label: 'Hospital',
      value: primaryHospital?.name ?? doctor.clinic_name ?? null,
      emptyText: 'Not linked',
    },
    {
      label: 'Pharmacy',
      value: linkedPharmacy?.name ?? null,
      emptyText: 'Not linked',
      directory: linkedPharmacy ? 'pharmacies' : undefined,
    },
    {
      label: 'Camp',
      value: campNames.length > 0 ? campNames.join(', ') : null,
      emptyText: 'Not linked',
      directory: campNames.length > 0 ? 'camps' : undefined,
    },
    {
      label: 'Area',
      value: areaName,
      emptyText: 'Not set',
    },
  ];

  const metaSegments: string[] = [];
  if (parsedMeta.prescriberStatus) metaSegments.push(parsedMeta.prescriberStatus);
  if (areaName) metaSegments.push(areaName);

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
          className={`relative px-5 py-6 sm:px-8 sm:py-8 ${
            isRx
              ? 'bg-gradient-to-br from-[#0f295c] via-[#133575] to-[#0b1f47] text-white'
              : 'bg-gradient-to-br from-[#131d2e] via-[#182438] to-[#0f1726] text-white'
          }`}
        >
          {/* Subtle top bar inside hero */}
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-2.5">
              {specialtyLine && (
                <p
                  className={`text-xs font-medium tracking-wide ${
                    isRx ? 'text-blue-200' : 'text-slate-300'
                  }`}
                >
                  {specialtyLine}
                </p>
              )}

              <h1 className="font-display text-2xl font-semibold leading-tight tracking-tight text-white text-balance sm:text-3xl md:text-4xl">
                {doctor.name}
              </h1>

              {(metaSegments.length > 0 || parsedMeta.callSchedule) && (
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-0.5 text-sm">
                  {parsedMeta.prescriberStatus && (
                    <span
                      className={
                        isRx
                          ? 'font-mono text-xs font-semibold tracking-wider text-sky-300'
                          : 'font-mono text-xs font-medium tracking-wider text-slate-300'
                      }
                    >
                      {parsedMeta.prescriberStatus}
                    </span>
                  )}
                  {parsedMeta.prescriberStatus && (parsedMeta.callSchedule || areaName) && (
                    <span className="text-white/30" aria-hidden="true">·</span>
                  )}
                  {parsedMeta.callSchedule && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-white/90">
                      <Clock className="h-3.5 w-3.5 text-white/60" aria-hidden="true" />
                      {parsedMeta.callSchedule}
                    </span>
                  )}
                  {parsedMeta.callSchedule && areaName && (
                    <span className="text-white/30" aria-hidden="true">·</span>
                  )}
                  {areaName && (
                    <span className="text-xs font-medium text-white/80">
                      {areaName}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={onEdit}
                aria-label="Edit doctor"
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-2.5 sm:px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-white/20 whitespace-nowrap"
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Edit</span>
              </button>
              <button
                type="button"
                onClick={() => setDeleteOpen(true)}
                aria-label={`Delete ${doctor.name}`}
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white/80 transition-colors hover:border-rose-400/50 hover:bg-rose-500/25 hover:text-rose-100"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Editorial Two-Column Body — separated by hairlines, zero nested boxes */}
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
                      <div className="flex items-baseline justify-end gap-2">
                        <span className="text-sm font-semibold leading-snug text-slate-900">
                          {row.value}
                        </span>
                        {onOpenDirectory && row.directory && (
                          <button
                            type="button"
                            onClick={() => onOpenDirectory(row.directory!)}
                            aria-label={`View all ${row.directory}`}
                            className="inline-flex shrink-0 items-center gap-0.5 text-xs font-medium text-blue-700 transition-colors hover:text-blue-800 whitespace-nowrap"
                          >
                            All
                            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                          </button>
                        )}
                      </div>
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

          {/* Prescribing Products Formulary */}
          <section
            aria-label="Prescribing products"
            className="px-5 py-6 sm:px-8 lg:col-span-7"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-baseline gap-2.5">
                <h2 className="font-display text-xs font-semibold tracking-wide text-slate-500">
                  Prescribing Products
                </h2>
                <span className="font-mono text-xs tabular-nums text-slate-400">
                  {doctor.products.length}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setLinkProductOpen(true)}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Add product
              </button>
            </div>

            {doctor.products.length === 0 ? (
              <div className="mt-4 flex flex-col items-start justify-between gap-3 border-t border-slate-100 py-8 sm:flex-row sm:items-center dark:border-slate-800/80">
                <p className="text-sm text-slate-400">
                  No prescribing products linked yet.
                </p>
                <button
                  type="button"
                  onClick={() => setLinkProductOpen(true)}
                  className="text-xs font-medium text-blue-700 transition-colors hover:text-blue-800 whitespace-nowrap"
                >
                  Link first product
                </button>
              </div>
            ) : (
              <ol className="mt-3 divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800/80 dark:border-slate-800/80">
                {doctor.products.map((p, index) => (
                  <li
                    key={p.id}
                    className="group flex items-center justify-between gap-3 py-3.5 transition-colors"
                  >
                    <div className="flex min-w-0 items-baseline gap-3.5">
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
                    </div>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleUnlinkProduct(p.id)}
                      aria-label={`Remove ${p.name}`}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </article>

      {/* Link Product Modal */}
      <Modal
        open={linkProductOpen}
        onClose={() => setLinkProductOpen(false)}
        title="Associate product"
        size="sm"
      >
        <SearchableLinkList
          items={availableProducts.map((p) => ({
            id: p.id,
            label: p.name,
            sublabel: [p.brand_name, p.category].filter(Boolean).join(' · ') || undefined,
            searchText: p.description ?? undefined,
          }))}
          nounSingular="product"
          nounPlural="products"
          placeholder="Search products by name or brand..."
          emptyAllLinkedText="All active products are already linked."
          busy={busy}
          onSelect={(id) => {
            void handleLinkProduct(id);
            setLinkProductOpen(false);
          }}
        />
      </Modal>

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
