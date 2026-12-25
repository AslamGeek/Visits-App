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
import { parseDoctorMeta } from './doctorMeta';

export function isRxDoctor(notes: string | null | undefined): boolean {
  return parseDoctorMeta(notes).prescriberStatus.toLowerCase() === 'rx';
}

export function filterAndSortDoctors(
  allDoctors: DoctorListItem[],
  filters: DoctorFilters
): PaginatedResult<DoctorListItem> {
  const term = filters.search.trim().toLowerCase();
  const hasSpecialties = filters.specialties.length > 0;
  const specialtySet = hasSpecialties ? new Set(filters.specialties) : null;
  const areaTerms = filters.areas.map((a) => a.trim().toLowerCase()).filter(Boolean);
  const hospSet = filters.hospitalIds.length > 0 ? new Set(filters.hospitalIds) : null;
  const pharmSet = filters.pharmacyIds.length > 0 ? new Set(filters.pharmacyIds) : null;
  const prodSet = filters.productIds.length > 0 ? new Set(filters.productIds) : null;
  const campSet = filters.campIds.length > 0 ? new Set(filters.campIds) : null;

  const filtered = allDoctors.filter((d) => {
    if (d.archived_at) return false;
    if (filters.status === 'active' && !d.is_active) return false;
    if (filters.status === 'inactive' && d.is_active) return false;

    if (specialtySet && (!d.specialty || !specialtySet.has(d.specialty))) {
      return false;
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

    if (term) {
      const hay = [
        d.name,
        d.specialty,
        d.primary_hospital_name,
        d.clinic_name,
        ...(d.linked_pharmacy_names ?? []),
        ...(d.linked_product_names ?? []),
        d.phone,
        d.area,
        d.city,
        d.district,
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
        const aRx = isRxDoctor(a.notes) ? 0 : 1;
        const bRx = isRxDoctor(b.notes) ? 0 : 1;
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
