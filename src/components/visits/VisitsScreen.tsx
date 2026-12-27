import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarBlank, CalendarX, CaretDown, CaretLeft, CaretRight, Check, ClockCounterClockwise, MagnifyingGlass, Trash, X } from '@phosphor-icons/react';
import type { DoctorFilters, DoctorListItem, VisitItem } from '../../types/crm';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../ui/Toast';
import { FloatingSelect } from '../ui/FloatingField';
import { PRESET_CAMP_NAMES } from '../../lib/data/constants';
import { CALL_SCHEDULE_PRESETS, parseDoctorMeta } from '../../lib/doctors/doctorMeta';
import { useCurrentDate } from '../../hooks/useCurrentDate';
import {
  buildDoctorVisitRecencyMap,
  CAMP_CYCLE_DAYS,
  DCR_CAMP_NOTE_PREFIX,
  DEFAULT_WORK_PLACE,
  ensureMonthlyRollover,
  formatLastVisitLabel,
  formatReportDisplayDate,
  getDefaultCallScheduleForCampDate,
  getDefaultCampNameForDate,
  getMonthKey,
  isSundayDateKey,
  loadOffDaysMap,
  loadReportWorkPlaceForDate,
  reportEntriesStorageKey,
  resolveDcrContinuationDateKey,
  saveOffDaysMap,
  shiftDateKey,
  shiftMonthKey,
  sortDoctorsByOldestVisit,
  toLocalDateKey,
  type DoctorVisitRecency,
  type OffDayKind,
} from '../../lib/reports/dailyReport';

type SavedEntry =
  | {
      type: 'bundle';
      key: string;
      dateKey: string;
      camp: string;
      visitIds: string[];
      doctors: Array<{ id: string; name: string; specialty: string }>;
      pharmacies: Array<{ key: string; name: string }>;
    }
  | {
      type: 'offday';
      key: string;
      dateKey: string;
      kind: OffDayKind;
    };

const DIRECTORY_FILTERS: DoctorFilters = {
  search: '',
  specialties: [],
  areas: [],
  hospitalIds: [],
  pharmacyIds: [],
  productIds: [],
  campIds: [],
  status: 'all',
  sort: 'name_asc',
  page: 1,
  pageSize: 2000,
};

const CAMP_NOTE_PREFIX = DCR_CAMP_NOTE_PREFIX;
const CAMP_NOTE_SEP = ' — ';

function formatCampNote(camp: string): string {
  return `${CAMP_NOTE_PREFIX}${camp}`;
}

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

function formatWeekdayLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return '';
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'long' });
}

function parseCampFromNote(notes: string): string | null {
  const trimmed = (notes ?? '').trim();
  if (!trimmed.startsWith(CAMP_NOTE_PREFIX)) return null;
  const rest = trimmed.slice(CAMP_NOTE_PREFIX.length);
  const sepIndex = rest.indexOf(CAMP_NOTE_SEP);
  const camp = sepIndex !== -1 ? rest.slice(0, sepIndex) : rest;
  return camp.trim() || null;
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

function getRecencyTextClass(recency?: DoctorVisitRecency): string {
  if (!recency || recency.daysAgo === null) return 'text-slate-400';
  if (recency.daysAgo < 0) return 'text-blue-700';
  if (recency.daysAgo === 0) return 'text-emerald-700';
  if (recency.daysAgo > CAMP_CYCLE_DAYS) return 'text-rose-600';
  if (recency.daysAgo >= CAMP_CYCLE_DAYS - 3) return 'text-amber-700';
  return 'text-slate-600';
}

export const VisitsScreen: React.FC<{ onOpenDoctor: (doctorId: string) => void }> = ({
  onOpenDoctor,
}) => {
  const { repository, activeOrg } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const orgId = activeOrg?.id ?? '';

  const { todayKey, currentMonthKey } = useCurrentDate();
  const prevTodayKeyRef = useRef(todayKey);
  const prevMonthKeyRef = useRef(currentMonthKey);

  const initialCachedVisits = useMemo(
    () => (orgId ? queryClient.getQueryData<VisitItem[]>(['visits', orgId, '', 'all']) : undefined),
    // Read cache once on mount to avoid date flicker on tab switch
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const initialOffDays = useMemo(
    () => loadOffDaysMap(orgId),
    // Read saved off-days once on mount for the initial org
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const initialBundleDate = useMemo(
    () => resolveDcrContinuationDateKey(initialCachedVisits, initialOffDays, todayKey),
    // Compute initial continuation date once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const initialCamp = useMemo(
    () => getDefaultCampNameForDate(orgId, initialBundleDate),
    // Compute initial camp once on mount for the initial org & bundle date
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const [bundleDate, setBundleDate] = useState(initialBundleDate);
  const [bundleCamp, setBundleCamp] = useState<string>(initialCamp);
  const [savedOffDays, setSavedOffDays] = useState<Record<string, OffDayKind>>(() => initialOffDays);
  const loadedOffDaysOrgRef = useRef(orgId);
  const lastContinuationDateRef = useRef<string | null>(
    orgId && initialCachedVisits !== undefined ? initialBundleDate : null
  );
  const userPickedDateRef = useRef(false);
  const isSunday = useMemo(() => isSundayDateKey(bundleDate), [bundleDate]);
  const [isOffDay, setIsOffDay] = useState<boolean>(
    () => Boolean(initialOffDays[initialBundleDate]) || isSundayDateKey(initialBundleDate)
  );
  const [doctorSearch, setDoctorSearch] = useState('');
  const [selectedSchedule, setSelectedSchedule] = useState<string>(() =>
    getDefaultCallScheduleForCampDate(initialCamp, initialBundleDate)
  );
  const [doctorDropdownOpen, setDoctorDropdownOpen] = useState(false);

  useEffect(() => {
    setSelectedSchedule(getDefaultCallScheduleForCampDate(bundleCamp, bundleDate));
  }, [bundleCamp, bundleDate]);

  useEffect(() => {
    let source = savedOffDays;
    if (loadedOffDaysOrgRef.current !== orgId) {
      loadedOffDaysOrgRef.current = orgId;
      source = loadOffDaysMap(orgId);
      setSavedOffDays(source);
    }
    const nextIsOff = Boolean(source[bundleDate]) || isSundayDateKey(bundleDate);
    setIsOffDay(nextIsOff);
    if (nextIsOff) {
      setDoctorDropdownOpen(false);
    }
    // Intentionally sync off-day auto-selection when date or workspace changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bundleDate, orgId]);

  const offDayLabel = isSunday ? 'Sunday' : 'Holiday';
  const savedOffDayKind = savedOffDays[bundleDate] ?? null;
  const isCurrentDateSavedOffDay = Boolean(savedOffDayKind);

  const doctorPickerRef = useRef<HTMLDivElement>(null);
  const doctorSearchRef = useRef<HTMLInputElement>(null);
  const pendingSelectAllRef = useRef(
    initialCamp.trim().toLowerCase() !== DEFAULT_WORK_PLACE.trim().toLowerCase()
  );
  const skipNextReportCampSyncRef = useRef(false);
  const lastSyncedDateOrgRef = useRef(`${orgId}__${initialBundleDate}`);
  const [selectedDoctorIds, setSelectedDoctorIds] = useState<string[]>([]);
  const [savingBundle, setSavingBundle] = useState(false);
  const [view, setView] = useState<'builder' | 'saved'>('builder');
  const [savedMonth, setSavedMonth] = useState<string>(() => currentMonthKey);
  const [savedCampFilter, setSavedCampFilter] = useState<string>('');
  const [expandedBundleKey, setExpandedBundleKey] = useState<string | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [deletingBundleKey, setDeletingBundleKey] = useState<string | null>(null);
  const [viewportStyle, setViewportStyle] = useState<{ top: number; height: number } | null>(null);

  useEffect(() => {
    if (!doctorDropdownOpen) {
      setViewportStyle(null);
      return;
    }

    const mq = window.matchMedia('(max-width: 1023px)');
    const prevOverflow = document.body.style.overflow;

    const syncViewport = () => {
      if (!mq.matches) {
        document.body.style.overflow = prevOverflow;
        setViewportStyle(null);
        return;
      }
      document.body.style.overflow = 'hidden';
      const vv = window.visualViewport;
      if (vv) {
        setViewportStyle({
          top: Math.max(0, Math.round(vv.offsetTop)),
          height: Math.round(vv.height),
        });
      } else {
        setViewportStyle(null);
      }
    };

    const handleOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (doctorPickerRef.current && target && !doctorPickerRef.current.contains(target)) {
        setDoctorDropdownOpen(false);
      }
    };

    syncViewport();
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    mq.addEventListener('change', syncViewport);
    window.visualViewport?.addEventListener('resize', syncViewport);
    window.visualViewport?.addEventListener('scroll', syncViewport);

    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      mq.removeEventListener('change', syncViewport);
      window.visualViewport?.removeEventListener('resize', syncViewport);
      window.visualViewport?.removeEventListener('scroll', syncViewport);
    };
  }, [doctorDropdownOpen]);

  const scrollPickerToTop = () => {
    if (!window.matchMedia('(min-width: 1024px)').matches) return;
    window.requestAnimationFrame(() => {
      const el = doctorPickerRef.current;
      if (!el) return;
      const top = Math.max(0, el.getBoundingClientRect().top + window.scrollY - 12);
      window.scrollTo({ top, behavior: 'smooth' });
    });
  };

  const closeDoctorPicker = () => {
    setDoctorDropdownOpen(false);
    doctorSearchRef.current?.blur();
  };

  const allVisitsQuery = useQuery({
    queryKey: ['visits', orgId, '', 'all'],
    queryFn: () => repository.listVisits(orgId, { search: '', followUpStatus: 'all' }),
    enabled: Boolean(orgId),
  });

  useEffect(() => {
    if (!orgId || allVisitsQuery.data === undefined) return;
    const sourceOffDays = loadedOffDaysOrgRef.current === orgId ? savedOffDays : loadOffDaysMap(orgId);
    const nextDate = resolveDcrContinuationDateKey(allVisitsQuery.data, sourceOffDays, todayKey);
    const changed = lastContinuationDateRef.current !== nextDate;
    lastContinuationDateRef.current = nextDate;
    if (changed && !userPickedDateRef.current) {
      setBundleDate((cur) => (cur === nextDate ? cur : nextDate));
    }
  }, [orgId, allVisitsQuery.data, savedOffDays, todayKey]);

  const directoryQuery = useQuery({
    queryKey: ['doctors-directory', orgId],
    queryFn: () => repository.listDoctors(orgId, DIRECTORY_FILTERS),
    enabled: Boolean(orgId),
  });

  const campsQuery = useQuery({
    queryKey: ['camps', orgId],
    queryFn: () => repository.listCamps(orgId),
    enabled: Boolean(orgId),
  });

  const allDoctors: DoctorListItem[] = useMemo(
    () => directoryQuery.data?.items ?? [],
    [directoryQuery.data]
  );

  const campIdsByName = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const camp of campsQuery.data ?? []) {
      if (camp.archived_at) continue;
      const key = camp.name.trim().toLowerCase();
      if (!key) continue;
      let set = map.get(key);
      if (!set) {
        set = new Set<string>();
        map.set(key, set);
      }
      set.add(camp.id);
    }
    return map;
  }, [campsQuery.data]);

  const getDoctorsForCamp = useMemo(
    () => (campName: string, doctors: readonly DoctorListItem[]) => {
      const ids = campIdsByName.get(campName.trim().toLowerCase());
      if (!ids || ids.size === 0) return [];
      return doctors.filter(
        (d) => d.is_active !== false && (d.linked_camp_ids ?? []).some((id) => ids.has(id))
      );
    },
    [campIdsByName]
  );

  const doctorById = useMemo(() => {
    const map = new Map<string, DoctorListItem>();
    for (const d of allDoctors) {
      map.set(d.id, d);
    }
    return map;
  }, [allDoctors]);

  const selectedSet = useMemo(() => new Set(selectedDoctorIds), [selectedDoctorIds]);

  const selectedDoctors = useMemo(
    () =>
      selectedDoctorIds
        .map((id) => doctorById.get(id))
        .filter((d): d is DoctorListItem => Boolean(d)),
    [selectedDoctorIds, doctorById]
  );

  const uniquePharmacies = useMemo(() => {
    const map = new Map<string, string>();
    for (const doc of selectedDoctors) {
      const ids = doc.linked_pharmacy_ids ?? [];
      const names = doc.linked_pharmacy_names ?? [];
      const len = Math.max(ids.length, names.length);
      for (let i = 0; i < len; i += 1) {
        const name = (names[i] ?? '').trim();
        const key = (ids[i] ?? '').trim() || name.toLowerCase();
        if (!key || !name) continue;
        if (!map.has(key)) {
          map.set(key, name);
        }
      }
    }
    return Array.from(map.entries())
      .map(([key, name]) => ({ key, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [selectedDoctors]);

  const loggedDoctorIds = useMemo(() => {
    const set = new Set<string>();
    const targetCamp = bundleCamp.trim().toLowerCase();
    for (const v of allVisitsQuery.data ?? []) {
      if (toLocalDateKey(v.visited_at) !== bundleDate) continue;
      const camp = parseCampFromNote(v.notes);
      if (camp && camp.toLowerCase() === targetCamp) {
        set.add(v.doctor_id);
      }
    }
    return set;
  }, [allVisitsQuery.data, bundleDate, bundleCamp]);

  const newSelectedDoctors = useMemo(
    () => selectedDoctors.filter((d) => !loggedDoctorIds.has(d.id)),
    [selectedDoctors, loggedDoctorIds]
  );

  const skippedLoggedCount = selectedDoctors.length - newSelectedDoctors.length;

  const doctorRecencyMap = useMemo(
    () => buildDoctorVisitRecencyMap(allDoctors, allVisitsQuery.data ?? [], todayKey),
    [allDoctors, allVisitsQuery.data, todayKey]
  );

  const campFilteredDoctors = useMemo(
    () => getDoctorsForCamp(bundleCamp, allDoctors),
    [getDoctorsForCamp, bundleCamp, allDoctors]
  );

  const callScheduleOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const preset of CALL_SCHEDULE_PRESETS) {
      map.set(preset.toLowerCase(), preset);
    }
    for (const doc of campFilteredDoctors) {
      const sched = parseDoctorMeta(doc.notes).callSchedule.trim();
      if (!sched) continue;
      const key = sched.toLowerCase();
      if (!map.has(key)) map.set(key, sched);
    }
    return Array.from(map.values());
  }, [campFilteredDoctors]);

  const filteredDoctors = useMemo(() => {
    const scheduleKey = selectedSchedule.trim().toLowerCase();
    const docs = campFilteredDoctors.filter((d) => {
      if (scheduleKey) {
        const docSchedule = parseDoctorMeta(d.notes).callSchedule.trim().toLowerCase();
        if (docSchedule !== scheduleKey) return false;
      }
      return true;
    });
    const q = doctorSearch.trim().toLowerCase();
    const matched = q
      ? docs.filter((d) => {
          const hay = [
            d.name,
            d.specialty,
            d.area,
            d.clinic_name,
            d.city,
            d.phone,
            ...(d.linked_pharmacy_names ?? []),
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          return hay.includes(q);
        })
      : docs;

    return sortDoctorsByOldestVisit(matched, doctorRecencyMap);
  }, [campFilteredDoctors, doctorSearch, selectedSchedule, doctorRecencyMap]);

  useEffect(() => {
    if (!pendingSelectAllRef.current || !directoryQuery.data || !campsQuery.data) return;
    pendingSelectAllRef.current = false;
    const isProddatur = bundleCamp.trim().toLowerCase() === DEFAULT_WORK_PLACE.trim().toLowerCase();
    if (!isProddatur) {
      const campDocs = getDoctorsForCamp(bundleCamp, directoryQuery.data.items ?? []);
      const orderedIds = sortDoctorsByOldestVisit(campDocs, doctorRecencyMap).map((d) => d.id);
      setSelectedDoctorIds(orderedIds);
    }
  }, [directoryQuery.data, campsQuery.data, bundleCamp, doctorRecencyMap, getDoctorsForCamp]);

  const handleCampChange = (nextCamp: string) => {
    setBundleCamp(nextCamp);
    const isProddatur = nextCamp.trim().toLowerCase() === DEFAULT_WORK_PLACE.trim().toLowerCase();
    if (isProddatur) {
      pendingSelectAllRef.current = false;
      setSelectedDoctorIds([]);
      return;
    }
    if (directoryQuery.data && campsQuery.data) {
      pendingSelectAllRef.current = false;
      const campDocs = getDoctorsForCamp(nextCamp, allDoctors);
      const orderedIds = sortDoctorsByOldestVisit(campDocs, doctorRecencyMap).map((d) => d.id);
      setSelectedDoctorIds(orderedIds);
    } else {
      pendingSelectAllRef.current = true;
    }
  };

  useEffect(() => {
    const syncKey = `${orgId}__${bundleDate}`;
    if (lastSyncedDateOrgRef.current === syncKey) return;
    lastSyncedDateOrgRef.current = syncKey;
    if (skipNextReportCampSyncRef.current) {
      skipNextReportCampSyncRef.current = false;
      return;
    }
    const reportCamp = loadReportWorkPlaceForDate(orgId, bundleDate);
    const nextCamp = reportCamp || DEFAULT_WORK_PLACE;
    handleCampChange(nextCamp);
    // Intentionally sync camp from Reports when date or workspace changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bundleDate, orgId]);

  useEffect(() => {
    const entriesKey = reportEntriesStorageKey(orgId);
    const handleStorage = (e: StorageEvent) => {
      if (e.key !== null && e.key !== entriesKey) return;
      const reportCamp = loadReportWorkPlaceForDate(orgId, bundleDate);
      if (!reportCamp) return;
      if (reportCamp.trim().toLowerCase() !== bundleCamp.trim().toLowerCase()) {
        handleCampChange(reportCamp);
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgId, bundleDate, bundleCamp]);

  useEffect(() => {
    const { rolledOver } = ensureMonthlyRollover(orgId, todayKey);
    const monthChanged = rolledOver || prevMonthKeyRef.current !== currentMonthKey;
    const dayChanged = prevTodayKeyRef.current !== todayKey;
    const prevToday = prevTodayKeyRef.current;
    prevTodayKeyRef.current = todayKey;
    prevMonthKeyRef.current = currentMonthKey;

    if (monthChanged) {
      const freshOffDays = loadOffDaysMap(orgId);
      lastContinuationDateRef.current = null;
      userPickedDateRef.current = false;
      setSavedMonth(currentMonthKey);
      setSavedCampFilter('');
      setExpandedBundleKey(null);
      setConfirmDeleteKey(null);
      setSelectedDoctorIds([]);
      setDoctorSearch('');
      setSavedOffDays(freshOffDays);
      if (allVisitsQuery.data !== undefined) {
        const nextDate = resolveDcrContinuationDateKey(allVisitsQuery.data, freshOffDays, todayKey);
        lastContinuationDateRef.current = nextDate;
        setBundleDate(nextDate);
        handleCampChange(getDefaultCampNameForDate(orgId, nextDate));
      } else {
        setBundleDate(todayKey);
        handleCampChange(getDefaultCampNameForDate(orgId, todayKey));
      }
    } else if (dayChanged) {
      setBundleDate((cur) => (cur === prevToday ? todayKey : cur));
    }
    // Intentionally run rollover sync only when org or local date changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgId, todayKey, currentMonthKey]);

  const toggleDoctor = (doctorId: string) => {
    setSelectedDoctorIds((prev) =>
      prev.includes(doctorId) ? prev.filter((id) => id !== doctorId) : [...prev, doctorId]
    );
  };

  const handleSelectDoctorFromDropdown = (doctorId: string) => {
    toggleDoctor(doctorId);
    setDoctorSearch('');
    setDoctorDropdownOpen(true);
    window.requestAnimationFrame(() => {
      doctorSearchRef.current?.focus({ preventScroll: true });
    });
  };

  const unselectedFilteredCount = useMemo(
    () => filteredDoctors.reduce((acc, doc) => (selectedSet.has(doc.id) ? acc : acc + 1), 0),
    [filteredDoctors, selectedSet]
  );

  const handleSelectAllFiltered = () => {
    if (filteredDoctors.length === 0) return;
    setSelectedDoctorIds((prev) => {
      const next = new Set(prev);
      for (const doc of filteredDoctors) {
        next.add(doc.id);
      }
      return Array.from(next);
    });
    setDoctorSearch('');
    window.requestAnimationFrame(() => {
      doctorSearchRef.current?.focus({ preventScroll: true });
    });
  };

  const handleToggleOffDay = () => {
    setIsOffDay((prev) => {
      const next = !prev;
      if (next) {
        setDoctorDropdownOpen(false);
      }
      return next;
    });
  };

  const handleSaveOffDay = () => {
    if (!orgId) return;
    const savedDateKey = bundleDate;
    const kind: OffDayKind = isSunday ? 'sunday' : 'holiday';
    const next = { ...savedOffDays, [savedDateKey]: kind };
    const nextDate = resolveDcrContinuationDateKey(allVisitsQuery.data, next, todayKey);
    setSavedOffDays(next);
    saveOffDaysMap(orgId, next);
    userPickedDateRef.current = false;
    lastContinuationDateRef.current = nextDate;
    setBundleDate(nextDate);
    showToast(`Saved ${offDayLabel} off day`, {
      description: formatReportDisplayDate(savedDateKey),
      variant: 'success',
    });
  };

  const handleRemoveSavedOffDay = () => {
    if (!orgId || !savedOffDays[bundleDate]) return;
    const next = { ...savedOffDays };
    delete next[bundleDate];
    setSavedOffDays(next);
    saveOffDaysMap(orgId, next);
    setIsOffDay(false);
    showToast('Removed off day', {
      description: formatReportDisplayDate(bundleDate),
    });
  };

  const handleSaveBundle = async () => {
    if (isOffDay) {
      handleSaveOffDay();
      return;
    }
    if (!orgId || selectedDoctors.length === 0 || savingBundle) return;
    if (newSelectedDoctors.length === 0) {
      showToast('All selected doctors are already logged', {
        description: `${bundleCamp} · ${formatReportDisplayDate(bundleDate)}`,
      });
      return;
    }
    setSavingBundle(true);
    const idsToSave = newSelectedDoctors.map((d) => d.id);
    const skippedCount = skippedLoggedCount;
    const visitedAt = buildBundleVisitedAt(bundleDate);
    const noteText = formatCampNote(bundleCamp);
    try {
      const results = await Promise.allSettled(
        idsToSave.map((doctorId) =>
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
        const savedDateKey = bundleDate;
        const savedCampName = bundleCamp;
        let nextOffDays = savedOffDays;
        if (savedOffDays[savedDateKey]) {
          nextOffDays = { ...savedOffDays };
          delete nextOffDays[savedDateKey];
          setSavedOffDays(nextOffDays);
          saveOffDaysMap(orgId, nextOffDays);
        }
        const failedIds = idsToSave.filter((_, idx) => results[idx].status === 'rejected');
        setSelectedDoctorIds(failedIds);
        if (failedCount === 0) {
          setDoctorSearch('');
          const nextDate = resolveDcrContinuationDateKey(
            [...(allVisitsQuery.data ?? []), { visited_at: visitedAt, notes: noteText }],
            nextOffDays,
            todayKey
          );
          userPickedDateRef.current = false;
          lastContinuationDateRef.current = nextDate;
          setBundleDate(nextDate);
        }
        void queryClient.invalidateQueries({ queryKey: ['visits', orgId] });
        void queryClient.invalidateQueries({ queryKey: ['doctor-detail', orgId] });
        void queryClient.invalidateQueries({ queryKey: ['doctors-directory', orgId] });
        const skippedSuffix = skippedCount > 0 ? ` · skipped ${skippedCount} already logged` : '';
        showToast(
          failedCount === 0
            ? `Saved DCR bundle (${savedCount} ${savedCount === 1 ? 'doctor' : 'doctors'})`
            : `Saved ${savedCount} of ${results.length} doctors`,
          {
            description: `${savedCampName} · ${formatReportDisplayDate(savedDateKey)}${skippedSuffix}`,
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

  const savedMonthEntries = useMemo<SavedEntry[]>(() => {
    const bundleMap = new Map<
      string,
      {
        dateKey: string;
        camp: string;
        visitIds: string[];
        doctorMap: Map<string, { id: string; name: string; specialty: string }>;
        pharmacyMap: Map<string, string>;
      }
    >();

    for (const v of allVisitsQuery.data ?? []) {
      const dateKey = toLocalDateKey(v.visited_at);
      if (!dateKey || getMonthKey(dateKey) !== savedMonth) continue;
      const camp = parseCampFromNote(v.notes);
      if (!camp) continue;
      const key = `${dateKey}__${camp.toLowerCase()}`;
      let group = bundleMap.get(key);
      if (!group) {
        group = {
          dateKey,
          camp,
          visitIds: [],
          doctorMap: new Map(),
          pharmacyMap: new Map(),
        };
        bundleMap.set(key, group);
      }
      group.visitIds.push(v.id);
      if (!group.doctorMap.has(v.doctor_id)) {
        const doc = doctorById.get(v.doctor_id);
        group.doctorMap.set(v.doctor_id, {
          id: v.doctor_id,
          name: doc?.name || v.doctor_name || 'Unknown doctor',
          specialty: doc?.specialty?.trim() || v.doctor_specialty?.trim() || '',
        });
        if (doc) {
          const ids = doc.linked_pharmacy_ids ?? [];
          const names = doc.linked_pharmacy_names ?? [];
          const len = Math.max(ids.length, names.length);
          for (let i = 0; i < len; i += 1) {
            const pName = (names[i] ?? '').trim();
            const pKey = (ids[i] ?? '').trim() || pName.toLowerCase();
            if (!pKey || !pName || group.pharmacyMap.has(pKey)) continue;
            group.pharmacyMap.set(pKey, pName);
          }
        }
      }
    }

    const list: SavedEntry[] = [];
    for (const [key, group] of bundleMap.entries()) {
      list.push({
        type: 'bundle',
        key: `bundle:${key}`,
        dateKey: group.dateKey,
        camp: group.camp,
        visitIds: group.visitIds,
        doctors: Array.from(group.doctorMap.values()),
        pharmacies: Array.from(group.pharmacyMap.entries())
          .map(([pKey, name]) => ({ key: pKey, name }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      });
    }

    for (const [dateKey, kind] of Object.entries(savedOffDays)) {
      if (!dateKey || getMonthKey(dateKey) !== savedMonth) continue;
      if (kind !== 'sunday' && kind !== 'holiday') continue;
      list.push({
        type: 'offday',
        key: `offday:${dateKey}`,
        dateKey,
        kind,
      });
    }

    list.sort((a, b) => {
      const dateCmp = b.dateKey.localeCompare(a.dateKey);
      if (dateCmp !== 0) return dateCmp;
      if (a.type === 'bundle' && b.type === 'bundle') return a.camp.localeCompare(b.camp);
      if (a.type !== b.type) return a.type === 'bundle' ? -1 : 1;
      return 0;
    });

    return list;
  }, [allVisitsQuery.data, doctorById, savedOffDays, savedMonth]);

  const savedMonthCampOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const entry of savedMonthEntries) {
      if (entry.type !== 'bundle') continue;
      const key = entry.camp.toLowerCase();
      if (!map.has(key)) map.set(key, entry.camp);
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [savedMonthEntries]);

  const savedMonthSummary = useMemo(() => {
    let bundles = 0;
    let offDays = 0;
    for (const entry of savedMonthEntries) {
      if (entry.type === 'bundle') bundles += 1;
      else offDays += 1;
    }
    return { bundles, offDays };
  }, [savedMonthEntries]);

  const savedEntries = useMemo(() => {
    const campKey = savedCampFilter.trim().toLowerCase();
    if (!campKey) return savedMonthEntries;
    return savedMonthEntries.filter(
      (entry) => entry.type === 'bundle' && entry.camp.toLowerCase() === campKey
    );
  }, [savedMonthEntries, savedCampFilter]);

  const savedMonthLabel = useMemo(() => formatMonthLabel(savedMonth), [savedMonth]);

  const handleChangeSavedMonth = (nextMonth: string) => {
    setSavedMonth(nextMonth);
    setSavedCampFilter('');
    setExpandedBundleKey(null);
    setConfirmDeleteKey(null);
  };

  const handleLoadSavedBundle = (entry: Extract<SavedEntry, { type: 'bundle' }>) => {
    pendingSelectAllRef.current = false;
    skipNextReportCampSyncRef.current = true;
    userPickedDateRef.current = true;
    setBundleDate(entry.dateKey);
    setBundleCamp(entry.camp);
    setIsOffDay(false);
    setSelectedDoctorIds(entry.doctors.map((d) => d.id));
    setDoctorDropdownOpen(false);
    setView('builder');
  };

  const handleDeleteSavedBundle = async (entry: Extract<SavedEntry, { type: 'bundle' }>) => {
    if (!orgId || deletingBundleKey) return;
    setDeletingBundleKey(entry.key);
    try {
      const results = await Promise.allSettled(
        entry.visitIds.map((visitId) => repository.deleteVisit(orgId, visitId))
      );
      const deletedCount = results.filter((r) => r.status === 'fulfilled').length;
      const failedCount = results.length - deletedCount;
      if (deletedCount > 0) {
        setConfirmDeleteKey(null);
        if (expandedBundleKey === entry.key && failedCount === 0) {
          setExpandedBundleKey(null);
        }
        const deletedVisitIds = new Set(
          entry.visitIds.filter((_, idx) => results[idx].status === 'fulfilled')
        );
        const remainingVisits = (allVisitsQuery.data ?? []).filter((v) => !deletedVisitIds.has(v.id));
        const nextDate = resolveDcrContinuationDateKey(remainingVisits, savedOffDays, todayKey);
        lastContinuationDateRef.current = nextDate;
        if (!userPickedDateRef.current) {
          setBundleDate(nextDate);
        }
        void queryClient.invalidateQueries({ queryKey: ['visits', orgId] });
        void queryClient.invalidateQueries({ queryKey: ['doctor-detail', orgId] });
        void queryClient.invalidateQueries({ queryKey: ['doctors-directory', orgId] });
        showToast(
          failedCount === 0
            ? 'Deleted saved bundle'
            : `Deleted ${deletedCount} of ${results.length} visits`,
          {
            description: `${entry.camp} · ${formatReportDisplayDate(entry.dateKey)}`,
            variant: failedCount > 0 ? 'error' : 'success',
          }
        );
      } else {
        showToast('Could not delete bundle', {
          description: 'Please try again.',
          variant: 'error',
        });
      }
    } finally {
      setDeletingBundleKey(null);
    }
  };

  const handleDeleteOffDayEntry = (dateKey: string) => {
    if (!orgId || !savedOffDays[dateKey]) return;
    const next = { ...savedOffDays };
    delete next[dateKey];
    setSavedOffDays(next);
    saveOffDaysMap(orgId, next);
    const nextDate = resolveDcrContinuationDateKey(allVisitsQuery.data, next, todayKey);
    lastContinuationDateRef.current = nextDate;
    if (!userPickedDateRef.current) {
      setBundleDate(nextDate);
    } else if (bundleDate === dateKey) {
      setIsOffDay(false);
    }
    showToast('Removed off day', {
      description: formatReportDisplayDate(dateKey),
    });
  };

  const campOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const name of PRESET_CAMP_NAMES) {
      seen.add(name.toLowerCase());
      list.push(name);
    }
    for (const camp of campsQuery.data ?? []) {
      if (camp.archived_at) continue;
      const trimmed = camp.name.trim();
      const key = trimmed.toLowerCase();
      if (!trimmed || seen.has(key)) continue;
      seen.add(key);
      list.push(trimmed);
    }
    return list;
  }, [campsQuery.data]);

  return (
    <div className={`space-y-4 md:space-y-5 ${view === 'builder' ? 'pb-20 lg:pb-0' : ''}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 md:text-2xl">DCR</h1>
          {view === 'builder' && bundleDate !== todayKey ? (
            <button
              type="button"
              onClick={() => {
                userPickedDateRef.current = true;
                setBundleDate(todayKey);
              }}
              aria-label={`Viewing ${isOffDay ? `${offDayLabel} off day` : `${formatWeekdayLabel(bundleDate)}, ${bundleCamp}`} on ${formatReportDisplayDate(bundleDate)}. Tap to jump to today.`}
              className="cf-press-sm mt-0.5 inline-flex max-w-full flex-wrap items-center gap-x-1 gap-y-0.5 rounded-md text-left text-xs font-medium text-blue-700 transition-colors hover:text-blue-800"
            >
              <span className="truncate">
                {isOffDay
                  ? isSunday
                    ? 'Sunday · Off day'
                    : `${formatWeekdayLabel(bundleDate)} · Holiday`
                  : `${formatWeekdayLabel(bundleDate)} · ${bundleCamp}`}
              </span>
              <span aria-hidden="true">·</span>
              <span className="shrink-0 underline decoration-blue-300 underline-offset-2">Today</span>
            </button>
          ) : (
            <p className="mt-0.5 text-xs text-slate-500">
              {view === 'saved'
                ? savedMonthLabel
                : isOffDay
                  ? isSunday
                    ? 'Sunday · Off day'
                    : `${formatWeekdayLabel(bundleDate)} · Holiday`
                  : `${formatWeekdayLabel(bundleDate)} · ${bundleCamp}`}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setDoctorDropdownOpen(false);
            setConfirmDeleteKey(null);
            setView((prev) => (prev === 'saved' ? 'builder' : 'saved'));
          }}
          aria-pressed={view === 'saved'}
          className={`cf-press inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium whitespace-nowrap ${
            view === 'saved'
              ? 'border-blue-700 bg-blue-50 text-blue-800 shadow-xs'
              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
          }`}
        >
          <ClockCounterClockwise weight={view === 'saved' ? 'duotone' : 'regular'} className={`h-4 w-4 ${view === 'saved' ? 'cf-icon-pop' : ''}`} />
          <span>Saved</span>
        </button>
      </div>

      {view === 'saved' ? (
        <section key="saved" className="cf-tab-panel rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-100 px-4 py-3 sm:px-5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => handleChangeSavedMonth(shiftMonthKey(savedMonth, -1))}
                aria-label="Previous month"
                className="cf-press flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
              >
                <CaretLeft weight="bold" className="h-4 w-4" />
              </button>

              <div key={savedMonth} className="cf-banner-in min-w-0 text-center">
                <p className="truncate text-sm font-semibold text-slate-900">{savedMonthLabel}</p>
                <p className="text-[11px] text-slate-500 tabular-nums">
                  {savedMonthSummary.bundles} {savedMonthSummary.bundles === 1 ? 'bundle' : 'bundles'}
                  {savedMonthSummary.offDays > 0
                    ? ` · ${savedMonthSummary.offDays} ${savedMonthSummary.offDays === 1 ? 'off day' : 'off days'}`
                    : ''}
                </p>
              </div>

              <button
                type="button"
                onClick={() => handleChangeSavedMonth(shiftMonthKey(savedMonth, 1))}
                aria-label="Next month"
                className="cf-press flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
              >
                <CaretRight weight="bold" className="h-4 w-4" />
              </button>
            </div>

            {(savedMonthCampOptions.length > 1 || savedMonth !== currentMonthKey) && (
              <div className="flex items-center justify-between gap-2">
                {savedMonthCampOptions.length > 1 ? (
                  <select
                    aria-label="Filter saved bundles by camp"
                    value={savedCampFilter}
                    onChange={(e) => {
                      setSavedCampFilter(e.target.value);
                      setExpandedBundleKey(null);
                      setConfirmDeleteKey(null);
                    }}
                    className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 sm:max-w-[220px]"
                  >
                    <option value="">All camps</option>
                    {savedMonthCampOptions.map((camp) => (
                      <option key={camp} value={camp}>
                        {camp}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span />
                )}

                {savedMonth !== currentMonthKey && (
                  <button
                    type="button"
                    onClick={() => handleChangeSavedMonth(currentMonthKey)}
                    className="shrink-0 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
                  >
                    This month
                  </button>
                )}
              </div>
            )}
          </div>

          {allVisitsQuery.isLoading ? (
            <div className="space-y-2 p-4 sm:p-5">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-14 animate-pulse rounded-xl bg-slate-100" />
              ))}
            </div>
          ) : savedEntries.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <ClockCounterClockwise weight="duotone" className="mx-auto h-7 w-7 text-slate-400" />
              <p className="mt-2.5 text-sm font-medium text-slate-900">
                No saved entries in {savedMonthLabel}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {savedCampFilter
                  ? 'Try switching back to All camps.'
                  : 'Use the arrows to check another month.'}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {savedEntries.map((entry) => {
                if (entry.type === 'offday') {
                  const label = entry.kind === 'sunday' ? 'Sunday' : 'Holiday';
                  return (
                    <li
                      key={entry.key}
                      className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-700">
                          <CalendarX weight="duotone" className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900">
                            {label} · Off day
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                            {formatReportDisplayDate(entry.dateKey)}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteOffDayEntry(entry.dateKey)}
                        className="shrink-0 text-xs font-medium text-slate-500 hover:text-rose-600 whitespace-nowrap"
                      >
                        Remove
                      </button>
                    </li>
                  );
                }

                const expanded = expandedBundleKey === entry.key;
                const confirmingDelete = confirmDeleteKey === entry.key;
                const deleting = deletingBundleKey === entry.key;

                return (
                  <li key={entry.key}>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteKey(null);
                        setExpandedBundleKey((prev) => (prev === entry.key ? null : entry.key));
                      }}
                      aria-expanded={expanded}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-slate-50 sm:px-5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900">
                          {entry.camp}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                          {formatReportDisplayDate(entry.dateKey)}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2.5">
                        <span className="font-mono text-[11px] font-medium text-blue-700 tabular-nums whitespace-nowrap">
                          {entry.doctors.length} {entry.doctors.length === 1 ? 'Dr' : 'Drs'} · {entry.pharmacies.length} Ph
                        </span>
                        <CaretDown
                          weight="bold"
                          className={`h-4 w-4 text-slate-400 transition-transform ${
                            expanded ? 'rotate-180' : ''
                          }`}
                        />
                      </div>
                    </button>

                    {expanded && (
                      <div className="cf-banner-in space-y-4 border-t border-slate-100 bg-slate-50/60 px-4 py-4 sm:px-5">
                        <div>
                          <p className="mb-1.5 text-xs font-medium text-slate-600 tabular-nums">
                            Doctors ({entry.doctors.length})
                          </p>
                          <ul className="divide-y divide-slate-200/70">
                            {entry.doctors.map((doc, idx) => (
                              <li key={doc.id} className="py-1.5">
                                <button
                                  type="button"
                                  onClick={() => onOpenDoctor(doc.id)}
                                  className="flex min-w-0 items-baseline gap-2 text-left text-sm text-slate-900 hover:text-blue-700"
                                >
                                  <span className="w-5 shrink-0 text-right font-mono text-xs text-slate-400 tabular-nums">
                                    {idx + 1}.
                                  </span>
                                  <span className="truncate">{doc.name}</span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        </div>

                        {entry.pharmacies.length > 0 && (
                          <div className="border-t border-slate-200/70 pt-3">
                            <p className="mb-1.5 text-xs font-medium text-slate-600 tabular-nums">
                              Pharmacies ({entry.pharmacies.length})
                            </p>
                            <ul className="divide-y divide-slate-200/70">
                              {entry.pharmacies.map((p, idx) => (
                                <li
                                  key={p.key}
                                  className="flex items-baseline gap-2 py-1.5 text-sm text-slate-800"
                                >
                                  <span className="w-5 shrink-0 text-right font-mono text-xs text-slate-400 tabular-nums">
                                    {idx + 1}.
                                  </span>
                                  <span className="truncate">{p.name}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-3">
                          <button
                            type="button"
                            onClick={() => handleLoadSavedBundle(entry)}
                            className="inline-flex min-h-[36px] items-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Load in builder
                          </button>

                          {confirmingDelete ? (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteKey(null)}
                                disabled={deleting}
                                className="inline-flex min-h-[36px] items-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteSavedBundle(entry)}
                                disabled={deleting}
                                className="inline-flex min-h-[36px] items-center rounded-lg bg-rose-600 px-3 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-50"
                              >
                                {deleting ? 'Deleting...' : 'Confirm delete'}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(entry.key)}
                              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
                            >
                              <Trash className="h-3.5 w-3.5" />
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : (
      <div key="builder" className="cf-tab-panel grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Selection Panel */}
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 lg:col-span-6 lg:self-start">
          {/* Date Picker */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                userPickedDateRef.current = true;
                setBundleDate((d) => shiftDateKey(d, -1));
              }}
              aria-label="Previous day"
              className="cf-press flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
            >
              <CaretLeft weight="bold" className="h-4 w-4" />
            </button>
            <div className="relative flex h-10 min-w-0 flex-1 items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 transition-colors focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/15">
              <span
                aria-hidden="true"
                className="pointer-events-none truncate font-mono text-sm text-slate-900 tabular-nums"
              >
                {formatReportDisplayDate(bundleDate)}
              </span>
              <CalendarBlank
                aria-hidden="true"
                className="pointer-events-none h-4 w-4 shrink-0 text-slate-500"
              />
              <input
                type="date"
                aria-label="Select DCR date"
                value={bundleDate}
                onChange={(e) => {
                  if (e.target.value) {
                    userPickedDateRef.current = true;
                    setBundleDate(e.target.value);
                  }
                }}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                userPickedDateRef.current = true;
                setBundleDate((d) => shiftDateKey(d, 1));
              }}
              aria-label="Next day"
              className="cf-press flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
            >
              <CaretRight weight="bold" className="h-4 w-4" />
            </button>
          </div>

          {/* Camp Dropdown + Compact Holiday / Sunday Icon Toggle */}
          <div className="flex items-center gap-2">
            <FloatingSelect
              id="dcr-bundle-camp"
              label="Camp"
              value={bundleCamp}
              disabled={isOffDay}
              onChange={(e) => handleCampChange(e.target.value)}
              className={`min-w-0 flex-1 ${isOffDay ? 'opacity-50' : ''}`}
            >
              {campOptions.map((camp) => (
                <option key={camp} value={camp}>
                  {camp}
                </option>
              ))}
            </FloatingSelect>

            <button
              type="button"
              onClick={handleToggleOffDay}
              aria-pressed={isOffDay}
              aria-label={isOffDay ? `${offDayLabel} off day (active)` : 'Mark as Holiday / Sunday'}
              title={
                isOffDay
                  ? `${offDayLabel} · Off day${isCurrentDateSavedOffDay ? ' (Saved)' : ''}`
                  : 'Holiday / Sunday'
              }
              className={`cf-press flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border ${
                isOffDay
                  ? 'border-amber-300 bg-amber-50 text-amber-700 shadow-xs'
                  : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800'
              }`}
            >
              <CalendarX weight={isOffDay ? 'duotone' : 'regular'} className={`h-[18px] w-[18px] ${isOffDay ? 'cf-icon-pop' : ''}`} />
            </button>
          </div>

          {isOffDay ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs leading-relaxed text-amber-900">
              {isCurrentDateSavedOffDay
                ? `${offDayLabel} off day is saved.`
                : `${offDayLabel} selected. Tap Save to record this off day without doctor visits.`}
            </div>
          ) : (
            <>
              {/* Doctor Search & Focus-Preserving Multi-select Dropdown */}
          <div
            ref={doctorPickerRef}
            style={
              doctorDropdownOpen && viewportStyle
                ? { top: `${viewportStyle.top}px`, height: `${viewportStyle.height}px` }
                : undefined
            }
            className={
              doctorDropdownOpen
                ? 'fixed inset-x-0 top-0 z-50 flex h-[100dvh] flex-col bg-white px-3 pt-[max(0.75rem,env(safe-area-inset-top))] lg:static lg:inset-auto lg:z-auto lg:block lg:h-auto lg:space-y-2 lg:bg-transparent lg:p-0'
                : 'space-y-2'
            }
          >
            <div className="flex shrink-0 items-center justify-between gap-2">
              <div className="flex min-w-0 items-baseline gap-2">
                <span className="shrink-0 text-xs font-medium text-slate-700">Doctors</span>
                {(doctorDropdownOpen || selectedDoctors.length > 0) && (
                  <span
                    aria-live="polite"
                    className={`truncate font-mono text-[11px] font-medium tabular-nums ${
                      selectedDoctors.length > 0 ? 'text-blue-700' : 'text-slate-400'
                    }`}
                  >
                    {selectedDoctors.length} {selectedDoctors.length === 1 ? 'Dr' : 'Drs'} · {uniquePharmacies.length} Ph
                  </span>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-3">
                {doctorDropdownOpen && unselectedFilteredCount > 0 && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={handleSelectAllFiltered}
                    className="hidden text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap lg:inline"
                  >
                    Select all ({filteredDoctors.length})
                  </button>
                )}
                {selectedDoctors.length > 0 && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setSelectedDoctorIds([])}
                    className={`${doctorDropdownOpen ? 'hidden lg:inline' : 'inline'} text-xs font-medium text-slate-500 hover:text-rose-600 whitespace-nowrap`}
                  >
                    Clear all
                  </button>
                )}
                {doctorDropdownOpen && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={closeDoctorPicker}
                    className="inline-flex min-h-[32px] items-center rounded-lg bg-blue-50 px-3 text-xs font-semibold text-blue-700 hover:bg-blue-100 whitespace-nowrap lg:hidden"
                  >
                    Done
                  </button>
                )}
              </div>
            </div>

            <div className={doctorDropdownOpen ? 'mt-2 flex min-h-0 flex-1 flex-col lg:relative lg:mt-0 lg:block' : 'relative'}>
              <div className="relative shrink-0">
                <MagnifyingGlass className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  ref={doctorSearchRef}
                  type="search"
                  value={doctorSearch}
                  aria-expanded={doctorDropdownOpen}
                  aria-controls="dcr-doctor-options"
                  onFocus={() => {
                    if (!doctorDropdownOpen) {
                      setDoctorDropdownOpen(true);
                    }
                    scrollPickerToTop();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      closeDoctorPicker();
                    }
                  }}
                  onChange={(e) => {
                    setDoctorSearch(e.target.value);
                    if (!doctorDropdownOpen) setDoctorDropdownOpen(true);
                  }}
                  aria-label="Search doctors"
                  placeholder="Search doctors by name, specialty, area, or pharmacy..."
                  className="h-11 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                />
                {doctorSearch && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setDoctorSearch('');
                      setDoctorDropdownOpen(true);
                      doctorSearchRef.current?.focus();
                    }}
                    aria-label="Clear doctor search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              {doctorDropdownOpen && (
                <div className="mt-2 flex shrink-0 flex-wrap items-center justify-between gap-2">
                  <div
                    role="group"
                    aria-label="Filter by call schedule"
                    className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
                  >
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => setSelectedSchedule('')}
                      aria-pressed={selectedSchedule === ''}
                      className={`min-h-[30px] shrink-0 rounded-md border px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        selectedSchedule === ''
                          ? 'border-blue-700 bg-blue-50 text-blue-800'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      Any schedule
                    </button>
                    {callScheduleOptions.map((sched) => {
                      const active = selectedSchedule.toLowerCase() === sched.toLowerCase();
                      return (
                        <button
                          key={sched}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => setSelectedSchedule(active ? '' : sched)}
                          aria-pressed={active}
                          className={`min-h-[30px] shrink-0 rounded-md border px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                            active
                              ? 'border-blue-700 bg-blue-50 text-blue-800'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {sched}
                        </button>
                      );
                    })}
                  </div>

                  {(unselectedFilteredCount > 0 || selectedDoctors.length > 0) && (
                    <div className="flex shrink-0 items-center gap-3 lg:hidden">
                      {unselectedFilteredCount > 0 && (
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={handleSelectAllFiltered}
                          className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
                        >
                          Select all ({filteredDoctors.length})
                        </button>
                      )}
                      {selectedDoctors.length > 0 && (
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => setSelectedDoctorIds([])}
                          className="text-xs font-medium text-slate-500 hover:text-rose-600 whitespace-nowrap"
                        >
                          Clear all
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {doctorDropdownOpen && (
                <div
                  id="dcr-doctor-options"
                  role="listbox"
                  aria-label="Doctors"
                  className="mt-2 min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-slate-100 pb-[max(0.75rem,env(safe-area-inset-bottom))] divide-y divide-slate-100 lg:mt-1.5 lg:max-h-[calc(100vh-140px)] lg:flex-none lg:rounded-xl lg:border lg:border-slate-200 lg:bg-white lg:pb-0 lg:shadow-lg lg:shadow-slate-900/10"
                >
                  {directoryQuery.isLoading || campsQuery.isLoading ? (
                    <div className="space-y-2 p-3">
                      {[1, 2, 3].map((i) => (
                        <div key={i} className="h-10 animate-pulse rounded-lg bg-slate-100" />
                      ))}
                    </div>
                  ) : filteredDoctors.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-slate-500">
                      {doctorSearch.trim() || selectedSchedule
                        ? `No matching doctors found in ${bundleCamp}.`
                        : `No doctors linked to ${bundleCamp} yet.`}
                    </div>
                  ) : (
                    filteredDoctors.map((doc) => {
                      const checked = selectedSet.has(doc.id);
                      const alreadyLogged = loggedDoctorIds.has(doc.id);
                      const specialty = doc.specialty?.trim() || '';
                      const pharmList = (doc.linked_pharmacy_names ?? []).filter(Boolean);
                      const subtitle = [specialty, pharmList.join(', ')].filter(Boolean).join(' · ');
                      const recency = doctorRecencyMap.get(doc.id);
                      const lastVisitLabel = formatLastVisitLabel(recency);
                      const recencyClass = getRecencyTextClass(recency);
                      return (
                        <button
                          key={doc.id}
                          type="button"
                          role="option"
                          aria-selected={checked}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => handleSelectDoctorFromDropdown(doc.id)}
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
                            <Check weight="bold" className="h-3.5 w-3.5" />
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
                            {subtitle && <p className="truncate text-xs text-slate-500">{subtitle}</p>}
                            <p className={`mt-0.5 truncate font-mono text-[11px] font-medium tabular-nums ${recencyClass}`}>
                              {lastVisitLabel}
                            </p>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          </div>
            </>
          )}
        </section>

        {/* Live Preview Panel */}
        <section className="flex flex-col space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 lg:col-span-6 lg:self-start">
          {isOffDay ? (
            <div className="flex items-start justify-between gap-3 py-1">
              <div className="flex items-start gap-2.5 min-w-0">
                <CalendarX weight="duotone" className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">{offDayLabel} — Off day</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {isCurrentDateSavedOffDay ? 'Saved' : 'Ready to save'}
                  </p>
                </div>
              </div>
              {isCurrentDateSavedOffDay && (
                <button
                  type="button"
                  onClick={handleRemoveSavedOffDay}
                  className="shrink-0 text-xs font-medium text-slate-500 hover:text-rose-600 whitespace-nowrap"
                >
                  Remove
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4 text-sm">
              <div>
                <p className="mb-1.5 text-xs font-medium text-slate-600 tabular-nums">
                  Doctors ({selectedDoctors.length})
                </p>
                {selectedDoctors.length === 0 ? (
                  <p className="text-xs text-slate-400">No doctors selected yet.</p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {selectedDoctors.map((doc, idx) => {
                      const alreadyLogged = loggedDoctorIds.has(doc.id);
                      return (
                        <li
                          key={doc.id}
                          className="flex items-center justify-between gap-2 py-1.5"
                        >
                          <button
                            type="button"
                            onClick={() => onOpenDoctor(doc.id)}
                            className="flex min-w-0 items-baseline gap-2 text-left text-sm text-slate-900 hover:text-blue-700"
                          >
                            <span className="w-5 shrink-0 text-right font-mono text-xs text-slate-400 tabular-nums">
                              {idx + 1}.
                            </span>
                            <span className="truncate">{doc.name}</span>
                            {alreadyLogged && (
                              <span className="shrink-0 text-[11px] font-medium text-emerald-700">
                                Logged
                              </span>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleDoctor(doc.id)}
                            aria-label={`Remove ${doc.name}`}
                            className="shrink-0 p-1 text-slate-400 hover:text-rose-600"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <div className="border-t border-slate-100 pt-3.5">
                <p className="mb-1.5 text-xs font-medium text-slate-600 tabular-nums">
                  Pharmacies ({uniquePharmacies.length})
                </p>
                {selectedDoctors.length === 0 ? (
                  <p className="text-xs text-slate-400">Select doctors to preview linked pharmacies.</p>
                ) : uniquePharmacies.length === 0 ? (
                  <p className="text-xs text-slate-400">No linked pharmacies for selected doctors.</p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {uniquePharmacies.map((p, idx) => (
                      <li
                        key={p.key}
                        className="flex items-baseline gap-2 py-1.5 text-sm text-slate-800"
                      >
                        <span className="w-5 shrink-0 text-right font-mono text-xs text-slate-400 tabular-nums">
                          {idx + 1}.
                        </span>
                        <span className="truncate">{p.name}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={isOffDay ? isCurrentDateSavedOffDay : newSelectedDoctors.length === 0 || savingBundle}
            onClick={() => void handleSaveBundle()}
            className="hidden min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 lg:inline-flex"
          >
            {isOffDay
              ? isCurrentDateSavedOffDay
                ? `${offDayLabel} Saved`
                : `Save ${offDayLabel}`
              : savingBundle
                ? 'Saving bundle...'
                : selectedDoctors.length === 0
                  ? 'Select doctors to save'
                  : newSelectedDoctors.length === 0
                    ? 'All already logged'
                    : skippedLoggedCount > 0
                      ? `Save New (${newSelectedDoctors.length})`
                      : `Save Bundle (${newSelectedDoctors.length})`}
          </button>
        </section>
      </div>
      )}

      {view === 'builder' && !doctorDropdownOpen && (
        <div className="fixed inset-x-0 bottom-[60px] z-30 border-t border-slate-200 bg-white/95 px-3 py-2.5 backdrop-blur-md md:bottom-0 md:left-60 md:px-6 md:pb-safe lg:hidden">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <div className="min-w-0">
              {isOffDay ? (
                <p className="truncate text-xs font-medium text-amber-700">
                  {offDayLabel} · {isCurrentDateSavedOffDay ? 'Saved' : 'Off day'}
                </p>
              ) : (
                <>
                  <p className="truncate font-mono text-xs font-semibold text-slate-900 tabular-nums">
                    {selectedDoctors.length} {selectedDoctors.length === 1 ? 'Dr' : 'Drs'} · {uniquePharmacies.length} Ph
                  </p>
                  {skippedLoggedCount > 0 && (
                    <p className="truncate text-[11px] text-emerald-700 tabular-nums">
                      {skippedLoggedCount} already logged
                    </p>
                  )}
                </>
              )}
            </div>
            <button
              type="button"
              disabled={isOffDay ? isCurrentDateSavedOffDay : newSelectedDoctors.length === 0 || savingBundle}
              onClick={() => void handleSaveBundle()}
              className="inline-flex min-h-[40px] shrink-0 items-center justify-center rounded-lg bg-blue-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
            >
              {isOffDay
                ? isCurrentDateSavedOffDay
                  ? `${offDayLabel} Saved`
                  : `Save ${offDayLabel}`
                : savingBundle
                  ? 'Saving...'
                  : selectedDoctors.length === 0
                    ? 'Select doctors'
                    : newSelectedDoctors.length === 0
                      ? 'Already logged'
                      : skippedLoggedCount > 0
                        ? `Save New (${newSelectedDoctors.length})`
                        : `Save Bundle (${newSelectedDoctors.length})`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
