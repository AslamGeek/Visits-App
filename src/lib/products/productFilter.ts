import type { Product } from '../../types/crm';
import { getEffectiveGst, parseNumericPrice, parseProductMeta } from './productMeta';

export type ProductSortOption =
  | 'name_asc'
  | 'name_desc'
  | 'mrp_asc'
  | 'mrp_desc'
  | 'doctors_desc'
  | 'scheme_first';

export interface ProductFilters {
  search: string;
  specialties: string[];
  dosageForms: string[];
  gstRates: string[];
  schemeFilter: 'all' | 'with_scheme' | 'no_scheme';
  doctorFilter: 'all' | 'linked' | 'unlinked';
  status: 'all' | 'active' | 'inactive';
  sort: ProductSortOption;
}

export const DEFAULT_PRODUCT_FILTERS: ProductFilters = {
  search: '',
  specialties: [],
  dosageForms: [],
  gstRates: [],
  schemeFilter: 'all',
  doctorFilter: 'all',
  status: 'all',
  sort: 'doctors_desc',
};

export const PRODUCT_SORT_ORDER: readonly ProductSortOption[] = [
  'doctors_desc',
  'name_asc',
  'name_desc',
  'scheme_first',
  'mrp_asc',
  'mrp_desc',
];

export const PRODUCT_SORT_LABELS: Record<ProductSortOption, string> = {
  doctors_desc: 'Most Doctors',
  name_asc: 'Name A–Z',
  name_desc: 'Name Z–A',
  scheme_first: 'Scheme First',
  mrp_asc: 'MRP: Low–High',
  mrp_desc: 'MRP: High–Low',
};

export function getNextProductSort(current: ProductSortOption): ProductSortOption {
  const idx = PRODUCT_SORT_ORDER.indexOf(current);
  return PRODUCT_SORT_ORDER[(idx + 1) % PRODUCT_SORT_ORDER.length];
}

const VALID_SORT_OPTIONS = new Set<ProductSortOption>(PRODUCT_SORT_ORDER);
const VALID_SCHEME_FILTERS = new Set<ProductFilters['schemeFilter']>(['all', 'with_scheme', 'no_scheme']);
const VALID_DOCTOR_FILTERS = new Set<ProductFilters['doctorFilter']>(['all', 'linked', 'unlinked']);
const VALID_STATUS_FILTERS = new Set<ProductFilters['status']>(['all', 'active', 'inactive']);

export function productFiltersStorageKey(orgId: string): string {
  return `cf-product-filters:${orgId}`;
}

export function sanitizeProductFilters(raw: unknown): ProductFilters {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_PRODUCT_FILTERS };
  const obj = raw as Record<string, unknown>;
  const asStringArray = (val: unknown): string[] =>
    Array.isArray(val) ? val.filter((v): v is string => typeof v === 'string') : [];

  const sort =
    typeof obj.sort === 'string' && VALID_SORT_OPTIONS.has(obj.sort as ProductSortOption)
      ? (obj.sort as ProductSortOption)
      : DEFAULT_PRODUCT_FILTERS.sort;
  const schemeFilter =
    typeof obj.schemeFilter === 'string' &&
    VALID_SCHEME_FILTERS.has(obj.schemeFilter as ProductFilters['schemeFilter'])
      ? (obj.schemeFilter as ProductFilters['schemeFilter'])
      : DEFAULT_PRODUCT_FILTERS.schemeFilter;
  const doctorFilter =
    typeof obj.doctorFilter === 'string' &&
    VALID_DOCTOR_FILTERS.has(obj.doctorFilter as ProductFilters['doctorFilter'])
      ? (obj.doctorFilter as ProductFilters['doctorFilter'])
      : DEFAULT_PRODUCT_FILTERS.doctorFilter;
  const status =
    typeof obj.status === 'string' && VALID_STATUS_FILTERS.has(obj.status as ProductFilters['status'])
      ? (obj.status as ProductFilters['status'])
      : DEFAULT_PRODUCT_FILTERS.status;

  return {
    search: typeof obj.search === 'string' ? obj.search : '',
    specialties: asStringArray(obj.specialties),
    dosageForms: asStringArray(obj.dosageForms),
    gstRates: asStringArray(obj.gstRates),
    schemeFilter,
    doctorFilter,
    status,
    sort,
  };
}

export function loadProductFilters(orgId: string): ProductFilters {
  if (!orgId || typeof window === 'undefined') return { ...DEFAULT_PRODUCT_FILTERS };
  try {
    const raw = window.localStorage.getItem(productFiltersStorageKey(orgId));
    if (!raw) return { ...DEFAULT_PRODUCT_FILTERS };
    return sanitizeProductFilters(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_PRODUCT_FILTERS };
  }
}

export function saveProductFilters(orgId: string, filters: ProductFilters): void {
  if (!orgId || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(productFiltersStorageKey(orgId), JSON.stringify(filters));
  } catch {
    // Storage quota or privacy mode may disallow persistence
  }
}

export interface ProductFacetOption {
  id: string;
  label: string;
  count: number;
}

export function countActiveProductFilters(filters: ProductFilters): number {
  return (
    filters.specialties.length +
    filters.dosageForms.length +
    filters.gstRates.length +
    (filters.schemeFilter !== 'all' ? 1 : 0) +
    (filters.doctorFilter !== 'all' ? 1 : 0) +
    (filters.status !== 'all' ? 1 : 0)
  );
}

function hasActiveScheme(rawScheme: string): boolean {
  const cleaned = rawScheme.trim().toLowerCase();
  return Boolean(cleaned && cleaned !== 'none');
}

export function filterAndSortProducts(products: Product[], filters: ProductFilters): Product[] {
  const term = filters.search.trim().toLowerCase();

  const filtered = products.filter((p) => {
    const meta = parseProductMeta(p.description);
    const gst = getEffectiveGst(meta.gst);
    const withScheme = hasActiveScheme(meta.scheme);
    const doctorCount = p.doctor_count ?? 0;

    if (filters.status === 'active' && !p.is_active) return false;
    if (filters.status === 'inactive' && p.is_active) return false;

    if (filters.schemeFilter === 'with_scheme' && !withScheme) return false;
    if (filters.schemeFilter === 'no_scheme' && withScheme) return false;

    if (filters.doctorFilter === 'linked' && doctorCount <= 0) return false;
    if (filters.doctorFilter === 'unlinked' && doctorCount > 0) return false;

    if (filters.specialties.length > 0) {
      const want = new Set(filters.specialties.map((s) => s.trim().toLowerCase()));
      const hasMatch = meta.specialties.some((s) => want.has(s.trim().toLowerCase()));
      if (!hasMatch) return false;
    }

    if (filters.dosageForms.length > 0) {
      const form = meta.dosageForm.trim();
      if (!form || !filters.dosageForms.includes(form)) return false;
    }

    if (filters.gstRates.length > 0) {
      if (!filters.gstRates.includes(gst)) return false;
    }

    if (term) {
      const hay = [
        p.name,
        p.brand_name,
        meta.mrp,
        meta.ptr,
        meta.pts,
        meta.scheme,
        meta.packSize,
        meta.dosageForm,
        gst,
        meta.hsnCode,
        meta.specialties.join(' '),
        meta.cleanDescription,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(term)) return false;
    }

    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    switch (filters.sort) {
      case 'name_desc':
        return b.name.localeCompare(a.name);
      case 'mrp_asc': {
        const aMrp = parseNumericPrice(parseProductMeta(a.description).mrp);
        const bMrp = parseNumericPrice(parseProductMeta(b.description).mrp);
        if (aMrp === null && bMrp === null) return a.name.localeCompare(b.name);
        if (aMrp === null) return 1;
        if (bMrp === null) return -1;
        return aMrp !== bMrp ? aMrp - bMrp : a.name.localeCompare(b.name);
      }
      case 'mrp_desc': {
        const aMrp = parseNumericPrice(parseProductMeta(a.description).mrp);
        const bMrp = parseNumericPrice(parseProductMeta(b.description).mrp);
        if (aMrp === null && bMrp === null) return a.name.localeCompare(b.name);
        if (aMrp === null) return 1;
        if (bMrp === null) return -1;
        return aMrp !== bMrp ? bMrp - aMrp : a.name.localeCompare(b.name);
      }
      case 'doctors_desc': {
        const diff = (b.doctor_count ?? 0) - (a.doctor_count ?? 0);
        return diff !== 0 ? diff : a.name.localeCompare(b.name);
      }
      case 'scheme_first': {
        const aS = hasActiveScheme(parseProductMeta(a.description).scheme) ? 0 : 1;
        const bS = hasActiveScheme(parseProductMeta(b.description).scheme) ? 0 : 1;
        return aS !== bS ? aS - bS : a.name.localeCompare(b.name);
      }
      case 'name_asc':
      default:
        return a.name.localeCompare(b.name);
    }
  });

  return sorted;
}

export function computeProductFilterOptions(products: Product[]): {
  specialties: ProductFacetOption[];
  dosageForms: ProductFacetOption[];
  gstRates: ProductFacetOption[];
} {
  const specCounts = new Map<string, number>();
  const specLabels = new Map<string, string>();
  const formCounts = new Map<string, number>();
  const gstCounts = new Map<string, number>();

  for (const p of products) {
    const meta = parseProductMeta(p.description);
    for (const spec of meta.specialties) {
      const key = spec.trim().toLowerCase();
      if (!key) continue;
      if (!specLabels.has(key)) specLabels.set(key, spec.trim());
      specCounts.set(key, (specCounts.get(key) ?? 0) + 1);
    }

    const form = meta.dosageForm.trim();
    if (form) formCounts.set(form, (formCounts.get(form) ?? 0) + 1);

    const gst = getEffectiveGst(meta.gst);
    gstCounts.set(gst, (gstCounts.get(gst) ?? 0) + 1);
  }

  const toSorted = (map: Map<string, number>): ProductFacetOption[] =>
    Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))
      .map(([id, count]) => ({ id, label: id, count }));

  const specialties: ProductFacetOption[] = Array.from(specCounts.entries())
    .map(([key, count]) => {
      const label = specLabels.get(key) ?? key;
      return { id: label, label, count };
    })
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }));

  return {
    specialties,
    dosageForms: toSorted(formCounts),
    gstRates: toSorted(gstCounts),
  };
}
