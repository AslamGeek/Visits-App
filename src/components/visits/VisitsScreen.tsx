import React, { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronLeft, ChevronRight, Plus, Search, Trash2, X } from 'lucide-react';
import type { Doctor, VisitItem } from '../../types/crm';
import { useAuth } from '../../context/AuthContext';
import { useDebounce } from '../../hooks/useOnlineStatus';
import { useToast } from '../ui/Toast';
import { FloatingInput } from '../ui/FloatingField';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { VisitFormModal } from './VisitFormModal';
import { PRESET_CAMP_NAMES } from '../../lib/data/previewRepository';
import {
  DEFAULT_WORK_PLACE,
  formatReportDisplayDate,
  shiftDateKey,
  toLocalDateKey,
} from '../../lib/reports/dailyReport';
import { formatDateTime, formatShortDate } from '../../lib/utils/format';

type SlimDoctor = Pick<
  Doctor,
  'id' | 'name' | 'specialty' | 'city' | 'area' | 'phone' | 'registration_number' | 'clinic_name' | 'is_active' | 'notes'
>;

const CAMP_NOTE_PREFIX = 'Camp: ';
const CAMP_NOTE_SEP = ' — ';

function formatCampNote(camp: string, extra?: string): string {
  const cleanExtra = (extra ?? '').trim();
  return cleanExtra ? `${CAMP_NOTE_PREFIX}${camp}${CAMP_NOTE_SEP}${cleanExtra}` : `${CAMP_NOTE_PREFIX}${camp}`;
}

function parseCampNote(notes: string): { camp: string | null; detail: string } {
  const trimmed = (notes ?? '').trim();
  if (!trimmed.startsWith(CAMP_NOTE_PREFIX)) {
    return { camp: null, detail: trimmed };
  }
  const rest = trimmed.slice(CAMP_NOTE_PREFIX.length);
  const sepIndex = rest.indexOf(CAMP_NOTE_SEP);
  if (sepIndex !== -1) {
    return {
      camp: rest.slice(0, sepIndex).trim() || null,
      detail: rest.slice(sepIndex + CAMP_NOTE_SEP.length).trim(),
    };
  }
  return { camp: rest.trim() || null, detail: '' };
}

function buildBundleVisitedAt(dateKey: string): string {
  const now = new Date();
  if (dateKey === toLocalDateKey(now)) {
    return now.toISOString();
  }
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return now.toISOString();
  return new Date(y, m - 1, d, 10, 0, 0).toISOString();
}

interface HistoryGroup {
  key: string;
  isBundle: boolean;
  dateKey: string;
  camp: string | null;
  visits: VisitItem[];
}

export const VisitsScreen: React.FC<{ onOpenDoctor: (doctorId: string) => void }> = ({
  onOpenDoctor,
}) => {
  const { repository, activeOrg } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const orgId = activeOrg?.id ?? '';

  const todayKey = useMemo(() => toLocalDateKey(new Date()), []);

  // Bundle builder state
  const [bundleDate, setBundleDate] = useState(todayKey);
  const [bundleCamp, setBundleCamp] = useState<string>(DEFAULT_WORK_PLACE);
  const [doctorSearch, setDoctorSearch] = useState('');
  const doctorSearchRef = useRef<HTMLInputElement>(null);
  const [selectedDoctorIds, setSelectedDoctorIds] = useState<string[]>([]);
  const [bundleNotes, setBundleNotes] = useState('');
  const [savingBundle, setSavingBundle] = useState(false);

  // History filter state
  const [search, setSearch] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const debounced = useDebounce(search, 250);
  const [followUpFilter, setFollowUpFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [deleting, setDeleting] = useState<VisitItem | null>(null);
  const [busy, setBusy] = useState(false);

  const visitsQuery = useQuery({
    queryKey: ['visits', orgId, debounced, followUpFilter],
    queryFn: () => repository.listVisits(orgId, { search: debounced, followUpStatus: followUpFilter }),
    enabled: Boolean(orgId),
  });

  const allVisitsQuery = useQuery({
    queryKey: ['visits', orgId, '', 'all'],
    queryFn: () => repository.listVisits(orgId, { search: '', followUpStatus: 'all' }),
    enabled: Boolean(orgId),
  });

  const doctorsQuery = useQuery({
    queryKey: ['doctors-slim', orgId],
    queryFn: () => repository.listAllDoctorsSlim(orgId),
    enabled: Boolean(orgId),
  });

  const productsQuery = useQuery({
    queryKey: ['products', orgId],
    queryFn: () => repository.listProducts(orgId, undefined, false),
    enabled: Boolean(orgId),
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['visits', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['doctor-detail', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['doctors-directory', orgId] });
  };

  const selectedSet = useMemo(() => new Set(selectedDoctorIds), [selectedDoctorIds]);

  const loggedTodayCampDoctorIds = useMemo(() => {
    const set = new Set<string>();
    const targetCamp = bundleCamp.trim().toLowerCase();
    for (const v of allVisitsQuery.data ?? []) {
      if (toLocalDateKey(v.visited_at) !== bundleDate) continue;
      const { camp } = parseCampNote(v.notes);
      if (camp && camp.trim().toLowerCase() === targetCamp) {
        set.add(v.doctor_id);
      }
    }
    return set;
  }, [allVisitsQuery.data, bundleDate, bundleCamp]);

  const filteredDoctors = useMemo(() => {
    const docs: SlimDoctor[] = (doctorsQuery.data ?? []).filter((d) => d.is_active !== false);
    const q = doctorSearch.trim().toLowerCase();
    const matched = q
      ? docs.filter((d) => {
          const hay = [d.name, d.specialty, d.area, d.clinic_name, d.city, d.phone]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          return hay.includes(q);
        })
      : docs;

    return [...matched].sort((a, b) => {
      const aSel = selectedSet.has(a.id) ? 0 : 1;
      const bSel = selectedSet.has(b.id) ? 0 : 1;
      if (aSel !== bSel) return aSel - bSel;
      return a.name.localeCompare(b.name);
    });
  }, [doctorsQuery.data, doctorSearch, selectedSet]);

  const toggleDoctor = (doctorId: string) => {
    setSelectedDoctorIds((prev) =>
      prev.includes(doctorId) ? prev.filter((id) => id !== doctorId) : [...prev, doctorId]
    );
  };

  const handleSaveBundle = async () => {
    if (!orgId || selectedDoctorIds.length === 0 || savingBundle) return;
    setSavingBundle(true);
    const visitedAt = buildBundleVisitedAt(bundleDate);
    const noteText = formatCampNote(bundleCamp, bundleNotes);
    try {
      const results = await Promise.allSettled(
        selectedDoctorIds.map((doctorId) =>
          repository.createVisit(orgId, {
            doctor_id: doctorId,
            visited_at: visitedAt,
            notes: noteText,
            follow_up_date: null,
            follow_up_status: 'none',
            product_ids: [],
          })
        )
      );
      const savedCount = results.filter((r) => r.status === 'fulfilled').length;
      const failedCount = results.length - savedCount;
      if (savedCount > 0) {
        const failedIds = selectedDoctorIds.filter((_, idx) => results[idx].status === 'rejected');
        setSelectedDoctorIds(failedIds);
        if (failedCount === 0) {
          setDoctorSearch('');
          setBundleNotes('');
        }
        refresh();
        showToast(
          failedCount === 0
            ? `Saved DCR bundle (${savedCount} ${savedCount === 1 ? 'doctor' : 'doctors'})`
            : `Saved ${savedCount} of ${results.length} doctors`,
          {
            description: `${bundleCamp} · ${formatReportDisplayDate(bundleDate)}`,
            variant: failedCount > 0 ? 'error' : 'success',
          }
        );
      } else {
        showToast('Could not save DCR bundle', {
          description: 'Please try again.',
          variant: 'error',
        });
      }
    } finally {
      setSavingBundle(false);
    }
  };

  const markCompleted = async (visit: VisitItem) => {
    try {
      await repository.updateVisitFollowUp(orgId, visit.id, 'completed');
      showToast('Follow-up marked completed');
      refresh();
    } catch {
      showToast('Could not update follow-up', { variant: 'error' });
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await repository.deleteVisit(orgId, deleting.id);
      showToast('Visit deleted');
      setDeleting(null);
      refresh();
    } catch {
      showToast('Could not delete visit', { variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const historyGroups = useMemo<HistoryGroup[]>(() => {
    const items = visitsQuery.data ?? [];
    const groups: HistoryGroup[] = [];
    const bundleIndex = new Map<string, HistoryGroup>();

    for (const v of items) {
      const dateKey = toLocalDateKey(v.visited_at);
      const { camp } = parseCampNote(v.notes);
      if (camp) {
        const key = `${dateKey}::${camp.toLowerCase()}`;
        const existing = bundleIndex.get(key);
        if (existing) {
          existing.visits.push(v);
        } else {
          const group: HistoryGroup = { key, isBundle: true, dateKey, camp, visits: [v] };
          bundleIndex.set(key, group);
          groups.push(group);
        }
      } else {
        groups.push({ key: v.id, isBundle: false, dateKey, camp: null, visits: [v] });
      }
    }

    return groups;
  }, [visitsQuery.data]);

  const campOptions = useMemo(() => [...PRESET_CAMP_NAMES], []);
  const items = visitsQuery.data ?? [];

  return (
    <div className="space-y-4 md:space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 md:text-2xl">DCR</h1>
          <p className="mt-0.5 hidden text-xs text-slate-500 sm:block">
            Pick a date and camp, select doctors, and save your bundle.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:text-sm whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          Single Visit
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* DCR Camp Bundle Builder */}
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 lg:col-span-5 lg:self-start">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">New Camp Bundle</h2>
            <span className="text-xs text-slate-500 tabular-nums">{formatReportDisplayDate(bundleDate)}</span>
          </div>

          {/* Date Picker */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setBundleDate((d) => shiftDateKey(d, -1))}
              aria-label="Previous day"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <input
              type="date"
              aria-label="Select DCR date"
              value={bundleDate}
              onChange={(e) => {
                if (e.target.value) setBundleDate(e.target.value);
              }}
              className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
            />
            <button
              type="button"
              onClick={() => setBundleDate((d) => shiftDateKey(d, 1))}
              aria-label="Next day"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            {bundleDate !== todayKey && (
              <button
                type="button"
                onClick={() => setBundleDate(todayKey)}
                className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-blue-700 hover:bg-blue-50 whitespace-nowrap"
              >
                Today
              </button>
            )}
          </div>

          {/* Camp Picker */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-700">Camp</span>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Select camp">
              {campOptions.map((camp) => {
                const active = bundleCamp === camp;
                return (
                  <button
                    key={camp}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setBundleCamp(camp)}
                    className={`inline-flex min-h-[38px] items-center rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors sm:text-sm ${
                      active
                        ? 'border-blue-700 bg-blue-50 text-blue-800'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {camp}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Doctor Search & Multi-select */}
          <div className="space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-medium text-slate-700">Doctors</span>
              <div className="flex items-center gap-2.5 text-xs">
                <span className="font-medium text-slate-600 tabular-nums">
                  {selectedDoctorIds.length} selected
                </span>
                {selectedDoctorIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedDoctorIds([])}
                    className="font-medium text-slate-500 hover:text-rose-600"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                ref={doctorSearchRef}
                type="search"
                value={doctorSearch}
                onChange={(e) => setDoctorSearch(e.target.value)}
                placeholder="Search doctors by name, specialty, or area..."
                className="h-11 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
              {doctorSearch && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setDoctorSearch('');
                    doctorSearchRef.current?.focus();
                  }}
                  aria-label="Clear doctor search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
              {doctorsQuery.isLoading ? (
                <div className="space-y-2 p-3">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="h-10 animate-pulse rounded-lg bg-slate-100" />
                  ))}
                </div>
              ) : filteredDoctors.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-slate-500">
                  {doctorSearch.trim() ? 'No matching doctors found.' : 'No active doctors available.'}
                </div>
              ) : (
                filteredDoctors.map((doc) => {
                  const checked = selectedSet.has(doc.id);
                  const alreadyLogged = loggedTodayCampDoctorIds.has(doc.id);
                  const meta = [doc.specialty, doc.area || doc.clinic_name || doc.city]
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      role="checkbox"
                      aria-checked={checked}
                      onClick={() => toggleDoctor(doc.id)}
                      className={`flex min-h-[48px] w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors ${
                        checked ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                          checked
                            ? 'border-blue-700 bg-blue-700 text-white'
                            : 'border-slate-300 bg-white text-transparent'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium text-slate-900">{doc.name}</span>
                          {alreadyLogged && (
                            <span className="shrink-0 text-[11px] font-medium text-emerald-700">
                              Logged
                            </span>
                          )}
                        </div>
                        {meta && <p className="truncate text-xs text-slate-500">{meta}</p>}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <FloatingInput
            id="dcr-bundle-notes"
            label="Notes (optional)"
            value={bundleNotes}
            onChange={(e) => setBundleNotes(e.target.value)}
          />

          <button
            type="button"
            disabled={selectedDoctorIds.length === 0 || savingBundle}
            onClick={() => void handleSaveBundle()}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {savingBundle
              ? 'Saving bundle...'
              : selectedDoctorIds.length === 0
                ? 'Select doctors to save'
                : `Save Bundle (${selectedDoctorIds.length})`}
          </button>
        </section>

        {/* Logged DCR History */}
        <div className="space-y-3 lg:col-span-7">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                ref={searchInputRef}
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search camp, doctor name, notes, or products..."
                className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
              {search && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setSearch('');
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <select
              aria-label="Filter by follow-up status"
              value={followUpFilter}
              onChange={(e) => setFollowUpFilter(e.target.value)}
              className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
            >
              <option value="all">All visits</option>
              <option value="pending">Pending follow-ups</option>
              <option value="completed">Completed follow-ups</option>
              <option value="missed">Missed follow-ups</option>
            </select>
          </div>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            {visitsQuery.isLoading ? (
              <div className="space-y-3 p-5">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-20 animate-pulse rounded-lg bg-slate-100" />
                ))}
              </div>
            ) : items.length === 0 ? (
              <div className="px-6 py-14 text-center">
                <p className="text-sm font-semibold text-slate-900">No DCR entries yet</p>
                <p className="mt-1 text-xs text-slate-500">
                  Select a date, camp, and doctors to save your first bundle.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {historyGroups.map((group) => {
                  if (group.isBundle && group.camp) {
                    return (
                      <li key={group.key} className="p-4 md:px-5">
                        <div className="mb-2.5 flex items-baseline justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-900">{group.camp}</p>
                            <p className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
                              {formatReportDisplayDate(group.dateKey)}
                            </p>
                          </div>
                          <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 tabular-nums whitespace-nowrap">
                            {group.visits.length} {group.visits.length === 1 ? 'doctor' : 'doctors'}
                          </span>
                        </div>
                        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100 bg-slate-50/50">
                          {group.visits.map((v) => {
                            const { detail } = parseCampNote(v.notes);
                            return (
                              <li key={v.id} className="flex items-center justify-between gap-2 px-3 py-2">
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-baseline gap-x-2">
                                    <button
                                      type="button"
                                      onClick={() => onOpenDoctor(v.doctor_id)}
                                      className="truncate text-sm font-medium text-slate-900 hover:text-blue-700"
                                    >
                                      {v.doctor_name}
                                    </button>
                                    {v.doctor_specialty && (
                                      <span className="text-xs text-slate-500">{v.doctor_specialty}</span>
                                    )}
                                  </div>
                                  {detail && <p className="mt-0.5 text-xs text-slate-600">{detail}</p>}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setDeleting(v)}
                                  aria-label={`Delete visit for ${v.doctor_name}`}
                                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </li>
                    );
                  }

                  const v = group.visits[0];
                  return (
                    <li key={v.id} className="px-4 py-4 md:px-5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <button
                              type="button"
                              onClick={() => onOpenDoctor(v.doctor_id)}
                              className="text-sm font-semibold text-slate-900 hover:text-blue-700"
                            >
                              {v.doctor_name}
                            </button>
                            {v.doctor_specialty && (
                              <span className="text-xs text-slate-500">{v.doctor_specialty}</span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                            <span className="font-mono tabular-nums">{formatDateTime(v.visited_at)}</span>
                            {v.follow_up_date && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span
                                  className={
                                    v.follow_up_status === 'completed'
                                      ? 'font-medium text-emerald-700'
                                      : v.follow_up_status === 'missed'
                                        ? 'font-medium text-rose-700'
                                        : 'font-medium text-amber-700'
                                  }
                                >
                                  Follow-up {formatShortDate(v.follow_up_date)} ({v.follow_up_status})
                                </span>
                              </>
                            )}
                          </div>
                          {v.product_names && v.product_names.length > 0 && (
                            <p className="text-xs font-medium text-slate-800">
                              {v.product_names.join(', ')}
                            </p>
                          )}
                          {v.notes && <p className="pt-0.5 text-sm leading-relaxed text-slate-600">{v.notes}</p>}
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          {v.follow_up_status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => void markCompleted(v)}
                              title="Mark follow-up completed"
                              aria-label={`Complete follow-up for ${v.doctor_name}`}
                              className="flex h-9 w-9 items-center justify-center rounded-lg text-emerald-700 hover:bg-emerald-50"
                            >
                              <Check className="h-4 w-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDeleting(v)}
                            aria-label="Delete visit"
                            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>

      <VisitFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        doctors={doctorsQuery.data ?? []}
        products={productsQuery.data ?? []}
        onSaved={refresh}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => void handleDelete()}
        title="Delete this visit entry?"
        description="This permanently removes the visit note from DCR history."
        confirmLabel="Delete visit"
        isBusy={busy}
      />
    </div>
  );
};
