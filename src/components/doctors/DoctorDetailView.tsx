import React, { useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Clock,
  Edit3,
  Flag,
  MapPin,
  Pill,
  Plus,
  Store,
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

  return (
    <div className="space-y-4">
      {/* Back Navigation */}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[38px] items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Doctors
        </button>
      </div>

      {/* Primary Snapshot Header (no DP avatar, Rx highlighted) */}
      <section
        className={`rounded-2xl border p-5 md:p-6 ${
          isRx ? 'border-blue-300 bg-blue-50/50' : 'border-slate-200 bg-white'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <h1 className="text-xl font-semibold tracking-tight text-slate-900 md:text-2xl">
                {doctor.name}
              </h1>
              {parsedMeta.prescriberStatus && (
                <span
                  className={`text-sm tracking-wide ${
                    isRx ? 'font-bold text-blue-700' : 'font-medium text-slate-500'
                  }`}
                >
                  {parsedMeta.prescriberStatus}
                </span>
              )}
            </div>
            {(doctor.specialty || doctor.qualification || parsedMeta.callSchedule) && (
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-medium text-slate-600">
                {[doctor.specialty, doctor.qualification]
                  .filter(Boolean)
                  .join(' · ') && (
                  <span>
                    {[doctor.specialty, doctor.qualification].filter(Boolean).join(' · ')}
                  </span>
                )}
                {parsedMeta.callSchedule && (
                  <span className="inline-flex items-center gap-1 text-slate-700">
                    <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                    {parsedMeta.callSchedule}
                  </span>
                )}
              </p>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onEdit}
              aria-label="Edit doctor"
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 sm:px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Edit</span>
            </button>
            <button
              type="button"
              onClick={() => setDeleteOpen(true)}
              aria-label={`Delete ${doctor.name}`}
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>

      {/* Critical Snapshot Grid — Prescribing Products, Hospital, and Pharmacy up front */}
      <section aria-label="Doctor snapshot" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {/* Prescribing Products */}
        <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 sm:order-2 sm:row-span-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
              <Pill className={`h-3.5 w-3.5 ${isRx ? 'text-blue-600' : 'text-slate-400'}`} aria-hidden="true" />
              <span>Prescribing Products</span>
              {doctor.products.length > 0 && (
                <span className="tabular-nums font-normal text-slate-400">
                  ({doctor.products.length})
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setLinkProductOpen(true)}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-md px-2 text-xs font-medium text-blue-700 hover:bg-blue-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </div>

          {doctor.products.length === 0 ? (
            <p className="mt-3 text-sm text-slate-400">None linked yet</p>
          ) : (
            <ul className="mt-2.5 divide-y divide-slate-100">
              {doctor.products.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 py-2 first:pt-1 last:pb-0">
                  <div className="min-w-0">
                    <p className={`truncate text-sm font-medium ${isRx ? 'text-blue-950' : 'text-slate-900'}`}>
                      {p.name}
                    </p>
                    {(p.brand_name || p.category) && (
                      <p className="truncate text-xs text-slate-500">
                        {[p.brand_name, p.category].filter(Boolean).join(' · ')}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleUnlinkProduct(p.id)}
                    aria-label={`Remove ${p.name}`}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Linked Hospital (read-only) */}
        <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 sm:order-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
              <Building2 className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span>Hospital</span>
            </div>
            {onOpenDirectory && primaryHospital && (
              <button
                type="button"
                onClick={() => onOpenDirectory('hospitals')}
                className="min-h-[32px] rounded-md px-2 text-xs font-medium text-slate-500 hover:bg-slate-50 hover:text-slate-800"
              >
                All
              </button>
            )}
          </div>

          {primaryHospital ? (
            <p className="mt-2 truncate text-sm font-semibold text-slate-900">
              {primaryHospital.name}
            </p>
          ) : (
            <p className="mt-2 text-sm text-slate-400">
              {doctor.clinic_name || 'Not linked'}
            </p>
          )}
        </div>

        {/* Linked Pharmacy (read-only) */}
        <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 sm:order-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
              <Store className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span>Pharmacy</span>
            </div>
            {onOpenDirectory && linkedPharmacy && (
              <button
                type="button"
                onClick={() => onOpenDirectory('pharmacies')}
                className="min-h-[32px] rounded-md px-2 text-xs font-medium text-slate-500 hover:bg-slate-50 hover:text-slate-800"
              >
                All
              </button>
            )}
          </div>

          {linkedPharmacy ? (
            <p className="mt-2 truncate text-sm font-semibold text-slate-900">
              {linkedPharmacy.name}
            </p>
          ) : (
            <p className="mt-2 text-sm text-slate-400">Not linked</p>
          )}
        </div>

        {/* Camp & Area (read-only) */}
        <div className="grid grid-cols-2 gap-3 sm:order-4">
          <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                <Flag className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                <span>Camp</span>
              </div>
              {onOpenDirectory && campNames.length > 0 && (
                <button
                  type="button"
                  onClick={() => onOpenDirectory('camps')}
                  className="min-h-[28px] rounded-md px-1.5 text-xs font-medium text-slate-500 hover:bg-slate-50 hover:text-slate-800"
                >
                  All
                </button>
              )}
            </div>
            {campNames.length > 0 ? (
              <p className="mt-2 text-sm font-semibold text-slate-900 leading-snug">
                {campNames.join(', ')}
              </p>
            ) : (
              <p className="mt-2 text-sm text-slate-400">Not linked</p>
            )}
          </div>

          <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
              <MapPin className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span>Area</span>
            </div>
            {areaName ? (
              <p className="mt-2 text-sm font-semibold text-slate-900 leading-snug">
                {areaName}
              </p>
            ) : (
              <p className="mt-2 text-sm text-slate-400">Not set</p>
            )}
          </div>
        </div>
      </section>

      {/* Notes (shown cleanly right after the snapshot when present) */}
      {parsedMeta.cleanNotes && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 md:p-5">
          <h2 className="text-xs font-semibold text-slate-500">Notes</h2>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
            {parsedMeta.cleanNotes}
          </p>
        </section>
      )}

      {/* Link Product Modal */}
      <Modal open={linkProductOpen} onClose={() => setLinkProductOpen(false)} title="Associate product" size="sm">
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
        title={`Remove ${doctor.name}?`}
        description="This archives the doctor profile while preserving historical visit records."
        confirmLabel="Remove doctor"
        isBusy={busy}
      />
    </div>
  );
};
