import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown,
  ChevronRight,
  Phone,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { DoctorFilters, DoctorSortOption } from '../../types/crm';
import { useAuth } from '../../context/AuthContext';
import { useDebounce } from '../../hooks/useOnlineStatus';
import { formatPhoneHref, getInitials, joinLocation } from '../../lib/utils/format';
import { parseDoctorMeta } from '../../lib/doctors/doctorMeta';
import { DoctorFiltersSheet } from './DoctorFiltersSheet';
import { DoctorFormModal } from './DoctorFormModal';
import { DoctorDetailView } from './DoctorDetailView';
import { VisitFormModal } from '../visits/VisitFormModal';

const DEFAULT_FILTERS: DoctorFilters = {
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
  const queryClient = useQueryClient();

  const [filters, setFilters] = useState<DoctorFilters>(DEFAULT_FILTERS);
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebounce(searchInput, 250);

  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [addEditOpen, setAddEditOpen] = useState(false);
  const [editingDetail, setEditingDetail] = useState(false);
  const [visitModalOpen, setVisitModalOpen] = useState(false);

  const orgId = activeOrg?.id ?? '';

  const effectiveFilters = useMemo(
    () => ({ ...filters, search: debouncedSearch }),
    [filters, debouncedSearch]
  );

  // Compact dashboard counts
  const countsQuery = useQuery({
    queryKey: ['counts', orgId],
    queryFn: () => repository.getDashboardCounts(orgId),
    enabled: Boolean(orgId),
  });

  // Reference datasets for filters and forms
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

  // Paginated Doctors listing
  const doctorsQuery = useQuery({
    queryKey: ['doctors', orgId, effectiveFilters],
    queryFn: () => repository.listDoctors(orgId, effectiveFilters),
    enabled: Boolean(orgId),
  });

  // Selected doctor detail
  const detailQuery = useQuery({
    queryKey: ['doctor-detail', orgId, selectedDoctorId],
    queryFn: () => repository.getDoctorDetail(orgId, selectedDoctorId!),
    enabled: Boolean(orgId && selectedDoctorId),
  });

  const invalidateAll = () => {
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
    filters.specialties.length +
    filters.areas.length +
    filters.hospitalIds.length +
    filters.pharmacyIds.length +
    filters.productIds.length +
    filters.campIds.length +
    (filters.status !== 'all' ? 1 : 0);

  const hasAnyFilter = activeFilterCount > 0 || searchInput.trim().length > 0;

  const clearFilters = () => {
    setSearchInput('');
    setFilters(DEFAULT_FILTERS);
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
          allPharmacies={pharmaciesQuery.data ?? []}
          allHospitals={hospitalsQuery.data ?? []}
          allCamps={campsQuery.data ?? []}
          onBack={() => onSelectDoctorId(null)}
          onEdit={() => {
            setEditingDetail(true);
            setAddEditOpen(true);
          }}
          onRecordVisit={() => setVisitModalOpen(true)}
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

        <VisitFormModal
          open={visitModalOpen}
          onClose={() => setVisitModalOpen(false)}
          defaultDoctorId={doc.id}
          doctors={[{ id: doc.id, name: doc.name, specialty: doc.specialty, city: doc.city, area: doc.area }]}
          products={productsQuery.data ?? []}
          onSaved={invalidateAll}
        />
      </>
    );
  }

  const counts = countsQuery.data ?? { doctors: 0, pharmacies: 0, hospitals: 0 };
  const result = doctorsQuery.data;
  const totalPages = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1;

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
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Add Doctor
        </button>
      </div>

      {/* Compact Summary Cards (Total Doctors, Total Pharmacies, Total Hospitals) */}
      <section aria-label="Workspace summary" className="grid grid-cols-3 gap-2.5 md:gap-4">
        <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 md:px-4 md:py-3">
          <p className="text-[11px] font-medium text-slate-500 md:text-xs">
            <span className="sm:hidden">Doctors</span>
            <span className="hidden sm:inline">Total Doctors</span>
          </p>
          <p className="mt-0.5 font-display text-lg font-semibold text-slate-900 tabular-nums md:text-2xl">
            {countsQuery.isLoading ? '—' : counts.doctors}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigateToSection?.('pharmacies')}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left transition-colors hover:border-blue-200 md:px-4 md:py-3"
        >
          <p className="text-[11px] font-medium text-slate-500 md:text-xs">
            <span className="sm:hidden">Pharmacies</span>
            <span className="hidden sm:inline">Total Pharmacies</span>
          </p>
          <p className="mt-0.5 font-display text-lg font-semibold text-slate-900 tabular-nums md:text-2xl">
            {countsQuery.isLoading ? '—' : counts.pharmacies}
          </p>
        </button>
        <button
          type="button"
          onClick={() => onNavigateToSection?.('hospitals')}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left transition-colors hover:border-blue-200 md:px-4 md:py-3"
        >
          <p className="text-[11px] font-medium text-slate-500 md:text-xs">
            <span className="sm:hidden">Hospitals</span>
            <span className="hidden sm:inline">Total Hospitals</span>
          </p>
          <p className="mt-0.5 font-display text-lg font-semibold text-slate-900 tabular-nums md:text-2xl">
            {countsQuery.isLoading ? '—' : counts.hospitals}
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
            placeholder="Search doctor, specialty, phone, hospital, area..."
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
              <option value="name_asc">Name A–Z</option>
              <option value="name_desc">Name Z–A</option>
              <option value="updated_desc">Recently Updated</option>
              <option value="created_desc">Recently Added</option>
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

      {/* Doctor List */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {doctorsQuery.isLoading ? (
          <div className="divide-y divide-slate-100">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3.5 px-4 py-4 md:px-5">
                <div className="h-10 w-10 animate-pulse rounded-xl bg-slate-100" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-48 animate-pulse rounded bg-slate-100" />
                  <div className="h-3 w-72 max-w-full animate-pulse rounded bg-slate-100" />
                </div>
              </div>
            ))}
          </div>
        ) : doctorsQuery.isError ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-rose-700">Could not load doctors.</p>
            <p className="mt-1 text-xs text-slate-500">
              {doctorsQuery.error instanceof Error ? doctorsQuery.error.message : 'Check your connection and retry.'}
            </p>
            <button
              type="button"
              onClick={() => void doctorsQuery.refetch()}
              className="mt-4 min-h-[40px] rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Retry
            </button>
          </div>
        ) : !result || result.items.length === 0 ? (
          <div className="px-6 py-14 text-center">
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
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800"
                >
                  <Plus className="h-4 w-4" />
                  Add Doctor
                </button>
              )}
            </div>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {result.items.map((doc) => {
              const loc = joinLocation(doc.area, doc.city);
              const workplace = doc.clinic_name || doc.primary_hospital_name;
              const phoneHref = formatPhoneHref(doc.phone);
              const meta = parseDoctorMeta(doc.notes);

              return (
                <li key={doc.id} className="group flex items-center gap-2 px-3 py-3 transition-colors hover:bg-slate-50/80 md:px-5 md:py-3.5">
                  <button
                    type="button"
                    onClick={() => onSelectDoctorId(doc.id)}
                    className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 font-display text-xs font-semibold text-blue-800">
                      {getInitials(doc.name)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <p className="truncate text-sm font-semibold text-slate-900">{doc.name}</p>
                        {meta.prescriberStatus && (
                          <span
                            className={`text-xs font-medium ${
                              meta.prescriberStatus.toLowerCase() === 'rx'
                                ? 'text-blue-700'
                                : 'text-slate-500'
                            }`}
                          >
                            {meta.prescriberStatus}
                          </span>
                        )}
                        {!doc.is_active && (
                          <span className="text-xs font-medium text-rose-700">Inactive</span>
                        )}
                      </div>

                      <p className="mt-0.5 truncate text-xs text-slate-600">
                        {[doc.specialty, workplace, loc].filter(Boolean).join(' · ') || 'Details not completed'}
                      </p>

                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                        {meta.callSchedule && (
                          <span className="whitespace-nowrap font-medium text-slate-600">{meta.callSchedule}</span>
                        )}
                        {doc.phone && <span className="font-mono tabular-nums whitespace-nowrap">{doc.phone}</span>}
                        {(doc.linked_pharmacy_count > 0 || doc.linked_product_count > 0) && (
                          <span className="whitespace-nowrap">
                            {[
                              doc.linked_pharmacy_count > 0
                                ? `${doc.linked_pharmacy_count} ${doc.linked_pharmacy_count === 1 ? 'pharmacy' : 'pharmacies'}`
                                : null,
                              doc.linked_product_count > 0
                                ? `${doc.linked_product_count} ${doc.linked_product_count === 1 ? 'product' : 'products'}`
                                : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center">
                    {phoneHref && (
                      <a
                        href={phoneHref}
                        aria-label={`Call ${doc.name}`}
                        title={`Call ${doc.name}`}
                        className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-emerald-50 hover:text-emerald-700"
                      >
                        <Phone className="h-4 w-4" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => onSelectDoctorId(doc.id)}
                      aria-label={`Open ${doc.name} profile`}
                      className="flex h-10 w-6 items-center justify-center rounded-lg text-slate-400 group-hover:text-slate-700"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Pagination */}
      {result && result.total > result.pageSize && (
        <div className="flex items-center justify-between gap-3 pt-1 text-xs text-slate-600">
          <span className="tabular-nums">
            Page {result.page} of {totalPages} · {result.total} total
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={result.page <= 1}
              onClick={() => setFilters((f) => ({ ...f, page: Math.max(1, f.page - 1) }))}
              className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={!result.hasMore}
              onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}
              className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Modals */}
      <DoctorFiltersSheet
        open={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        filters={filters}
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
