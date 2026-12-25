import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Building2,
  ChevronDown,
  ChevronRight,
  Pill,
  Plus,
  Search,
  SlidersHorizontal,
  Store,
  X,
} from 'lucide-react';
import type { DoctorFilters, DoctorSortOption } from '../../types/crm';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../ui/Toast';
import { parseDoctorMeta } from '../../lib/doctors/doctorMeta';
import { buildInstantDoctorDetail, filterAndSortDoctors } from '../../lib/doctors/doctorFilter';
import { isSpecialtyLikelyDoctorName } from '../../lib/import/mapper';
import { normalizeText, stripDoctorTitle } from '../../lib/utils/format';
import { DoctorFiltersSheet } from './DoctorFiltersSheet';
import { DoctorFormModal } from './DoctorFormModal';
import { DoctorDetailView } from './DoctorDetailView';

const DEFAULT_FILTERS: DoctorFilters = {
  search: '',
  specialties: [],
  areas: [],
  hospitalIds: [],
  pharmacyIds: [],
  productIds: [],
  campIds: [],
  status: 'all',
  sort: 'rx_first',
  page: 1,
  pageSize: 12,
};

interface DoctorsScreenProps {
  onNavigateToSection?: (section: 'pharmacies' | 'hospitals' | 'camps') => void;
  selectedDoctorId: string | null;
  onSelectDoctorId: (id: string | null) => void;
}

export const DoctorsScreen: React.FC<DoctorsScreenProps> = ({
  onNavigateToSection,
  selectedDoctorId,
  onSelectDoctorId,
}) => {
  const { repository, activeOrg } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [filters, setFilters] = useState<DoctorFilters>(DEFAULT_FILTERS);
  const [searchInput, setSearchInput] = useState('');

  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [addEditOpen, setAddEditOpen] = useState(false);
  const [editingDetail, setEditingDetail] = useState(false);
  const [cleaningSpecialties, setCleaningSpecialties] = useState(false);

  const orgId = activeOrg?.id ?? '';

  const effectiveFilters = useMemo(
    () => ({ ...filters, search: searchInput }),
    [filters, searchInput]
  );

  // Compact dashboard counts
  const countsQuery = useQuery({
    queryKey: ['counts', orgId],
    queryFn: () => repository.getDashboardCounts(orgId),
    enabled: Boolean(orgId),
  });

  // Reference datasets for filters, forms, and instant detail hydration
  const facetsQuery = useQuery({
    queryKey: ['doctor-facets', orgId],
    queryFn: () => repository.getDoctorFacets(orgId),
    enabled: Boolean(orgId),
  });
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
    queryKey: ['products', orgId],
    queryFn: () => repository.listProducts(orgId, undefined, false),
    enabled: Boolean(orgId),
  });
  const campsQuery = useQuery({
    queryKey: ['camps', orgId],
    queryFn: () => repository.listCamps(orgId),
    enabled: Boolean(orgId),
  });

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

  const hasAnyFilter =
    filters.campIds.length +
    filters.specialties.length +
    filters.productIds.length +
    filters.areas.length +
    filters.hospitalIds.length +
    filters.pharmacyIds.length > 0 ||
    filters.status !== 'all' ||
    searchInput.trim().length > 0;

  const filteredAll = useMemo(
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

  const result = filteredAll;

  const filteredCounts = useMemo(() => {
    if (!filteredAll) return null;
    const pharmacyKeys = new Set<string>();
    const hospitalKeys = new Set<string>();
    for (const d of filteredAll.items) {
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
      doctors: filteredAll.total,
      pharmacies: pharmacyKeys.size,
      hospitals: hospitalKeys.size,
    };
  }, [filteredAll]);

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
    if (!orgId) return;
    void queryClient.prefetchQuery({
      queryKey: ['doctor-detail', orgId, doctorId],
      queryFn: () => repository.getDoctorDetail(orgId, doctorId),
      staleTime: 60_000,
    });
  };

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['doctors-directory', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['doctors', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['counts', orgId] });
    void queryClient.invalidateQueries({ queryKey: ['doctor-facets', orgId] });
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
    filters.productIds.length;

  const clearFilters = () => {
    setSearchInput('');
    setFilters(DEFAULT_FILTERS);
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
          address: d.address,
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
      setFilters((f) => ({ ...f, specialties: [] }));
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
        <DoctorDetailView
          doctor={doc}
          allProducts={productsQuery.data ?? []}
          onBack={() => onSelectDoctorId(null)}
          onEdit={() => {
            setEditingDetail(true);
            setAddEditOpen(true);
          }}
          onDeleted={() => {
            onSelectDoctorId(null);
            invalidateAll();
          }}
          onRefresh={invalidateAll}
          onOpenDirectory={(section) => onNavigateToSection?.(section)}
        />

        <DoctorFormModal
          open={addEditOpen && editingDetail}
          onClose={() => {
            setAddEditOpen(false);
            setEditingDetail(false);
          }}
          existingDoctor={doc}
          hospitals={hospitalsQuery.data ?? []}
          pharmacies={pharmaciesQuery.data ?? []}
          products={productsQuery.data ?? []}
          camps={campsQuery.data ?? []}
          onSaved={() => invalidateAll()}
          onEntitiesUpdated={invalidateAll}
        />
      </>
    );
  }

  const workspaceCounts = countsQuery.data ?? {
    doctors: directoryQuery.data?.total ?? 0,
    pharmacies: pharmaciesQuery.data?.length ?? 0,
    hospitals: hospitalsQuery.data?.length ?? 0,
  };
  const counts = hasAnyFilter && filteredCounts ? filteredCounts : workspaceCounts;
  const countsLoading = hasAnyFilter ? directoryQuery.isLoading : countsQuery.isLoading;

  return (
    <div className="space-y-4 md:space-y-5">
      {/* Page Title & Primary Action */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 md:text-2xl">Doctors</h1>
          <p className="mt-0.5 hidden text-xs text-slate-500 sm:block">
            Manage prescribers, linked pharmacies, hospitals, products, and call history.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingDetail(false);
            setAddEditOpen(true);
          }}
          aria-label="Add doctor"
          title="Add doctor"
          className="inline-flex h-[42px] w-[42px] items-center justify-center rounded-lg bg-blue-700 text-white transition-colors hover:bg-blue-800 shrink-0"
        >
          <Plus className="h-5 w-5" />
        </button>
      </div>

      {/* Compact Summary Cards (react dynamically to search & filters) */}
      <section aria-label="Workspace summary" className="grid grid-cols-3 gap-2.5 md:gap-4">
        <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 md:px-4 md:py-3">
          <p className="text-[11px] font-medium text-slate-500 md:text-xs">
            <span className="sm:hidden">Doctors</span>
            <span className="hidden sm:inline">{hasAnyFilter ? 'Matching Doctors' : 'Total Doctors'}</span>
          </p>
          <p className="mt-0.5 font-display text-lg font-semibold text-slate-900 tabular-nums md:text-2xl">
            {countsLoading ? '—' : counts.doctors}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigateToSection?.('pharmacies')}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left transition-colors hover:border-blue-200 md:px-4 md:py-3"
        >
          <p className="text-[11px] font-medium text-slate-500 md:text-xs">
            <span className="sm:hidden">Pharmacies</span>
            <span className="hidden sm:inline">{hasAnyFilter ? 'Linked Pharmacies' : 'Total Pharmacies'}</span>
          </p>
          <p className="mt-0.5 font-display text-lg font-semibold text-slate-900 tabular-nums md:text-2xl">
            {countsLoading ? '—' : counts.pharmacies}
          </p>
        </button>
        <button
          type="button"
          onClick={() => onNavigateToSection?.('hospitals')}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left transition-colors hover:border-blue-200 md:px-4 md:py-3"
        >
          <p className="text-[11px] font-medium text-slate-500 md:text-xs">
            <span className="sm:hidden">Hospitals</span>
            <span className="hidden sm:inline">{hasAnyFilter ? 'Linked Hospitals' : 'Total Hospitals'}</span>
          </p>
          <p className="mt-0.5 font-display text-lg font-semibold text-slate-900 tabular-nums md:text-2xl">
            {countsLoading ? '—' : counts.hospitals}
          </p>
        </button>
      </section>

      {/* Search, Filter & Sort Toolbar */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => {
              setSearchInput(e.target.value);
              setFilters((f) => ({ ...f, page: 1 }));
            }}
            placeholder="Search doctor, specialty, hospital..."
            aria-label="Search doctors"
            className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => setSearchInput('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setFilterSheetOpen(true)}
            className={`inline-flex h-11 items-center gap-1.5 rounded-xl border px-3.5 text-sm font-medium transition-colors whitespace-nowrap ${
              activeFilterCount > 0
                ? 'border-blue-700 bg-blue-50 text-blue-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
            Filters
            {activeFilterCount > 0 && (
              <span className="ml-0.5 tabular-nums text-xs font-semibold">({activeFilterCount})</span>
            )}
          </button>

          <div className="relative shrink-0">
            <select
              aria-label="Sort doctors"
              value={filters.sort}
              onChange={(e) => setFilters((f) => ({ ...f, sort: e.target.value as DoctorSortOption, page: 1 }))}
              className="h-11 appearance-none rounded-xl border border-slate-200 bg-white pl-3.5 pr-9 text-sm font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
            >
              <option value="rx_first">Prescribers First</option>
              <option value="name_asc">Name</option>
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          </div>
        </div>
      </div>

      {/* Active Filter Summary */}
      {hasAnyFilter && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <span>
            Showing <strong className="font-semibold text-slate-900 tabular-nums">{result?.total ?? 0}</strong> matching doctor{result?.total === 1 ? '' : 's'}
          </span>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={clearFilters}
            className="font-medium text-blue-700 hover:text-blue-800"
          >
            Clear filters
          </button>
        </div>
      )}

      {/* One-click fix for specialties that contain doctor names */}
      {doctorsWithNameAsSpecialty.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-900">
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <p>
              <strong className="font-semibold tabular-nums">{doctorsWithNameAsSpecialty.length}</strong> doctor{doctorsWithNameAsSpecialty.length === 1 ? ' has' : 's have'} a doctor name saved as their specialty.
              Clear them now, then re-import with the right Specialty column if needed.
            </p>
          </div>
          <button
            type="button"
            disabled={cleaningSpecialties}
            onClick={() => void handleClearInvalidSpecialties()}
            className="min-h-[36px] shrink-0 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50 whitespace-nowrap"
          >
            {cleaningSpecialties ? 'Clearing...' : 'Clear invalid specialties'}
          </button>
        </div>
      )}

      {/* Doctor Cards */}
      <section aria-label="Doctor cards">
        {directoryQuery.isLoading ? (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="rounded-2xl border border-slate-200 bg-white p-4">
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
                : 'Add your first doctor or import your existing spreadsheet from Import Data.'}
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
                  <Plus className="h-5 w-5" />
                </button>
              )}
            </div>
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {result.items.map((doc) => {
              const hospitalName = doc.primary_hospital_name || doc.clinic_name || null;
              const pharmacyName = doc.linked_pharmacy_names[0] ?? null;
              const productNames = doc.linked_product_names ?? [];
              const meta = parseDoctorMeta(doc.notes);
              const isRx = meta.prescriberStatus.toLowerCase() === 'rx';
              const footerParts = [meta.callSchedule, doc.phone].filter(Boolean);

              return (
                <li
                  key={doc.id}
                  data-prescriber-status={isRx ? 'Rx' : meta.prescriberStatus || 'unset'}
                  onMouseEnter={() => prefetchDoctor(doc.id)}
                  onPointerDown={() => prefetchDoctor(doc.id)}
                  onFocus={() => prefetchDoctor(doc.id)}
                  className={`group flex flex-col rounded-2xl border transition-colors ${
                    isRx
                      ? 'border-blue-300 bg-blue-50/55 hover:border-blue-400 hover:bg-blue-50/80'
                      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                  }`}
                >
                  <div className="flex items-start gap-2 p-4">
                    <button
                      type="button"
                      onClick={() => onSelectDoctorId(doc.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <p className="text-[15px] font-semibold leading-snug text-slate-900">
                          {doc.name}
                        </p>
                        {meta.prescriberStatus && (
                          <span
                            className={`text-xs tracking-wide ${
                              isRx
                                ? 'font-bold text-blue-700'
                                : 'font-medium text-slate-500'
                            }`}
                          >
                            {meta.prescriberStatus}
                          </span>
                        )}
                      </div>

                      {doc.specialty && (
                        <p className="mt-0.5 text-xs font-medium text-slate-600">
                          {doc.specialty}
                        </p>
                      )}

                      {(hospitalName || pharmacyName || productNames.length > 0) && (
                        <div className="mt-2.5 space-y-1 text-xs">
                          {hospitalName && (
                            <div className="flex items-center gap-2 min-w-0">
                              <Building2 className={`h-3.5 w-3.5 shrink-0 ${isRx ? 'text-blue-500' : 'text-slate-400'}`} aria-hidden="true" />
                              <span className="min-w-0 truncate font-medium text-slate-800">
                                {hospitalName}
                              </span>
                            </div>
                          )}

                          {pharmacyName && (
                            <div className="flex items-center gap-2 min-w-0">
                              <Store className={`h-3.5 w-3.5 shrink-0 ${isRx ? 'text-blue-500' : 'text-slate-400'}`} aria-hidden="true" />
                              <span className="min-w-0 truncate font-medium text-slate-700">
                                {pharmacyName}
                              </span>
                            </div>
                          )}

                          {productNames.length > 0 && (
                            <div className="flex items-start gap-2 min-w-0">
                              <Pill className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${isRx ? 'text-blue-600' : 'text-slate-400'}`} aria-hidden="true" />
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

                    <button
                      type="button"
                      onClick={() => onSelectDoctorId(doc.id)}
                      aria-label={`Open ${doc.name} profile`}
                      className="-mr-1 -mt-1 flex h-10 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 group-hover:text-slate-700"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>

                  {footerParts.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onSelectDoctorId(doc.id)}
                      className={`mt-auto flex flex-wrap items-center gap-x-2 gap-y-0.5 border-t px-4 py-2 text-left text-[11px] text-slate-500 ${
                        isRx ? 'border-blue-200/80' : 'border-slate-100'
                      }`}
                    >
                      {footerParts.map((part, idx) => (
                        <React.Fragment key={`${doc.id}-foot-${idx}`}>
                          {idx > 0 && <span aria-hidden="true">·</span>}
                          <span
                            className={
                              part === meta.callSchedule
                                ? 'font-medium text-slate-700 whitespace-nowrap'
                                : part === doc.phone
                                  ? 'font-mono tabular-nums whitespace-nowrap'
                                  : 'truncate'
                            }
                          >
                            {part}
                          </span>
                        </React.Fragment>
                      ))}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Modals */}
      <DoctorFiltersSheet
        open={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        filters={filters}
        doctors={allDoctors}
        facets={facetsQuery.data ?? { specialties: [], areas: [] }}
        hospitals={hospitalsQuery.data ?? []}
        pharmacies={pharmaciesQuery.data ?? []}
        products={productsQuery.data ?? []}
        camps={campsQuery.data ?? []}
        onApply={(patch) => setFilters((f) => ({ ...f, ...patch }))}
        onClearAll={clearFilters}
      />

      <DoctorFormModal
        open={addEditOpen && !editingDetail}
        onClose={() => setAddEditOpen(false)}
        hospitals={hospitalsQuery.data ?? []}
        pharmacies={pharmaciesQuery.data ?? []}
        products={productsQuery.data ?? []}
        camps={campsQuery.data ?? []}
        onSaved={() => invalidateAll()}
        onEntitiesUpdated={invalidateAll}
      />
    </div>
  );
};
