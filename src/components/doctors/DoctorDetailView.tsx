import React, { useState } from 'react';
import {
  ArrowLeft,
  CalendarPlus,
  Edit3,
  ExternalLink,
  MapPin,
  Phone,
  Plus,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import type { Camp, DoctorDetail, Hospital, Pharmacy, Product } from '../../types/crm';
import {
  formatDateTime,
  formatMapHref,
  formatPhoneHref,
  formatShortDate,
  getInitials,
  joinLocation,
} from '../../lib/utils/format';
import { Modal } from '../ui/Modal';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../ui/Toast';
import { composeDoctorMeta, parseDoctorMeta } from '../../lib/doctors/doctorMeta';

type DetailTab = 'overview' | 'products' | 'pharmacies' | 'hospitals' | 'camps' | 'visits' | 'notes';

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
  allCamps,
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
  const [tab, setTab] = useState<DetailTab>('overview');
  const [linkProductOpen, setLinkProductOpen] = useState(false);
  const [linkPharmacyOpen, setLinkPharmacyOpen] = useState(false);
  const [linkHospitalOpen, setLinkHospitalOpen] = useState(false);
  const [linkCampOpen, setLinkCampOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteText, setNoteText] = useState(parsedMeta.cleanNotes);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const phoneHref = formatPhoneHref(doctor.phone);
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
        product: 'Product associated',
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
    } catch (err) {
      showToast('Could not unlink', { variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveNote = async () => {
    if (!activeOrg) return;
    setBusy(true);
    try {
      await repository.updateDoctor(activeOrg.id, doctor.id, {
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
        notes: composeDoctorMeta({
          prescriberStatus: parsedMeta.prescriberStatus,
          callSchedule: parsedMeta.callSchedule,
          notes: noteText.trim() || null,
        }),
        is_active: doctor.is_active,
      });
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
  const availableCamps = allCamps.filter(
    (c) => !c.archived_at && !doctor.camps.some((lc) => lc.id === c.id)
  );

  const tabs: { id: DetailTab; label: string; count?: number }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'products', label: 'Products', count: doctor.products.length },
    { id: 'pharmacies', label: 'Pharmacies', count: doctor.pharmacies.length },
    { id: 'hospitals', label: 'Hospitals', count: doctor.hospitals.length },
    { id: 'camps', label: 'Camps', count: doctor.camps.length },
    { id: 'visits', label: 'Visit History', count: doctor.visits.length },
    { id: 'notes', label: 'Notes' },
  ];

  const locationSummary = joinLocation(doctor.area, doctor.city, doctor.district);

  return (
    <div className="space-y-5">
      {/* Back button */}
      <button
        type="button"
        onClick={onBack}
        className="inline-flex min-h-[38px] items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Doctors
      </button>

      {/* Profile Header Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 md:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-50 font-display text-base font-semibold text-blue-800">
              {getInitials(doctor.name)}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <h1 className="text-xl font-semibold text-slate-900">{doctor.name}</h1>
                {!doctor.is_active && (
                  <span className="text-xs font-medium text-rose-700">· Inactive</span>
                )}
              </div>
              <p className="mt-0.5 text-sm text-slate-600">
                {[doctor.specialty, doctor.qualification].filter(Boolean).join(' · ') || 'Specialty not set'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {[doctor.clinic_name, doctor.primary_hospital?.name, locationSummary]
                  .filter(Boolean)
                  .join(' · ') || 'Location not added'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onEdit}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Edit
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

        {/* Quick Actions Strip */}
        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={onRecordVisit}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap"
          >
            <CalendarPlus className="h-3.5 w-3.5" />
            Record Visit
          </button>
          {phoneHref && (
            <a
              href={phoneHref}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
            >
              <Phone className="h-3.5 w-3.5 text-emerald-700" />
              Call Doctor
            </a>
          )}
          {mapHref && (
            <a
              href={mapHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
            >
              <MapPin className="h-3.5 w-3.5 text-blue-700" />
              View Location
              <ExternalLink className="h-3 w-3 text-slate-400" />
            </a>
          )}
          <button
            type="button"
            onClick={() => setLinkProductOpen(true)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Product
          </button>
          <button
            type="button"
            onClick={() => setLinkPharmacyOpen(true)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Link Pharmacy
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
            Add Note
          </button>
        </div>
      </section>

      {/* Scrollable Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 pb-px" role="tablist">
        {tabs.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={`inline-flex min-h-[42px] shrink-0 items-center gap-1.5 border-b-2 px-3.5 text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'border-blue-700 text-blue-800'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
              {typeof t.count === 'number' && (
                <span className="tabular-nums text-xs text-slate-400">{t.count}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 md:p-6">
        {tab === 'overview' && (
          <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
            <div className="space-y-4">
              <h2 className="text-sm font-semibold text-slate-900">Contact &amp; Credentials</h2>
              <dl className="divide-y divide-slate-100 text-sm">
                {[
                  ['Prescriber Status', parsedMeta.prescriberStatus],
                  ['Call Schedule', parsedMeta.callSchedule],
                  ['Phone', doctor.phone],
                  ['Alternate Phone', doctor.alternate_phone],
                  ['Email', doctor.email],
                  ['Registration No.', doctor.registration_number],
                  ['Status', doctor.is_active ? 'Active' : 'Inactive'],
                ].map(([label, val]) => (
                  <div key={label} className="flex items-center justify-between gap-4 py-2.5">
                    <dt className="text-xs text-slate-500">{label}</dt>
                    <dd className="text-right font-medium text-slate-900 tabular-nums">{val || '—'}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="space-y-4">
              <h2 className="text-sm font-semibold text-slate-900">Practice &amp; Address</h2>
              <dl className="divide-y divide-slate-100 text-sm">
                {[
                  ['Clinic', doctor.clinic_name],
                  ['Primary Hospital', doctor.primary_hospital?.name],
                  ['Address', doctor.address],
                  ['Area / City', joinLocation(doctor.area, doctor.city)],
                  ['District / State / PIN', [doctor.district, doctor.state, doctor.pin_code].filter(Boolean).join(', ')],
                ].map(([label, val]) => (
                  <div key={label} className="flex items-start justify-between gap-4 py-2.5">
                    <dt className="shrink-0 text-xs text-slate-500">{label}</dt>
                    <dd className="text-right font-medium text-slate-900">{val || '—'}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="grid grid-cols-2 divide-slate-100 border-t border-slate-100 pt-4 sm:grid-cols-4 sm:divide-x md:col-span-2">
              {([
                { label: 'Products', count: doctor.products.length, targetTab: 'products' as DetailTab },
                { label: 'Pharmacies', count: doctor.pharmacies.length, targetTab: 'pharmacies' as DetailTab },
                { label: 'Hospitals', count: doctor.hospitals.length, targetTab: 'hospitals' as DetailTab },
                { label: 'Visits', count: doctor.visits.length, targetTab: 'visits' as DetailTab },
              ]).map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => setTab(item.targetTab)}
                  className="rounded-lg px-4 py-3 text-left transition-colors hover:bg-slate-50"
                >
                  <p className="text-xs text-slate-500">{item.label}</p>
                  <p className="mt-1 font-display text-xl font-semibold text-slate-900 tabular-nums">{item.count}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {tab === 'products' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-slate-900">Associated Products</h2>
              <button
                type="button"
                onClick={() => setLinkProductOpen(true)}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-blue-700 px-3 text-xs font-medium text-white hover:bg-blue-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Product
              </button>
            </div>
            {doctor.products.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">No products associated with this doctor yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {doctor.products.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900">{p.name}</p>
                      <p className="truncate text-xs text-slate-500">
                        {[p.brand_name, p.category].filter(Boolean).join(' · ') || 'Product'}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleUnlink('product', p.id)}
                      aria-label={`Remove ${p.name}`}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {tab === 'pharmacies' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">Linked Pharmacies</h2>
              <div className="flex items-center gap-2">
                {onOpenDirectory && (
                  <button
                    type="button"
                    onClick={() => onOpenDirectory('pharmacies')}
                    className="min-h-[38px] px-2 text-xs font-medium text-slate-600 hover:text-slate-900"
                  >
                    Manage all
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setLinkPharmacyOpen(true)}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-blue-700 px-3 text-xs font-medium text-white hover:bg-blue-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Link Pharmacy
                </button>
              </div>
            </div>
            {doctor.pharmacies.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">No pharmacies linked yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {doctor.pharmacies.map((ph) => (
                  <li key={ph.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900">{ph.name}</p>
                      <p className="truncate text-xs text-slate-500">
                        {[joinLocation(ph.area, ph.city), ph.phone].filter(Boolean).join(' · ') || 'No contact info'}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleUnlink('pharmacy', ph.id)}
                      aria-label={`Unlink ${ph.name}`}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {tab === 'hospitals' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">Affiliated Hospitals</h2>
              <div className="flex items-center gap-2">
                {onOpenDirectory && (
                  <button
                    type="button"
                    onClick={() => onOpenDirectory('hospitals')}
                    className="min-h-[38px] px-2 text-xs font-medium text-slate-600 hover:text-slate-900"
                  >
                    Manage all
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setLinkHospitalOpen(true)}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-blue-700 px-3 text-xs font-medium text-white hover:bg-blue-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Link Hospital
                </button>
              </div>
            </div>
            {doctor.hospitals.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">No hospitals linked yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {doctor.hospitals.map((h) => (
                  <li key={h.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900">
                        {h.name}
                        {h.id === doctor.primary_hospital_id && (
                          <span className="ml-2 text-xs font-normal text-blue-700">· Primary</span>
                        )}
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        {[joinLocation(h.area, h.city), h.phone].filter(Boolean).join(' · ') || 'No contact info'}
                      </p>
                    </div>
                    {h.id !== doctor.primary_hospital_id && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleUnlink('hospital', h.id)}
                        aria-label={`Unlink ${h.name}`}
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {tab === 'camps' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">Associated Camps</h2>
              <div className="flex items-center gap-2">
                {onOpenDirectory && (
                  <button
                    type="button"
                    onClick={() => onOpenDirectory('camps')}
                    className="min-h-[38px] px-2 text-xs font-medium text-slate-600 hover:text-slate-900"
                  >
                    Manage all
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setLinkCampOpen(true)}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-blue-700 px-3 text-xs font-medium text-white hover:bg-blue-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Link Camp
                </button>
              </div>
            </div>
            {doctor.camps.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">No camps associated with this doctor yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {doctor.camps.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900">{c.name}</p>
                      <p className="truncate text-xs text-slate-500">
                        {[c.camp_date ? formatShortDate(c.camp_date) : null, c.venue, c.status].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleUnlink('camp', c.id)}
                      aria-label={`Remove ${c.name}`}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {tab === 'visits' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-slate-900">Visit History</h2>
              <button
                type="button"
                onClick={onRecordVisit}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-blue-700 px-3 text-xs font-medium text-white hover:bg-blue-800"
              >
                <CalendarPlus className="h-3.5 w-3.5" />
                Record Visit
              </button>
            </div>
            {doctor.visits.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">No visits logged yet for this doctor.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {doctor.visits.map((v) => (
                  <li key={v.id} className="space-y-1.5 py-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="font-mono tabular-nums text-slate-700">{formatDateTime(v.visited_at)}</span>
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
                      <p className="text-xs text-slate-500">Discussed: {v.product_names.join(', ')}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {tab === 'notes' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-slate-900">Doctor Notes</h2>
              <button
                type="button"
                onClick={() => {
                  setNoteText(parsedMeta.cleanNotes);
                  setNoteOpen(true);
                }}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 hover:bg-slate-50"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit Note
              </button>
            </div>
            {parsedMeta.cleanNotes ? (
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{parsedMeta.cleanNotes}</p>
            ) : (
              <p className="py-8 text-center text-sm text-slate-500">No notes recorded yet.</p>
            )}
          </div>
        )}
      </section>

      {/* Link Product Modal */}
      <Modal open={linkProductOpen} onClose={() => setLinkProductOpen(false)} title="Associate product" size="sm">
        {availableProducts.length === 0 ? (
          <p className="py-4 text-center text-sm text-slate-500">All active products are already linked.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {availableProducts.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    void handleLink('product', p.id);
                    setLinkProductOpen(false);
                  }}
                  className="flex w-full items-center justify-between py-3 text-left hover:bg-slate-50"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-900">{p.name}</p>
                    <p className="text-xs text-slate-500">{[p.brand_name, p.category].filter(Boolean).join(' · ')}</p>
                  </div>
                  <Plus className="h-4 w-4 text-blue-700" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Modal>

      {/* Link Pharmacy Modal */}
      <Modal open={linkPharmacyOpen} onClose={() => setLinkPharmacyOpen(false)} title="Link pharmacy" size="sm">
        {availablePharmacies.length === 0 ? (
          <p className="py-4 text-center text-sm text-slate-500">All pharmacies are already linked.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {availablePharmacies.map((ph) => (
              <li key={ph.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    void handleLink('pharmacy', ph.id);
                    setLinkPharmacyOpen(false);
                  }}
                  className="flex w-full items-center justify-between py-3 text-left hover:bg-slate-50"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-900">{ph.name}</p>
                    <p className="text-xs text-slate-500">{joinLocation(ph.area, ph.city)}</p>
                  </div>
                  <Plus className="h-4 w-4 text-blue-700" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Modal>

      {/* Link Hospital Modal */}
      <Modal open={linkHospitalOpen} onClose={() => setLinkHospitalOpen(false)} title="Link hospital" size="sm">
        {availableHospitals.length === 0 ? (
          <p className="py-4 text-center text-sm text-slate-500">All hospitals are already linked.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {availableHospitals.map((h) => (
              <li key={h.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    void handleLink('hospital', h.id);
                    setLinkHospitalOpen(false);
                  }}
                  className="flex w-full items-center justify-between py-3 text-left hover:bg-slate-50"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-900">{h.name}</p>
                    <p className="text-xs text-slate-500">{joinLocation(h.area, h.city)}</p>
                  </div>
                  <Plus className="h-4 w-4 text-blue-700" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Modal>

      {/* Link Camp Modal */}
      <Modal open={linkCampOpen} onClose={() => setLinkCampOpen(false)} title="Associate camp" size="sm">
        {availableCamps.length === 0 ? (
          <p className="py-4 text-center text-sm text-slate-500">All camps are already associated.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {availableCamps.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    void handleLink('camp', c.id);
                    setLinkCampOpen(false);
                  }}
                  className="flex w-full items-center justify-between py-3 text-left hover:bg-slate-50"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-900">{c.name}</p>
                    <p className="text-xs text-slate-500">
                      {[c.camp_date ? formatShortDate(c.camp_date) : null, c.venue].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <Plus className="h-4 w-4 text-blue-700" />
                </button>
              </li>
            ))}
          </ul>
        )}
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
