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
  categories: string[];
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
  categories: [],
  dosageForms: [],
  gstRates: [],
  schemeFilter: 'all',
  doctorFilter: 'all',
  status: 'all',
  sort: 'doctors_desc',
};

export interface ProductFacetOption {
  id: string;
  label: string;
  count: number;
}

export function countActiveProductFilters(filters: ProductFilters): number {
  return (
    filters.specialties.length +
    filters.categories.length +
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

    if (filters.categories.length > 0) {
      const cat = (p.category ?? '').trim();
      if (!cat || !filters.categories.includes(cat)) return false;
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
        p.category,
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
  categories: ProductFacetOption[];
  dosageForms: ProductFacetOption[];
  gstRates: ProductFacetOption[];
} {
  const specCounts = new Map<string, number>();
  const specLabels = new Map<string, string>();
  const catCounts = new Map<string, number>();
  const formCounts = new Map<string, number>();
  const gstCounts = new Map<string, number>();

  for (const p of products) {
    const cat = (p.category ?? '').trim();
    if (cat) catCounts.set(cat, (catCounts.get(cat) ?? 0) + 1);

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
    categories: toSorted(catCounts),
    dosageForms: toSorted(formCounts),
    gstRates: toSorted(gstCounts),
  };
}
