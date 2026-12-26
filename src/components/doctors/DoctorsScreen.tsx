import React, { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Clock,
  Hospital,
  MagnifyingGlass,
  Pill,
  Plus,
  SlidersHorizontal,
  SortAscending,
  SortDescending,
  Storefront,
  Warning,
  X,
} from '@phosphor-icons/react';
import type { Camp, DoctorFilters, DoctorSortOption } from '../../types/crm';
import { useAuth } from '../../context/AuthContext';
import { useCurrentDate } from '../../hooks/useCurrentDate';
import { useToast } from '../ui/Toast';
import { getEffectivePrescriberStatus, parseDoctorMeta, parseSpecialties } from '../../lib/doctors/doctorMeta';
import { buildInstantDoctorDetail, filterAndSortDoctors } from '../../lib/doctors/doctorFilter';
import {
  ensureMonthlyRollover,
  getDefaultCampNameForDate,
  resolveCampIdsByName,
} from '../../lib/reports/dailyReport';
import { isSpecialtyLikelyDoctorName } from '../../lib/import/mapper';
import { normalizeText, stripDoctorTitle } from '../../lib/utils/format';
import { useBackButtonHandler } from '../../lib/utils/backStack';
const DoctorFiltersSheet = lazy(() =>
  import('./DoctorFiltersSheet').then((m) => ({ default: m.DoctorFiltersSheet }))
);
const DoctorFormModal = lazy(() =>
  import('./DoctorFormModal').then((m) => ({ default: m.DoctorFormModal }))
);
let LoadedDoctorDetailView: React.ComponentType<
  React.ComponentProps<typeof import('./DoctorDetailView').DoctorDetailView>
> | null = null;
let doctorDetailPromise: Promise<{
  default: React.ComponentType<
    React.ComponentProps<typeof import('./DoctorDetailView').DoctorDetailView>
  >;
}> | null = null;

function preloadDoctorDetailView() {
  if (!doctorDetailPromise) {
    doctorDetailPromise = import('./DoctorDetailView')
      .then((m) => {
        LoadedDoctorDetailView = m.DoctorDetailView;
        return { default: m.DoctorDetailView };
      })
      .catch((err) => {
        doctorDetailPromise = null;
        throw err;
      });
  }
  return doctorDetailPromise;
}

const LazyDoctorDetailView = lazy(preloadDoctorDetailView);

const DoctorDetailView: React.FC<
  React.ComponentProps<typeof import('./DoctorDetailView').DoctorDetailView>
> = (props) => {
  if (LoadedDoctorDetailView) {
    return <LoadedDoctorDetailView {...props} />;
  }
  return <LazyDoctorDetailView {...props} />;
};

const DEFAULT_FILTERS: DoctorFilters = {
  search: '',
  specialties: [],
  areas: [],
  hospitalIds: [],
  pharmacyIds: [],
  productIds: [],
  campIds: [],
  callSchedules: [],
  status: 'all',
  sort: 'rx_first',
  page: 1,
  pageSize: 12,
};

const DOCTOR_SORT_ORDER: readonly DoctorSortOption[] = [
  'rx_first',
  'name_asc',
  'name_desc',
  'created_desc',
];

const DOCTOR_SORT_LABELS: Record<DoctorSortOption, string> = {
  rx_first: 'Rx First',
  name_asc: 'Name A–Z',
  name_desc: 'Name Z–A',
  created_desc: 'Newest',
  updated_desc: 'Recently Updated',
};

function getNextDoctorSort(current: DoctorSortOption): DoctorSortOption {
  const idx = DOCTOR_SORT_ORDER.indexOf(current);
  return DOCTOR_SORT_ORDER[(idx + 1) % DOCTOR_SORT_ORDER.length];
}

interface DoctorsSessionFilterState {
  dayKey: string;
  initialized: boolean;
  filters: DoctorFilters;
  searchInput: string;
}

// Module-level memory keeps chosen filters intact when switching tabs,
// while resetting to today's Daily Reports camp on a full app refresh or new day.
const sessionFilterStateByOrg = new Map<string, DoctorsSessionFilterState>();

interface DoctorsScreenProps {
  onNavigateToSection?: (section: 'pharmacies' | 'hospitals' | 'camps') => void;
  onOpenProduct?: (productId: string) => void;
  selectedDoctorId: string | null;
  onSelectDoctorId: (id: string | null) => void;
}

export const DoctorsScreen: React.FC<DoctorsScreenProps> = ({
  onNavigateToSection,
  onOpenProduct,
  selectedDoctorId,
  onSelectDoctorId,
}) => {
  const { repository, activeOrg } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const orgId = activeOrg?.id ?? '';
  const { todayKey } = useCurrentDate();

  const [filters, setFilters] = useState<DoctorFilters>(() => {
    const saved = orgId ? sessionFilterStateByOrg.get(orgId) : undefined;
    if (saved && saved.dayKey === todayKey) {
      return saved.filters;
    }
    const cachedCamps = orgId ? queryClient.getQueryData<Camp[]>(['camps', orgId]) : undefined;
    if (!cachedCamps || cachedCamps.length === 0) return DEFAULT_FILTERS;
    const defaultCampName = getDefaultCampNameForDate(orgId, todayKey);
    const campIds = resolveCampIdsByName(defaultCampName, cachedCamps);
    const nextFilters = campIds.length > 0 ? { ...DEFAULT_FILTERS, campIds } : DEFAULT_FILTERS;
    if (orgId) {
      sessionFilterStateByOrg.set(orgId, {
        dayKey: todayKey,
        initialized: true,
        filters: nextFilters,
        searchInput: '',
      });
    }
    return nextFilters;
  });
  const searchInputRef = useRef<HTMLInputElement>(null);
  const savedListScrollYRef = useRef<number | null>(null);
  const shouldRestoreScrollRef = useRef(false);
  const lastScrolledDoctorIdRef = useRef<string | null>(null);
  const lastOpenedDoctorIdRef = useRef<string | null>(null);
  const [highlightedDoctorId, setHighlightedDoctorId] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState<string>(() => {
    const saved = orgId ? sessionFilterStateByOrg.get(orgId) : undefined;
    return saved && saved.dayKey === todayKey ? saved.searchInput : '';
  });

  const updateSessionFilters = (updater: DoctorFilters | ((prev: DoctorFilters) => DoctorFilters)) => {
    setFilters((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      if (orgId) {
        const cur = sessionFilterStateByOrg.get(orgId);
        sessionFilterStateByOrg.set(orgId, {
          dayKey: todayKey,
          initialized: true,
          filters: next,
          searchInput: cur && cur.dayKey === todayKey ? cur.searchInput : searchInput,
        });
      }
      return next;
    });
  };

  const updateSessionSearch = (nextSearch: string) => {
    setSearchInput(nextSearch);
    if (orgId) {
      const cur = sessionFilterStateByOrg.get(orgId);
      sessionFilterStateByOrg.set(orgId, {
        dayKey: todayKey,
        initialized: true,
        filters: cur && cur.dayKey === todayKey ? cur.filters : filters,
        searchInput: nextSearch,
      });
    }
  };

  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [addEditOpen, setAddEditOpen] = useState(false);
  const [editingDetail, setEditingDetail] = useState(false);
  const [cleaningSpecialties, setCleaningSpecialties] = useState(false);
  const [sortHint, setSortHint] = useState<DoctorSortOption | null>(null);
  const sortHintTimerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (sortHintTimerRef.current !== null) {
        window.clearTimeout(sortHintTimerRef.current);
      }
    },
    []
  );

  const handleCycleSort = () => {
    const next = getNextDoctorSort(filters.sort);
    updateSessionFilters((f) => ({ ...f, sort: next, page: 1 }));
    setSortHint(next);
    if (sortHintTimerRef.current !== null) {
      window.clearTimeout(sortHintTimerRef.current);
    }
    sortHintTimerRef.current = window.setTimeout(() => {
      setSortHint(null);
      sortHintTimerRef.current = null;
    }, 1500);
  };

  const renderSortIcon = (sort: DoctorSortOption) => {
    const cls = 'cf-icon-pop h-[18px] w-[18px] shrink-0';
    switch (sort) {
      case 'name_asc':
        return <SortAscending key={sort} weight="bold" className={cls} />;
      case 'name_desc':
        return <SortDescending key={sort} weight="bold" className={cls} />;
      case 'created_desc':
        return <Clock key={sort} weight="duotone" className={cls} />;
      case 'rx_first':
      default:
        return <Pill key={sort} weight="duotone" className={cls} />;
    }
  };

  const effectiveFilters = useMemo(
    () => ({ ...filters, search: searchInput }),
    [filters, searchInput]
  );

  // Reference datasets for filters, forms, and instant detail hydration
  const hospitalsQuery = useQuery({
    queryKey: ['hospitals', orgId],
    queryFn: () => repository.listHospitals(orgId),
    enabled: Boolean(orgId),
  });
  const pharmaciesQuery = useQuery({
    queryKey: ['pharmacies', orgId],
    queryFn: () => repository.listPharmacies(orgId),
    enabled: Boolean(orgId),
  });
  const productsQuery = useQuery({
    queryKey: ['products', orgId, 'active-catalog'],
    queryFn: () => repository.listProducts(orgId, undefined, false),
    enabled: Boolean(orgId),
  });
  const campsQuery = useQuery({
    queryKey: ['camps', orgId],
    queryFn: () => repository.listCamps(orgId),
    enabled: Boolean(orgId),
  });

  // Apply today's Daily Reports camp ONLY on initial app load/refresh, workspace switch, or new day
  useEffect(() => {
    if (!orgId) return;
    ensureMonthlyRollover(orgId, todayKey);

    const saved = sessionFilterStateByOrg.get(orgId);
    if (saved && saved.dayKey === todayKey && saved.initialized) {
      setFilters(saved.filters);
      setSearchInput(saved.searchInput);
      return;
    }

    const camps = campsQuery.data;
    if (!camps) return;

    const reportCampName = getDefaultCampNameForDate(orgId, todayKey);
    const matchedIds = resolveCampIdsByName(reportCampName, camps);
    const nextFilters: DoctorFilters = {
      ...DEFAULT_FILTERS,
      campIds: matchedIds,
      page: 1,
    };

    sessionFilterStateByOrg.set(orgId, {
      dayKey: todayKey,
      initialized: true,
      filters: nextFilters,
      searchInput: '',
    });
    setFilters(nextFilters);
    setSearchInput('');
  }, [orgId, todayKey, campsQuery.data]);

  // Full org doctor directory cached once for 0ms client-side search, filter, sort, and paging
  const directoryQuery = useQuery({
    queryKey: ['doctors-directory', orgId],
    queryFn: () =>
      repository.listDoctors(orgId, {
        ...DEFAULT_FILTERS,
        page: 1,
        pageSize: 2000,
      }),
    enabled: Boolean(orgId),
  });

  const allDoctors = directoryQuery.data?.items ?? [];

  const doctorsWithNameAsSpecialty = useMemo(() => {
    const knownNames = new Set(
      allDoctors
        .map((d) => normalizeText(stripDoctorTitle(d.name)))
        .filter((k) => k.length >= 3)
    );
    return allDoctors.filter(
      (d) => !d.archived_at && isSpecialtyLikelyDoctorName(d.specialty, d.name, knownNames)
    );
  }, [allDoctors]);

  // Share every specialty used on any active doctor so custom specialties suggest everywhere
  const existingSpecialties = useMemo(() => {
    const invalidIds = new Set(doctorsWithNameAsSpecialty.map((d) => d.id));
    const seen = new Set<string>();
    const list: string[] = [];
    for (const d of allDoctors) {
      if (d.archived_at || invalidIds.has(d.id)) continue;
      for (const spec of parseSpecialties(d.specialty)) {
        const key = spec.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        list.push(spec);
      }
    }
    return list;
  }, [allDoctors, doctorsWithNameAsSpecialty]);

  const hasAnyFilter =
    filters.campIds.length +
    filters.specialties.length +
    filters.productIds.length +
    (filters.callSchedules?.length ?? 0) +
    filters.areas.length +
    filters.hospitalIds.length +
    filters.pharmacyIds.length > 0 ||
    filters.status !== 'all' ||
    searchInput.trim().length > 0;

  const result = useMemo(
    () =>
      directoryQuery.data
        ? filterAndSortDoctors(allDoctors, {
            ...effectiveFilters,
            page: 1,
            pageSize: Math.max(1, allDoctors.length),
          })
        : undefined,
    [directoryQuery.data, allDoctors, effectiveFilters]
  );

  const filteredCounts = useMemo(() => {
    if (!result) return null;
    const pharmacyKeys = new Set<string>();
    const hospitalKeys = new Set<string>();
    for (const d of result.items) {
      if (d.linked_pharmacy_ids && d.linked_pharmacy_ids.length > 0) {
        for (const id of d.linked_pharmacy_ids) pharmacyKeys.add(id);
      } else {
        for (const name of d.linked_pharmacy_names ?? []) {
          if (name.trim()) pharmacyKeys.add(`name:${name.trim().toLowerCase()}`);
        }
      }

      if (d.primary_hospital_id) hospitalKeys.add(d.primary_hospital_id);
      if (d.linked_hospital_ids && d.linked_hospital_ids.length > 0) {
        for (const id of d.linked_hospital_ids) hospitalKeys.add(id);
      } else if (!d.primary_hospital_id && d.primary_hospital_name?.trim()) {
        hospitalKeys.add(`name:${d.primary_hospital_name.trim().toLowerCase()}`);
      }
    }
    return {
      doctors: result.total,
      pharmacies: pharmacyKeys.size,
      hospitals: hospitalKeys.size,
    };
  }, [result]);

  const selectedListItem = useMemo(
    () => (selectedDoctorId ? allDoctors.find((d) => d.id === selectedDoctorId) ?? null : null),
    [selectedDoctorId, allDoctors]
  );

  const instantDetail = useMemo(() => {
    if (!selectedListItem) return undefined;
    return buildInstantDoctorDetail(
      selectedListItem,
      hospitalsQuery.data ?? [],
      pharmaciesQuery.data ?? [],
      productsQuery.data ?? [],
      campsQuery.data ?? []
    );
  }, [selectedListItem, hospitalsQuery.data, pharmaciesQuery.data, productsQuery.data, campsQuery.data]);

  // Selected doctor detail (renders instantly with placeholderData, hydrates visits in 1 RTT)
  const detailQuery = useQuery({
    queryKey: ['doctor-detail', orgId, selectedDoctorId],
    queryFn: () => repository.getDoctorDetail(orgId, selectedDoctorId!),
    enabled: Boolean(orgId && selectedDoctorId),
    placeholderData: instantDetail,
  });

  const prefetchDoctor = (doctorId: string) => {
    void preloadDoctorDetailView().catch(() => {});
    if (!orgId) return;
    void queryClient.prefetchQuery({
      queryKey: ['doctor-detail', orgId, doctorId],
      queryFn: () => repository.getDoctorDetail(orgId, doctorId),
      staleTime: 60_000,
    });
  };

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['doctors-directory', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['doctor-detail', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['hospitals', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['pharmacies', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['products', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['camps', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['visits', orgId] });
  };

  const activeFilterCount =
    filters.campIds.length +
    filters.specialties.length +
    filters.productIds.length +
    (filters.callSchedules?.length ?? 0);

  const activeCampNames = useMemo(() => {
    if (filters.campIds.length === 0) return [];
    const camps = campsQuery.data ?? [];
    const nameById = new Map(camps.map((c) => [c.id, c.name]));
    return filters.campIds.map((id) => nameById.get(id)).filter((n): n is string => Boolean(n));
  }, [filters.campIds, campsQuery.data]);

  const clearFilters = () => {
    setSearchInput('');
    setFilters(DEFAULT_FILTERS);
    if (orgId) {
      sessionFilterStateByOrg.set(orgId, {
        dayKey: todayKey,
        initialized: true,
        filters: DEFAULT_FILTERS,
        searchInput: '',
      });
    }
  };

  const handleClearInvalidSpecialties = async () => {
    if (!orgId || doctorsWithNameAsSpecialty.length === 0) return;
    setCleaningSpecialties(true);
    let cleaned = 0;
    try {
      for (const d of doctorsWithNameAsSpecialty) {
        await repository.updateDoctor(orgId, d.id, {
          name: d.name,
          specialty: null,
          qualification: d.qualification,
          registration_number: d.registration_number,
          phone: d.phone,
          alternate_phone: d.alternate_phone,
          email: d.email,
          clinic_name: d.clinic_name,
          primary_hospital_id: d.primary_hospital_id,
          area: d.area,
          city: d.city,
          district: d.district,
          state: d.state,
          pin_code: d.pin_code,
          notes: d.notes,
          is_active: d.is_active,
        });
        cleaned += 1;
      }
      updateSessionFilters((f) => ({ ...f, specialties: [] }));
      invalidateAll();
      showToast('Cleared invalid specialties', {
        description: `Updated ${cleaned} doctor${cleaned === 1 ? '' : 's'}. Re-import your sheet with the Specialty column mapped to refill them.`,
      });
    } catch (err) {
      showToast('Could not clear all specialties', {
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    } finally {
      setCleaningSpecialties(false);
    }
  };

  useBackButtonHandler(Boolean(selectedDoctorId), () => onSelectDoctorId(null), 2);

  const openDoctorProfile = (doctorId: string) => {
    savedListScrollYRef.current = window.scrollY;
    lastOpenedDoctorIdRef.current = doctorId;
    shouldRestoreScrollRef.current = true;
    setHighlightedDoctorId(null);
    onSelectDoctorId(doctorId);
  };

  // Auto-scroll past the mobile header when opening a profile; restore exact list position & highlight card on return
  useLayoutEffect(() => {
    if (selectedDoctorId) {
      if (lastScrolledDoctorIdRef.current === selectedDoctorId) return;
      lastScrolledDoctorIdRef.current = selectedDoctorId;

      const scrollToProfileTop = () => {
        window.scrollTo({ top: 0, behavior: 'auto' });
      };

      scrollToProfileTop();
      const raf = window.requestAnimationFrame(scrollToProfileTop);
      return () => window.cancelAnimationFrame(raf);
    }

    lastScrolledDoctorIdRef.current = null;
    if (shouldRestoreScrollRef.current) {
      shouldRestoreScrollRef.current = false;
      const targetY = savedListScrollYRef.current;
      savedListScrollYRef.current = null;
      const returningId = lastOpenedDoctorIdRef.current;
      if (returningId) {
        setHighlightedDoctorId(returningId);
      }
      if (targetY !== null) {
        window.scrollTo({ top: targetY, behavior: 'auto' });
        const raf = window.requestAnimationFrame(() => {
          window.scrollTo({ top: targetY, behavior: 'auto' });
        });
        const highlightTimer = returningId
          ? window.setTimeout(() => setHighlightedDoctorId((cur) => (cur === returningId ? null : cur)), 1100)
          : null;
        return () => {
          window.cancelAnimationFrame(raf);
          if (highlightTimer !== null) window.clearTimeout(highlightTimer);
        };
      }
      if (returningId) {
        const highlightTimer = window.setTimeout(
          () => setHighlightedDoctorId((cur) => (cur === returningId ? null : cur)),
          1100
        );
        return () => window.clearTimeout(highlightTimer);
      }
    }
  }, [selectedDoctorId]);

  // Detail screen view
  if (selectedDoctorId && detailQuery.isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-6 w-32 animate-pulse rounded bg-slate-200" />
        <div className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (selectedDoctorId && detailQuery.data) {
    const doc = detailQuery.data;
    return (
      <>
        <div key={doc.id} className="cf-page-in">
          <Suspense
            fallback={
              <div className="space-y-4">
                <div className="h-6 w-32 animate-pulse rounded bg-slate-200" />
                <div className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white" />
              </div>
            }
          >
            <DoctorDetailView
              doctor={doc}
              onBack={() => onSelectDoctorId(null)}
              onEdit={() => {
                setEditingDetail(true);
                setAddEditOpen(true);
              }}
              onDeleted={() => {
                onSelectDoctorId(null);
                invalidateAll();
              }}
              onOpenProduct={onOpenProduct}
            />
          </Suspense>
        </div>

        {addEditOpen && editingDetail && (
          <Suspense fallback={null}>
            <DoctorFormModal
              open
              onClose={() => {
                setAddEditOpen(false);
                setEditingDetail(false);
              }}
              existingDoctor={doc}
              hospitals={hospitalsQuery.data ?? []}
              pharmacies={pharmaciesQuery.data ?? []}
              products={productsQuery.data ?? []}
              camps={campsQuery.data ?? []}
              existingSpecialties={existingSpecialties}
              onSaved={() => invalidateAll()}
              onEntitiesUpdated={invalidateAll}
            />
          </Suspense>
        )}
      </>
    );
  }

  const workspaceCounts = {
    doctors: directoryQuery.data?.total ?? 0,
    pharmacies: pharmaciesQuery.data?.length ?? 0,
    hospitals: hospitalsQuery.data?.length ?? 0,
  };
  const counts = hasAnyFilter && filteredCounts ? filteredCounts : workspaceCounts;
  const countsLoading = directoryQuery.isLoading || (!hasAnyFilter && (pharmaciesQuery.isLoading || hospitalsQuery.isLoading));

  return (
    <div className="space-y-2.5 sm:space-y-3.5">
      {/* Desktop Header Row (hidden on mobile where the + action sits inline in the toolbar) */}
      <div className="hidden items-center justify-between gap-3 sm:flex">
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">Doctors</h1>
        <button
          type="button"
          onClick={() => {
            setEditingDetail(false);
            setAddEditOpen(true);
          }}
          aria-label="Add doctor"
          title="Add doctor"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-700 text-white transition-[background-color,transform] duration-150 hover:bg-blue-800 active:scale-92"
        >
          <Plus weight="bold" className="h-[18px] w-[18px]" />
        </button>
      </div>

      {/* Search, Filter, Sort (& Mobile Add) Single-Row Toolbar */}
      <div className="flex items-center gap-2 sm:gap-2.5">
        <h1 className="sr-only sm:hidden">Doctors</h1>
        <div className="relative min-w-0 flex-1">
          <MagnifyingGlass className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            ref={searchInputRef}
            type="search"
            value={searchInput}
            onChange={(e) => {
              updateSessionSearch(e.target.value);
              updateSessionFilters((f) => ({ ...f, page: 1 }));
            }}
            placeholder="Search doctors..."
            aria-label="Search doctors"
            className="h-11 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />
          {searchInput && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                updateSessionSearch('');
                updateSessionFilters((f) => ({ ...f, page: 1 }));
                searchInputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setFilterSheetOpen(true)}
          aria-label={activeFilterCount > 0 ? `Filters (${activeFilterCount} active)` : 'Filters'}
          title="Filters"
          className={`inline-flex h-11 shrink-0 items-center justify-center rounded-lg border text-sm font-medium transition-[background-color,border-color,color,transform] duration-150 active:scale-95 whitespace-nowrap sm:gap-2 sm:px-3.5 ${
            activeFilterCount > 0
              ? 'border-blue-700 bg-blue-50 px-2.5 gap-1.5 text-blue-800'
              : 'w-11 border-slate-200 bg-white text-slate-700 hover:bg-slate-50 sm:w-auto'
          }`}
        >
          <SlidersHorizontal weight={activeFilterCount > 0 ? 'duotone' : 'regular'} className="h-[18px] w-[18px] shrink-0" />
          <span className="hidden sm:inline">Filters</span>
          {activeFilterCount > 0 && (
            <span className="tabular-nums text-xs font-semibold">{activeFilterCount}</span>
          )}
        </button>

        <div className="relative shrink-0">
          <button
            type="button"
            onClick={handleCycleSort}
            aria-label={`Sort: ${DOCTOR_SORT_LABELS[filters.sort]}. Tap to change.`}
            title={`Sort: ${DOCTOR_SORT_LABELS[filters.sort]} (tap to switch)`}
            className={`cf-press inline-flex h-11 w-11 items-center justify-center rounded-lg border ${
              filters.sort !== DEFAULT_FILTERS.sort
                ? 'border-blue-700 bg-blue-50 text-blue-800 shadow-xs'
                : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
            }`}
          >
            {renderSortIcon(filters.sort)}
          </button>
          {sortHint && (
            <span
              key={sortHint}
              role="status"
              aria-live="polite"
              className="cf-banner-in pointer-events-none absolute right-0 top-[calc(100%+6px)] z-20 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 shadow-lg"
            >
              {DOCTOR_SORT_LABELS[sortHint]}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingDetail(false);
            setAddEditOpen(true);
          }}
          aria-label="Add doctor"
          title="Add doctor"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-blue-700 text-white transition-[background-color,transform] duration-150 hover:bg-blue-800 active:scale-92 sm:hidden"
        >
          <Plus weight="bold" className="h-[18px] w-[18px]" />
        </button>
      </div>

      {/* Inline Summary Strip (reacts dynamically to search & filters) */}
      <section aria-label="Workspace summary" className="grid grid-cols-3 gap-2 sm:gap-3">
        <div className="flex h-11 items-center justify-between gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 sm:px-3.5">
          <p className="truncate text-[11px] font-medium text-slate-500 sm:text-xs">
            <span className="sm:hidden">Doctors</span>
            <span className="hidden sm:inline">{hasAnyFilter ? 'Matching Doctors' : 'Total Doctors'}</span>
          </p>
          <p className="shrink-0 font-display text-sm font-semibold text-slate-900 tabular-nums sm:text-base">
            {countsLoading ? '—' : counts.doctors}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigateToSection?.('pharmacies')}
          className="flex h-11 items-center justify-between gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-left transition-[border-color,background-color,transform] duration-150 hover:border-blue-200 active:scale-[0.97] sm:px-3.5"
        >
          <p className="truncate text-[11px] font-medium text-slate-500 sm:text-xs">
            <span className="sm:hidden">Pharmacies</span>
            <span className="hidden sm:inline">{hasAnyFilter ? 'Linked Pharmacies' : 'Total Pharmacies'}</span>
          </p>
          <p className="shrink-0 font-display text-sm font-semibold text-slate-900 tabular-nums sm:text-base">
            {countsLoading ? '—' : counts.pharmacies}
          </p>
        </button>
        <button
          type="button"
          onClick={() => onNavigateToSection?.('hospitals')}
          className="flex h-11 items-center justify-between gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-left transition-[border-color,background-color,transform] duration-150 hover:border-blue-200 active:scale-[0.97] sm:px-3.5"
        >
          <p className="truncate text-[11px] font-medium text-slate-500 sm:text-xs">
            <span className="sm:hidden">Hospitals</span>
            <span className="hidden sm:inline">{hasAnyFilter ? 'Linked Hospitals' : 'Total Hospitals'}</span>
          </p>
          <p className="shrink-0 font-display text-sm font-semibold text-slate-900 tabular-nums sm:text-base">
            {countsLoading ? '—' : counts.hospitals}
          </p>
        </button>
      </section>

      {/* Active Filter Summary */}
      {(hasAnyFilter || filters.sort !== DEFAULT_FILTERS.sort) && (
        <div className="cf-banner-in flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 sm:text-xs">
          {activeCampNames.length > 0 && (
            <>
              <span className="font-medium text-blue-700">{activeCampNames.join(', ')}</span>
              <span aria-hidden="true">·</span>
            </>
          )}
          {hasAnyFilter && (
            <span>
              <strong className="font-semibold text-slate-900 tabular-nums">{result?.total ?? 0}</strong> matching doctor{result?.total === 1 ? '' : 's'}
            </span>
          )}
          {hasAnyFilter && filters.sort !== DEFAULT_FILTERS.sort && (
            <span aria-hidden="true">·</span>
          )}
          {filters.sort !== DEFAULT_FILTERS.sort && (
            <span className="font-medium text-blue-700">
              {DOCTOR_SORT_LABELS[filters.sort]}
            </span>
          )}
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={clearFilters}
            className="font-medium text-blue-700 hover:text-blue-800"
          >
            {hasAnyFilter ? 'Clear filters' : 'Reset sort'}
          </button>
        </div>
      )}

      {/* One-click fix for specialties that contain doctor names */}
      {doctorsWithNameAsSpecialty.length > 0 && (
        <div className="cf-banner-in flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-[11px] text-amber-900 sm:text-xs">
          <div className="flex items-start gap-2 min-w-0">
            <Warning weight="duotone" className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <p>
              <strong className="font-semibold tabular-nums">{doctorsWithNameAsSpecialty.length}</strong> doctor{doctorsWithNameAsSpecialty.length === 1 ? ' has' : 's have'} a doctor name saved as their specialty.
              Clear them now, then re-import with the right Specialty column if needed.
            </p>
          </div>
          <button
            type="button"
            disabled={cleaningSpecialties}
            onClick={() => void handleClearInvalidSpecialties()}
            className="shrink-0 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50 whitespace-nowrap"
          >
            {cleaningSpecialties ? 'Clearing...' : 'Clear invalid specialties'}
          </button>
        </div>
      )}

      {/* Doctor Cards */}
      <section aria-label="Doctor cards">
        {directoryQuery.isLoading ? (
          <div className="grid grid-cols-1 gap-2 sm:gap-3 lg:grid-cols-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 space-y-2">
                    <div className="h-4 w-44 animate-pulse rounded bg-slate-100" />
                    <div className="h-3 w-32 animate-pulse rounded bg-slate-100" />
                  </div>
                </div>
                <div className="mt-4 space-y-2">
                  <div className="h-3 w-56 animate-pulse rounded bg-slate-100" />
                  <div className="h-3 w-48 animate-pulse rounded bg-slate-100" />
                  <div className="h-3 w-64 max-w-full animate-pulse rounded bg-slate-100" />
                </div>
              </div>
            ))}
          </div>
        ) : directoryQuery.isError ? (
          <div className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center">
            <p className="text-sm font-medium text-rose-700">Could not load doctors.</p>
            <p className="mt-1 text-xs text-slate-500">
              {directoryQuery.error instanceof Error ? directoryQuery.error.message : 'Check your connection and retry.'}
            </p>
            <button
              type="button"
              onClick={() => void directoryQuery.refetch()}
              className="mt-4 min-h-[40px] rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Retry
            </button>
          </div>
        ) : !result || result.items.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center">
            <p className="text-sm font-semibold text-slate-900">
              {hasAnyFilter ? 'No doctors match your current filters' : 'No doctors added yet'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {hasAnyFilter
                ? 'Try clearing a filter or broadening your search term.'
                : 'Add your first doctor to start building your territory directory.'}
            </p>
            <div className="mt-4 flex items-center justify-center gap-2">
              {hasAnyFilter ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Clear filters
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setEditingDetail(false);
                    setAddEditOpen(true);
                  }}
                  aria-label="Add doctor"
                  title="Add doctor"
                  className="inline-flex h-[40px] w-[40px] items-center justify-center rounded-lg bg-blue-700 text-white hover:bg-blue-800"
                >
                  <Plus weight="bold" className="h-5 w-5" />
                </button>
              )}
            </div>
          </div>
        ) : (
          <ul className="cf-stagger grid grid-cols-1 gap-2 sm:gap-3 lg:grid-cols-2">
            {result.items.map((doc) => {
              const hospitalName = doc.primary_hospital_name || doc.clinic_name || null;
              const pharmacyName = doc.linked_pharmacy_names[0] ?? null;
              const productNames = doc.linked_product_names ?? [];
              const meta = parseDoctorMeta(doc.notes);
              const effectiveStatus = getEffectivePrescriberStatus(meta.prescriberStatus, productNames.length);
              const isRx = effectiveStatus.toLowerCase() === 'rx';

              return (
                <li
                  key={doc.id}
                  data-prescriber-status={isRx ? 'Rx' : effectiveStatus || 'unset'}
                  onMouseEnter={() => prefetchDoctor(doc.id)}
                  onPointerDown={() => prefetchDoctor(doc.id)}
                  onTouchStart={() => prefetchDoctor(doc.id)}
                  onFocus={() => prefetchDoctor(doc.id)}
                  className={`group flex flex-col rounded-2xl border transition-[background-color,border-color,box-shadow,transform] duration-150 active:scale-[0.988] sm:hover:-translate-y-0.5 sm:hover:shadow-sm ${
                    isRx
                      ? 'border-blue-300 bg-blue-50/55 hover:border-blue-400 hover:bg-blue-50/80'
                      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                  } ${highlightedDoctorId === doc.id ? 'cf-card-return-highlight' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => openDoctorProfile(doc.id)}
                    aria-label={`Open ${doc.name} profile`}
                    className="flex w-full flex-col p-3 text-left sm:p-4"
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="text-[15px] font-semibold leading-snug text-slate-900">
                          {doc.name}
                        </p>
                        {doc.specialty && (
                          <p className="mt-0.5 text-xs font-medium text-slate-600">
                            {doc.specialty}
                          </p>
                        )}
                      </div>

                      {effectiveStatus && (
                        <span
                          className={`shrink-0 whitespace-nowrap pt-0.5 text-xs tracking-wide ${
                            isRx
                              ? 'font-bold text-blue-700'
                              : 'font-medium text-slate-500'
                          }`}
                        >
                          {effectiveStatus}
                        </span>
                      )}
                    </div>

                    {(hospitalName || pharmacyName || productNames.length > 0) && (
                      <div className="mt-2 space-y-0.5 text-xs sm:mt-2.5 sm:space-y-1">
                        {hospitalName && (
                          <div className="flex items-center gap-2 min-w-0">
                            <Hospital weight={isRx ? 'duotone' : 'regular'} className={`h-3.5 w-3.5 shrink-0 ${isRx ? 'text-blue-600' : 'text-slate-400'}`} aria-hidden="true" />
                            <span className="min-w-0 truncate font-medium text-slate-800">
                              {hospitalName}
                            </span>
                          </div>
                        )}

                        {pharmacyName && (
                          <div className="flex items-center gap-2 min-w-0">
                            <Storefront weight={isRx ? 'duotone' : 'regular'} className={`h-3.5 w-3.5 shrink-0 ${isRx ? 'text-blue-600' : 'text-slate-400'}`} aria-hidden="true" />
                            <span className="min-w-0 truncate font-medium text-slate-700">
                              {pharmacyName}
                            </span>
                          </div>
                        )}

                        {productNames.length > 0 && (
                          <div className="flex items-start gap-2 min-w-0">
                            <Pill weight={isRx ? 'duotone' : 'regular'} className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${isRx ? 'text-blue-600' : 'text-slate-400'}`} aria-hidden="true" />
                            <span
                              className={`min-w-0 leading-relaxed ${
                                isRx
                                  ? 'font-semibold text-blue-950'
                                  : 'font-medium text-slate-800'
                              }`}
                            >
                              {productNames.join(', ')}
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Modals */}
      {filterSheetOpen && (
        <Suspense fallback={null}>
          <DoctorFiltersSheet
            open
            onClose={() => setFilterSheetOpen(false)}
            filters={filters}
            doctors={allDoctors}
            products={productsQuery.data ?? []}
            camps={campsQuery.data ?? []}
            onApply={(patch) => updateSessionFilters((f) => ({ ...f, ...patch }))}
            onClearAll={clearFilters}
          />
        </Suspense>
      )}

      {addEditOpen && !editingDetail && (
        <Suspense fallback={null}>
          <DoctorFormModal
            open
            onClose={() => setAddEditOpen(false)}
            hospitals={hospitalsQuery.data ?? []}
            pharmacies={pharmaciesQuery.data ?? []}
            products={productsQuery.data ?? []}
            camps={campsQuery.data ?? []}
            existingSpecialties={existingSpecialties}
            onSaved={() => invalidateAll()}
            onEntitiesUpdated={invalidateAll}
          />
        </Suspense>
      )}
    </div>
  );
};
