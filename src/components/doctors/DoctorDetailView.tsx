import React, { useState } from 'react';
import {
  ArrowLeft,
  Building2,
  CalendarPlus,
  ChevronDown,
  Clock,
  Edit3,
  ExternalLink,
  MapPin,
  Pill,
  Plus,
  StickyNote,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import type { Camp, DoctorDetail, Hospital, Pharmacy, Product } from '../../types/crm';
import {
  formatDateTime,
  formatMapHref,
  formatShortDate,
} from '../../lib/utils/format';
import { Modal } from '../ui/Modal';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../ui/Toast';
import { composeDoctorMeta, parseDoctorMeta } from '../../lib/doctors/doctorMeta';
import { extractExternalId } from '../../lib/import/sheetMeta';
import { SearchableLinkList } from './SearchableLinkList';

interface DoctorDetailViewProps {
  doctor: DoctorDetail;
  allProducts: Product[];
  allPharmacies: Pharmacy[];
  allHospitals: Hospital[];
  allCamps: Camp[];
  onBack: () => void;
  onEdit: () => void;
  onRecordVisit: () => void;
  onDeleted: () => void;
  onRefresh: () => void;
  onOpenDirectory?: (section: 'pharmacies' | 'hospitals' | 'camps') => void;
}

export const DoctorDetailView: React.FC<DoctorDetailViewProps> = ({
  doctor,
  allProducts,
  allPharmacies,
  allHospitals,
  onBack,
  onEdit,
  onRecordVisit,
  onDeleted,
  onRefresh,
  onOpenDirectory,
}) => {
  const { repository, activeOrg } = useAuth();
  const { showToast } = useToast();

  const parsedMeta = parseDoctorMeta(doctor.notes);
  const isRx = parsedMeta.prescriberStatus.toLowerCase() === 'rx';

  const [linkProductOpen, setLinkProductOpen] = useState(false);
  const [linkPharmacyOpen, setLinkPharmacyOpen] = useState(false);
  const [linkHospitalOpen, setLinkHospitalOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteText, setNoteText] = useState(parsedMeta.cleanNotes);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [secondaryOpen, setSecondaryOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const mapHref = formatMapHref({
    clinic_name: doctor.clinic_name,
    address: doctor.address,
    area: doctor.area,
    city: doctor.city,
    district: doctor.district,
    state: doctor.state,
    pin_code: doctor.pin_code,
  });

  const handleLink = async (type: 'product' | 'pharmacy' | 'hospital' | 'camp', entityId: string) => {
    if (!activeOrg) return;
    setBusy(true);
    try {
      await repository.linkDoctorEntities(activeOrg.id, doctor.id, type, entityId);
      const labelMap = {
        product: 'Product added',
        pharmacy: 'Pharmacy linked',
        hospital: 'Hospital linked',
        camp: 'Camp associated',
      };
      showToast(labelMap[type]);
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

  const handleUnlink = async (type: 'product' | 'pharmacy' | 'hospital' | 'camp', entityId: string) => {
    if (!activeOrg) return;
    setBusy(true);
    try {
      await repository.unlinkDoctorEntities(activeOrg.id, doctor.id, type, entityId);
      showToast('Link removed');
      onRefresh();
    } catch {
      showToast('Could not unlink', { variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const buildDoctorPayload = (overrides: Record<string, unknown> = {}) => ({
    name: doctor.name,
    specialty: doctor.specialty,
    qualification: doctor.qualification,
    registration_number: doctor.registration_number,
    phone: doctor.phone,
    alternate_phone: doctor.alternate_phone,
    email: doctor.email,
    clinic_name: doctor.clinic_name,
    primary_hospital_id: doctor.primary_hospital_id,
    address: doctor.address,
    area: doctor.area,
    city: doctor.city,
    district: doctor.district,
    state: doctor.state,
    pin_code: doctor.pin_code,
    notes: doctor.notes,
    is_active: doctor.is_active,
    ...overrides,
  });

  const handleSetSinglePharmacy = async (pharmacyId: string | null) => {
    if (!activeOrg) return;
    setBusy(true);
    try {
      await repository.updateDoctor(
        activeOrg.id,
        doctor.id,
        buildDoctorPayload({ pharmacy_ids: pharmacyId ? [pharmacyId] : [] })
      );
      showToast(
        pharmacyId
          ? doctor.pharmacies.length > 0
            ? 'Pharmacy updated'
            : 'Pharmacy linked'
          : 'Pharmacy unlinked'
      );
      onRefresh();
    } catch (err) {
      showToast('Could not update pharmacy', {
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSetSingleHospital = async (hospitalId: string | null) => {
    if (!activeOrg) return;
    setBusy(true);
    try {
      await repository.updateDoctor(
        activeOrg.id,
        doctor.id,
        buildDoctorPayload({
          primary_hospital_id: hospitalId,
          hospital_ids: hospitalId ? [hospitalId] : [],
        })
      );
      showToast(
        hospitalId
          ? doctor.hospitals.length > 0
            ? 'Hospital updated'
            : 'Hospital linked'
          : 'Hospital unlinked'
      );
      onRefresh();
    } catch (err) {
      showToast('Could not update hospital', {
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveNote = async () => {
    if (!activeOrg) return;
    setBusy(true);
    try {
      await repository.updateDoctor(
        activeOrg.id,
        doctor.id,
        buildDoctorPayload({
          notes: composeDoctorMeta({
            prescriberStatus: parsedMeta.prescriberStatus,
            callSchedule: parsedMeta.callSchedule,
            notes: noteText.trim() || null,
          }),
        })
      );
      showToast('Notes updated');
      setNoteOpen(false);
      onRefresh();
    } catch {
      showToast('Could not update notes', { variant: 'error' });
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
  const availablePharmacies = allPharmacies.filter(
    (p) => !p.archived_at && !doctor.pharmacies.some((lp) => lp.id === p.id)
  );
  const availableHospitals = allHospitals.filter(
    (h) => !h.archived_at && !doctor.hospitals.some((lh) => lh.id === h.id)
  );

  const primaryHospital = doctor.hospitals[0] ?? doctor.primary_hospital ?? null;
  const linkedPharmacy = doctor.pharmacies[0] ?? null;

  const secondaryRows: [string, string][] = [
    ['Phone', doctor.phone ?? ''],
    ['Alternate Phone', doctor.alternate_phone ?? ''],
    ['Email', doctor.email ?? ''],
    ['Registration No.', doctor.registration_number ?? ''],
    ['Clinic', doctor.clinic_name ?? ''],
    ['Address', doctor.address ?? ''],
    ['District / State / PIN', [doctor.district, doctor.state, doctor.pin_code].filter(Boolean).join(', ')],
  ].filter((row): row is [string, string] => Boolean(row[1].trim()));

  return (
    <div className="space-y-4">
      {/* Back Navigation */}
      <button
        type="button"
        onClick={onBack}
        className="inline-flex min-h-[38px] items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Doctors
      </button>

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

        {/* Fast primary actions */}
        <div
          className={`mt-4 flex flex-wrap items-center gap-2 border-t pt-4 ${
            isRx ? 'border-blue-200/80' : 'border-slate-100'
          }`}
        >
          <button
            type="button"
            onClick={onRecordVisit}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap"
          >
            <CalendarPlus className="h-3.5 w-3.5" />
            Record Visit
          </button>
          <button
            type="button"
            onClick={() => {
              setNoteText(parsedMeta.cleanNotes);
              setNoteOpen(true);
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
          >
            <StickyNote className="h-3.5 w-3.5" />
            {parsedMeta.cleanNotes ? 'Edit Note' : 'Add Note'}
          </button>
          {mapHref && doctor.address && (
            <a
              href={mapHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
            >
              <MapPin className="h-3.5 w-3.5 text-blue-700" />
              Location
              <ExternalLink className="h-3 w-3 text-slate-400" />
            </a>
          )}
        </div>
      </section>

      {/* Critical Snapshot Grid — Prescribing Products, Hospital, and Pharmacy up front */}
      <section aria-label="Doctor snapshot" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {/* Prescribing Products */}
        <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 sm:order-2 sm:row-span-2">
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
                    onClick={() => void handleUnlink('product', p.id)}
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

        {/* Linked Hospital (one per doctor) */}
        <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 sm:order-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
              <Building2 className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span>Hospital</span>
            </div>
            <div className="flex items-center gap-1">
              {onOpenDirectory && primaryHospital && (
                <button
                  type="button"
                  onClick={() => onOpenDirectory('hospitals')}
                  className="min-h-[32px] rounded-md px-2 text-xs font-medium text-slate-500 hover:bg-slate-50 hover:text-slate-800"
                >
                  All
                </button>
              )}
              <button
                type="button"
                onClick={() => setLinkHospitalOpen(true)}
                className="min-h-[32px] rounded-md px-2 text-xs font-medium text-blue-700 hover:bg-blue-50"
              >
                {primaryHospital ? 'Change' : 'Link'}
              </button>
            </div>
          </div>

          {primaryHospital ? (
            <div className="mt-2 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">
                  {primaryHospital.name}
                </p>
              </div>
              {doctor.hospitals.length > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSetSingleHospital(null)}
                  aria-label={`Unlink ${primaryHospital.name}`}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ) : (
            <p className="mt-2 text-sm text-slate-400">
              {doctor.clinic_name || 'Not linked'}
            </p>
          )}
        </div>

        {/* Linked Pharmacy (one per doctor) */}
        <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 sm:order-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
              <Store className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span>Pharmacy</span>
            </div>
            <div className="flex items-center gap-1">
              {onOpenDirectory && linkedPharmacy && (
                <button
                  type="button"
                  onClick={() => onOpenDirectory('pharmacies')}
                  className="min-h-[32px] rounded-md px-2 text-xs font-medium text-slate-500 hover:bg-slate-50 hover:text-slate-800"
                >
                  All
                </button>
              )}
              <button
                type="button"
                onClick={() => setLinkPharmacyOpen(true)}
                className="min-h-[32px] rounded-md px-2 text-xs font-medium text-blue-700 hover:bg-blue-50"
              >
                {linkedPharmacy ? 'Change' : 'Link'}
              </button>
            </div>
          </div>

          {linkedPharmacy ? (
            <div className="mt-2 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">
                  {linkedPharmacy.name}
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleUnlink('pharmacy', linkedPharmacy.id)}
                aria-label={`Unlink ${linkedPharmacy.name}`}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <p className="mt-2 text-sm text-slate-400">Not linked</p>
          )}
        </div>
      </section>

      {/* Notes (shown cleanly right after the snapshot when present) */}
      {parsedMeta.cleanNotes && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 md:p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-slate-500">Notes</h2>
            <button
              type="button"
              onClick={() => {
                setNoteText(parsedMeta.cleanNotes);
                setNoteOpen(true);
              }}
              className="min-h-[32px] rounded-md px-2 text-xs font-medium text-blue-700 hover:bg-blue-50"
            >
              Edit
            </button>
          </div>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
            {parsedMeta.cleanNotes}
          </p>
        </section>
      )}

      {/* Visit History */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 md:p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900">
            Visit History
            {doctor.visits.length > 0 && (
              <span className="ml-1.5 tabular-nums text-xs font-normal text-slate-400">
                ({doctor.visits.length})
              </span>
            )}
          </h2>
          <button
            type="button"
            onClick={onRecordVisit}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 hover:bg-slate-50"
          >
            <CalendarPlus className="h-3.5 w-3.5" />
            Record Visit
          </button>
        </div>

        {doctor.visits.length === 0 ? (
          <p className="mt-3 text-sm text-slate-400">No visits logged yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {doctor.visits.map((v) => (
              <li key={v.id} className="space-y-1 py-3 first:pt-1 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="font-mono tabular-nums text-slate-700">
                    {formatDateTime(v.visited_at)}
                  </span>
                  {v.follow_up_date && (
                    <span
                      className={
                        v.follow_up_status === 'completed'
                          ? 'text-emerald-700'
                          : v.follow_up_status === 'missed'
                            ? 'text-rose-700'
                            : 'text-amber-700'
                      }
                    >
                      Follow-up {formatShortDate(v.follow_up_date)} · {v.follow_up_status}
                    </span>
                  )}
                </div>
                <p className="text-sm leading-relaxed text-slate-800">{v.notes}</p>
                {v.product_names && v.product_names.length > 0 && (
                  <p className="text-xs text-slate-500">
                    Discussed: {v.product_names.join(', ')}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Secondary Details — tucked cleanly at the bottom */}
      {secondaryRows.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white">
          <button
            type="button"
            onClick={() => setSecondaryOpen((prev) => !prev)}
            aria-expanded={secondaryOpen}
            className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left text-sm font-semibold text-slate-800 hover:bg-slate-50/70 md:px-5 rounded-2xl"
          >
            <span>More Details</span>
            <ChevronDown
              className={`h-4 w-4 text-slate-400 transition-transform ${
                secondaryOpen ? 'rotate-180' : ''
              }`}
            />
          </button>
          {secondaryOpen && (
            <dl className="divide-y divide-slate-100 border-t border-slate-100 px-4 pb-2 md:px-5 text-sm">
              {secondaryRows.map(([label, val]) => (
                <div key={label} className="flex items-start justify-between gap-4 py-2.5">
                  <dt className="shrink-0 text-xs text-slate-500">{label}</dt>
                  <dd className="text-right font-medium text-slate-900">{val}</dd>
                </div>
              ))}
            </dl>
          )}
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
            void handleLink('product', id);
            setLinkProductOpen(false);
          }}
        />
      </Modal>

      {/* Link Pharmacy Modal */}
      <Modal
        open={linkPharmacyOpen}
        onClose={() => setLinkPharmacyOpen(false)}
        title={doctor.pharmacies.length > 0 ? 'Change pharmacy' : 'Link pharmacy'}
        size="sm"
      >
        <SearchableLinkList
          items={availablePharmacies.map((ph) => {
            const extId = extractExternalId(ph.notes, 'pharmacy');
            return {
              id: ph.id,
              label: ph.name,
              sublabel: extId || undefined,
              searchText: [extId, ph.phone, ph.notes].filter(Boolean).join(' '),
            };
          })}
          nounSingular="pharmacy"
          nounPlural="pharmacies"
          placeholder="Search pharmacies by name or ID..."
          emptyAllLinkedText="No other pharmacies available."
          busy={busy}
          onSelect={(id) => {
            void handleSetSinglePharmacy(id);
            setLinkPharmacyOpen(false);
          }}
        />
      </Modal>

      {/* Link Hospital Modal */}
      <Modal
        open={linkHospitalOpen}
        onClose={() => setLinkHospitalOpen(false)}
        title={doctor.hospitals.length > 0 ? 'Change hospital' : 'Link hospital'}
        size="sm"
      >
        <SearchableLinkList
          items={availableHospitals.map((h) => ({
            id: h.id,
            label: h.name,
            searchText: [h.phone, h.notes].filter(Boolean).join(' '),
          }))}
          nounSingular="hospital"
          nounPlural="hospitals"
          placeholder="Search hospitals by name..."
          emptyAllLinkedText="No other hospitals available."
          busy={busy}
          onSelect={(id) => {
            void handleSetSingleHospital(id);
            setLinkHospitalOpen(false);
          }}
        />
      </Modal>

      {/* Edit Note Modal */}
      <Modal
        open={noteOpen}
        onClose={() => setNoteOpen(false)}
        title="Doctor notes"
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setNoteOpen(false)}
              className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSaveNote()}
              className="min-h-[40px] rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
            >
              Save note
            </button>
          </>
        }
      >
        <textarea
          rows={5}
          value={noteText}
          onChange={(e) => setNoteText(e.target.value)}
          placeholder="Add visiting preferences, follow-up cues, or prescription notes..."
          className="w-full rounded-lg border border-slate-200 p-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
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
