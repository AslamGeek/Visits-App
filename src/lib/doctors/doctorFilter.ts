import type {
  Camp,
  DoctorDetail,
  DoctorFilters,
  DoctorListItem,
  Hospital,
  PaginatedResult,
  Pharmacy,
  Product,
} from '../../types/crm';
import { CALL_SCHEDULE_PRESETS, DEFAULT_SPECIALTIES, parseDoctorMeta, parseSpecialties } from './doctorMeta';

export function isRxDoctor(notes: string | null | undefined, activeProductCount?: number): boolean {
  if (activeProductCount !== undefined && activeProductCount <= 0) return false;
  return parseDoctorMeta(notes).prescriberStatus.toLowerCase() === 'rx';
}

export function filterAndSortDoctors(
  allDoctors: DoctorListItem[],
  filters: DoctorFilters
): PaginatedResult<DoctorListItem> {
  const term = filters.search.trim().toLowerCase();
  const hasSpecialties = filters.specialties.length > 0;
  const specialtySet = hasSpecialties
    ? new Set(filters.specialties.map((s) => s.trim().toLowerCase()))
    : null;
  const areaTerms = filters.areas.map((a) => a.trim().toLowerCase()).filter(Boolean);
  const hospSet = filters.hospitalIds.length > 0 ? new Set(filters.hospitalIds) : null;
  const pharmSet = filters.pharmacyIds.length > 0 ? new Set(filters.pharmacyIds) : null;
  const prodSet = filters.productIds.length > 0 ? new Set(filters.productIds) : null;
  const campSet = filters.campIds.length > 0 ? new Set(filters.campIds) : null;
  const scheduleSet =
    (filters.callSchedules?.length ?? 0) > 0
      ? new Set(filters.callSchedules!.map((s) => s.trim().toLowerCase()).filter(Boolean))
      : null;

  const filtered = allDoctors.filter((d) => {
    if (d.archived_at) return false;
    if (filters.status === 'active' && !d.is_active) return false;
    if (filters.status === 'inactive' && d.is_active) return false;

    if (specialtySet) {
      const docSpecs = parseSpecialties(d.specialty).map((s) => s.toLowerCase());
      if (!docSpecs.some((s) => specialtySet.has(s))) return false;
    }

    if (areaTerms.length > 0) {
      const hay = `${d.area ?? ''} ${d.city ?? ''}`.toLowerCase();
      if (!areaTerms.some((a) => hay.includes(a))) return false;
    }

    if (hospSet) {
      const ids = d.linked_hospital_ids ?? [];
      const matches =
        (d.primary_hospital_id !== null && hospSet.has(d.primary_hospital_id)) ||
        ids.some((id) => hospSet.has(id));
      if (!matches) return false;
    }

    if (pharmSet) {
      const ids = d.linked_pharmacy_ids ?? [];
      if (!ids.some((id) => pharmSet.has(id))) return false;
    }

    if (prodSet) {
      const ids = d.linked_product_ids ?? [];
      if (!ids.some((id) => prodSet.has(id))) return false;
    }

    if (campSet) {
      const ids = d.linked_camp_ids ?? [];
      if (!ids.some((id) => campSet.has(id))) return false;
    }

    if (scheduleSet) {
      const docSchedule = parseDoctorMeta(d.notes).callSchedule.trim().toLowerCase();
      if (!docSchedule || !scheduleSet.has(docSchedule)) return false;
    }

    if (term) {
      const hay = [
        d.name,
        d.specialty,
        d.primary_hospital_name,
        d.clinic_name,
        ...(d.linked_pharmacy_names ?? []),
        ...(d.linked_product_names ?? []),
        d.area,
        d.city,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(term)) return false;
    }

    return true;
  });

  filtered.sort((a, b) => {
    switch (filters.sort) {
      case 'rx_first': {
        const aRx = isRxDoctor(a.notes, a.linked_product_count) ? 0 : 1;
        const bRx = isRxDoctor(b.notes, b.linked_product_count) ? 0 : 1;
        if (aRx !== bRx) return aRx - bRx;
        return a.name.localeCompare(b.name);
      }
      case 'name_asc':
        return a.name.localeCompare(b.name);
      case 'name_desc':
        return b.name.localeCompare(a.name);
      case 'created_desc':
        return b.created_at.localeCompare(a.created_at);
      default:
        return b.updated_at.localeCompare(a.updated_at);
    }
  });

  const total = filtered.length;
  const pageSize = Math.max(1, filters.pageSize);
  const start = Math.max(0, (filters.page - 1) * pageSize);
  const items = filtered.slice(start, start + pageSize);

  return {
    items,
    total,
    page: filters.page,
    pageSize,
    hasMore: start + items.length < total,
  };
}

export function buildInstantDoctorDetail(
  item: DoctorListItem,
  hospitals: Hospital[],
  pharmacies: Pharmacy[],
  products: Product[],
  camps: Camp[]
): DoctorDetail {
  const hospIdSet = new Set([
    ...(item.linked_hospital_ids ?? []),
    ...(item.primary_hospital_id ? [item.primary_hospital_id] : []),
  ]);
  const pharmIdSet = new Set(item.linked_pharmacy_ids ?? []);
  const prodIdSet = new Set(item.linked_product_ids ?? []);
  const campIdSet = new Set(item.linked_camp_ids ?? []);

  const linkedHospitals = hospitals.filter((h) => !h.archived_at && hospIdSet.has(h.id));
  const primaryHospital =
    (item.primary_hospital_id
      ? hospitals.find((h) => h.id === item.primary_hospital_id) ?? null
      : null) ??
    linkedHospitals[0] ??
    null;

  return {
    ...item,
    primary_hospital: primaryHospital,
    hospitals: linkedHospitals,
    pharmacies: pharmacies.filter((p) => !p.archived_at && pharmIdSet.has(p.id)),
    products: products.filter((p) => !p.archived_at && prodIdSet.has(p.id)),
    camps: camps.filter((c) => !c.archived_at && campIdSet.has(c.id)),
    visits: [],
  };
}

export interface FacetOptionItem {
  id: string;
  label: string;
  count: number;
}

interface FacetDraft {
  campIds: string[];
  specialties: string[];
  productIds: string[];
  callSchedules?: string[];
}

interface FacetedFilterResult {
  camps: FacetOptionItem[];
  specialties: FacetOptionItem[];
  products: FacetOptionItem[];
  callSchedules: FacetOptionItem[];
  matchingCount: number;
}

const EXCLUDED_FILTER_SPECIALTIES = new Set(['pulmonology', 'oncology']);

function doctorMatchesFacetDraft(
  d: DoctorListItem,
  draft: FacetDraft,
  ignore?: 'camp' | 'specialty' | 'product' | 'callSchedule'
): boolean {
  if (d.archived_at) return false;

  if (ignore !== 'camp' && draft.campIds.length > 0) {
    const ids = d.linked_camp_ids ?? [];
    if (!draft.campIds.some((id) => ids.includes(id))) return false;
  }

  if (ignore !== 'specialty' && draft.specialties.length > 0) {
    const specSet = new Set(draft.specialties.map((s) => s.trim().toLowerCase()));
    const docSpecs = parseSpecialties(d.specialty).map((s) => s.toLowerCase());
    if (!docSpecs.some((s) => specSet.has(s))) return false;
  }

  if (ignore !== 'product' && draft.productIds.length > 0) {
    const ids = d.linked_product_ids ?? [];
    if (!draft.productIds.some((id) => ids.includes(id))) return false;
  }

  if (ignore !== 'callSchedule' && (draft.callSchedules?.length ?? 0) > 0) {
    const schedSet = new Set(draft.callSchedules!.map((s) => s.trim().toLowerCase()).filter(Boolean));
    const docSchedule = parseDoctorMeta(d.notes).callSchedule.trim().toLowerCase();
    if (!docSchedule || !schedSet.has(docSchedule)) return false;
  }

  return true;
}

function countByIds(
  doctors: DoctorListItem[],
  draft: FacetDraft,
  ignore: 'camp' | 'product',
  getIds: (d: DoctorListItem) => string[] | undefined
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const d of doctors) {
    if (!doctorMatchesFacetDraft(d, draft, ignore)) continue;
    for (const id of new Set(getIds(d) ?? [])) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return counts;
}

function keepFacetOption(
  item: FacetOptionItem,
  selected: boolean,
  hasOtherFilters: boolean,
  hasDoctors: boolean
): boolean {
  if (selected) return true;
  if (hasOtherFilters || hasDoctors) return item.count > 0;
  return true;
}

/**
 * Computes mutually aware (faceted) options for Camp, Specialty, and Products.
 * Each facet filters doctors by all OTHER active draft selections so users only
 * see options backed by at least one matching doctor (while keeping currently
 * selected chips visible so they can be deselected).
 */
export function computeFacetedFilterOptions(
  allDoctors: DoctorListItem[],
  camps: Camp[],
  products: Product[],
  draft: FacetDraft
): FacetedFilterResult {
  const activeDoctors = allDoctors.filter((d) => !d.archived_at);
  const hasDoctors = activeDoctors.length > 0;
  const matchingCount = activeDoctors.filter((d) => doctorMatchesFacetDraft(d, draft)).length;
  const selectedSchedules = draft.callSchedules ?? [];
  const hasScheduleFilter = selectedSchedules.length > 0;

  // Camps
  const campCounts = countByIds(activeDoctors, draft, 'camp', (d) => d.linked_camp_ids);
  const selectedCamps = new Set(draft.campIds);
  const hasOtherForCamp = draft.specialties.length > 0 || draft.productIds.length > 0 || hasScheduleFilter;
  const campOptions: FacetOptionItem[] = camps
    .filter((c) => !c.archived_at)
    .map((c) => ({ id: c.id, label: c.name, count: campCounts.get(c.id) ?? 0 }))
    .filter((item) => keepFacetOption(item, selectedCamps.has(item.id), hasOtherForCamp, hasDoctors));

  // Specialties (normalized, split multi-specialty values, exclude Pulmonology & Oncology)
  const specCounts = new Map<string, { label: string; count: number }>();
  for (const d of activeDoctors) {
    if (!doctorMatchesFacetDraft(d, draft, 'specialty')) continue;
    for (const s of parseSpecialties(d.specialty)) {
      const key = s.toLowerCase();
      if (EXCLUDED_FILTER_SPECIALTIES.has(key)) continue;
      const prev = specCounts.get(key);
      if (prev) {
        prev.count += 1;
      } else {
        specCounts.set(key, { label: s, count: 1 });
      }
    }
  }
  const canonicalSpecs = new Map<string, string>();
  for (const s of DEFAULT_SPECIALTIES) {
    canonicalSpecs.set(s.toLowerCase(), s);
  }
  for (const [key, entry] of specCounts.entries()) {
    if (!canonicalSpecs.has(key)) canonicalSpecs.set(key, entry.label);
  }
  const selectedSpecKeys = new Set(draft.specialties.map((s) => s.trim().toLowerCase()));
  const hasOtherForSpecialty = draft.campIds.length > 0 || draft.productIds.length > 0 || hasScheduleFilter;
  const specialtyOptions: FacetOptionItem[] = Array.from(canonicalSpecs.entries())
    .map(([key, label]) => ({
      key,
      option: { id: label, label, count: specCounts.get(key)?.count ?? 0 },
    }))
    .filter(({ key, option }) => keepFacetOption(option, selectedSpecKeys.has(key), hasOtherForSpecialty, hasDoctors))
    .map(({ option }) => option);

  // Products
  const productCounts = countByIds(activeDoctors, draft, 'product', (d) => d.linked_product_ids);
  const selectedProducts = new Set(draft.productIds);
  const hasOtherForProduct = draft.campIds.length > 0 || draft.specialties.length > 0 || hasScheduleFilter;
  const productOptions: FacetOptionItem[] = products
    .filter((p) => !p.archived_at)
    .map((p) => ({ id: p.id, label: p.name, count: productCounts.get(p.id) ?? 0 }))
    .filter((item) => keepFacetOption(item, selectedProducts.has(item.id), hasOtherForProduct, hasDoctors));

  // Call Schedules (presets + custom schedules saved in doctor notes)
  const scheduleCounts = new Map<string, { label: string; count: number }>();
  let anyDoctorHasSchedule = false;
  for (const d of activeDoctors) {
    const rawSched = parseDoctorMeta(d.notes).callSchedule.trim();
    if (!rawSched) continue;
    anyDoctorHasSchedule = true;
    if (!doctorMatchesFacetDraft(d, draft, 'callSchedule')) continue;
    const key = rawSched.toLowerCase();
    const prev = scheduleCounts.get(key);
    if (prev) {
      prev.count += 1;
    } else {
      scheduleCounts.set(key, { label: rawSched, count: 1 });
    }
  }
  const canonicalSchedules = new Map<string, string>();
  for (const preset of CALL_SCHEDULE_PRESETS) {
    canonicalSchedules.set(preset.toLowerCase(), preset);
  }
  for (const [key, entry] of scheduleCounts.entries()) {
    if (!canonicalSchedules.has(key)) canonicalSchedules.set(key, entry.label);
  }
  const selectedScheduleKeys = new Set(selectedSchedules.map((s) => s.trim().toLowerCase()));
  const hasOtherForSchedule =
    draft.campIds.length > 0 || draft.specialties.length > 0 || draft.productIds.length > 0;
  const callScheduleOptions: FacetOptionItem[] = Array.from(canonicalSchedules.entries())
    .map(([key, label]) => ({
      key,
      option: { id: label, label, count: scheduleCounts.get(key)?.count ?? 0 },
    }))
    .filter(({ key, option }) => {
      if (!anyDoctorHasSchedule && !hasOtherForSchedule) return true;
      return keepFacetOption(option, selectedScheduleKeys.has(key), hasOtherForSchedule, hasDoctors);
    })
    .map(({ option }) => option);

  return {
    camps: campOptions,
    specialties: specialtyOptions,
    products: productOptions,
    callSchedules: callScheduleOptions,
    matchingCount,
  };
}
